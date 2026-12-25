"use strict";

const localTerminal = { controller: null, authorization: null, pending: null, busy: false, generation: 0 };

function openTerminalPanel() {
  $("terminal-panel").hidden = false;
  $("terminal-toggle").setAttribute("aria-expanded", "true");
  document.body.classList.add("terminal-open");
  updateTerminalContext();
}

function terminalIdentity() {
  if (state.selectionInvalid) throw new Error("Selected process lifetime ended or changed. Select it again explicitly.");
  const identity = selectedIdentity();
  if (!Number.isSafeInteger(identity.pid) || identity.pid < 1 || !/^\d+$/.test(identity.start_ticks)) {
    throw new Error("A valid observed PID and start ticks are required.");
  }
  return identity;
}

function prepareTerminalCommand(command, source, identity = null) {
  openTerminalPanel();
  if (identity) {
    try {
      const current = terminalIdentity();
      if (current.pid !== identity.pid || current.start_ticks !== identity.start_ticks) {
        throw new Error("The shortcut's process lifetime is no longer selected. Prepare again from the current observation.");
      }
    } catch (error) {
      text("terminal-error", error.message);
      return;
    }
  }
  localTerminal.pending = { command, source, identity };
  $("terminal-preview").value = command;
  $("terminal-copy").disabled = false;
  text("terminal-error", "");
  updateTerminalContext();
}

function updateTerminalContext() {
  const pending = localTerminal.pending;
  let context = "No command prepared. Shortcuts only fill this preview; copy, review and submit manually in the shell.";
  if (pending) {
    context = `${pending.source}. Preview only; nothing sent or executed.`;
    if (pending.identity) {
      const { pid, start_ticks } = pending.identity;
      const stale = state.selectionInvalid || state.pid !== pid || state.startTicks !== start_ticks;
      context += ` Target: PID ${pid}, start ${start_ticks}. ${stale
        ? "STALE / selection changed: do not use this preview; prepare again."
        : "Identity matches the last observation, not an execution-time guarantee."}`;
      context += " Numeric PIDs can be reused before manual execution; /proc and tools use the server's namespaces, not the selected process's namespaces.";
      $("terminal-copy").disabled = stale;
    } else {
      context += " Literal teaching command: placeholders, shell variables and namespace-relative paths are NOT replaced with the selected PID. Review before use.";
    }
  }
  text("terminal-command-context", context);
  $("terminal-shortcuts").replaceChildren();
  let identity;
  try { identity = terminalIdentity(); } catch { return; }
  const shortcuts = [
    ["Process", `ps -p ${identity.pid} -o pid,ppid,user,stat,etime,args`],
    ["FDs", `ls -l /proc/${identity.pid}/fd`],
    ["Memory", `cat /proc/${identity.pid}/status`],
    ["Limits", `cat /proc/${identity.pid}/limits`],
    ["Sockets", `lsof -nP -a -p ${identity.pid} -i`],
  ];
  for (const [label, command] of shortcuts) {
    const button = el("button", "text-button", label);
    button.type = "button";
    button.title = command;
    button.addEventListener("click", () => prepareTerminalCommand(command, `${label} shortcut`, identity));
    $("terminal-shortcuts").append(button);
  }
}

async function closeTerminalPanel() {
  localTerminal.generation++;
  localTerminal.authorization?.abort();
  const controller = localTerminal.controller;
  $("terminal-token").value = "";
  try {
    if (controller) await controller.dispose();
    localTerminal.controller = null;
    $("terminal-host").replaceChildren();
    $("terminal-start").disabled = demo;
    $("terminal-token").disabled = false;
    text("terminal-status", demo ? "Static demo: native terminal unavailable." : "Closed. Start explicitly to create another shell.");
    $("terminal-panel").hidden = true;
    $("terminal-toggle").setAttribute("aria-expanded", "false");
    document.body.classList.remove("terminal-open");
    $("terminal-toggle").focus();
  } catch (error) {
    text("terminal-error", `Could not close the terminal: ${error.message}`);
  }
}

async function startLocalTerminal() {
  if (demo || localTerminal.busy || localTerminal.controller) return;
  const token = $("terminal-token").value.trim();
  if (!token) { text("terminal-error", "Enter the terminal capability printed in the local server console."); return; }
  const generation = localTerminal.generation;
  const authorization = new AbortController();
  localTerminal.authorization = authorization;
  localTerminal.busy = true;
  $("terminal-start").disabled = true;
  text("terminal-error", "");
  $("terminal-token").value = "";
  try {
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const response = await fetch("./api/terminal/context", { method: "POST", headers, body: "{}", cache: "no-store", signal: authorization.signal });
    if (response.status === 404) throw new Error("Disabled at startup. Restart locally with --enable-terminal.");
    const info = await response.json();
    if (!response.ok) throw new Error(info.error ?? `Terminal unavailable (HTTP ${response.status})`);
    if (generation !== localTerminal.generation) return;
    text("terminal-identity", `Local server: effective UID ${info.uid}, GID ${info.gid}; initial cwd ${info.cwd}; shell ${info.shell}.`);
    if (!$("resh-style")) {
      const style = document.createElement("link");
      style.id = "resh-style";
      style.rel = "stylesheet";
      style.href = "./resh/resh-ui.css";
      document.head.append(style);
    }
    const { mountTerminal } = await import("./resh/resh-ui.js");
    if (generation !== localTerminal.generation) return;
    const controller = await mountTerminal($("terminal-host"), {
      endpoint: "/api/terminal",
      headers: async () => ({ Authorization: `Bearer ${token}` }),
      onStatus: (status) => {
        if (generation === localTerminal.generation) text("terminal-status", `Local terminal: ${status}. Start and command submission are explicit.`);
      },
    });
    if (generation !== localTerminal.generation) { await controller.dispose(); return; }
    localTerminal.controller = controller;
    $("terminal-token").disabled = true;
    text("terminal-status", "Authorized. Use the terminal's explicit Start control; no command is sent by LinuxScope.");
  } catch (error) {
    if (generation === localTerminal.generation) {
      $("terminal-host").replaceChildren();
      text("terminal-error", `Terminal unavailable: ${error.message}`);
    }
  } finally {
    if (localTerminal.authorization === authorization) localTerminal.authorization = null;
    localTerminal.busy = false;
    $("terminal-start").disabled = demo || Boolean(localTerminal.controller);
  }
}

function initializeTerminal() {
  $("terminal-toggle").addEventListener("click", () => {
    if ($("terminal-panel").hidden) openTerminalPanel();
    else closeTerminalPanel();
  });
  $("terminal-close").addEventListener("click", closeTerminalPanel);
  $("terminal-start").addEventListener("click", startLocalTerminal);
  $("terminal-copy").addEventListener("click", () => {
    updateTerminalContext();
    if (!$("terminal-copy").disabled && localTerminal.pending) copyCommand(localTerminal.pending.command);
  });
  $("terminal-panel").addEventListener("keydown", (event) => event.stopPropagation());
  if (demo) {
    $("terminal-auth").hidden = true;
    text("terminal-status", "Static demo: no terminal, token requests or shell connection. Run LinuxScope locally with --enable-terminal to opt in.");
    text("terminal-identity", "No live execution identity or shell exists in this demo.");
  }
}
