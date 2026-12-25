"use strict";

window.LinuxScopeInvestigation = (() => {
  const cases = {
    fd_leak: ["FD retention / leak", "Descriptors retained across comparable workload windows", ["process-fds"],
      "Growth is consistent with retention, not proof of a leak; pooling and workload changes can explain it.",
      "Repeat the same request batch and an idle cleanup window. Inspect descriptor types, the soft limit and an actual EMFILE error."],
    memory_growth: ["Memory growth", "Resident or cgroup memory grows with workload", ["process-context", "memory-cgroup", "process-sample"],
      "RSS growth is not an allocation-leak diagnosis; caches, shared pages and workload can grow. Faults are events, not bytes.",
      "Compare equivalent workload and idle windows, then inspect RSS/PSS/mappings and memory events. Use an allocation profiler for unreachable allocations."],
    cpu_quota: ["CPU quota / throttling", "Cgroup throttling may restrict CPU service", ["cpu-cgroup", "process-sample", "pressure"],
      "Throttling counters describe the cgroup, not exclusive PID attribution or effective ancestor quota.",
      "Correlate bounded throttling deltas, CPU demand, cpu.max and equivalent-workload latency in Threads & CPU."],
    slow_process: ["Slow process", "CPU demand, throttling or stalled work", ["process-sample", "cpu-cgroup", "pressure", "process-context"],
      "Low CPU does not prove I/O or lock waiting. PSI is scoped stall evidence, not a task stack or cause.",
      "Align latency timestamps with scheduler evidence and explicit on/off-CPU profiles. Inspect memory pressure before attributing a cause."],
    disk_full: ["Disk full", "Visible filesystem block or inode headroom", ["filesystem", "process-fds"],
      "Collector mount context may differ from the application. Available bytes, free bytes, inodes, quotas and deleted-open files are distinct.",
      "Match the failing path and mount namespace in Storage; inspect actual ENOSPC/EDQUOT and open-deleted descriptors. Do not delete files from a warning."],
    failed_connection: ["Failed connection", "Socket lifecycle or namespace-wide connection pressure", ["tcp", "process-fds"],
      "Namespace TCP states are not exclusive PID ownership. TIME_WAIT alone is not failure; absent rows are not missing-packet proof.",
      "Obtain the real errno/time; inspect socket endpoints, resolver/NSS and routes/MTU in the correct namespace. Start bounded packet capture explicitly if needed."],
  };
  function compare(before, after) {
    if (!before || !after) return { status: "missing", delta: null };
    if (before.id !== after.id) return { status: "scope_changed", delta: null };
    if (!before.complete || !after.complete) return { status: "partial", delta: null };
    if (/^\d+$/.test(before.value) && /^\d+$/.test(after.value)) {
      const delta = BigInt(after.value) - BigInt(before.value);
      if (after.counter && delta < 0n) return { status: "counter_reset", delta: null };
      return { status: "comparable", delta: `${delta > 0n ? "+" : ""}${delta}` };
    }
    const a = Number(before.value), b = Number(after.value);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { status: "invalid", delta: null };
    if (after.counter && b < a) return { status: "counter_reset", delta: null };
    const delta = b - a;
    return { status: "comparable", delta: `${delta > 0 ? "+" : ""}${delta.toFixed(3)}` };
  }
  function exportReport(report) {
    const aliases = new Map();
    for (const sample of report.samples) for (const metric of sample.metrics) {
      if (!aliases.has(metric.id)) aliases.set(metric.id, `metric-${aliases.size + 1}`);
    }
    return {
      schema_version: 1, type: "linuxscope-investigation", illustrative: true,
      redaction: { default: true, excluded: ["terminal content", "tokens", "commands", "environment", "paths", "hostnames", "addresses", "raw traces", "raw findings and coverage details"],
        note: "Numeric allowlist and generated hypotheses only. PID/start, boot and namespace IDs retained; review these identifiers before sharing." },
      identity: report.identity, symptom: report.symptom, status: report.status, started_unix_ms: report.started_unix_ms,
      limits: report.limits, stopped: Boolean(report.stop_reason),
      samples: report.samples.map((sample) => ({
        index: sample.index, captured_unix_ms: sample.captured_unix_ms, elapsed_ms: sample.elapsed_ms,
        metrics_truncated: sample.metrics_truncated,
        errors: sample.errors ?? [],
        metrics: sample.metrics.map(({ id, kind, key, observed_unix_ms, interval_ms, value, counter, complete }) =>
          ({ id: aliases.get(id), kind, key, observed_unix_ms, interval_ms, value, counter, complete })),
        coverage: sample.coverage.map(({ concept_id, status }) => ({ concept_id, status })),
      })),
      hypotheses: report.hypotheses.map(({ title, interpretation, next_verification, evidence_ids }) =>
        ({ title, interpretation, next_verification, evidence_ids: evidence_ids.map((id) => aliases.get(id)).filter(Boolean) })),
    };
  }
  function demoSample(snapshot, index) {
    const process = snapshot.selected.process;
    const scope = `ILLUSTRATIVE PID ${process.pid} / start ${process.start_ticks}`;
    const captured = String(1797970560000 + index * 5000);
    const metric = (kind, key, value, counter = false, context = scope, interval_ms = null) => ({
      id: `${kind}\n${context}\n${key}`, kind, key, value: String(value), counter, complete: true,
      scope: context, source: "ILLUSTRATIVE MODEL / not procfs", observed_unix_ms: captured, interval_ms,
    });
    return { index, captured_unix_ms: captured, elapsed_ms: index * 5000, metrics_truncated: false,
      limitations: ["Synthetic comparison model, not measurements or evidence of a live cause. No host contacted."],
      coverage: [{ concept_id: "fd-ofd", status: "partial", scope, detail: "Illustrative comparison only." }],
      findings: [], errors: [], metrics: [
        metric("process-fds", "count", (process.fd_count ?? 10) + index * 2),
        metric("process-fds", "socket_candidate_fds", snapshot.selected.sockets.length),
        metric("process-context", "VmRSS", process.rss_bytes + index * 1048576),
        metric("process-sample", "minor_faults", 100 + index * 9, true),
        metric("process-sample", "major_faults", 2, true),
        metric("process-sample", "cpu_percent_one_logical_cpu", 25 + index * 3, false, scope, 200),
        metric("cpu-cgroup", "cpu.stat.nr_throttled", 5 + index, true, `${scope} cgroup model`),
        metric("cpu-cgroup", "quota_us", 50000, false, `${scope} cgroup model`),
        metric("cpu-cgroup", "period_us", 100000, false, `${scope} cgroup model`),
        metric("pressure", "some_avg10", 2 + index, false, "ILLUSTRATIVE visible kernel memory PSI"),
        metric("filesystem", "available_bytes", 104857600 - index * 1048576, false, "ILLUSTRATIVE collector mount model"),
        metric("filesystem", "free_inodes", 1200 - index * 20, false, "ILLUSTRATIVE collector mount model"),
        metric("tcp", "close_wait", index, false, `${scope} network namespace model`),
      ] };
  }
  function mount(container, { api, demo, getIdentity, getSnapshot, el, renderEvidence }) {
    let report = null, pinnedSnapshot = null, busy = false;
    const root = el("section", "data-panel investigation-panel");
    root.id = "investigation-panel";
    root.append(el("h2", "", "Investigation history & comparison"),
      el("p", "subtle", "Explicit, in-memory history: one pinned process lifetime, up to 60 samples / 10 minutes. Start and Sample collect bounded Health evidence only; navigation and terminal activity never record samples."));
    const controls = el("div", "investigation-controls");
    const symptom = el("select"); symptom.id = "investigation-symptom"; symptom.setAttribute("aria-label", "Investigation symptom");
    for (const [id, [label]] of Object.entries(cases)) { const option = el("option", "", label); option.value = id; symptom.append(option); }
    controls.append(symptom);
    const buttons = {};
    for (const [action, label] of [["start", "Start history"], ["sample", "Sample now"], ["stop", "Stop history"], ["load", "Load retained history"], ["export", "Export redacted JSON"]]) {
      const button = el("button", "button secondary", label); button.id = `investigation-${action}`;
      button.addEventListener("click", () => run(action)); controls.append(button); buttons[action] = button;
    }
    const status = el("p", "observation", "Not started. No history is being collected."); status.id = "investigation-status"; status.setAttribute("role", "status");
    const error = el("div", "error-notice"); error.id = "investigation-error"; error.hidden = true; error.setAttribute("role", "alert");
    const chooser = el("div", "investigation-controls");
    const selects = {};
    for (const [id, label] of [["before", "Before sample"], ["after", "After sample"], ["metric", "Graph metric"]]) {
      const input = el("select"); input.id = `investigation-${id}`; input.setAttribute("aria-label", label);
      selects[id] = input; const wrapper = el("label", "", label); wrapper.append(input); chooser.append(wrapper);
      input.addEventListener("change", () => drawComparison());
    }
    const chart = el("div"); chart.id = "investigation-chart";
    const comparison = el("div", "table-wrap"); comparison.id = "investigation-comparison";
    const reasoning = el("div"); reasoning.id = "investigation-hypotheses";
    const evidence = el("details"); evidence.append(el("summary", "", "Latest Health findings, coverage and measurement scope"));
    const evidenceBody = el("div"); evidenceBody.id = "investigation-evidence"; evidence.append(evidenceBody);
    root.append(controls, status, error, chooser, chart, comparison, reasoning, evidence); container.append(root);
    function updateButtons() {
      for (const [action, button] of Object.entries(buttons)) {
        button.disabled = busy || (action === "start" ? report?.status === "active"
          : ["sample", "stop"].includes(action) ? report?.status !== "active"
          : action === "export" ? !report : false);
      }
      symptom.disabled = busy || report?.status === "active";
    }
    function render() {
      if (!report) { updateButtons(); return; }
      symptom.value = report.symptom;
      status.textContent = `${demo ? "ILLUSTRATIVE COMPARISON MODEL / " : "NATIVE HEALTH HISTORY / "}${report.status} · ${report.samples.length}/60 samples · pinned PID ${report.identity.process.pid} / start ${report.identity.process.start_ticks} · boot ${report.identity.boot_id ?? "unknown"} · PID namespace ${report.identity.process.pid_namespace ?? "unknown"} · network namespace ${report.identity.process.network_namespace ?? "unknown"} · mount namespace ${report.identity.mount_namespace ?? "unknown"}${report.stop_reason ? ` · ${report.stop_reason}` : ""}`;
      for (const key of ["before", "after"]) {
        selects[key].replaceChildren();
        for (const sample of report.samples) {
          const option = el("option", "", `#${sample.index + 1} +${(sample.elapsed_ms / 1000).toFixed(1)}s`); option.value = sample.index; selects[key].append(option);
        }
      }
      selects.after.value = report.samples.at(-1).index;
      const chosen = selects.metric.value; selects.metric.replaceChildren();
      const metrics = new Map(report.samples.flatMap((sample) => sample.metrics).map((metric) => [metric.id, metric]));
      for (const metric of metrics.values()) {
        const option = el("option", "", `${metric.kind}: ${metric.key} · ${metric.scope}`); option.value = metric.id; selects.metric.append(option);
      }
      if (metrics.has(chosen)) selects.metric.value = chosen;
      const latest = report.samples.at(-1);
      renderEvidence(evidenceBody, { captured_unix_ms: latest.captured_unix_ms, coverage: latest.coverage,
        findings: latest.findings, errors: latest.errors, limitations: latest.limitations, metrics_truncated: latest.metrics_truncated,
        metrics: latest.metrics, limits: report.limits });
      reasoning.replaceChildren();
      for (const hypothesis of report.hypotheses) {
        const section = el("article", "investigation-hypothesis");
        section.append(el("h3", "", `Hypothesis: ${hypothesis.title}`),
          el("p", "", hypothesis.interpretation),
          el("p", "subtle", `Evidence: ${hypothesis.evidence_ids.length} scoped numeric measurement(s) in the latest sample. Missing evidence is not a negative finding; inspect coverage below.`),
          el("p", "", `Next verification: ${hypothesis.next_verification}`));
        reasoning.append(section);
      }
      drawComparison(); updateButtons();
    }
    function drawComparison() {
      chart.replaceChildren(); comparison.replaceChildren();
      if (!report) return;
      const before = report.samples[Number(selects.before.value)], after = report.samples[Number(selects.after.value)];
      if (!before || !after || before.index >= after.index) {
        comparison.append(el("p", "subtle", "Retain a second sample and choose Before earlier than After. A single snapshot cannot prove growth or a cause."));
      } else {
        const keys = new Map([...before.metrics, ...after.metrics].map((metric) => [metric.id, metric]));
        const table = el("table"), head = el("tr");
        for (const label of ["METRIC / EXACT SCOPE", "BEFORE", "AFTER", "DELTA / COVERAGE"]) head.append(el("th", "", label)); table.append(head);
        for (const [id, metric] of keys) {
          const a = before.metrics.find((m) => m.id === id), b = after.metrics.find((m) => m.id === id);
          const result = compare(a, b), row = el("tr");
          for (const value of [`${metric.kind}: ${metric.key} · ${metric.scope}`, a?.value ?? "Unavailable", b?.value ?? "Unavailable", result.delta ?? result.status.replaceAll("_", " ")]) row.append(el("td", "mono", value));
          table.append(row);
        }
        comparison.append(table, el("p", "subtle", "RSS/cgroup memory and filesystem *_bytes are bytes; faults and FDs are counts. CPU % is one logical CPU; PSI avg10 is %. Counter deltas require matching source/scope and complete endpoints. No cross-snapshot rate, statistical significance or cause is inferred. Rates/interval deltas shown are separate Health measurement windows."));
      }
      const points = report.samples.map((sample) => {
        const metric = sample.metrics.find((m) => m.id === selects.metric.value);
        const value = Number(metric?.value);
        return metric?.complete && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? { x: sample.elapsed_ms, y: value } : null;
      });
      const available = points.filter(Boolean);
      if (!available.length) { chart.append(el("p", "subtle", "No complete, graphable values. Partial/missing measurements are gaps, never zero.")); return; }
      const min = Math.min(...available.map((p) => p.y)), max = Math.max(...available.map((p) => p.y));
      const last = Math.max(1, report.samples.at(-1).elapsed_ms);
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 640 140"); svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", `Investigation metric trend: ${available.length} complete points, minimum ${min}, maximum ${max}; gaps are unavailable.`);
      let previous = null;
      for (const point of points) {
        if (!point) { previous = null; continue; }
        const x = 20 + point.x / last * 600, y = 120 - (point.y - min) / Math.max(1, max - min) * 100;
        if (previous) {
          const line = document.createElementNS(svg.namespaceURI, "line");
          for (const [key, value] of Object.entries({ x1: previous.x, y1: previous.y, x2: x, y2: y })) line.setAttribute(key, value);
          svg.append(line);
        }
        const circle = document.createElementNS(svg.namespaceURI, "circle"); circle.setAttribute("cx", x); circle.setAttribute("cy", y); circle.setAttribute("r", 4);
        svg.append(circle); previous = { x, y };
      }
      chart.append(svg, el("p", "subtle", `Elapsed seconds on X; selected raw metric on Y (${min}–${max}). Complete points only; not a causal model.`));
    }
    function model(action) {
      if (action === "start") {
        const identity = getIdentity(); pinnedSnapshot = structuredClone(getSnapshot());
        if (!pinnedSnapshot?.selected || pinnedSnapshot.selected.process.pid !== identity.pid) throw new Error("Select an observed process first.");
        const sample = demoSample(pinnedSnapshot, 0), selected = cases[symptom.value];
        report = { schema_version: 1, identity: { process: { pid: identity.pid, start_ticks: identity.start_ticks, pid_namespace: "illustrative", network_namespace: "illustrative" }, boot_id: "illustrative", mount_namespace: "illustrative" },
          symptom: symptom.value, status: "active", stop_reason: null, started_unix_ms: sample.captured_unix_ms, samples: [sample],
          limits: { max_samples: 60, max_duration_ms: 600000, note: "Synthetic fixed-step model; no collection, terminal recording or native APIs." },
          hypotheses: [{ title: selected[1], evidence_ids: sample.metrics.filter((m) => selected[2].includes(m.kind)).map((m) => m.id), interpretation: selected[3], next_verification: selected[4] }] };
      } else if (action === "sample") {
        if (report?.status !== "active") throw new Error("Start history first.");
        report.samples.push(demoSample(pinnedSnapshot, report.samples.length));
        if (report.samples.length === 60) { report.status = "stopped"; report.stop_reason = "Sample limit reached."; }
      } else if (action === "stop" && report) { report.status = "stopped"; report.stop_reason = "Stopped explicitly."; }
      else if (action === "load" && !report) throw new Error("No retained illustrative history in this page.");
      return report;
    }
    async function run(action) {
      if (busy) return; busy = true; error.hidden = true; updateButtons();
      try {
        if (action === "export") {
          const data = demo ? exportReport(report) : await api("investigation/export", {});
          const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
          const link = el("a"); link.href = url; link.download = "linuxscope-investigation-redacted.json"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        } else if (demo) model(action);
        else {
          const body = action === "start" ? { ...getIdentity(), symptom: symptom.value } : action === "load" ? undefined : {};
          report = await api(action === "load" ? "investigation" : `investigation/${action}`, body);
          if (!report) status.textContent = "No retained server investigation. Start explicitly to collect.";
        }
        render();
      } catch (failure) {
        error.textContent = failure.message; error.hidden = false;
        if (!demo && action === "sample") {
          try { report = await api("investigation"); render(); }
          catch (refreshFailure) { error.textContent += ` · Retained state unavailable: ${refreshFailure.message}`; }
        }
      } finally { busy = false; updateButtons(); }
    }
    updateButtons();
    return { getReport: () => report };
  }
  return { mount, compare, exportReport };
})();
