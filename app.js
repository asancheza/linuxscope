"use strict";

const $ = (id) => document.getElementById(id);
const all = (selector) => [...document.querySelectorAll(selector)];
const demo = document.documentElement.dataset.source === "demo"
  || new URLSearchParams(location.search).get("demo") === "1";
const views = {
  overview: ["Overview", "System overview", "Understand what's running. Follow the resources. Find the why."],
  processes: ["Processes", "Processes & threads", "Start with a process. Explore what it owns and what it shares."],
  descriptors: ["File descriptors", "File descriptors", "A process-local handle. A window into the kernel."],
  graph: ["Resource graph", "Follow the references", "From a process to its descriptor table and observed targets."],
  sockets: ["Sockets", "Network, through a process", "Match process descriptors with TCP, UDP and Unix socket entries."],
  learn: ["Linux internals", "Understand Linux, one layer at a time", "A progressive English course: mental models, diagrams, scoped observations and reasoned diagnosis."],
  lab: ["FD playground", "Small operations. Shared state.", "Explore open, dup, fork and unlink in a controlled browser simulation."],
  threads: ["Threads & CPU", "Working, waiting, or competing?", "Inspect logical CPU activity and follow individual threads through the scheduler."],
  binary: ["Binary & ELF", "From ELF to execution", "Inspect loader segments, sections and declared dependencies. Start a real debugger from your terminal."],
  memory: ["Memory Explorer", "Where does the memory go?", "Separate virtual address space, resident pages and shared memory. Expand the mappings."],
  disk: ["Storage Explorer", "Space, inodes, or I/O?", "Inspect filesystems and process I/O. Browse a configured root; scan metadata only when explicitly requested."],
  traffic: ["Traffic / packets", "Traffic Inspector: actual packets", "Start explicitly. Inspect protocol layers. Freeze and export bounded evidence."],
  trace: ["Timeline / Trace", "Across the user / kernel boundary", "Attach explicitly to selected threads; inspect syscall chronology or measured perf counters."],
  resolver: ["Resolver / DNS", "From naming policy to wire evidence", "Inspect the selected process's NSS, hosts and resolver configuration without issuing a DNS query."],
  boot: ["Boot → services", "From boot evidence to a running process", "Separate firmware/GRUB gaps from current-kernel, namespace PID1 and available service evidence."],
  health: ["Health / Warnings", "Evidence first. Conclusions second.", "Investigate bounded observations, understand their limits and follow safe verification steps."],
  kernel: ["Kernel Types", "Inside the kernel's data structures", "Inspect type layouts, follow named member types and distinguish metadata from live objects."],
};
const viewKeys = { overview: "1", processes: "2", descriptors: "3", graph: "4", sockets: "5", learn: "6", lab: "7", threads: "8", binary: "9", memory: "M", disk: "D", traffic: "N", trace: "T", resolver: "L", boot: "B", health: "H", kernel: "K" };
const resourcePanels = {
  health: { endpoint: "health", render: renderHealth, error: "health-error", identityQuery: true },
  threads: { endpoint: "cpu", render: renderCpu, error: "cpu-error" },
  binary: { endpoint: "binary", render: renderBinary, error: "binary-error", needsPid: true },
  memory: { endpoint: "memory", render: renderMemory, error: "memory-error" },
  disk: { endpoint: "storage", render: renderStorage, error: "storage-error", systemOnly: true },
  resolver: { endpoint: "resolver", render: renderResolver, error: "resolver-error", needsPid: true, identityQuery: true },
};
const state = {
  view: "overview", pid: demo ? window.LinuxScopeDemo.defaultPid : null,
  startTicks: demo ? String(window.LinuxScopeDemo.snapshot(window.LinuxScopeDemo.defaultPid).selected.process.start_ticks) : null,
  selectionInvalid: false,
  snapshot: null, busy: false, version: 0, focusedIndex: 0,
};
const text = (id, value) => { $(id).textContent = String(value); };
const number = (value) => value.toLocaleString("en-US");
const gib = (value) => (value / 1073741824).toFixed(1);
let toastTimeout;
let profilingEnabled = false;
const sessions = { traffic: null, trace: null };
const sessionBusy = new Set();
let kernelReport = null;
let kernelRequest = 0;
const kernelHistory = [];
const kernelTypeNotes = {
  task_struct: "Linux represents each schedulable task (thread) with a task_struct. Threads can share an address space and descriptor table; a process is not simply one copy of every resource.",
  mm_struct: "Metadata for a user virtual address space, potentially shared by threads. It is not the process's RAM contents; kernel threads can have no user mm.",
  files_struct: "A descriptor-table wrapper that tasks may share. Descriptor entries refer to struct file objects; the integer FD itself is process/table-local.",
  fdtable: "The descriptor lookup table and related bitmaps. Inspecting its type does not enumerate a process's open descriptors.",
  file: "The kernel's open-file state: the open file description, not the FD number or pathname. dup and fork can create descriptors referring to the same struct file.",
  inode: "Filesystem-object metadata, not its name or an individual open. Different struct file objects can refer to the same inode; identity also needs filesystem/device context.",
  dentry: "A cached name/parent relationship used in pathname lookup. Names and filesystem objects are distinct; a negative dentry can cache a missing name.",
  socket: "A VFS-facing socket wrapper linking descriptor/file context to networking state. A type layout does not establish exclusive process ownership.",
  sock: "Core networking socket state, distinct from struct socket and protocol-specific extensions. A pointer to sock is not the packet payload.",
  sk_buff: "Network-buffer metadata. Buffer sharing, fragmentation and offloads mean one buffer need not correspond to one complete wire packet.",
  vm_area_struct: "Metadata for a virtual address region. A mapping's extent and permissions do not prove that its pages are resident in RAM.",
};

function renderEvidence(container, value) {
  container.replaceChildren();
  if (value == null) { container.append(el("p", "subtle", "Unavailable / not collected")); return; }
  const append = (parent, name, item) => {
    if (item != null && typeof item === "object") {
      const details = el("details", "evidence");
      details.append(el("summary", "", `${name}${Array.isArray(item) ? ` (${item.length})` : ""}`));
      const content = el("div", "evidence-content");
      for (const [key, child] of Object.entries(item)) append(content, key, child);
      details.append(content);
      parent.append(details);
    } else {
      const line = el("div", "evidence-line");
      line.append(el("strong", "", name.replaceAll("_", " ")), el("span", "mono", item == null ? "Unavailable" : String(item)));
      parent.append(line);
    }
  };
  for (const [key, item] of Object.entries(value)) append(container, key, item);
}

async function api(path, body) {
  if (demo) throw new Error("Live API requests are disabled in the illustrative demo.");
  const response = await fetch(`./api/${path}`, body === undefined ? { cache: "no-store" } : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
  return data;
}

function selectedIdentity() {
  const process = state.snapshot?.selected?.process ?? state.snapshot?.processes.find((p) => p.pid === state.pid);
  if (!process || process.pid !== state.pid) throw new Error("Select a currently observed process first.");
  if (state.startTicks !== String(process.start_ticks)) throw new Error("The selected process lifetime ended or changed. Select the process again explicitly.");
  return { pid: process.pid, start_ticks: state.startTicks };
}

function renderSession(kind, report) {
  sessions[kind] = report;
  const status = report?.status ?? report?.state ?? "Not started";
  const attachment = kind === "trace" && report?.backend === "strace" && Array.isArray(report.attached_tids)
    ? ` · attached ${report.attached_tids.length}/${report.target?.threads?.length ?? "?"} initial threads; Update session to confirm attachment before producing activity`
    : "";
  text(`${kind}-status`, `${demo ? "ILLUSTRATIVE SIMULATION / " : ""}${status}${attachment} · Session target remains fixed even when process selection changes.`);
  const container = $(`${kind}-report`);
  const { packets, events, timeline, ...metadata } = report ?? {};
  renderEvidence(container, report == null ? null : metadata);
  const identity = report?.identity ?? report?.target;
  if (identity) container.prepend(el("p", "observation", `Session identity: ${JSON.stringify(identity)}`));
  if (report?.scope === "namespace_endpoint") container.prepend(el("p", "observation", "NAMESPACE ENDPOINT / ANY process using this endpoint may appear. Selected PID is namespace/lifetime context only, NOT packet or DNS ownership."));
  if (report?.stop_reason) container.prepend(el("p", "subtle", `Stop reason: ${report.stop_reason}`));
  if (report?.stats) {
    const stats = report.stats;
    container.prepend(el("p", "cpu-summary", `${stats.retained_packets} packets · ${stats.retained_pcap_bytes} PCAP bytes · ${stats.truncated_packets} truncated · kernel drops ${stats.kernel_dropped ?? "unavailable"} (before process correlation) · limit ${stats.limit_reached ? "reached" : "not reached"}`));
  }
  if (report?.limits) container.prepend(el("p", "cpu-summary", `Raw output ${report.limits.output_bytes} bytes · event limit ${report.limits.event_limit_reached ? "reached" : "not reached"} · output limit ${report.limits.output_limit_reached ? "reached" : "not reached"} · inspect diagnostics for missing/partial evidence`));
  if (status === "failed") {
    text(`${kind}-error`, report.error ?? report.diagnostics?.join("\n") ?? report.stop_reason ?? "Session failed; inspect evidence.");
    $(`${kind}-error`).hidden = false;
  }
  if (kind === "traffic" && packets) {
    container.append(el("h3", "", `${packets.length} retained packets · expand protocol layers`));
    for (const packet of packets) {
      const details = el("details", "evidence");
      details.append(el("summary", "", `#${packet.index ?? "example"} +${packet.elapsed_us ?? "?"} µs · ${packet.direction ?? ""} · ${packet.wire_len ?? "?"} wire bytes · ${(packet.layers ?? []).map((layer) => layer.name).join(" / ")}`));
      const layers = el("div", "evidence-content");
      renderEvidence(layers, packet);
      details.append(layers);
      container.append(details);
    }
  }
  if (kind === "trace" && events) {
    container.append(el("h3", "", `${events.length} syscall events · entry / return boundaries`));
    const table = el("table");
    const head = el("tr");
    ["TID", "USER → KERNEL (UNIX ns)", "SYSCALL", "KERNEL → USER (UNIX ns)", "RESULT / ERROR", "WALL ns"].forEach((value) => head.append(el("th", "", value)));
    table.append(head);
    for (const event of events.slice(0, 1000)) {
      const row = el("tr");
      [event.tid, event.entry_unix_ns ?? event.relative_seconds, event.syscall, event.return_unix_ns ?? "Pending / unavailable", event.result ?? event.return_value ?? "Pending / unavailable", event.duration_ns ?? event.duration_seconds ?? "Unavailable"].forEach((value) => cell(row, value, "mono"));
      table.append(row);
    }
    const wrap = el("div", "table-wrap wide-table");
    wrap.append(table); container.append(wrap);
    const raw = el("div");
    renderEvidence(raw, { timeline, events });
    container.append(raw);
  }
}

async function sessionAction(kind, action) {
  if (sessionBusy.has(kind)) return;
  sessionBusy.add(kind);
  for (const control of ["start", "stop", "poll"]) $(`${kind}-${control}`).disabled = true;
  $(`${kind}-error`).hidden = true;
  try {
    let body;
    if (action === "start") {
      const identity = selectedIdentity();
      const duration_ms = Number($(`${kind}-duration`).value);
      if (!Number.isInteger(duration_ms) || duration_ms < 100 || duration_ms > 30000) throw new Error("Duration must be 100–30000 ms.");
      body = { ...identity, duration_ms };
      if (kind === "traffic") {
        body.socket_inode = $("traffic-inode").value.trim() || null;
        if ($("traffic-scope").value === "namespace_endpoint") {
          const port = Number($("traffic-endpoint-port").value);
          if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Endpoint port must be 1–65535.");
          body.endpoint = { address: $("traffic-endpoint-address").value.trim(), port, protocol: $("traffic-endpoint-protocol").value };
          if (!body.endpoint.address) throw new Error("Choose a literal server IP for explicit namespace endpoint capture.");
          body.socket_inode = null;
        }
      }
      else {
        body.backend = $("trace-backend").value;
        const tids = $("trace-tids").value.trim();
        if (tids && !/^\d+(?:\s*,\s*\d+)*$/.test(tids)) throw new Error("TIDs must be comma-separated positive integers.");
        body.tids = tids ? tids.split(",").map(Number) : [];
        if (body.tids.some((tid) => !Number.isSafeInteger(tid) || tid < 1)) throw new Error("Invalid TID.");
      }
    }
    if (demo) {
      if (action === "start" && sessions[kind]?.state === "running") throw new Error("Stop the illustrative session before starting another.");
      if (action !== "start" && !sessions[kind]) throw new Error("Start an illustrative session first.");
      const report = action === "start" ? illustrativeSession(kind, body) : structuredClone(sessions[kind]);
      if (action === "stop") { report.state = "completed"; report.stop_reason = "Illustrative Stop pressed"; }
      renderSession(kind, report);
    } else renderSession(kind, await api(`${kind}${action === "poll" ? "" : `/${action}`}`, action === "poll" ? undefined : (body ?? {})));
  } catch (error) {
    text(`${kind}-error`, error.message);
    $(`${kind}-error`).hidden = false;
  } finally {
    sessionBusy.delete(kind);
    for (const control of ["start", "stop", "poll"]) $(`${kind}-${control}`).disabled = false;
  }
}

function illustrativeSession(kind, options) {
  const common = { state: "running", identity: { pid: options.pid, start_ticks: options.start_ticks }, note: "Illustrative browser simulation only. No capture, attachment or native counters.", options };
  return kind === "traffic" ? { ...common, scope: options.endpoint ? "namespace_endpoint" : "initial_process_sockets",
    correlation: options.endpoint ? "Illustrative namespace endpoint; ANY process may own the traffic." : "Example initial listener port; packets do not establish exclusive process ownership.",
    packets: [{ index: 1, elapsed_us: 1000, wire_len: 96, captured_len: 96, direction: "outgoing (illustrative)", truncated: false,
      correlation: options.endpoint ? "namespace_endpoint" : "initial_tuple", matched_socket_inodes: options.socket_inode ? [options.socket_inode] : [],
      layers: [
        { name: "ethernet", fields: { type: "IPv4 (illustrative)" } },
        { name: "ipv4", fields: { source: "192.0.2.10", destination: options.endpoint?.address ?? "192.0.2.20" } },
        { name: options.endpoint?.protocol === "udp" ? "udp" : "tcp", fields: { source_port: "51000", destination_port: String(options.endpoint?.port ?? 8080) } },
        options.endpoint?.port === 53 ? { name: "dns", fields: { question: "example.test A (illustrative; no lookup issued)" } }
          : { name: "http", fields: { request_line: "GET /example HTTP/1.1 (illustrative)" } },
      ], payload_preview_hex: "", warnings: ["Illustrative packet, not actual bytes; no real PCAP exists."] }],
    warnings: ["Shared sockets and new sockets are uncertain. No stream reassembly."],
  } : { ...common,
    events: options.backend === "strace" ? [
      { tid: options.pid, relative_seconds: "0.001", syscall: "read", arguments: "3, ..., 64", return_value: "64", duration_seconds: "0.00002", boundary: "user → syscall → kernel → return → user (illustrative)" },
      { tid: options.pid, relative_seconds: "0.003", syscall: "futex", arguments: "..., FUTEX_WAIT_PRIVATE, ...", return_value: "-1 EAGAIN", duration_seconds: "0.00001" },
    ] : [], counters: options.backend === "perf_stat" ? { task_clock_ms: "12.5 (illustrative)", context_switches: "4 (illustrative)" } : null,
    semantics: "Wall duration is not CPU time. Not a complete kernel execution trace.",
  };
}

async function browseStorage(scan = false) {
  if (sessionBusy.has("storage")) return;
  sessionBusy.add("storage");
  $("storage-browse").disabled = true;
  $("storage-scan").disabled = true;
  $("storage-browser-error").hidden = true;
  try {
    const path = $("storage-path").value || ".";
    const report = demo ? { illustrative: true, path, partial: scan, note: "Illustrative fixture; no directory was accessed.", entries: [{ path: "example.log", kind: "file", apparent_bytes: "8192", allocated_bytes: "4096" }], warnings: scan ? ["Example partial scan: entry limit reached. Totals are lower bounds."] : [] }
      : await api(`storage/${scan ? "scan" : `browse?path=${encodeURIComponent(path)}`}`, scan ? { path } : undefined);
    const container = $(scan ? "storage-scan-result" : "storage-browser");
    renderEvidence(container, report);
    if (scan) container.prepend(el("p", report.partial ? "observation" : "subtle", report.partial
      ? "Partial scan: totals are lower bounds. Inspect warnings and limits."
      : "Bounded scan finished. Allocated bytes are not exclusive physical disk usage."));
    if (!scan && report.entries) {
      const listing = el("div", "storage-listing");
      listing.append(el("h3", "", report.partial ? "Partial listing · inspect warnings" : "Directory entries"));
      for (const entry of report.entries) {
        const row = el("div", "evidence-line");
        const label = entry.name ?? entry.path;
        if (entry.metadata?.kind === "directory" && entry.relative_path != null) {
          const button = el("button", "text-button", `${label}/`);
          button.addEventListener("click", () => { $("storage-path").value = entry.relative_path; browseStorage(); });
          row.append(button);
        } else row.append(el("strong", "", label));
        row.append(el("span", "mono", entry.error ?? `${entry.metadata?.kind ?? entry.kind} · apparent ${entry.metadata?.apparent_bytes ?? entry.apparent_bytes ?? "?"} B · allocated ${entry.metadata?.allocated_bytes ?? entry.allocated_bytes ?? "?"} B`));
        listing.append(row);
      }
      container.prepend(listing);
    }
  } catch (error) {
    text("storage-browser-error", error.message);
    $("storage-browser-error").hidden = false;
  } finally {
    sessionBusy.delete("storage");
    $("storage-browse").disabled = false;
    $("storage-scan").disabled = false;
  }
}

function el(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content != null) element.textContent = String(content);
  return element;
}

function icon(name, small = false) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", small ? "icon small" : "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

function toast(message) {
  clearTimeout(toastTimeout);
  text("toast", message);
  $("toast").hidden = false;
  toastTimeout = setTimeout(() => { $("toast").hidden = true; }, 3500);
}

function cell(row, value, className) {
  const td = el("td", className, value ?? "-");
  row.append(td);
  return td;
}

function badge(value) {
  const labels = { R: "Running / runnable", S: "Sleeping", D: "Uninterruptible", Z: "Zombie", T: "Stopped", I: "Idle", t: "Tracing stop", X: "Dead" };
  return el("span", `state-badge${["D", "Z", "T", "t"].includes(value) ? " attention" : value === "R" ? "" : " neutral"}`, labels[value] ?? value);
}

function setView(view) {
  if (!Object.hasOwn(views, view)) return;
  const previousView = state.view;
  if (previousView !== view) state.version++;
  state.view = view;
  document.body.classList.toggle("course-view", view === "learn");
  document.querySelector(".page-heading").classList.toggle("sr-only", view === "learn");
  all(".nav-item").forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  const [label, title, subtitle] = views[view];
  text("breadcrumb-view", label);
  text("page-title", title);
  text("subtitle", subtitle);
  const educational = view === "learn" || view === "lab";
  const typeContext = view === "kernel";
  text("eyebrow", educational ? "UNDERSTAND LINUX" : "LINUX WORKSPACE");
  $("stats").hidden = educational || typeContext;
  $("context-toolbar").hidden = educational || typeContext;
  text("context-note", view === "threads" ? "Logical CPUs are not necessarily physical cores"
    : view === "binary" ? "Static inspection, not a running debugger"
    : view === "memory" ? "Virtual mappings, process rollup and bounded per-region residency are separate observations"
    : "Observed targets; OFD sharing is unknown");
  $("process-view").hidden = !["overview", "processes"].includes(view);
  $("descriptor-view").hidden = view !== "descriptors";
  $("graph-view").hidden = view !== "graph";
  $("socket-view").hidden = view !== "sockets";
  $("learn-view").hidden = view !== "learn";
  $("lab-view").hidden = view !== "lab";
  $("threads-view").hidden = view !== "threads";
  $("binary-view").hidden = view !== "binary";
  $("memory-view").hidden = view !== "memory";
  $("disk-view").hidden = view !== "disk";
  $("traffic-view").hidden = view !== "traffic";
  $("trace-view").hidden = view !== "trace";
  $("resolver-view").hidden = view !== "resolver";
  $("boot-view").hidden = view !== "boot";
  $("health-view").hidden = view !== "health";
  $("kernel-view").hidden = !typeContext;
  $("overview-insight").hidden = view !== "overview";
  $("warnings-panel").hidden = educational || typeContext;
  $("refresh").hidden = educational || typeContext;
  $("open-graph").hidden = educational || typeContext || view === "graph";
  document.body.classList.remove("menu-open");
  $("menu-toggle").setAttribute("aria-expanded", "false");
  resourcePanels[view]?.render(null);
  if ((resourcePanels[view] || resourcePanels[previousView]) && state.snapshot) refresh();
  if (previousView === "learn" && view !== "learn") refresh();
  if (view === "learn") {
    $("error").hidden = true;
    text("mode-badge", demo ? "DEMO / COURSE" : "STATIC COURSE");
    $("mode-badge").className = "mode-badge";
    text("status", "Static English course / reading starts no native collection");
  }
  if (typeContext && demo && !kernelReport && !$("kernel-load").disabled) loadKernelType();
}

function selectProcess(pid) {
  state.pid = pid;
  const process = state.snapshot?.processes.find((p) => p.pid === pid);
  state.startTicks = process ? String(process.start_ticks) : null;
  state.selectionInvalid = false;
  updateTerminalContext();
  $("traffic-inode").value = "";
  state.version++;
  $("inspector-content").hidden = true;
  $("inspector-empty").hidden = false;
  renderProcesses();
  renderDetails(null);
  renderCpu(null);
  renderBinary(null);
  renderMemory(null);
  renderStorage(null);
  renderResolver(null);
  renderHealth(null);
  if ($("concept-dialog").open) $("concept-dialog").close();
  $("storage-process").replaceChildren();
  refresh();
}

function visibleProcesses() {
  const query = $("filter").value.trim().toLowerCase();
  return (state.snapshot?.processes ?? []).filter((p) => `${p.name} ${p.pid} ${p.parent_pid}`.toLowerCase().includes(query));
}

function renderProcesses() {
  const processes = visibleProcesses();
  text("process-count", state.snapshot?.processes.length ?? 0);
  text("shown-count", `${processes.length} process${processes.length === 1 ? "" : "es"} in view`);
  $("process-rows").replaceChildren();
  $("process-empty").hidden = processes.length > 0;
  for (const [index, process] of processes.entries()) {
    const row = el("tr", `process-row${state.pid === process.pid ? " selected" : ""}`);
    row.tabIndex = 0;
    row.setAttribute("aria-label", `Inspect ${process.name}, PID ${process.pid}`);
    row.setAttribute("aria-selected", String(state.pid === process.pid));
    row.addEventListener("click", () => selectProcess(process.pid));
    row.addEventListener("focus", () => { state.focusedIndex = index; });
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectProcess(process.pid);
      }
    });
    const name = el("div", "process-name");
    const mark = el("span", "process-icon");
    mark.append(icon(process.name.includes("nginx") ? "network" : "terminal"));
    const label = el("div");
    label.append(el("strong", "", process.name), el("small", "", `PID ${process.pid}`));
    name.append(mark, label);
    cell(row, "").append(name);
    cell(row, "").append(badge(process.state));
    cell(row, `${(process.rss_bytes / 1048576).toFixed(1)} MiB`, "mono");
    cell(row, process.fd_count == null ? "N/A" : number(process.fd_count), "mono");
    cell(row, "", "row-inspect").append(icon("chevron"));
    $("process-rows").append(row);
  }
}

async function copyCommand(command) {
  if (!navigator.clipboard) { toast("Clipboard unavailable; select and copy the command text."); return; }
  try {
    await navigator.clipboard.writeText(command);
    toast("Command copied. Nothing was executed.");
  } catch (error) {
    toast(`Could not copy: ${error.message}`);
  }
}

function renderInspector(detail) {
  $("inspector-content").hidden = !detail;
  $("inspector-empty").hidden = Boolean(detail);
  if (!detail) return;
  const process = detail.process;
  text("detail-name", process.name);
  $("detail-state").replaceWith(Object.assign(badge(process.state), { id: "detail-state" }));
  $("process-meta").replaceChildren();
  for (const [name, value] of [
    ["PID", process.pid], ["Parent", process.parent_pid], ["Threads", process.threads],
    ["RSS", `${(process.rss_bytes / 1048576).toFixed(1)} MiB`],
    ["FD soft limit", detail.fd_soft_limit ?? "Unavailable"],
    ["Executable", detail.executable ?? "Unavailable"],
  ]) $("process-meta").append(el("dt", "", name), el("dd", "", value));
  text("detail-fds", detail.descriptors.length);
  text("detail-sockets", detail.sockets.length);
  $("quick-commands").replaceChildren();
  for (const command of [`ls -l /proc/${process.pid}/fd`, `cat /proc/${process.pid}/limits`, `lsof -p ${process.pid}`]) {
    const item = el("div", "command");
    const button = el("button", "copy-button", "Copy");
    button.type = "button";
    button.setAttribute("aria-label", `Copy ${command}`);
    button.addEventListener("click", () => copyCommand(command));
    const prepare = el("button", "copy-button", "Prepare");
    prepare.type = "button";
    prepare.setAttribute("aria-label", `Prepare in terminal: ${command}`);
    const identity = { pid: process.pid, start_ticks: String(process.start_ticks) };
    prepare.addEventListener("click", () => prepareTerminalCommand(command, "Process inspector", identity));
    item.append(el("code", "", command), button, prepare);
    $("quick-commands").append(item);
  }
  const unlinked = detail.descriptors.filter((fd) => fd.kind === "file" && fd.unlinked);
  const targets = new Set(unlinked.map((fd) => `${fd.device}:${fd.inode}`));
  $("unlinked-note").hidden = targets.size === 0;
  text("unlinked-text", `${targets.size} unlinked file target${targets.size === 1 ? "" : "s"} still referenced by ${unlinked.length} FD${unlinked.length === 1 ? "" : "s"}. Open references can retain file data.`);
}

function renderDetails(detail) {
  renderInspector(detail);
  all(".selection-empty").forEach((empty) => { empty.hidden = Boolean(detail); });
  $("descriptor-rows").replaceChildren();
  $("socket-rows").replaceChildren();
  $("resource-graph").replaceChildren();
  text("descriptor-count", detail?.descriptors.length ?? 0);
  text("socket-count", detail?.sockets.length ?? 0);
  if (!detail) return;
  for (const fd of detail.descriptors) {
    const row = el("tr");
    cell(row, fd.fd);
    cell(row, fd.kind);
    const target = cell(row, fd.target, "target");
    if (fd.unlinked && fd.kind === "file") target.append(el("span", "unlinked-tag", "unlinked"));
    cell(row, `${fd.device ?? "?"} : ${fd.inode ?? "?"}`);
    cell(row, fd.position ?? "?");
    cell(row, `${fd.flags_octal ?? "?"} / ${fd.mount_id ?? "?"}`);
    $("descriptor-rows").append(row);
  }
  for (const socket of detail.sockets) {
    const row = el("tr");
    [socket.fd, socket.protocol, socket.local, socket.remote].forEach((v) => cell(row, v));
    const label = el("span", `state-badge${socket.state === "LISTEN" ? "" : " neutral"}`, socket.state);
    cell(row, "").append(label);
    const inspect = el("button", "text-button", "Inspect packets →");
    inspect.disabled = !/^(tcp|udp)/i.test(socket.protocol);
    inspect.title = inspect.disabled ? "Packet capture supports initially observed TCP/UDP sockets, not Unix sockets." : `Select socket inode ${socket.inode}; capture still requires explicit Start.`;
    inspect.addEventListener("click", () => {
      $("traffic-scope").value = "initial_process_sockets";
      $("traffic-scope").dispatchEvent(new Event("change"));
      $("traffic-inode").value = socket.inode;
      setView("traffic");
      $("traffic-start").focus();
    });
    cell(row, "").append(inspect);
    $("socket-rows").append(row);
  }
  if (!detail.sockets.length) cell($("socket-rows").appendChild(el("tr")), "No matched sockets in the readable namespace tables.").colSpan = 6;
  const header = el("div", "graph-header");
  header.append(icon("process"), el("span", "", `${detail.process.name} / PID ${detail.process.pid}`));
  const branches = el("div", "target-graph");
  const graph = detail.graph;
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  for (const node of graph.nodes.filter((n) => n.kind !== "descriptor" && n.kind !== "process")) {
    const branch = el("div", "target-branch");
    const fds = el("div", "graph-fds");
    graph.edges.filter((edge) => edge.to === node.id).forEach((edge) => fds.append(el("span", "fd-chip", nodes.get(edge.from)?.label ?? "Unknown FD")));
    const arrow = el("span", "graph-arrow");
    arrow.append(icon("arrow", true));
    const target = el("div", "target-node");
    target.append(el("strong", "", node.label), el("small", "", `${node.kind} / observed target, not OFD identity`));
    branch.append(fds, arrow, target);
    branches.append(branch);
  }
  $("resource-graph").append(header, branches);
}

function renderCpu(report) {
  recordConceptMetrics("threads", report, report ? {
    captured_unix_ms: report.captured_unix_ms, interval_ms: report.interval_ms,
    pid: report.pid, process_start_ticks: report.process_start_ticks, logical_cpus: report.logical_cpus,
    cpus: report.cpus.slice(0, 9), note: "First nine CPU rows only; full panel retains all collected rows.",
  } : null);
  const metric = (value) => value == null ? "N/A" : value.toFixed(1);
  $("cpu-rows").replaceChildren();
  $("thread-rows").replaceChildren();
  $("cpu-grid").replaceChildren();
  text("cpu-count", report?.logical_cpus ?? 0);
  text("thread-count", report?.threads?.length ?? 0);
  text("cpu-summary", report
    ? `${report.logical_cpus} logical CPUs · ${report.interval_ms.toFixed(0)}ms interval · ${metric(report.context_switches_per_second)} system context switches/s${demo ? " · Fixed illustrative sample" : ` · Sampled ${new Date(report.captured_unix_ms).toLocaleTimeString()}`}`
    : "No CPU interval available yet.");
  $("threads-empty").hidden = report?.threads != null && report.threads.length > 0;
  if (!report) return;
  for (const cpu of report.cpus) {
    const row = el("tr");
    [cpu.name, cpu.busy_percent, cpu.user_percent, cpu.system_percent, cpu.idle_percent, cpu.iowait_percent, cpu.steal_percent]
      .forEach((value, i) => cell(row, i ? metric(value) : value, "mono"));
    $("cpu-rows").append(row);
    if (cpu.name === "cpu") continue;
    const tile = el("div", "cpu-tile");
    tile.append(el("strong", "", cpu.name), el("span", "", `${metric(cpu.busy_percent)}${cpu.busy_percent == null ? "" : "%"}`));
    const progress = el("progress");
    progress.max = 100;
    progress.value = cpu.busy_percent ?? 0;
    progress.hidden = cpu.busy_percent == null;
    progress.setAttribute("aria-label", `${cpu.name} busy percentage`);
    tile.append(progress);
    $("cpu-grid").append(tile);
  }
  for (const thread of report.threads ?? []) {
    const row = el("tr");
    const name = el("div", "process-name");
    const label = el("div");
    label.append(el("strong", "", thread.name), el("small", "", `TID ${thread.tid}`));
    name.append(label);
    cell(row, "").append(name);
    cell(row, "").append(badge(thread.state));
    [metric(thread.cpu_percent), thread.last_cpu, thread.allowed_cpus ?? "Unknown",
      metric(thread.voluntary_switches_per_second), metric(thread.involuntary_switches_per_second),
      thread.wait_channel ?? "Unknown / not exposed"].forEach((value) => cell(row, value, "mono"));
    $("thread-rows").append(row);
  }
  if (report.pid != null && !report.threads?.length) {
    $("threads-empty").querySelector("h3").textContent = "No readable threads in this sample";
    $("threads-empty").querySelector("p").textContent = "The process may have exited or access may be restricted. Check collection notes.";
  } else {
    $("threads-empty").querySelector("h3").textContent = "Select a process";
    $("threads-empty").querySelector("p").textContent = "System CPU activity is shown independently. Select a process above for its threads.";
  }
}

async function refreshResource(pid, version) {
  const view = state.view;
  const panel = resourcePanels[view];
  $(panel.error).hidden = true;
  if (panel.needsPid && pid == null) { panel.render(null); return; }
  const target = panel.systemOnly ? null : pid;
  try {
    if (target != null && state.selectionInvalid) throw new Error("Selected process lifetime ended or changed; select it again explicitly.");
    let report;
    if (demo) report = window.LinuxScopeDemo[panel.endpoint](target);
    else {
      const identityQuery = panel.identityQuery ? `&start_ticks=${encodeURIComponent(state.startTicks)}` : "";
      const response = await fetch(`./api/${panel.endpoint}${target == null ? "" : `?pid=${target}${identityQuery}`}`, { cache: "no-store" });
      report = await response.json();
      if (!response.ok) throw new Error(report.error ?? `HTTP ${response.status}`);
    }
    if (version !== state.version || state.view !== view) return;
    if (view === "health" && target != null && report.target?.pid !== target) {
      throw new Error("Health evidence belongs to a different process.");
    }
    if (target != null && (report.process_start_ticks ?? report.context?.process?.start_ticks ?? report.target?.start_ticks) !== state.startTicks) {
      throw new Error("Process identity changed between observations; select it again.");
    }
    panel.render(report);
    const coverageNotes = view === "health" ? [
      ...(report.limitations ?? []),
      ...(report.coverage ?? []).filter((entry) => entry.status !== "observed")
        .map((entry) => `${entry.concept_id} / ${entry.status} / ${entry.scope}: ${entry.detail}`),
    ] : [];
    const warnings = [...state.snapshot.warnings, ...(state.snapshot.selected?.warnings ?? []), ...(report.warnings ?? []), ...coverageNotes];
    text("warning-count", warnings.length);
    text("warnings", warnings.join("\n") || "No collection warnings. Observations are not atomic.");
  } catch (error) {
    if (version !== state.version || state.view !== view) return;
    panel.render(null);
    $(panel.error).hidden = false;
    text(panel.error, `Collection unavailable. ${error.message}`);
  }
}

function renderResolver(report) {
  renderEvidence($("resolver-report"), report);
  text("resolver-policy", report?.hosts_policy == null ? "NSS hosts policy unavailable; inspect warnings."
    : `Configured hosts policy (NOT observed execution): ${report.hosts_policy.map((rule) => `${rule.service} ${rule.actions.join(" ")}`).join(" → ")}`);
}

async function loadBoot() {
  $("boot-error").hidden = true;
  $("boot-load").disabled = true;
  try {
    const unit = $("boot-unit").value.trim();
    const report = demo ? window.LinuxScopeDemo.boot(unit || null)
      : await api(`boot${unit ? `?unit=${encodeURIComponent(unit)}` : ""}`);
    const { stages, ...metadata } = report;
    renderEvidence($("boot-report"), metadata);
    text("boot-scope", report.scope);
    $("boot-stages").replaceChildren();
    for (const stage of stages) {
      const card = el("article", "reading-card");
      card.append(el("h3", "", `${stage.stage} · ${stage.availability}`), el("p", "", stage.detail), el("small", "mono", stage.sources.join(", ") || "No observed source"));
      $("boot-stages").append(card);
    }
    if (report.selected_unit?.main_process_cgroup_verified && report.selected_unit.main_process) {
      const process = report.selected_unit.main_process;
      const button = el("button", "button", `Inspect service PID ${process.pid}`);
      button.addEventListener("click", () => {
        const observed = state.snapshot?.processes.find((entry) => entry.pid === process.pid);
        if (!observed || String(observed.start_ticks) !== String(process.start_ticks)) {
          toast("Service process lifetime is no longer in the current inventory; refresh and reload service evidence."); return;
        }
        selectProcess(process.pid); setView("processes");
      });
      $("boot-report").prepend(button);
    }
  } catch (error) {
    $("boot-error").hidden = false;
    text("boot-error", error.message);
  } finally { $("boot-load").disabled = false; }
}

function renderKernelMembers() {
  const query = $("kernel-member-filter").value.trim().toLowerCase();
  const members = (kernelReport?.members ?? []).filter((member) => `${member.declaration} ${member.offset}`.toLowerCase().includes(query));
  $("kernel-member-rows").replaceChildren();
  text("kernel-member-count", `${members.length} / ${kernelReport?.members.length ?? 0}`);
  $("kernel-members-empty").hidden = members.length !== 0;
  for (const member of members) {
    const row = el("tr");
    [member.declaration, member.offset, member.size_bytes].forEach((value) => cell(row, value, "mono"));
    const link = el("td");
    if (member.referenced_type) {
      const button = el("button", "text-button mono", member.referenced_type);
      button.dataset.kernelType = member.referenced_type;
      button.title = "Inspect this type's layout, not a pointer value";
      button.addEventListener("click", () => loadKernelType(member.referenced_type));
      link.append(button);
    }
    row.append(link);
    $("kernel-member-rows").append(row);
  }
}

function renderKernel(report) {
  kernelReport = report;
  $("kernel-content").hidden = !report;
  $("kernel-layout").replaceChildren();
  $("kernel-meta").replaceChildren();
  if (!report) { renderKernelMembers(); return; }
  text("kernel-current", `struct / union ${report.type_name}`);
  text("kernel-type-note", kernelTypeNotes[report.type_name] ?? "A named type from this debug source. Its presence does not identify a live object or prove which process uses it.");
  for (const [label, value] of [
    ["Type size", report.size_bytes == null ? "Unavailable; inspect full layout" : `${report.size_bytes} bytes (not allocated RAM)`],
    ["Debug source", `${report.source.path} · ${report.source.format.toUpperCase()} · ${report.source.file_bytes} bytes`],
    ["Collector kernel", `${report.collector_kernel_release} · ${report.collector_architecture} (not independent offline-source architecture verification)`],
    ["Tool", `pahole ${report.tool_version}`],
    ["Observed at", `${report.captured_unix_ms} UNIX ms${demo ? " · recorded example, not now" : ""}`],
    ["Kernel match", report.source.relationship_to_running_kernel],
  ]) $("kernel-meta").append(el("dt", "", label), el("dd", "mono", value));
  text("kernel-warning", report.warnings.length ? `PARTIAL / ${report.warnings.join(" ")}` : "No tool diagnostics recorded. This is still metadata, not evidence of live values or a healthy system.");
  text("kernel-status", `${demo ? "RECORDED EXAMPLE / NOT YOUR KERNEL" : "READ-ONLY TYPE METADATA"} / ${report.type_name} / ${report.warnings.length ? "Tool diagnostics: partial evidence" : "Layout loaded"} / independent of selected PID`);
  for (const line of report.command.stdout.split(/(?<=\n)/)) {
    const span = el("span", /hole|padding|cacheline/.test(line) ? "kernel-layout-note" : "", line);
    $("kernel-layout").append(span);
  }
  const { stdout, ...command } = report.command;
  renderEvidence($("kernel-evidence"), { source: report.source, command, warnings: report.warnings, limitations: report.limitations });
  renderKernelMembers();
}

async function loadKernelType(name = $("kernel-type-name").value, previous = false) {
  const selected = name.trim();
  const request = ++kernelRequest;
  $("kernel-type-name").value = selected;
  $("kernel-member-filter").value = "";
  $("kernel-error").hidden = true;
  renderKernel(null);
  $("kernel-load").disabled = true;
  $("kernel-back").disabled = true;
  text("kernel-status", `Loading ${selected || "type"} layout metadata; no live objects are read.`);
  try {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(selected)) throw new Error("Enter one C type identifier, not a path, option or list.");
    let report;
    if (demo) {
      const recorded = window.LinuxScopeKernelTypeExamples?.[selected];
      if (!recorded) throw new Error("This type has no recorded demo example. Run LinuxScope on Linux to inspect your debug source; no native endpoint was called.");
      report = structuredClone(recorded);
    } else report = await api(`kernel-types?name=${encodeURIComponent(selected)}`);
    if (request !== kernelRequest || state.view !== "kernel") return;
    if ($("kernel-type-name").value.trim() !== selected) {
      text("kernel-status", "Type name changed while loading. Inspect the new name explicitly."); return;
    }
    if (report.type_name !== selected) throw new Error("Returned layout belongs to a different type; discarded.");
    renderKernel(report);
    if (previous) kernelHistory.pop();
    else if (kernelHistory.at(-1) !== selected) kernelHistory.push(selected);
    if (kernelHistory.length > 20) kernelHistory.shift();
  } catch (error) {
    if (request !== kernelRequest || state.view !== "kernel") return;
    text("kernel-error", `Inspection unavailable. ${error.message}`);
    $("kernel-error").hidden = false;
    text("kernel-status", "No layout available for this request. No fallback or live memory read was performed.");
  } finally {
    if (request === kernelRequest) {
      $("kernel-load").disabled = false;
      $("kernel-back").disabled = kernelHistory.length < 2;
    }
  }
}

function renderBinary(report) {
  $("binary-content").hidden = !report;
  $("binary-empty").hidden = Boolean(report);
  $("binary-meta").replaceChildren();
  $("segment-rows").replaceChildren();
  $("section-rows").replaceChildren();
  if (!report) return;
  for (const [label, value] of [
    ["Path", report.path], ["Format", `${report.class} · ${report.byte_order}`],
    ["Architecture", report.architecture], ["Type", report.elf_type], ["ELF entry", report.entry],
    ["Interpreter", report.interpreter ?? "None declared"], ["File bytes", report.file_bytes],
    ["DT_NEEDED", report.needed_libraries.join(", ") || "None declared"],
    ["Symbol entries", `${report.static_symbol_entries} static / ${report.dynamic_symbol_entries} dynamic`],
  ]) $("binary-meta").append(el("dt", "", label), el("dd", "", value));
  for (const segment of report.segments) {
    const row = el("tr");
    [segment.kind, segment.permissions, segment.offset, segment.virtual_address, segment.file_bytes, segment.memory_bytes]
      .forEach((value) => cell(row, value, "mono"));
    $("segment-rows").append(row);
  }
  for (const section of report.sections) {
    const row = el("tr");
    [section.name, section.address, section.offset, section.size_bytes].forEach((value) => cell(row, value, "mono"));
    $("section-rows").append(row);
  }
  text("binary-note", report.note);
}

function renderMemory(report) {
  recordConceptMetrics("memory", report, report ? {
    pid: report.pid, process_start_ticks: report.process_start_ticks,
    host_bytes: report.host_bytes, process_bytes: report.process_bytes, rollup_bytes: report.rollup_bytes,
    pressure: report.pressure, cgroup: report.cgroup, fault_rates: report.fault_rates, note: report.note,
  } : null);
  const populate = (id, values) => {
    $(id).replaceChildren();
    if (values == null) { $(id).append(el("p", "subtle", "Unavailable / no process selected")); return; }
    for (const [key, value] of Object.entries(values)) {
      const label = el("dt", "", key);
      if (["MemAvailable", "Cached", "VmRSS", "Rss", "Pss"].includes(key)) label.append(conceptButton("memory", "Explain"));
      $(id).append(label, el("dd", "mono", `${BigInt(value).toLocaleString("en-US")} B`));
    }
  };
  populate("memory-host", report?.host_bytes);
  populate("memory-status", report?.process_bytes);
  populate("memory-rollup", report?.rollup_bytes);
  for (const [id, value] of [
    ["memory-pressure", report?.pressure], ["memory-cgroup", report?.cgroup],
    ["memory-faults", report?.fault_rates], ["memory-regions", report?.regions],
  ]) renderEvidence($(id), value);
  const opened = new Set(all(".mapping[open]").map((node) => node.dataset.identity));
  $("mapping-list").replaceChildren();
  text("mapping-count", report?.mappings?.length ?? 0);
  text("memory-scope", report?.note ?? "");
  const mappings = report?.mappings;
  text("mapping-note", mappings == null ? "Mappings unavailable / no process selected; check collection notes."
    : `${mappings.length} mappings. Showing up to 1,000 here; CLI JSON includes all collected mappings. Sizes are virtual, not per-mapping RSS.`);
  for (const mapping of (mappings ?? []).slice(0, 1000)) {
    const detail = el("details", "mapping");
    detail.dataset.identity = `${report.pid}:${report.process_start_ticks}:${mapping.start}`;
    detail.open = opened.has(detail.dataset.identity);
    detail.append(el("summary", "", `${mapping.start} · ${mapping.permissions} · ${mapping.path || "(anonymous)"} · ${BigInt(mapping.size_bytes).toLocaleString("en-US")} B`));
    const meta = el("dl", "resource-meta binary-meta");
    for (const [label, value] of [
      ["Range", `${mapping.start} — ${mapping.end}`], ["Kind", mapping.kind],
      ["Permissions", `${mapping.permissions} (p = private/COW, s = shared)`],
      ["File offset", mapping.offset], ["Device / inode", `${mapping.device} / ${mapping.inode}`],
      ["Residency", (() => {
        const region = report.regions?.regions.find((entry) => entry.mapping.start === mapping.start && entry.mapping.end === mapping.end);
        return region ? `RSS ${region.bytes.Rss ?? "unavailable"} B / PSS ${region.bytes.Pss ?? "unavailable"} B`
          : "Unavailable for this mapping; inspect region limits and collection warnings";
      })()],
    ]) meta.append(el("dt", "", label), el("dd", "", value));
    detail.append(meta);
    $("mapping-list").append(detail);
  }
}

function renderStorage(report) {
  recordConceptMetrics("disk", report, report ? {
    interval_ms: report.interval_ms, mounts: report.mounts.slice(0, 8), devices: report.devices.slice(0, 8),
    note: "First eight mount/device rows only. " + report.note,
  } : null);
  $("mount-rows").replaceChildren();
  $("device-rows").replaceChildren();
  text("storage-scope", report?.note ?? "");
  text("storage-interval", report ? `${report.interval_ms.toFixed(0)}ms interval` : "No sample");
  if (!report) return;
  const bytes = (value) => value == null ? "N/A" : `${BigInt(value).toLocaleString("en-US")} B`;
  for (const mount of report.mounts) {
    const row = el("tr");
    const name = el("div", "process-name");
    const label = el("div");
    label.append(el("strong", "", mount.mountpoint), el("small", "", `${mount.source}${mount.read_only ? " · read-only" : ""}`));
    if (mount.capacity_note) label.append(el("small", "", mount.capacity_note));
    name.append(label);
    cell(row, "").append(name);
    [ `${mount.fs_type} / ${mount.device}`, bytes(mount.total_bytes), bytes(mount.available_bytes), bytes(mount.free_bytes),
      mount.total_inodes ?? "N/A", mount.free_inodes ?? "N/A"].forEach((value) => cell(row, value, "mono"));
    $("mount-rows").append(row);
  }
  for (const device of report.devices) {
    const row = el("tr");
    cell(row, `${device.name} / ${device.device}`, "mono");
    [device.read_iops, device.write_iops, device.read_bytes_per_second, device.write_bytes_per_second,
      device.mean_read_ms, device.mean_write_ms, device.average_queue]
      .forEach((value) => cell(row, value == null ? "N/A" : value.toFixed(2), "mono"));
    cell(row, device.in_flight, "mono");
    $("device-rows").append(row);
  }
}

function renderSnapshot(snapshot) {
  state.snapshot = snapshot;
  const observed = snapshot.selected?.process ?? snapshot.processes.find((process) => process.pid === state.pid);
  state.selectionInvalid = state.pid != null && (!observed || String(observed.start_ticks) !== state.startTicks);
  updateTerminalContext();
  text("process-identity", state.pid == null ? "No process selected"
    : `PID ${state.pid} · start ${state.startTicks}${state.selectionInvalid ? " · lifetime unavailable/changed; select again" : ""}`);
  const system = snapshot.system;
  text("workspace-host", system.hostname);
  text("stat-processes", snapshot.processes.length);
  const readable = snapshot.processes.filter((p) => p.fd_count != null);
  text("stat-fds", number(readable.reduce((total, p) => total + p.fd_count, 0)));
  text("fds-note", `${readable.length} / ${snapshot.processes.length} processes readable`);
  const used = Math.max(0, system.memory_total_bytes - system.memory_available_bytes);
  text("stat-memory", `${gib(used)} GiB`);
  text("memory-note", `of ${gib(system.memory_total_bytes)} GiB / total minus available`);
  $("memory-bar").value = system.memory_total_bytes ? used / system.memory_total_bytes * 100 : 0;
  text("stat-load", system.load_average[0].toFixed(2));
  text("load-note", `${system.load_average.map((n) => n.toFixed(2)).join(" / ")}  (1 / 5 / 15m)`);
  text("processes-note", demo ? "Fixed illustrative process inventory" : `Kernel ${system.kernel}`);
  $("pid-select").replaceChildren(el("option", "", "Select a process"));
  $("pid-select").firstChild.value = "";
  for (const process of snapshot.processes) {
    const option = el("option", "", `${process.name} / ${process.pid}`);
    option.value = String(process.pid);
    $("pid-select").append(option);
  }
  if (state.pid != null && !snapshot.processes.some((process) => process.pid === state.pid)) {
    const option = el("option", "", `PID ${state.pid} / selected lifetime unavailable`);
    option.value = String(state.pid);
    $("pid-select").append(option);
  }
  $("pid-select").value = state.pid == null ? "" : String(state.pid);
  renderProcesses();
  renderDetails(state.selectionInvalid ? null : snapshot.selected);
  const warnings = [...snapshot.warnings, ...(snapshot.selected?.warnings ?? [])];
  text("warning-count", warnings.length);
  text("warnings", warnings.join("\n") || (demo ? "Demo fixtures have no collection failures. Real procfs access may be partial or denied." : "No collection warnings in this sample. Observations are not atomic."));
  text("status", demo ? "Demo dataset / not connected to a host" : `Collected ${new Date(snapshot.captured_unix_ms).toLocaleTimeString()} / auto-refresh 3s`);
  text("mode-badge", demo ? "DEMO DATA" : "LOCAL / LIVE");
  $("mode-badge").className = `mode-badge ${demo ? "demo" : "live"}`;
  $("connection-dot").className = `connection-dot ${demo ? "demo" : "connected"}`;
}

async function refresh() {
  if (state.view === "learn") return;
  if (state.busy) return;
  state.busy = true;
  const version = state.version;
  const pid = state.pid;
  try {
    let snapshot;
    if (demo) {
      snapshot = window.LinuxScopeDemo.snapshot(pid);
    } else {
      const inspectPid = resourcePanels[state.view] ? null : pid;
      const response = await fetch(`./api/snapshot${inspectPid == null ? "" : `?pid=${inspectPid}`}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
      snapshot = data;
    }
    if (version !== state.version) return;
    $("error").hidden = true;
    renderSnapshot(snapshot);
    if (resourcePanels[state.view]) await refreshResource(pid, version);
  } catch (error) {
    if (version !== state.version) return;
    $("error").hidden = false;
    text("error-text", `Collection unavailable${state.snapshot ? "; the last successful metrics may be stale" : ""}.\n${error.message}`);
    text("status", "Collector unavailable / no new observations");
    text("mode-badge", "NOT CONNECTED");
    $("mode-badge").className = "mode-badge";
    $("connection-dot").className = "connection-dot";
    renderDetails(null);
    resourcePanels[state.view]?.render(null);
  } finally {
    state.busy = false;
    if (version !== state.version) refresh();
  }
}

let labState;
function resetLab() {
  labState = {
    fds: [{ process: "Parent", fd: 3, ofd: "1" }],
    ofds: { 1: { offset: 0 } }, linked: true, child: false, nextOfd: 2,
    log: ["open('demo.txt', O_RDWR) returned FD 3 and created OFD 1. FDs 0-2 are reserved and omitted."],
  };
  renderLab();
}

function operate(operation) {
  const s = labState;
  const parent = (fd) => s.fds.find((entry) => entry.process === "Parent" && entry.fd === fd);
  const parentCount = s.fds.filter((entry) => entry.process === "Parent").length;
  const nextFd = () => {
    let fd = 3;
    while (parent(fd)) fd++;
    return fd;
  };
  let message;
  if (operation === "dup" && parent(3) && parentCount < 8) {
    const fd = nextFd();
    s.fds.push({ process: "Parent", fd, ofd: parent(3).ofd });
    message = `dup(3) returned the lowest available FD, ${fd}. Both descriptors reference the same OFD.`;
  } else if (operation === "open" && s.linked && parentCount < 8) {
    const id = String(s.nextOfd++);
    const fd = nextFd();
    s.ofds[id] = { offset: 0 };
    s.fds.push({ process: "Parent", fd, ofd: id });
    message = `A separate open() returned FD ${fd}. New OFD ${id}, independent offset, same inode.`;
  } else if (operation === "fork" && !s.child) {
    s.child = true;
    s.fds.push(...s.fds.filter((entry) => entry.process === "Parent").map((entry) => ({ ...entry, process: "Child" })));
    message = "fork() copied the parent's descriptor references into the child. OFDs are shared.";
  } else if (operation === "read" && parent(4)) {
    const ofd = s.ofds[parent(4).ofd];
    if (ofd.offset < 10) {
      const byte = "ABCDEFGHIJ"[ofd.offset];
      ofd.offset++;
      message = `read(4, 1) returned '${byte}'. Every descriptor sharing this OFD now sees offset ${ofd.offset}.`;
    } else message = "read(4, 1) returned 0: end of the ten-byte file.";
  } else if (operation === "unlink" && s.linked) {
    s.linked = false;
    message = "unlink('demo.txt') removed its only directory entry. Open references are unchanged.";
  } else if (operation === "close" && parent(3)) {
    s.fds = s.fds.filter((entry) => !(entry.process === "Parent" && entry.fd === 3));
    message = "close(3) removed only the parent's FD 3. Other references, if any, remain.";
  } else if (operation === "close-all" && s.fds.length) {
    s.fds = [];
    message = "Closed every FD in both simulated processes. Their OFDs have no remaining references.";
  } else return;
  for (const id of Object.keys(s.ofds)) {
    if (!s.fds.some((entry) => entry.ofd === id)) delete s.ofds[id];
  }
  s.log.unshift(message);
  s.log = s.log.slice(0, 6);
  renderLab();
}

function renderLab() {
  const s = labState;
  const diagram = $("lab-diagram");
  diagram.replaceChildren();
  const columns = ["PROCESS / DESCRIPTOR TABLE", "KERNEL / OPEN FILE DESCRIPTIONS", "FILESYSTEM / INODE"].map((title) => {
    const column = el("div", "lab-column");
    column.append(el("span", "section-label", title));
    diagram.append(column);
    return column;
  });
  for (const name of s.child ? ["Parent", "Child"] : ["Parent"]) {
    const node = el("article", "lab-node");
    node.append(el("h3", "", name));
    const fds = s.fds.filter((entry) => entry.process === name);
    for (const fd of fds) {
      const line = el("div", "lab-fd");
      line.append(el("span", "", `FD ${fd.fd}`), el("span", "", `OFD ${fd.ofd} ->`));
      node.append(line);
    }
    if (!fds.length) node.append(el("p", "", "No open descriptors in this model."));
    columns[0].append(node);
  }
  for (const [id, ofd] of Object.entries(s.ofds)) {
    const node = el("article", "lab-node ofd");
    node.append(el("h3", "", `Open file description ${id}`), el("p", "", `offset: ${ofd.offset}`),
      el("p", "", "status flags: O_RDWR"), el("p", "", `${s.fds.filter((entry) => entry.ofd === id).length} descriptor reference(s)`));
    columns[1].append(node);
  }
  if (!Object.keys(s.ofds).length) columns[1].append(el("p", "subtle", "No OFDs remain in this model."));
  const retained = s.linked || s.fds.length > 0;
  const inode = el("article", `lab-node inode${retained ? "" : " released"}`);
  inode.append(el("h3", "", retained ? "Inode 8421 / device 8:1" : "Inode released in this model"),
    el("p", "", `directory links: ${s.linked ? 1 : 0}`),
    el("p", "", s.linked ? "path: demo.txt" : "path: removed by unlink()"),
    el("p", "", retained ? "data: ABCDEFGHIJ (10 bytes)" : "No links or open references remain."));
  columns[2].append(inode);
  $("lab-log").replaceChildren(...s.log.map((line) => el("li", "", line)));
  const parent = (fd) => s.fds.some((entry) => entry.process === "Parent" && entry.fd === fd);
  const parentCount = s.fds.filter((entry) => entry.process === "Parent").length;
  const enabled = {
    dup: parent(3) && parentCount < 8, open: s.linked && parentCount < 8, fork: !s.child,
    read: parent(4), unlink: s.linked, close: parent(3), "close-all": s.fds.length > 0,
  };
  all("[data-operation]").forEach((button) => { button.disabled = !enabled[button.dataset.operation]; });
}

function renderCommands() {
  const query = $("command-filter").value.toLowerCase();
  $("command-results").replaceChildren();
  for (const [view, [label]] of Object.entries(views)) {
    if (!label.toLowerCase().includes(query)) continue;
    const button = el("button", "command-result");
    button.append(el("span", "", label), el("kbd", "", viewKeys[view]));
    button.addEventListener("click", () => { $("command-dialog").close(); setView(view); });
    $("command-results").append(button);
  }
  if (!$("command-results").children.length) $("command-results").append(el("p", "subtle", "No matching sections."));
}

function openSearch() {
  $("command-filter").value = "";
  renderCommands();
  $("command-dialog").showModal();
  $("command-filter").focus();
}

all("[data-view]").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
$("boot-load").addEventListener("click", loadBoot);
$("kernel-type-form").addEventListener("submit", (event) => { event.preventDefault(); loadKernelType(); });
$("kernel-member-filter").addEventListener("input", renderKernelMembers);
$("kernel-back").addEventListener("click", () => {
  if (kernelHistory.length < 2) return;
  loadKernelType(kernelHistory.at(-2), true);
});
all("[data-kernel-type]").forEach((button) => button.addEventListener("click", () => loadKernelType(button.dataset.kernelType)));
$("traffic-scope").addEventListener("change", () => {
  const endpoint = $("traffic-scope").value === "namespace_endpoint";
  $("traffic-endpoint-controls").hidden = !endpoint;
  $("traffic-inode").disabled = endpoint;
});
for (const kind of ["traffic", "trace"]) {
  for (const action of ["start", "stop", "poll"]) {
    $(`${kind}-${action}`).addEventListener("click", () => sessionAction(kind, action));
  }
}
$("traffic-download").addEventListener("click", async () => {
  if (demo) { toast("Illustrative packets have no real PCAP. Capture locally to export actual bytes."); return; }
  try {
    const response = await fetch("./api/traffic/pcap", { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error ?? `HTTP ${response.status}`);
    const url = URL.createObjectURL(await response.blob());
    const link = el("a");
    link.href = url; link.download = "linuxscope-capture.pcap"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { text("traffic-error", error.message); $("traffic-error").hidden = false; }
});
$("storage-browse").addEventListener("click", () => browseStorage());
$("storage-scan").addEventListener("click", () => browseStorage(true));
$("storage-process-load").addEventListener("click", async () => {
  const version = state.version;
  try {
    const identity = selectedIdentity();
    const report = demo ? { illustrative: true, identity, read_bytes_per_second: "4096 (illustrative)", open_deleted: { descriptors: [], note: "Illustrative fixture, not a filesystem observation." } }
      : await api(`storage/process?pid=${identity.pid}&start_ticks=${encodeURIComponent(identity.start_ticks)}`);
    if (version === state.version) renderEvidence($("storage-process"), report);
  } catch (error) { if (version === state.version) text("storage-process", `Collection unavailable: ${error.message}`); }
});
all("[data-operation]").forEach((button) => button.addEventListener("click", () => operate(button.dataset.operation)));
$("filter").addEventListener("input", renderProcesses);
$("pid-select").addEventListener("change", () => selectProcess($("pid-select").value ? Number($("pid-select").value) : null));
$("refresh").addEventListener("click", () => { refresh(); if (demo) toast("Fixed demo dataset refreshed; no host was contacted."); });
$("open-graph").addEventListener("click", () => setView("graph"));
$("lab-reset").addEventListener("click", resetLab);
$("open-search").addEventListener("click", openSearch);
$("command-filter").addEventListener("input", renderCommands);
$("command-filter").addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); $("command-results").querySelector("button")?.click(); }
  if (event.key === "ArrowDown") { event.preventDefault(); $("command-results").querySelector("button")?.focus(); }
});
$("command-close").addEventListener("click", () => $("command-dialog").close());
$("shortcuts").addEventListener("click", () => $("shortcut-dialog").showModal());
$("shortcut-close").addEventListener("click", () => $("shortcut-dialog").close());
$("theme-toggle").addEventListener("click", () => {
  const light = document.documentElement.dataset.theme !== "light";
  document.documentElement.dataset.theme = light ? "light" : "dark";
  $("theme-toggle").setAttribute("aria-label", light ? "Switch to dark theme" : "Switch to light theme");
});
$("menu-toggle").addEventListener("click", () => {
  const open = document.body.classList.toggle("menu-open");
  $("menu-toggle").setAttribute("aria-expanded", String(open));
});
$("menu-backdrop").addEventListener("click", () => {
  document.body.classList.remove("menu-open");
  $("menu-toggle").setAttribute("aria-expanded", "false");
});
document.addEventListener("keydown", (event) => {
  if (event.target.closest("#terminal-panel")) return;
  if ($("concept-dialog").open) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if ($("command-dialog").open) $("command-dialog").close();
    else if (!$("shortcut-dialog").open) openSearch();
    return;
  }
  if (document.querySelector("dialog[open]") || event.target.matches("input, select, textarea, button, a")) return;
  if (event.key >= "1" && event.key <= "9") setView(Object.keys(views)[Number(event.key) - 1]);
  else if (event.key === "/") { event.preventDefault(); setView("processes"); $("filter").focus(); }
  else if (event.key.toLowerCase() === "r") refresh();
  else if (event.key.toLowerCase() === "m") setView("memory");
  else if (event.key.toLowerCase() === "d") setView("disk");
  else if (event.key.toLowerCase() === "n") setView("traffic");
  else if (event.key.toLowerCase() === "t") setView("trace");
  else if (event.key.toLowerCase() === "l") setView("resolver");
  else if (event.key.toLowerCase() === "b") setView("boot");
  else if (event.key.toLowerCase() === "h") setView("health");
  else if (event.key.toLowerCase() === "k") setView("kernel");
  else if (event.key === "?") $("shortcut-dialog").showModal();
  else if (["ArrowDown", "ArrowUp"].includes(event.key) && ["overview", "processes"].includes(state.view)) {
    event.preventDefault();
    const rows = all(".process-row");
    state.focusedIndex = Math.max(0, Math.min(rows.length - 1, state.focusedIndex + (event.key === "ArrowDown" ? 1 : -1)));
    rows[state.focusedIndex]?.focus();
  }
});

async function loadExplanation() {
  if (demo) { text("explanation", window.LinuxScopeDemo.explanation); return; }
  try {
    const response = await fetch("./api/explain");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    text("explanation", (await response.json()).text);
  } catch (error) {
    text("explanation", `Unable to load the full explanation: ${error.message}`);
  }
}

async function loadCapabilities() {
  if (demo) {
    for (const kind of ["traffic", "trace"]) text(`${kind}-status`, "ILLUSTRATIVE SIMULATION · Start explores fixed examples, never calls live mutation APIs.");
    text("storage-root", "Illustrative browser fixture only. No local paths are accessed.");
    return;
  }
  try {
    const report = await api("capabilities");
    profilingEnabled = report.tracing_enabled;
    text("traffic-status", `${report.capture_enabled ? "Capture opted in" : "Capture disabled; restart with --enable-capture"}. ${report.capture_note}`);
    text("trace-status", `${report.tracing_enabled ? "Tracing opted in" : "Tracing disabled; restart with --enable-tracing"}. ${report.tracing_note}`);
    text("storage-root", `Server root: ${report.storage_root}. Relative paths only; no symlink following or contents. ${report.storage_error ?? ""}`);
  } catch (error) {
    for (const kind of ["traffic", "trace"]) text(`${kind}-status`, `Capabilities unavailable: ${error.message}`);
  }
}

$("demo-notice").hidden = !demo;
if (demo) {
  text("workspace-context", "Illustrative dataset");
  text("sidebar-mode", "Demo only. No host access.");
  text("footer-source", "Static demo / Rust collector available locally");
}
resetLab();
initializeHealth();
window.LinuxScopeCapabilities?.mount($("capabilities-mount"), { demo });
window.LinuxScopeInvestigation?.mount($("investigation-mount"), { api, demo, getIdentity: selectedIdentity, getSnapshot: () => state.snapshot, el, renderEvidence,
  openLesson: (id) => { setView("learn"); courseShowLesson(id, true); }, prepare: prepareTerminalCommand });
window.LinuxScopeProfiling?.mount($("trace-view"), { demo, enabled: () => profilingEnabled,
  getIdentity: () => { const identity = selectedIdentity(); return { pid: identity.pid, startTicks: identity.start_ticks }; },
  api: (path, body) => api(path.replace(/^\/api\//, ""), body) });
initializeTerminal();
initializeCourse();
const initialView = new URLSearchParams(location.search).get("view");
setView(initialView && Object.hasOwn(views, initialView) ? initialView : "overview");
loadExplanation();
loadCapabilities();
refresh();
if (!demo) setInterval(refresh, 3000);
