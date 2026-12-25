/* Read-only explicit diagnostics. Mounting never probes or starts capture. */
"use strict";
window.LinuxScopeCapabilities = (() => {
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  async function probe() {
    const response = await fetch("/api/capabilities/probe", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" }, body: "{}",
    });
    const report = await response.json();
    if (!response.ok) throw new Error(report.error ?? `Diagnostics failed (${response.status})`);
    return report;
  }
  function fixture() {
    return {
      schema_version: 1, source: "static_illustrative_fixture", runtime: "STATIC FIXTURE",
      observed_unix_ms: null, scope: "STATIC ILLUSTRATIVE EXAMPLE, not this host or a live system",
      checks: [
        { id: "perf_tool", status: "available", scope: "STATIC tool-version example only",
          evidence: { version: "perf version STATIC FIXTURE" }, blockers: ["Installed does not mean capture is authorized."] },
        { id: "perf_on_cpu", status: "unknown", scope: "STATIC example; no perf_event_open attempted",
          evidence: {}, blockers: ["Actual selected-target permissions are unverified."] },
        { id: "perf_off_cpu", status: "unsupported", scope: "STATIC nested-PID-namespace example",
          evidence: { pid_namespace: "STATIC FIXTURE" }, blockers: ["Requires an approved isolated initial-PID-namespace Linux environment."] },
      ],
      semantics: ["STATIC FIXTURE. No probe, capture, attach, Docker operation or privilege change was performed."],
    };
  }
  const titles = {
    runtime: "Current process / kernel", perf_tool: "Installed perf", perf_on_cpu: "On-CPU capture permission",
    tracefs: "Scheduler tracepoint metadata", perf_off_cpu: "Off-CPU capture scope / permission",
    strace_tool: "Installed strace", ptrace: "Ptrace policy (not an attach)", docker_tool: "Installed Docker client",
    docker_engine: "Configured Docker engine", docker_lab_image: "Prepared lab image", cgroups: "Current cgroup-node controls",
  };
  function mount(container, options = {}) {
    const panel = element("section", "capabilities-panel");
    panel.append(element("h3", "", "Environment capabilities / blockers"),
      element("p", "subtle", "Available applies only to each check's stated scope. Installed ≠ usable. No capture, attach, mount, image pull or security-policy changes."));
    const button = element("button", "button secondary", options.demo ? "Show static diagnostics fixture" : "Run read-only diagnostics");
    button.type = "button";
    const status = element("p", "capabilities-status", options.demo
      ? "STATIC DEMO. The illustrative example is shown only when requested."
      : "Not probed. Opening this panel makes no diagnostic requests.");
    status.setAttribute("role", "status");
    const output = element("div", "capabilities-output");
    panel.append(button, status, output); container.append(panel);
    let disposed = false;
    function render(report) {
      if (report.schema_version !== 1 || !Array.isArray(report.checks)
          || (!options.demo && report.source !== "explicit_read_only_probe")) {
        throw new Error("Unsupported diagnostics schema/source; no fallback evidence substituted");
      }
      output.replaceChildren();
      status.textContent = options.demo ? "STATIC ILLUSTRATIVE FIXTURE — never a native result"
        : `Read-only diagnostics · ${report.runtime} · ${new Date(Number(report.observed_unix_ms)).toISOString()}`;
      output.append(element("p", "subtle", report.scope));
      for (const check of report.checks) {
        const row = element("section", "capabilities-check");
        const heading = element("h4");
        heading.append(element("span", "", titles[check.id] ?? check.id),
          element("span", `capabilities-state capabilities-${check.status}`, check.status));
        row.append(heading, element("p", "subtle", check.scope));
        const evidence = element("dl", "capabilities-evidence");
        for (const [name, value] of Object.entries(check.evidence ?? {})) {
          evidence.append(element("dt", "", name), element("dd", "", String(value)));
        }
        if (!evidence.children.length) row.append(element("p", "subtle", "No positive evidence observed for this check."));
        else row.append(evidence);
        for (const blocker of check.blockers ?? []) row.append(element("p", "capabilities-blocker", blocker));
        output.append(row);
      }
      const details = element("details");
      details.append(element("summary", "", "Probe scope and limits"));
      for (const text of report.semantics ?? []) details.append(element("p", "subtle", text));
      output.append(details);
    }
    button.addEventListener("click", async () => {
      if (button.disabled) return;
      button.disabled = true; status.textContent = options.demo ? "Preparing static fixture…" : "Running bounded read-only diagnostics…";
      try {
        const report = options.demo ? fixture() : options.api ? await options.api("/api/capabilities/probe", {}) : await probe();
        if (!disposed) render(report);
      } catch (error) {
        if (!disposed) {
          output.replaceChildren();
          status.textContent = `Diagnostics unavailable: ${error.message}. No fixture fallback or automatic repair.`;
        }
      } finally { if (!disposed) button.disabled = false; }
    });
    return { dispose() { disposed = true; panel.remove(); } };
  }
  return { mount };
})();
