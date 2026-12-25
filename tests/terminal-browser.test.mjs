import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const modulePath = process.env.PLAYWRIGHT_MODULE;
const binary = process.env.LINUXSCOPE_BINARY ?? fileURLToPath(new URL("../target/debug/linuxscope", import.meta.url));

async function server(enabled) {
  const child = spawn(binary, ["web", "--listen", "127.0.0.1:0", ...(enabled ? ["--enable-terminal"] : [])], {
    cwd: fileURLToPath(new URL("../", import.meta.url)), stdio: ["ignore", "ignore", "pipe"],
  });
  let output = "";
  let ready;
  const started = new Promise((resolve, reject) => {
    ready = setTimeout(() => reject(new Error("Local server did not start.")), 15000);
    child.once("error", reject);
    child.once("exit", () => reject(new Error("Local server exited before readiness.")));
    child.stderr.on("data", (bytes) => {
      output += bytes.toString();
      const origin = output.match(/LinuxScope: (http:\/\/\S+) \(loopback only;[^\n]*\n/)?.[1];
      if (origin) {
        clearTimeout(ready);
        resolve({ origin, token: output.match(/Terminal capability[^\n]*: ([a-f0-9]{64})/)?.[1] });
      }
    });
  });
  async function stop() {
    clearTimeout(ready);
    if (child.exitCode != null) return;
    const exited = new Promise((resolve) => child.once("exit", resolve));
    child.kill("SIGINT");
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, 7000);
    await exited;
    clearTimeout(timeout);
    assert.equal(timedOut, false, "server must shut down gracefully without forced termination");
  }
  try { return { ...await started, child, stop }; }
  catch (error) { await stop(); throw error; }
}

function childrenOf(pid) {
  return execFileSync("ps", ["-ax", "-o", "pid=,ppid="], { encoding: "utf8" }).trim().split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number)).filter(([, parent]) => parent === pid).map(([id]) => id);
}

test("native terminal is startup opt-in and requires a console capability before any shell", async () => {
  const disabled = await server(false);
  try {
    assert.equal(disabled.token, undefined);
    for (const [path, method] of [["context", "POST"], ["tickets", "POST"], ["ws", "GET"]]) {
      const response = await fetch(`${disabled.origin}/api/terminal/${path}`, { method, headers: { Origin: disabled.origin } });
      assert.equal(response.status, 404);
    }
    assert.deepEqual(childrenOf(disabled.child.pid), []);
  } finally { await disabled.stop(); }

  const enabled = await server(true);
  try {
    assert.match(enabled.token, /^[a-f0-9]{64}$/);
    for (const [path, headers, status] of [
      ["context", { Origin: enabled.origin }, 401],
      ["tickets", { Origin: enabled.origin }, 401],
      ["tickets", { Origin: enabled.origin, Authorization: `Bearer ${"0".repeat(64)}` }, 401],
      ["tickets", { Authorization: `Bearer ${enabled.token}` }, 403],
      ["tickets", { Origin: "http://127.0.0.1:1", Authorization: `Bearer ${enabled.token}` }, 403],
    ]) {
      const response = await fetch(`${enabled.origin}/api/terminal/${path}`, { method: "POST", headers });
      assert.equal(response.status, status, path);
    }
    assert.deepEqual(childrenOf(enabled.child.pid), [], "denied requests cannot create a process");
    for (const path of ["/", "/api/capabilities", "/app.js", "/terminal.js"]) {
      const response = await fetch(enabled.origin + path);
      assert.equal((await response.text()).includes(enabled.token), false, "capability must never be embedded or exposed");
    }
    const response = await fetch(`${enabled.origin}/api/terminal/context`, {
      method: "POST", headers: { Origin: enabled.origin, Authorization: `Bearer ${enabled.token}` },
    });
    assert.equal(response.status, 200);
    const context = await response.json();
    assert.equal(context.uid, process.geteuid());
    assert.equal(context.gid, process.getegid());
    assert.equal(context.cwd, fileURLToPath(new URL("../", import.meta.url)).replace(/\/$/, ""));
    assert.equal(context.shell, "/bin/sh");
    assert.deepEqual(childrenOf(enabled.child.pid), [], "authorization and metadata cannot spawn a shell");
  } finally { await enabled.stop(); }
});

test("vendored terminal assets are pinned to the same Rust revision and content hashes", async () => {
  const { createHash } = await import("node:crypto");
  const provenance = JSON.parse(await readFile(new URL("../web/resh/provenance.json", import.meta.url), "utf8"));
  const cargo = await readFile(new URL("../Cargo.toml", import.meta.url), "utf8");
  for (const name of ["resh-core", "resh-web"]) {
    assert.ok(cargo.includes(`${name} = { git = "${provenance.repository}", rev = "${provenance.revision}" }`));
  }
  for (const [name, hash] of Object.entries(provenance.assets)) {
    const bytes = await readFile(new URL(`../web/resh/${name}`, import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), hash, name);
  }
});

test("real browser uses authenticated local PTY only after Start and explicit command submission", { skip: !modulePath }, async () => {
  const { chromium } = await import(modulePath);
  const live = await server(true);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const errors = [];
    const csp = [];
    const requests = [];
    const sent = [];
    let received = "";
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (/Content Security Policy|violates.*directive/.test(message.text())) csp.push(message.text()); });
    page.on("request", (request) => {
      const url = new URL(request.url());
      assert.equal(url.origin, live.origin, "all assets and requests must remain same-origin");
      assert.equal(url.search.includes(live.token), false);
      requests.push(url.pathname);
    });
    page.on("websocket", (socket) => {
      socket.on("framesent", ({ payload }) => sent.push(payload));
      socket.on("framereceived", ({ payload }) => { received += Buffer.isBuffer(payload) ? payload.toString() : payload; });
    });
    await page.goto(`${live.origin}/?view=learn`);
    await page.locator("#course-commands").getByRole("button", { name: "Prepare in terminal" }).first().click();
    assert.deepEqual(childrenOf(live.child.pid), []);
    assert.equal(requests.some((path) => path.startsWith("/api/terminal/") || path.startsWith("/resh/")), false);
    await page.locator("#terminal-token").fill("0".repeat(64));
    await page.locator("#terminal-start").click();
    await page.locator("#terminal-error").filter({ hasText: /capability/ }).waitFor();
    assert.deepEqual(childrenOf(live.child.pid), []);
    let releaseContext;
    let contextStarted;
    const contextWaiting = new Promise((resolve) => { contextStarted = resolve; });
    const contextRelease = new Promise((resolve) => { releaseContext = resolve; });
    await page.route("**/api/terminal/context", async (route) => {
      contextStarted();
      await contextRelease;
      await route.continue();
    }, { times: 1 });
    await page.locator("#terminal-token").fill(live.token);
    await page.locator("#terminal-start").click();
    await contextWaiting;
    await page.locator("#terminal-close").click();
    releaseContext();
    await page.locator("#terminal-toggle").click();
    await page.waitForFunction(() => !document.getElementById("terminal-start").disabled);
    assert.equal(await page.locator("#terminal-host").textContent(), "", "closing an in-flight authorization must not mount a terminal");
    assert.equal(await page.locator("#terminal-token").inputValue(), "");
    await page.locator("#terminal-token").fill(live.token);
    await page.locator("#terminal-start").click();
    await page.locator("#terminal-host").getByRole("button", { name: "Start local terminal", exact: true }).waitFor();
    assert.equal(await page.locator("#terminal-token").inputValue(), "");
    assert.deepEqual(childrenOf(live.child.pid), [], "mounting a terminal must not spawn a shell");
    assert.equal(sent.length, 0);
    await page.locator("#terminal-host").getByRole("button", { name: "Start local terminal", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("#terminal-host")?.textContent.includes("running"));
    assert.equal(childrenOf(live.child.pid).length, 1, "Start creates exactly one owned local shell");
    await page.evaluate(() => prepareTerminalCommand("printf never-run\nprintf also-not-run", "Multiline safety test"));
    await page.locator("#course-commands").getByRole("button", { name: "Prepare in terminal" }).first().click();
    assert.equal(sent.some((payload) => Buffer.isBuffer(payload)), false, "Prepare must never send PTY input, including a newline");
    const shell = childrenOf(live.child.pid)[0];
    assert.ok(shell);
    // The marker is assembled by the shell, so terminal echo cannot satisfy this assertion.
    const marker = "LINUXSCOPE_OWNED_RESULT";
    await page.locator("#terminal-host .resh-prepare input").fill("printf '%s%s\\n' LINUXSCOPE_ OWNED_RESULT");
    await page.locator("#terminal-host").getByRole("button", { name: "Send + Enter (executes)", exact: true }).click();
    for (let attempt = 0; attempt < 100 && !received.includes(marker); attempt++) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(received.includes(marker), "the owned harmless command must really execute through the PTY");
    await page.locator("#terminal-host .resh-screen canvas").click();
    await page.keyboard.press("Control+k");
    assert.equal(await page.locator("#command-dialog").isVisible(), false, "terminal keystrokes must not open the global palette");
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    await page.locator("#terminal-close").click();
    for (let attempt = 0; attempt < 100 && childrenOf(live.child.pid).length; attempt++) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(childrenOf(live.child.pid), [], "Close must reap the owned shell");
    await page.locator("#terminal-toggle").click();
    assert.equal(await page.locator("#terminal-host").textContent(), "");
    assert.deepEqual(childrenOf(live.child.pid), [], "reopening the panel must not auto-start");
    await page.locator("#terminal-token").fill(live.token);
    await page.locator("#terminal-start").click();
    await page.locator("#terminal-host").getByRole("button", { name: "Start local terminal", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("#terminal-host")?.textContent.includes("running"));
    const shutdownShell = childrenOf(live.child.pid)[0];
    assert.ok(shutdownShell);
    await live.stop();
    assert.throws(() => process.kill(shutdownShell, 0), { code: "ESRCH" }, "server shutdown must reap its owned shell");
    assert.deepEqual(errors, []);
    assert.deepEqual(csp, []);
  } finally {
    await browser?.close();
    await live.stop();
  }
});
