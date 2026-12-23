"use strict";

let healthReport = null;
let conceptOpener = null;
const conceptMetrics = new Map();
const conceptViews = {
  inodes: "disk", "space-quotas": "disk", "deleted-open": "descriptors",
  "fd-ofd": "descriptors", memory: "memory", cpu: "threads", io: "disk",
  tcp: "sockets", "process-states": "processes", permissions: "trace",
};

function conceptButton(id, label, context = null, guided = false) {
  const button = el("button", "concept-link", label);
  button.type = "button";
  button.dataset.concept = id;
  button.setAttribute("aria-haspopup", "dialog");
  button.addEventListener("click", () => openConcept(id, context ?? currentConceptEvidence(id), guided, button));
  return button;
}

function currentConceptEvidence(id) {
  if (state.view === "health" && healthReport) return {
    source: demo ? "Fixed illustrative health fixture" : "Last bounded health observations",
    captured_unix_ms: healthReport.captured_unix_ms, target: healthReport.target,
    coverage: healthReport.coverage.filter((entry) => entry.concept_id === id),
    observations: healthReport.observations,
  };
  const metric = conceptMetrics.get(state.view);
  if (metric?.version === state.version) return metric.evidence;
  const snapshot = state.snapshot;
  if (!snapshot) return { source: "No current metric evidence collected. Explanation only." };
  return {
    source: demo ? "Fixed illustrative overview fixture" : "Last overview snapshot; not a new health measurement",
    captured_unix_ms: snapshot.captured_unix_ms, selected_lifetime_valid: !state.selectionInvalid,
    system: { load_average: snapshot.system.load_average, memory_total_bytes: snapshot.system.memory_total_bytes,
      memory_available_bytes: snapshot.system.memory_available_bytes },
    process: state.selectionInvalid ? null : snapshot.selected?.process,
    fd_soft_limit: state.selectionInvalid ? null : snapshot.selected?.fd_soft_limit,
    note: "Snapshot values are not sampled utilization, quota evidence or proof of a fault. Follow related evidence for the full source scope.",
  };
}

function recordConceptMetrics(view, report, evidence) {
  if (!report) { conceptMetrics.delete(view); return; }
  conceptMetrics.set(view, { version: state.version, evidence: {
    source: demo ? "Fixed illustrative panel fixture" : "Last collected resource panel; not a new measurement",
    ...evidence,
  } });
}

function conceptSection(parent, title, values) {
  if (!values?.length) return;
  parent.append(el("h3", "", title));
  const list = el("ul", "concept-list");
  for (const value of values) list.append(el("li", "", value));
  parent.append(list);
}

function healthEvidence(container, observations) {
  container.replaceChildren();
  if (!observations?.length) {
    container.append(el("p", "subtle", "No measurements available here. Missing is not zero."));
    return;
  }
  for (const observation of observations) {
    const section = el("section", "health-measurement");
    section.append(el("h4", "", observation.source),
      el("p", "cpu-summary", `${new Date(Number(observation.observed_unix_ms)).toISOString()} · ${observation.interval_ms == null ? "Point observation / no measured interval" : `${observation.interval_ms} ms window`} · ${observation.scope}`));
    const values = el("div");
    renderEvidence(values, observation.values);
    section.append(values);
    container.append(section);
  }
}

function openConcept(id, context, guided, opener) {
  const catalog = window.LinuxScopeHealthCatalog;
  const concept = catalog?.concepts.find((entry) => entry.id === id);
  const content = $("concept-content");
  content.replaceChildren();
  text("concept-title", concept?.title ?? "Concept unavailable");
  if (!concept) {
    content.append(el("p", "error-notice", "The concept catalog could not be loaded. No explanation has been substituted."));
  } else {
    content.append(el("p", "cpu-summary", `${demo ? "ILLUSTRATIVE DEMO / " : ""}STATIC EDUCATIONAL CATALOG · not a system observation`));
    if (context) {
      const evidence = el("div", "concept-context");
      evidence.append(el("h3", "", "Evidence at the time this explanation opened"),
        el("p", "subtle", "Frozen reading context, not continuously updated. Recheck Health for new observations."));
      renderEvidence(evidence.appendChild(el("div")), context);
      content.append(evidence);
    }
    content.append(el("p", "", concept.explanation));
    conceptSection(content, "What this does NOT prove", concept.pitfalls);
    conceptSection(content, "Safe verification", concept.safe_checks);
    const cases = catalog.cases.filter((entry) => entry.concept_id === id);
    for (const item of cases) {
      const details = el("details", "guided-case");
      details.open = guided;
      details.append(el("summary", "", `Guided investigation: ${item.symptom}`));
      const body = el("div");
      body.append(el("p", "cpu-summary", "STATIC GUIDED CASE · a symptom-to-evidence path, not a live incident or a failure-induction lab"),
        el("h3", "", "Concept"), el("p", "", item.interpretation));
      conceptSection(body, "Evidence to distinguish explanations", item.evidence);
      conceptSection(body, "Safe verification steps", item.safe_checks);
      conceptSection(body, "Do not infer / do not do", item.do_not);
      details.append(body);
      content.append(details);
    }
    const related = el("button", "button secondary", `Related evidence: ${views[conceptViews[id]][0]}`);
    related.addEventListener("click", () => {
      $("concept-dialog").close();
      setView(conceptViews[id]);
    });
    content.append(related);
    if (state.view !== "health") {
      const health = el("button", "button secondary", "Inspect bounded Health evidence");
      health.addEventListener("click", () => { $("concept-dialog").close(); setView("health"); });
      content.append(health);
    }
    if (id === "permissions") content.append(el("p", "subtle", "Trace navigation only opens the view. Reading an already captured matching trace is optional; no trace starts from this explanation or Health."));
  }
  conceptOpener = opener;
  if (!$("concept-dialog").open) $("concept-dialog").showModal();
  $("concept-close").focus();
  $("concept-dialog").scrollTop = 0;
}

function renderHealth(report) {
  healthReport = report;
  const expanded = new Set([...$("health-findings").querySelectorAll("details[open]")].map((node) => node.dataset.finding));
  $("health-findings").replaceChildren();
  $("health-coverage").replaceChildren();
  healthEvidence($("health-observations"), report?.observations);
  if (!report) {
    text("health-summary", "No health observations available. Unknown is not healthy.");
    text("health-source", "No current evidence / no conclusion about system health.");
    return;
  }
  const coverage = report.coverage ?? [];
  const incomplete = coverage.filter((entry) => entry.status !== "observed").length;
  const target = report.target;
  text("health-summary", `${report.findings.length} evidence-backed finding(s) · ${incomplete}/${coverage.length} coverage entries incomplete or not selected. This is not a system-health certificate.`);
  text("health-source", `${demo ? "FIXED ILLUSTRATIVE FIXTURE" : "BOUNDED NATIVE OBSERVATIONS"} · ${new Date(Number(report.captured_unix_ms)).toISOString()} · ${report.interval_ms.toFixed(0)} ms measurement window · ${target ? `PID ${target.pid} / start ${target.start_ticks} · PID namespace ${target.pid_namespace ?? "unknown"} / network namespace ${target.network_namespace ?? "unknown"}` : "System scope / no selected process"} · Per-source scope below.`);
  const severity = $("health-severity").value;
  const findings = report.findings.filter((entry) => severity === "all" || entry.severity === severity);
  for (const finding of findings) {
    const details = el("details", "data-panel health-finding");
    details.dataset.finding = finding.id;
    details.open = expanded.has(finding.id);
    const summary = el("summary");
    summary.append(el("span", `health-status ${finding.severity}`, finding.severity), el("strong", "", finding.title));
    details.append(summary);
    const body = el("div", "finding-content");
    body.append(el("h3", "", "What was observed"));
    const evidence = el("div");
    healthEvidence(evidence, finding.evidence);
    body.append(evidence, el("h3", "", "What it means"), el("p", "", finding.interpretation));
    conceptSection(body, "Possible explanations, not proven causes", finding.hypotheses);
    conceptSection(body, "What it does NOT prove / missing evidence", finding.limitations);
    conceptSection(body, "Safe next steps", finding.next_steps);
    conceptSection(body, "Do not infer / do not do", finding.do_not);
    const context = { finding: finding.title, target, captured_unix_ms: report.captured_unix_ms, evidence: finding.evidence };
    const links = el("div", "health-concept-links");
    links.append(conceptButton(finding.concept_id, "Understand this finding", context),
      conceptButton(finding.concept_id, "Guided investigation", context, true));
    body.append(links);
    details.append(body);
    $("health-findings").append(details);
  }
  if (!findings.length) $("health-findings").append(el("p", "observation", report.findings.length
    ? "No findings match this severity filter. Other severities and missing evidence still apply."
    : "No rule findings in the collected evidence. Missing, denied, unsupported and unselected evidence cannot establish that the system is healthy."));
  for (const entry of coverage) {
    const row = el("div", "coverage-row");
    row.append(el("span", "health-status", entry.status.replaceAll("_", " ")),
      conceptButton(entry.concept_id, entry.concept_id),
      el("span", "mono", entry.scope), el("p", "subtle", entry.detail));
    $("health-coverage").append(row);
  }
  conceptSection($("health-coverage"), "Collection limitations", report.limitations);
}

function metricConcept(selector, id, label) {
  const parent = document.querySelector(selector);
  if (!parent || parent.querySelector(`[data-concept="${id}"]`)) return;
  parent.append(conceptButton(id, label ?? "Explain", null));
}

function initializeHealth() {
  const shortcut = el("dd");
  shortcut.append(el("kbd", "", "H"));
  document.querySelector("#shortcut-dialog .shortcut-list").append(el("dt", "", "Health / Warnings"), shortcut);
  $("health-severity").addEventListener("change", () => renderHealth(healthReport));
  $("concept-close").addEventListener("click", () => $("concept-dialog").close());
  $("concept-dialog").addEventListener("close", () => {
    if (conceptOpener?.isConnected && conceptOpener.getClientRects().length) conceptOpener.focus();
    else {
      $("page-title").tabIndex = -1;
      $("page-title").focus();
    }
  });
  const catalog = window.LinuxScopeHealthCatalog;
  if (!catalog) {
    text("health-case-links", "Static concept/case catalog unavailable.");
  } else {
    for (const concept of catalog.concepts) $("health-case-links").append(conceptButton(concept.id, concept.title, null, true));
  }
  for (const [selector, id, label] of [
    ["#stats .stat:nth-child(1) .stat-label", "process-states", "States"],
    ["#stats .stat:nth-child(2) .stat-label", "fd-ofd", "FD / OFD"],
    ["#stats .stat:nth-child(3) .stat-label", "memory", "Available / cache"],
    ["#stats .stat:nth-child(4) .stat-label", "cpu", "Load ≠ busy"],
    ["#descriptor-view .panel-title", "fd-ofd", "FD / OFD"],
    ["#descriptor-view .panel-title", "deleted-open", "Deleted / open"],
    ["#socket-view .panel-title", "tcp", "TCP states"],
    ["#threads-view .panel-title", "cpu", "CPU / quota / load"],
    ["#disk-view .panel-title", "inodes", "Inodes"],
    ["#disk-view .panel-title", "space-quotas", "Free / available / quota"],
    ["#disk-view .panel-title", "io", "I/O / iowait"],
    ["#memory-view .panel-title", "memory", "RSS / PSS / PSI"],
    ["#memory-view .reading-card h3", "memory", "RSS / PSS"],
    ["#trace-view .reading-card h3", "permissions", "EACCES / EPERM / EROFS"],
    ["#process-view th:nth-child(2)", "process-states", "R / D / Z"],
    ["#process-view th:nth-child(3)", "memory", "RSS"],
    ["#threads-view th:nth-child(2)", "cpu", "Busy"],
    ["#threads-view th:nth-child(6)", "io", "iowait"],
    ["#disk-view th:nth-child(4)", "space-quotas", "Available"],
    ["#disk-view th:nth-child(7)", "inodes", "Inodes"],
  ]) {
    metricConcept(selector, id, label);
  }
}
