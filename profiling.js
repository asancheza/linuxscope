/* Explicit bounded profiling panel; no capture is started by mounting or changing modes. */
"use strict";

window.LinuxScopeProfiling = (() => {
  const fixture = (mode) => ({
    schema_version: 1, session_id: 0, state: "completed", mode,
    weight_unit: mode === "on_cpu" ? "samples" : "nanoseconds",
    target: { pid: 4242, start_ticks: "STATIC FIXTURE", pid_namespace: "STATIC FIXTURE" },
    stacks: mode === "on_cpu" ? [
      { category: "on_cpu", frames: ["worker (STATIC FIXTURE)", "hash_bytes (STATIC FIXTURE)"], weight: "70", observations: 70 },
      { category: "on_cpu", frames: ["worker (STATIC FIXTURE)", "parse_request (STATIC FIXTURE)"], weight: "30", observations: 30 },
    ] : [
      { category: "blocked", frames: ["worker (STATIC FIXTURE)", "schedule (STATIC FIXTURE)"], weight: "20000000", observations: 1 },
      { category: "runnable", frames: ["worker (STATIC FIXTURE)", "schedule (STATIC FIXTURE)"], weight: "10000000", observations: 1 },
      { category: "unclassified_wait", frames: ["worker (STATIC FIXTURE)", "[stack unavailable]"], weight: "5000000", observations: 1 },
    ],
    coverage: { samples: mode === "on_cpu" ? 100 : 5, scheduler_events: mode === "off_cpu" ? 5 : 0,
      lost_events: 0, unresolved_frames: 0, missing_stacks: mode === "off_cpu" ? 1 : 0,
      unparsed_records: 0, incomplete_intervals: 0, sample_limit_reached: false, output_limit_reached: false },
    diagnostics: [], semantics: ["STATIC ILLUSTRATIVE FIXTURE. Never a live native fallback. No real process was profiled."],
  });
  const node = (tag, cls, value) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (value != null) element.textContent = value;
    return element;
  };
  async function request(path, body) {
    const response = await fetch(path, { method: body === undefined ? "GET" : "POST",
      credentials: "same-origin", headers: body === undefined ? {} : { "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? `Profile request failed (${response.status})`);
    return data;
  }
  const label = (category) => ({
    on_cpu: "On-CPU sampled work", blocked: "Blocked until observed wakeup",
    runnable: "Runnable / scheduler waiting", unclassified_wait: "Wait with no observed wakeup (unclassified)",
  })[category] ?? category;
  function format(weight, mode) {
    return mode === "on_cpu" ? `${weight} samples` : `${(Number(weight) / 1e6).toFixed(3)} ms observed`;
  }
  function flamegraph(stacks, mode, category) {
    const group = node("section", "profile-group");
    group.append(node("h4", "", label(category)));
    const count = stacks.length;
    stacks = [...stacks].sort((a, b) => {
      const first = BigInt(a.weight), second = BigInt(b.weight);
      return first === second ? 0 : first > second ? -1 : 1;
    }).slice(0, 200);
    if (count > stacks.length) group.append(node("p", "profile-coverage",
      `Showing ${stacks.length} of ${count} stacks. ${count - stacks.length} omitted from presentation only; widths use displayed stacks, not the full category.`));
    const root = { name: "All stacks", weight: 0n, children: new Map() };
    for (const stack of stacks) {
      let weight;
      try { weight = BigInt(stack.weight); } catch { continue; }
      if (weight <= 0n || !Array.isArray(stack.frames)) continue;
      root.weight += weight;
      let branch = root;
      for (const frame of stack.frames) {
        if (!branch.children.has(frame)) branch.children.set(frame, { name: frame, weight: 0n, children: new Map() });
        branch = branch.children.get(frame);
        branch.weight += weight;
      }
    }
    if (!root.weight) { group.append(node("p", "", "No complete weighted stacks. Missing is not zero.")); return group; }
    group.append(node("p", "subtle", `${format(root.weight.toString(), mode)} · width within displayed stacks of this category only; not a chronological timeline.`));
    const rows = [];
    function walk(branch, depth, left) {
      const width = Number(branch.weight * 1_000_000n / root.weight) / 10_000;
      const bar = node("button", `profile-frame profile-${category}`, branch.name);
      bar.type = "button";
      bar.style.left = `${left}%`; bar.style.width = `${width}%`;
      bar.title = `${branch.name}\n${format(branch.weight.toString(), mode)}\n${width.toFixed(2)}% of this category`;
      bar.setAttribute("aria-label", bar.title);
      bar.addEventListener("click", () => { detail.textContent = bar.title; });
      (rows[depth] ??= node("div", "profile-flame-row")).append(bar);
      let position = left;
      for (const child of [...branch.children.values()].sort((a, b) => a.weight === b.weight ? a.name.localeCompare(b.name) : a.weight > b.weight ? -1 : 1)) {
        walk(child, depth + 1, position);
        position += Number(child.weight * 1_000_000n / root.weight) / 10_000;
      }
    }
    const detail = node("pre", "profile-frame-detail", "Select a frame to inspect its symbol and weight.");
    detail.setAttribute("aria-live", "polite");
    for (const child of root.children.values()) {
      const previous = [...root.children.values()].slice(0, [...root.children.keys()].indexOf(child.name))
        .reduce((sum, entry) => sum + entry.weight, 0n);
      walk(child, 0, Number(previous * 1_000_000n / root.weight) / 10_000);
    }
    const graph = node("div", "profile-flamegraph");
    graph.append(...rows);
    group.append(graph, detail);
    const table = node("table", "profile-stack-table");
    const head = node("tr"); head.append(node("th", "", "Root → leaf stack"), node("th", "", "Weight"), node("th", "", "Observations"));
    table.append(head);
    for (const stack of stacks) {
      const row = node("tr");
      row.append(node("td", "", stack.frames.join(" → ")), node("td", "", format(stack.weight, mode)), node("td", "", String(stack.observations)));
      table.append(row);
    }
    const details = node("details");
    details.append(node("summary", "", "Exact weighted call stacks"), table);
    group.append(details);
    return group;
  }

  function mount(container, options = {}) {
    const api = options.api ?? request;
    const panel = node("section", "profiling-panel");
    panel.append(node("h3", "", "Call stacks / CPU vs waiting"));
    const note = node("p", "subtle", options.demo
      ? "STATIC ILLUSTRATIVE DEMO — no native capture, no live process data."
      : "Opt-in installed perf. No automatic profiling or privilege changes. Selected initial threads only.");
    const controls = node("div", "profile-controls");
    const mode = node("select"); mode.setAttribute("aria-label", "Profile mode");
    for (const [value, title] of [["on_cpu", "On-CPU sampled work"], ["off_cpu", "Off-CPU scheduler events"]]) {
      const option = node("option", "", title); option.value = value; mode.append(option);
    }
    const duration = node("input"); duration.type = "number"; duration.min = "100"; duration.max = "30000"; duration.step = "100"; duration.value = "3000";
    duration.setAttribute("aria-label", "Profile duration in milliseconds");
    const start = node("button", "button", options.demo ? "Show static fixture" : "Start profile");
    const stop = node("button", "button secondary", "Stop profile"); stop.disabled = true;
    const refresh = node("button", "button secondary", "Read last profile");
    refresh.hidden = !!options.demo;
    const status = node("p", "profile-status"); status.setAttribute("role", "status");
    const output = node("div", "profile-output");
    controls.append(mode, duration, node("span", "subtle", "ms"), start, stop, refresh);
    panel.append(note, controls, status, output); container.append(panel);
    let disposed = false, timer = null, running = false, busy = false, lastIdentity = null;
    const identity = () => options.getIdentity?.() ?? null;
    const enabled = () => typeof options.enabled === "function" ? options.enabled() : options.enabled === true;
    function buttons() {
      start.disabled = busy || running || (!options.demo && (!enabled() || !identity()));
      stop.disabled = busy || !running || !!options.demo;
      refresh.disabled = busy;
      mode.disabled = busy || running;
      duration.disabled = busy || running;
    }
    function render(report) {
      output.replaceChildren();
      if (!report) { status.textContent = "No profile has been started. Missing is not zero."; return; }
      running = report.state === "running";
      const selected = identity();
      const mismatch = !options.demo && selected && (report.target?.pid !== selected.pid || report.target?.start_ticks !== String(selected.startTicks));
      status.textContent = `${options.demo ? "STATIC FIXTURE · " : ""}${report.mode === "on_cpu" ? "On-CPU" : "Off-CPU"} · ${report.state} · PID ${report.target?.pid} lifetime ${report.target?.start_ticks}${report.stop_reason ? ` · ${report.stop_reason}` : ""}${mismatch ? " · NOT the current selected process lifetime" : ""}`;
      const semantics = node("p", "subtle", report.mode === "on_cpu"
        ? "99 Hz CPU-clock samples. Sample weight is not exact CPU time. Short bursts, frame-pointer omission and kernel restrictions bias results."
        : "Observed scheduler switch-out → switch-in timing. Wakeup splits blocked vs runnable waiting. No I/O or lock cause is inferred; missing wakeup remains unclassified.");
      output.append(semantics);
      const coverage = report.coverage ?? {};
      output.append(node("p", "profile-coverage", `Records: ${coverage.samples ?? 0} · scheduler events: ${coverage.scheduler_events ?? 0} · loss markers (not lost sample total): ${coverage.lost_events ?? 0} · unresolved frames: ${coverage.unresolved_frames ?? 0} · missing stacks: ${coverage.missing_stacks ?? 0} · unparsed: ${coverage.unparsed_records ?? 0} · incomplete intervals: ${coverage.incomplete_intervals ?? 0} · byte limit: ${!!coverage.output_limit_reached} · decoded sample limit: ${!!coverage.sample_limit_reached}`));
      if (report.state === "failed" || coverage.lost_events || coverage.unparsed_records || coverage.incomplete_intervals || coverage.output_limit_reached || coverage.sample_limit_reached) {
        output.append(node("p", "error-notice", "Incomplete or unavailable collection. Do not interpret missing evidence as zero work or waiting."));
      }
      const diagnostics = node("pre", "profile-diagnostics", (report.diagnostics ?? []).join("\n"));
      if (diagnostics.textContent) output.append(diagnostics);
      const categories = [...new Set((report.stacks ?? []).map((s) => s.category))];
      for (const category of categories) output.append(flamegraph(report.stacks.filter((s) => s.category === category), report.mode, category));
      if (!categories.length) output.append(node("p", "", running ? "Recording; stacks are decoded after bounded completion or explicit Stop." : "No complete weighted stacks available. No synthetic substitute."));
      const details = node("details"); details.append(node("summary", "", "Scope and measurement limitations"));
      for (const text of report.semantics ?? []) details.append(node("p", "subtle", text));
      output.append(details);
      buttons();
    }
    async function poll() {
      if (disposed) return;
      try {
        const report = await api("/api/profile");
        if (disposed) return;
        render(report);
        if (running) timer = setTimeout(poll, 500);
      } catch (error) {
        if (!disposed) { status.textContent = `Profile unavailable: ${error.message}. No fallback fixture.`; buttons(); }
      }
    }
    start.addEventListener("click", async () => {
      if (options.demo) { render(fixture(mode.value)); return; }
      const selected = identity();
      if (!enabled() || !selected || busy || running) return;
      const milliseconds = Number(duration.value);
      if (!Number.isInteger(milliseconds) || milliseconds < 100 || milliseconds > 30000) {
        status.textContent = "Duration must be an integer from 100 to 30000 ms."; return;
      }
      lastIdentity = { pid: selected.pid, startTicks: String(selected.startTicks) };
      busy = true; buttons();
      try {
        const report = await api("/api/profile/start", { pid: lastIdentity.pid, start_ticks: lastIdentity.startTicks,
          mode: mode.value, duration_ms: milliseconds, max_samples: 10000, max_output_bytes: 4194304 });
        if (!disposed) { render(report); if (running) timer = setTimeout(poll, 500); }
      } catch (error) {
        if (!disposed) status.textContent = `Profile unsupported / unavailable: ${error.message}. No capture substitute or privilege change.`;
      } finally { busy = false; if (!disposed) buttons(); }
    });
    stop.addEventListener("click", async () => {
      busy = true; buttons(); clearTimeout(timer);
      try { const report = await api("/api/profile/stop", {}); if (!disposed) render(report); }
      catch (error) { if (!disposed) status.textContent = `Stop failed: ${error.message}. Capture still has a bounded deadline.`; }
      finally { busy = false; if (!disposed) buttons(); }
    });
    refresh.addEventListener("click", () => { clearTimeout(timer); poll(); });
    mode.addEventListener("change", () => {
      output.replaceChildren();
      status.textContent = mode.value === "off_cpu"
        ? "Off-CPU needs the initial Linux PID namespace, installed perf, accessible sched_switch/sched_wakeup tracepoints and system-wide kernel permissions. No inferred waiting fallback."
        : "On-CPU uses bounded CPU-clock call-chain samples, not perf-stat aggregate counters.";
    });
    status.textContent = options.demo ? "Fixture is static and only shown when requested."
      : !enabled() ? "Unsupported: profiling is disabled. Restart with --enable-tracing for explicit opt-in."
        : !identity() ? "Select a process with a valid startTicks lifetime before Start."
          : "Ready for explicit Start. Reading or opening this panel does not start capture.";
    buttons();
    return { dispose() { disposed = true; clearTimeout(timer); panel.remove(); } };
  }
  return { mount };
})();
