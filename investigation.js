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
  const lessonIds = { fd_leak: "fd-ofd-inode", memory_growth: "rss-pss-cache", cpu_quota: "affinity-quota",
    slow_process: "latency-contention", disk_full: "space-inodes-quotas", failed_connection: "tcp-lifecycle" };
  const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
  function validateImport(source) {
    const fail = (message) => { throw new Error(`Invalid investigation import: ${message}`); };
    if (typeof source !== "string" || new TextEncoder().encode(source).length > MAX_IMPORT_BYTES) fail("file exceeds 8 MiB.");
    let data;
    try { data = JSON.parse(source); } catch { fail("expected JSON."); }
    const object = (value, allowed, required = allowed) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) fail("expected object.");
      for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`unknown field ${key.slice(0, 80)}.`);
      for (const key of required) if (!Object.hasOwn(value, key)) fail(`missing ${key}.`);
    };
    const string = (value, max = 4096) => { if (typeof value !== "string" || value.length > max) fail("invalid bounded text."); };
    const bool = (value) => { if (typeof value !== "boolean") fail("expected boolean."); };
    const integer = (value, min, max) => { if (!Number.isSafeInteger(value) || value < min || value > max) fail("integer outside bounds."); };
    const decimal = (value, max = (1n << 128n) - 1n) => {
      if (typeof value !== "string" || value.length > 39 || !/^(0|[1-9]\d*)$/.test(value) || BigInt(value) > max) fail("invalid exact decimal identity/timestamp.");
    };
    const array = (value, max, min = 0) => { if (!Array.isArray(value) || value.length < min || value.length > max) fail("array outside bounds."); };
    const namespace = (value, kind) => {
      if (value !== null && (typeof value !== "string" || !new RegExp(`^(?:illustrative|${kind}:\\[\\d{1,20}\\])$`).test(value))) fail("invalid namespace identity.");
    };
    object(data, ["schema_version", "type", "redaction", "identity", "symptom", "status", "started_unix_ms", "limits", "stopped", "samples", "hypotheses", "illustrative", "offline_import", "periodic", "annotations", "annotations_included"],
      ["schema_version", "type", "redaction", "identity", "symptom", "status", "started_unix_ms", "limits", "stopped", "samples", "hypotheses"]);
    if (data.schema_version !== 1 || data.type !== "linuxscope-investigation") fail("unsupported schema/version.");
    if (!Object.hasOwn(cases, data.symptom) || !["active", "stopped"].includes(data.status)) fail("unknown symptom/status.");
    if (Object.hasOwn(data, "illustrative")) bool(data.illustrative);
    if (Object.hasOwn(data, "offline_import")) bool(data.offline_import);
    bool(data.stopped); decimal(data.started_unix_ms);
    if (data.stopped !== (data.status === "stopped")) fail("status/stopped mismatch.");
    object(data.redaction, ["default", "excluded", "note"]);
    if (data.redaction.default !== true) fail("only default-redacted artifacts are supported.");
    array(data.redaction.excluded, 32); data.redaction.excluded.forEach((item) => string(item, 128)); string(data.redaction.note);
    object(data.identity, ["process", "boot_id", "mount_namespace"]);
    object(data.identity.process, ["pid", "start_ticks", "pid_namespace", "network_namespace"]);
    integer(data.identity.process.pid, 1, 2147483647); decimal(data.identity.process.start_ticks, (1n << 64n) - 1n);
    namespace(data.identity.process.pid_namespace, "pid"); namespace(data.identity.process.network_namespace, "net"); namespace(data.identity.mount_namespace, "mnt");
    if (data.identity.boot_id !== null && (typeof data.identity.boot_id !== "string" || !/^(?:illustrative|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(data.identity.boot_id))) fail("invalid boot identity.");
    object(data.limits, ["max_samples", "max_duration_ms", "min_sample_spacing_ms", "max_metrics_per_sample", "collection", "comparison", "note"], []);
    for (const [key, value] of Object.entries(data.limits)) {
      if (["collection", "comparison", "note"].includes(key)) string(value);
      else integer(value, 1, key === "max_samples" ? 60 : key === "max_metrics_per_sample" ? 256 : 600000);
    }
    if (data.periodic != null) {
      object(data.periodic, ["interval_ms", "duration_ms", "max_samples"]);
      integer(data.periodic.interval_ms, 1000, 60000); integer(data.periodic.duration_ms, data.periodic.interval_ms, 600000); integer(data.periodic.max_samples, 2, 60);
    }
    const keys = {
      "process-fds": ["count", "soft_limit", "socket_candidate_fds", "unlinked_regular_fds"],
      "process-context": ["VmRSS", "RssAnon", "RssFile", "RssShmem", "VmSwap", "VmSize"],
      "process-sample": ["minor_faults", "major_faults", "cpu_ticks", "cpu_percent_one_logical_cpu", "minor_faults_per_second", "major_faults_per_second"],
      "cpu-cgroup": ["quota_us", "period_us", "cpu.stat.nr_periods", "cpu.stat.nr_throttled", "cpu.stat.throttled_usec", "cpu.stat.usage_usec", "cpu.stat.nr_throttled_delta", "cpu.stat.throttled_usec_delta"],
      "memory-cgroup": ["memory.current", "memory.max", "memory.high", "memory.events.oom", "memory.events.oom_kill"],
      pressure: ["some_avg10", "full_avg10", "some_total_us", "full_total_us", "some_total_us_delta", "full_total_us_delta"],
      filesystem: ["total_bytes", "free_bytes", "available_bytes", "total_inodes", "free_inodes"],
      tcp: ["time_wait", "close_wait", "established", "listen", "other"],
    };
    const signatures = new Map();
    array(data.samples, 60, 1);
    let previousElapsed = -1;
    data.samples.forEach((sample, index) => {
      object(sample, ["index", "captured_unix_ms", "elapsed_ms", "metrics_truncated", "metrics", "coverage", "errors"],
        ["index", "captured_unix_ms", "elapsed_ms", "metrics_truncated", "metrics", "coverage"]);
      if (sample.index !== index) fail("sample indexes must be contiguous.");
      integer(sample.elapsed_ms, 0, 600000);
      if (sample.elapsed_ms <= previousElapsed) fail("elapsed times must increase.");
      previousElapsed = sample.elapsed_ms; decimal(sample.captured_unix_ms); bool(sample.metrics_truncated);
      array(sample.metrics, 256); const seen = new Set();
      for (const metric of sample.metrics) {
        object(metric, ["id", "kind", "key", "observed_unix_ms", "interval_ms", "value", "counter", "complete"]);
        if (typeof metric.id !== "string" || !/^metric-[1-9]\d{0,4}$/.test(metric.id) || seen.has(metric.id)) fail("invalid/duplicate metric alias.");
        seen.add(metric.id);
        if (!Object.hasOwn(keys, metric.kind) || !keys[metric.kind].includes(metric.key)) fail("unknown metric kind/key.");
        bool(metric.counter); bool(metric.complete); decimal(metric.observed_unix_ms);
        const expectedCounter = ["minor_faults", "major_faults", "cpu_ticks", "some_total_us", "full_total_us", "memory.events.oom", "memory.events.oom_kill"].includes(metric.key)
          || metric.key.startsWith("cpu.stat.") && !metric.key.endsWith("_delta");
        if (metric.counter !== expectedCounter) fail("metric counter/gauge semantics changed.");
        if (metric.interval_ms !== null && (typeof metric.interval_ms !== "number" || !Number.isFinite(metric.interval_ms) || metric.interval_ms <= 0 || metric.interval_ms > 600000)) fail("invalid measured interval.");
        string(metric.value, 64);
        if (!/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(metric.value) || !Number.isFinite(Number(metric.value))) fail("invalid numeric metric.");
        if (metric.counter) decimal(metric.value, (1n << 64n) - 1n);
        const signature = `${metric.kind}/${metric.key}/${metric.counter}`;
        if (signatures.has(metric.id) && signatures.get(metric.id) !== signature) fail("metric alias changed meaning.");
        signatures.set(metric.id, signature);
      }
      array(sample.coverage, 1024);
      for (const coverage of sample.coverage) {
        object(coverage, ["concept_id", "status"]);
        string(coverage.concept_id, 64);
        if (!["observed", "partial", "unknown", "not_selected", "denied", "unsupported"].includes(coverage.status)) fail("unknown coverage status.");
      }
      if (sample.errors !== undefined) {
        array(sample.errors, 32);
        for (const error of sample.errors) {
          object(error, ["errno", "source_class", "observed_unix_ms", "trace_session_id"]);
          if (!["ENOSPC", "EDQUOT", "EMFILE", "ENFILE", "EACCES", "EPERM", "EROFS", "ECONNREFUSED", "ETIMEDOUT", "ENETUNREACH", "EHOSTUNREACH", "EADDRNOTAVAIL"].includes(error.errno)
            || !["historical_matching_trace", "collector_read_not_application"].includes(error.source_class)) fail("unknown errno evidence.");
          if (error.observed_unix_ms !== "unknown") decimal(error.observed_unix_ms);
          if (error.trace_session_id !== null) decimal(error.trace_session_id, (1n << 64n) - 1n);
        }
      }
    });
    if (data.periodic && (data.samples.length > data.periodic.max_samples || previousElapsed > data.periodic.duration_ms)) fail("samples exceed configured periodic bounds.");
    array(data.hypotheses, 8);
    for (const hypothesis of data.hypotheses) {
      object(hypothesis, ["title", "interpretation", "next_verification", "evidence_ids"]);
      string(hypothesis.title, 256); string(hypothesis.interpretation); string(hypothesis.next_verification); array(hypothesis.evidence_ids, 256);
      for (const id of hypothesis.evidence_ids) if (!signatures.has(id)) fail("hypothesis references missing evidence.");
    }
    const notes = data.annotations ?? [];
    if (data.annotations !== undefined) {
      if (data.annotations_included !== true) fail("annotations require explicit inclusion marker.");
      array(notes, 50);
      for (const note of notes) {
        object(note, ["kind", "sample_index", "evidence_id", "text", "created_unix_ms"]);
        if (!["note", "conclusion"].includes(note.kind)) fail("unknown annotation kind.");
        integer(note.sample_index, 0, data.samples.length - 1); string(note.text, 2000); decimal(note.created_unix_ms);
        if (!data.samples[note.sample_index].metrics.some((metric) => metric.id === note.evidence_id)) fail("annotation references missing sample evidence.");
      }
    } else if (Object.hasOwn(data, "annotations_included")) bool(data.annotations_included);
    return {
      ...data, offline_import: true, status: "stopped", stop_reason: "OFFLINE IMPORT / unverified file provenance. Matching redacted aliases are artifact-local, not proof of native scope or cause.",
      samples: data.samples.map((sample) => ({ ...sample, errors: sample.errors ?? [], findings: [],
        limitations: ["Browser-only imported evidence; no current process verified. No collectors, commands or terminal content imported."],
        metrics: sample.metrics.map((metric) => ({ ...metric, scope: `REDACTED artifact-local scope ${metric.id}`, source: "OFFLINE / original source redacted" })),
      })),
      annotations: notes,
    };
  }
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
      schema_version: 1, type: "linuxscope-investigation", illustrative: Boolean(report.illustrative),
      offline_import: Boolean(report.offline_import),
      redaction: { default: true, excluded: ["terminal content", "tokens", "commands", "environment", "paths", "hostnames", "addresses", "raw traces", "raw findings and coverage details"],
        note: "Numeric allowlist and generated hypotheses only. PID/start, boot and namespace IDs retained; review these identifiers before sharing." },
      identity: report.identity, symptom: report.symptom, status: report.status, started_unix_ms: report.started_unix_ms,
      limits: report.offline_import ? { max_samples: report.periodic?.max_samples ?? 60, max_duration_ms: report.periodic?.duration_ms ?? 600000,
        note: "Offline unverified file. Original prose and coverage identifiers omitted from default redacted re-export." } : report.limits,
      stopped: Boolean(report.stop_reason),
      periodic: report.periodic ?? null,
      samples: report.samples.map((sample) => ({
        index: sample.index, captured_unix_ms: sample.captured_unix_ms, elapsed_ms: sample.elapsed_ms,
        metrics_truncated: sample.metrics_truncated,
        errors: sample.errors ?? [],
        metrics: sample.metrics.map(({ id, kind, key, observed_unix_ms, interval_ms, value, counter, complete }) =>
          ({ id: aliases.get(id), kind, key, observed_unix_ms, interval_ms, value, counter, complete })),
        coverage: report.offline_import ? [] : sample.coverage.map(({ concept_id, status }) => ({ concept_id, status })),
      })),
      hypotheses: (report.offline_import ? [{ title: cases[report.symptom][0], interpretation: "Offline hypotheses are unverified prose, omitted here. No cause established.",
        next_verification: cases[report.symptom][4], evidence_ids: report.hypotheses.flatMap((hypothesis) => hypothesis.evidence_ids).slice(0, 256) }] : report.hypotheses).map(({ title, interpretation, next_verification, evidence_ids }) =>
        ({ title, interpretation, next_verification, evidence_ids: evidence_ids.map((id) => aliases.get(id)).filter(Boolean) })),
    };
  }
  function demoSample(snapshot, index, elapsed_ms = index * 5000) {
    const process = snapshot.selected.process;
    const scope = `ILLUSTRATIVE PID ${process.pid} / start ${process.start_ticks}`;
    const captured = String(1797970560000 + elapsed_ms);
    const metric = (kind, key, value, counter = false, context = scope, interval_ms = null) => ({
      id: `${kind}\n${context}\n${key}`, kind, key, value: String(value), counter, complete: true,
      scope: context, source: "ILLUSTRATIVE MODEL / not procfs", observed_unix_ms: captured, interval_ms,
    });
    return { index, captured_unix_ms: captured, elapsed_ms, metrics_truncated: false,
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
  function mount(container, { api, demo, getIdentity, getSnapshot, el, renderEvidence, openLesson, prepare }) {
    let report = null, pinnedSnapshot = null, busy = false, offline = false, notes = [], retained = null;
    let modelTimer = null, pollTimer = null, modelStarted = 0, nextModel = 0, pollStarted = 0, pollPaused = false, disposed = false;
    const root = el("section", "data-panel investigation-panel");
    root.id = "investigation-panel";
    root.append(el("h2", "", "Investigation history & comparison"),
      el("p", "subtle", "Manual by default. Explicit periodic opt-in runs bounded, non-overlapping Health samples on the server; page refresh never adds history samples. Offline imports and notes stay browser-only. Terminal activity is never recorded."));
    const controls = el("div", "investigation-controls");
    const symptom = el("select"); symptom.id = "investigation-symptom"; symptom.setAttribute("aria-label", "Investigation symptom");
    for (const [id, [label]] of Object.entries(cases)) { const option = el("option", "", label); option.value = id; symptom.append(option); }
    controls.append(symptom);
    const periodic = el("input"); periodic.type = "checkbox"; periodic.id = "investigation-periodic";
    const periodicLabel = el("label", "", "Opt in to periodic sampling"); periodicLabel.prepend(periodic); controls.append(periodicLabel);
    const timing = {};
    for (const [key, label, value, min, max] of [["interval", "Interval seconds", 5, 1, 60], ["duration", "Duration seconds", 60, 1, 600], ["count", "Maximum samples", 12, 2, 60]]) {
      const input = el("input"); input.type = "number"; input.id = `investigation-${key}`; input.value = value; input.min = min; input.max = max; input.step = 1; input.setAttribute("aria-label", label);
      const wrapper = el("label", "", label); wrapper.append(input); controls.append(wrapper); timing[key] = input;
    }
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
    const files = el("div", "investigation-controls");
    const file = el("input"); file.type = "file"; file.accept = ".json,application/json"; file.id = "investigation-import"; file.setAttribute("aria-label", "Import offline investigation JSON");
    const fileLabel = el("label", "", "Offline JSON / up to 8 MiB"); fileLabel.append(file); files.append(fileLabel);
    const restore = el("button", "button secondary", "Return to retained history"); restore.id = "investigation-return"; restore.hidden = true; files.append(restore);
    const annotation = el("div", "investigation-annotations");
    annotation.append(el("h3", "", "Manual notes & conclusions / browser-only"),
      el("p", "subtle", "Choose sample evidence, write your own conclusion, and verify it separately. Text may contain secrets and is NOT redacted. Default export excludes all notes; explicit inclusion is your sharing decision. Imports never become commands."));
    const noteInput = el("textarea"); noteInput.id = "investigation-note"; noteInput.maxLength = 2000; noteInput.setAttribute("aria-label", "Manual annotation text");
    const noteEvidence = el("select"); noteEvidence.id = "investigation-note-evidence"; noteEvidence.setAttribute("aria-label", "Annotation evidence reference");
    const notesList = el("div"); notesList.id = "investigation-notes";
    const include = el("input"); include.type = "checkbox"; include.id = "investigation-include-notes";
    const includeLabel = el("label", "", "Explicitly include unredacted manual notes in next export"); includeLabel.prepend(include);
    annotation.append(noteEvidence, noteInput);
    for (const kind of ["note", "conclusion"]) {
      const button = el("button", "button secondary", `Save manual ${kind}`); button.id = `investigation-save-${kind}`;
      button.addEventListener("click", () => {
        try {
          if (!report || notes.length >= 50) throw new Error("A record and fewer than 50 local notes are required.");
          const sample = report.samples[Number(selects.after.value)];
          if (!sample?.metrics.some((metric) => metric.id === noteEvidence.value) || !noteInput.value.trim() || noteInput.value.length > 2000) throw new Error("Choose observed sample evidence and enter a bounded note.");
          notes.push({ kind, sample_index: sample.index, evidence_id: noteEvidence.value, text: noteInput.value.trim(), created_unix_ms: String(Date.now()) });
          noteInput.value = ""; drawNotes();
        } catch (failure) { error.textContent = failure.message; error.hidden = false; }
      });
      annotation.append(button);
    }
    annotation.append(includeLabel, notesList);
    root.append(controls, files, status, error, chooser, chart, comparison, reasoning, annotation, evidence); container.append(root);
    function clearTimers() { clearTimeout(modelTimer); clearTimeout(pollTimer); modelTimer = pollTimer = null; }
    function samplingOptions() {
      if (!periodic.checked) return null;
      const interval_ms = Number(timing.interval.value) * 1000, duration_ms = Number(timing.duration.value) * 1000, max_samples = Number(timing.count.value);
      if (![interval_ms, duration_ms, max_samples].every(Number.isInteger) || interval_ms < 1000 || interval_ms > 60000 || duration_ms < interval_ms || duration_ms > 600000 || max_samples < 2 || max_samples > 60) throw new Error("Periodic bounds: interval 1–60s, duration interval–600s, 2–60 samples.");
      return { interval_ms, duration_ms, max_samples };
    }
    file.addEventListener("change", async () => {
      const selected = file.files?.[0]; if (!selected || busy) return;
      busy = true; updateButtons(); error.hidden = true;
      try {
        if (selected.size > MAX_IMPORT_BYTES) throw new Error("Import exceeds 8 MiB; file was not read.");
        const imported = validateImport(await selected.text());
        if (!offline) retained = { report, notes };
        clearTimers(); offline = true; report = imported; notes = imported.annotations; include.checked = false;
        render(); restore.hidden = false;
      } catch (failure) { error.textContent = failure.message; error.hidden = false; }
      finally { busy = false; file.value = ""; updateButtons(); }
    });
    restore.addEventListener("click", () => {
      if (busy) return;
      clearTimers(); offline = false; report = retained?.report ?? null; notes = retained?.notes ?? []; retained = null;
      restore.hidden = true; include.checked = false; render(); schedule();
      if (!report) { status.textContent = "No retained browser history. Load server history explicitly or Start."; reasoning.replaceChildren(); comparison.replaceChildren(); chart.replaceChildren(); evidenceBody.replaceChildren(); notesList.replaceChildren(); }
    });
    function updateButtons() {
      for (const [action, button] of Object.entries(buttons)) {
        button.disabled = busy || (offline && action !== "export") || (action === "start" ? report?.status === "active"
          : action === "sample" ? report?.status !== "active" || Boolean(report?.periodic)
          : action === "stop" ? report?.status !== "active"
          : action === "export" ? !report : false);
      }
      symptom.disabled = busy || report?.status === "active";
      periodic.disabled = busy || offline || report?.status === "active";
      for (const input of Object.values(timing)) input.disabled = periodic.disabled || !periodic.checked;
      file.disabled = busy; restore.disabled = busy;
    }
    periodic.addEventListener("change", updateButtons);
    function render() {
      if (!report) { updateButtons(); return; }
      symptom.value = report.symptom;
      status.textContent = `${offline ? "OFFLINE / UNVERIFIED FILE / " : demo ? "ILLUSTRATIVE COMPARISON MODEL / " : "NATIVE HEALTH HISTORY / "}${report.status} · ${report.samples.length}/${report.periodic?.max_samples ?? 60} samples · ${report.periodic ? `periodic ${report.periodic.interval_ms}ms / ${report.periodic.duration_ms}ms` : "manual"} · pinned PID ${report.identity.process.pid} / start ${report.identity.process.start_ticks} · boot ${report.identity.boot_id ?? "unknown"} · PID namespace ${report.identity.process.pid_namespace ?? "unknown"} · network namespace ${report.identity.process.network_namespace ?? "unknown"} · mount namespace ${report.identity.mount_namespace ?? "unknown"}${report.stop_reason ? ` · ${report.stop_reason}` : ""}${offline ? " · No native history changed. A previously opted-in native sampler may still run until its bounds; return to control it." : ""}`;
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
        const lesson = el("button", "text-button", `Understand: ${lessonIds[report.symptom]}`);
        lesson.addEventListener("click", () => openLesson?.(lessonIds[report.symptom])); section.append(lesson);
        const command = el("button", "text-button", "Prepare verification in terminal"); command.disabled = offline || !prepare;
        command.addEventListener("click", () => {
          try {
            if (offline) throw new Error("Offline imports cannot prepare commands.");
            const identity = getIdentity();
            if (identity.pid !== report.identity.process.pid || identity.start_ticks !== report.identity.process.start_ticks) throw new Error("Explicitly reselect the same currently observed process lifetime before preparing a command.");
            const commands = { fd_leak: `cat /proc/${identity.pid}/limits`, memory_growth: `cat /proc/${identity.pid}/status`,
              cpu_quota: `cat /proc/${identity.pid}/cgroup`, slow_process: `cat /proc/${identity.pid}/status`, disk_full: "df -h", failed_connection: "ss -tn" };
            prepare(commands[report.symptom], `Curated verification only for PID ${identity.pid}/start ${identity.start_ticks}. Shell remains in its own namespace; inspect scope. Preparation never executes or records anything.`);
          } catch (failure) { error.textContent = failure.message; error.hidden = false; }
        }); section.append(command);
        reasoning.append(section);
      }
      drawComparison(); drawNotes(); updateButtons();
    }
    function drawNotes() {
      notesList.replaceChildren();
      for (const note of notes) notesList.append(el("p", "observation", `MANUAL ${note.kind} / unverified · sample #${note.sample_index + 1} / ${note.evidence_id}: ${note.text}`));
    }
    function drawComparison() {
      chart.replaceChildren(); comparison.replaceChildren();
      if (!report) return;
      const before = report.samples[Number(selects.before.value)], after = report.samples[Number(selects.after.value)];
      noteEvidence.replaceChildren();
      for (const metric of after?.metrics ?? []) {
        const option = el("option", "", `#${after.index + 1} ${metric.kind}/${metric.key}: ${metric.value}`); option.value = metric.id; noteEvidence.append(option);
      }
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
        const sample = demoSample(pinnedSnapshot, 0), selected = cases[symptom.value], options = samplingOptions();
        modelStarted = performance.now(); nextModel = modelStarted + (options?.interval_ms ?? 0);
        report = { schema_version: 1, illustrative: true, periodic: options, identity: { process: { pid: identity.pid, start_ticks: identity.start_ticks, pid_namespace: "illustrative", network_namespace: "illustrative" }, boot_id: "illustrative", mount_namespace: "illustrative" },
          symptom: symptom.value, status: "active", stop_reason: null, started_unix_ms: sample.captured_unix_ms, samples: [sample],
          limits: { max_samples: options?.max_samples ?? 60, max_duration_ms: options?.duration_ms ?? 600000, note: "Synthetic model; explicit periodic opt-in schedules bounded illustrative points. No collection, terminal recording or native APIs." },
          hypotheses: [{ title: selected[1], evidence_ids: sample.metrics.filter((m) => selected[2].includes(m.kind)).map((m) => m.id), interpretation: selected[3], next_verification: selected[4] }] };
      } else if (action === "sample") {
        if (report?.status !== "active") throw new Error("Start history first.");
        const elapsed = report.periodic ? Math.round(performance.now() - modelStarted) : report.samples.length * 5000;
        if (elapsed >= (report.periodic?.duration_ms ?? 600000)) { report.status = "stopped"; report.stop_reason = "Duration limit reached."; return report; }
        report.samples.push(demoSample(pinnedSnapshot, report.samples.length, elapsed));
        if (report.samples.length === (report.periodic?.max_samples ?? 60)) { report.status = "stopped"; report.stop_reason = "Sample limit reached."; }
      } else if (action === "stop" && report) { report.status = "stopped"; report.stop_reason = "Stopped explicitly."; }
      else if (action === "load" && !report) throw new Error("No retained illustrative history in this page.");
      return report;
    }
    function schedule() {
      clearTimers();
      if (disposed || offline || pollPaused || !report?.periodic || report.status !== "active") return;
      if (demo) {
        const remaining = modelStarted + report.periodic.duration_ms - performance.now();
        modelTimer = setTimeout(() => {
          try {
            if (performance.now() >= modelStarted + report.periodic.duration_ms) {
              model("sample"); render();
            } else if (busy) {
              do { nextModel += report.periodic.interval_ms; } while (nextModel <= performance.now());
            } else {
              model("sample"); render();
              do { nextModel += report.periodic.interval_ms; } while (nextModel <= performance.now());
            }
            schedule();
          } catch (failure) {
            report.status = "stopped"; report.stop_reason = "Illustrative schedule cancelled: selected process unavailable.";
            error.textContent = failure.message; error.hidden = false; render(); clearTimers();
          }
        }, Math.max(0, Math.min(nextModel - performance.now(), remaining)));
      } else {
        if (!pollStarted) pollStarted = performance.now();
        pollTimer = setTimeout(async () => {
          if (!busy && !offline) {
            busy = true; updateButtons();
            try {
              const current = await api("investigation");
              if (current && current.started_unix_ms !== report.started_unix_ms) {
                notes = []; error.textContent = "Retained server record changed; prior local notes were cleared rather than attached to different evidence."; error.hidden = false;
              }
              report = current;
              if (report) render(); else status.textContent = "Server retained history ended or restarted; no new collection started.";
              if (report?.periodic && report.status === "active" && performance.now() - pollStarted >= report.periodic.duration_ms) {
                pollPaused = true; status.textContent += " · Status polling bound reached. Load or Stop explicitly; the server sampler retains its own bounds.";
              }
            } catch (failure) {
              pollPaused = true;
              error.textContent = `History status unavailable: ${failure.message}. Automatic polling stopped; Load explicitly. Server sampling remains bounded independently.`; error.hidden = false;
            }
            finally { busy = false; updateButtons(); }
          }
          schedule();
        }, 1000);
      }
    }
    async function run(action) {
      if (busy) return; busy = true; error.hidden = true; updateButtons();
      try {
        if (offline && action !== "export") throw new Error("Offline imports cannot control native history.");
        if (action === "export") {
          const data = offline || demo ? exportReport(report) : await api("investigation/export", {});
          const actual = data.identity, expected = report.identity;
          if (data.started_unix_ms !== report.started_unix_ms || actual.boot_id !== expected.boot_id || actual.mount_namespace !== expected.mount_namespace
              || ["pid", "start_ticks", "pid_namespace", "network_namespace"].some((key) => actual.process[key] !== expected.process[key])) throw new Error("Retained server identity changed; export cancelled.");
          if (offline) data.offline_import = true;
          if (include.checked) {
            const aliases = new Map();
            for (const sample of report.samples) for (const metric of sample.metrics) {
              if (!aliases.has(metric.id)) aliases.set(metric.id, `metric-${aliases.size + 1}`);
            }
            data.annotations_included = true;
            data.annotations = notes.map((note) => ({ ...note, evidence_id: aliases.get(note.evidence_id) }));
            data.redaction.note += " Explicitly included manual annotations are UNREDACTED; review text for secrets before sharing.";
          }
          include.checked = false;
          const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
          const link = el("a"); link.href = url; link.download = data.annotations_included ? "linuxscope-investigation-with-notes.json" : "linuxscope-investigation-redacted.json"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        } else if (demo) model(action);
        else {
          const identity = action === "start" ? getIdentity() : null;
          const body = action === "start" ? { pid: identity.pid, start_ticks: identity.start_ticks, symptom: symptom.value, periodic: samplingOptions() } : action === "load" ? undefined : {};
          report = await api(action === "load" ? "investigation" : `investigation/${action}`, body);
          if (!report) status.textContent = "No retained server investigation. Start explicitly to collect.";
        }
        if (action !== "export") { pollPaused = false; pollStarted = performance.now(); }
        if (action === "start") { notes = []; include.checked = false; }
        render();
      } catch (failure) {
        error.textContent = failure.message; error.hidden = false;
        if (!demo && action === "sample") {
          try { report = await api("investigation"); render(); }
          catch (refreshFailure) { error.textContent += ` · Retained state unavailable: ${refreshFailure.message}`; }
        }
      } finally { busy = false; updateButtons(); schedule(); }
    }
    updateButtons();
    return { getReport: () => report, dispose() { disposed = true; clearTimers(); } };
  }
  return { mount, compare, exportReport, validateImport, MAX_IMPORT_BYTES };
})();
