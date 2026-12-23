import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import "../scripts/build-pages.mjs";

const root = new URL("../", import.meta.url);
const source = await readFile(new URL("web/demo-data.js", root), "utf8");
const context = { window: {}, structuredClone };
vm.runInNewContext(source, context);
const demo = context.window.LinuxScopeDemo;
vm.runInNewContext(await readFile(new URL("web/health-catalog.js", root), "utf8"), context);
vm.runInNewContext(await readFile(new URL("web/kernel-types-examples.js", root), "utf8"), context);

test("kernel examples preserve recorded native layouts, not fabricated live objects", () => {
  const examples = context.window.LinuxScopeKernelTypeExamples;
  for (const name of ["task_struct", "mm_struct", "files_struct", "file", "inode", "dentry", "sock"]) {
    const report = examples[name];
    assert.equal(report.type_name, name);
    assert.ok(BigInt(report.size_bytes) > 0n);
    assert.equal(report.command.successful, true);
    assert.equal(report.command.output_truncated, false);
    assert.match(report.command.stdout, new RegExp(`struct ${name} \\{`));
    assert.equal(report.source.path, "/sys/kernel/btf/vmlinux");
    assert.match(report.limitations.join(" "), /no live object values/);
    for (const member of report.members) assert.equal(Object.hasOwn(member, "value"), false);
  }
  assert.ok(examples.task_struct.members.some((member) => member.referenced_type === "mm_struct"));
  assert.ok(examples.task_struct.members.some((member) => member.referenced_type === "files_struct"));
});

test("demo observations are explicit, consistent and independent", () => {
  const state = demo.snapshot(demo.defaultPid);
  assert.equal(state.system.hostname, "demo-linux");
  assert.equal(state.selected.descriptors.length, state.selected.process.fd_count);
  assert.ok(state.processes.length > 1);
  assert.ok(state.selected.descriptors.some((fd) => fd.unlinked));
  assert.ok(!state.selected.graph.nodes.some((node) => node.kind === "ofd"));
  for (const process of state.processes) {
    const inspection = demo.snapshot(process.pid).selected;
    assert.equal(inspection.descriptors.length, process.fd_count);
    for (const socket of inspection.sockets) {
      assert.ok(inspection.descriptors.some((fd) => fd.fd === socket.fd && fd.inode === socket.inode));
    }
  }
  state.processes[0].name = "modified";
  assert.notEqual(demo.snapshot(null).processes[0].name, "modified");
  assert.throws(() => demo.snapshot(999999), /not in the demo dataset/);
});

test("Pages separates the project homepage from the explicit demo without changing live HTML", async () => {
  const output = await readFile(new URL("dist/demo/index.html", root), "utf8");
  const home = await readFile(new URL("dist/index.html", root), "utf8");
  const live = await readFile(new URL("web/index.html", root), "utf8");
  assert.ok(output.includes('data-source="demo"'));
  assert.ok(live.includes('data-source="live"'));
  assert.ok(output.includes("Illustrative data, not your machine"));
  assert.ok(home.includes("A closer look at"));
  assert.ok(home.includes('href="./demo/"'));
  assert.ok(home.includes("Memory Explorer"));
  for (const [html, file] of [[output, "dist/demo/index.html"], [home, "dist/index.html"]]) {
    const assets = [...html.matchAll(/(?:src|href)="(\.\.?\/[^"]+)"/g)].map((match) => match[1]);
    for (const asset of assets) await access(new URL(asset, new URL(file, root)));
  }
  const png = await readFile(new URL("dist/media/tui-processes.png", root));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  await access(new URL("dist/.nojekyll", root));
});

test("CPU demo keeps process identity and thread inventory consistent without mutating fixtures", () => {
  for (const process of demo.snapshot(null).processes) {
    const report = demo.cpu(process.pid);
    assert.equal(report.threads.length, process.threads);
    assert.equal(report.process_start_ticks, String(process.start_ticks));
    for (const thread of report.threads) {
      assert.ok(thread.last_cpu < report.logical_cpus);
      assert.ok(thread.cpu_percent >= 0);
    }
    for (const cpu of report.cpus) {
      assert.ok(Math.abs(cpu.busy_percent + cpu.idle_percent + cpu.iowait_percent + cpu.steal_percent - 100) < 0.000001);
    }
  }
  const first = demo.cpu(demo.defaultPid);
  first.threads[0].name = "modified";
  assert.notEqual(demo.cpu(demo.defaultPid).threads[0].name, "modified");
  assert.equal(demo.cpu(null).threads, null);
  assert.throws(() => demo.cpu(999999), /not in the demo dataset/);
});

test("ELF demo binds to the selected process and distinguishes file and memory sizes", () => {
  const report = demo.binary(demo.defaultPid);
  assert.equal(report.process_start_ticks, String(demo.snapshot(demo.defaultPid).selected.process.start_ticks));
  assert.ok(report.segments.some((segment) => BigInt(segment.memory_bytes) > BigInt(segment.file_bytes)));
  assert.ok(report.segments.some((segment) => segment.permissions.includes("X")
    && BigInt(report.entry) >= BigInt(segment.virtual_address)
    && BigInt(report.entry) < BigInt(segment.virtual_address) + BigInt(segment.memory_bytes)));
  report.sections[0].name = "modified";
  assert.notEqual(demo.binary(demo.defaultPid).sections[0].name, "modified");
  assert.throws(() => demo.binary(999999), /not in the demo dataset/);
});

test("memory/storage fixtures preserve scope, mapping sizes and available versus free space", () => {
  for (const process of demo.snapshot(null).processes) {
    const report = demo.memory(process.pid);
    assert.equal(report.process_bytes.VmRSS, String(process.rss_bytes));
    assert.ok(BigInt(report.rollup_bytes.Pss) <= BigInt(report.rollup_bytes.Rss));
    for (const mapping of report.mappings) {
      assert.equal(BigInt(mapping.end) - BigInt(mapping.start), BigInt(mapping.size_bytes));
    }
  }
  assert.equal(demo.memory(null).mappings, null);
  assert.throws(() => demo.memory(999999), /not in the demo dataset/);
  const report = demo.storage();
  for (const mount of report.mounts) {
    assert.ok(BigInt(mount.available_bytes) <= BigInt(mount.free_bytes));
    assert.ok(BigInt(mount.free_bytes) <= BigInt(mount.total_bytes));
  }
  report.mounts[0].mountpoint = "modified";
  assert.equal(demo.storage().mounts[0].mountpoint, "/");
});

test("resolver and boot examples separate configuration from observed execution", () => {
  const report = demo.resolver(demo.defaultPid);
  assert.equal(report.context.process.start_ticks, String(demo.snapshot(demo.defaultPid).selected.process.start_ticks));
  assert.ok(report.possible_resolution_path[0].includes("NOT an observed timeline"));
  assert.ok(report.nsswitch.text.includes(report.hosts_policy[0].service));
  assert.ok(demo.boot(null).stages.some((stage) => stage.stage.includes("GRUB") && stage.availability === "unavailable"));
  assert.equal(demo.boot("example.service").selected_unit.main_process.pid, demo.defaultPid);
  assert.throws(() => demo.boot("unknown.service"), /only example.service/);
});

test("health demo derives findings from existing fixtures and keeps all ten cases educational", () => {
  const catalog = context.window.LinuxScopeHealthCatalog;
  assert.equal(catalog.concepts.length, 10);
  for (const concept of catalog.concepts) {
    assert.ok(catalog.cases.some((entry) => entry.concept_id === concept.id));
  }
  for (const pid of [null, ...demo.snapshot(null).processes.map((entry) => entry.pid)]) {
    const report = demo.health(pid);
    assert.equal(report.coverage.length, 10);
    assert.ok(report.coverage.every((entry) => entry.status !== "observed"));
    const mount = demo.storage().mounts[0];
    assert.equal(report.findings[0].evidence[0].values.free_inodes, mount.free_inodes);
    assert.ok(BigInt(mount.free_inodes) > 0n, "headroom warning must not claim exhaustion");
    assert.equal(report.findings.some((entry) => entry.concept_id === "deleted-open"),
      pid != null && demo.snapshot(pid).selected.descriptors.some((entry) => entry.unlinked));
    if (pid != null) {
      assert.equal(report.target.pid, pid);
      assert.equal(report.target.start_ticks, String(demo.snapshot(pid).selected.process.start_ticks));
    }
    for (const finding of report.findings) {
      assert.ok(catalog.concepts.some((entry) => entry.id === finding.concept_id));
      assert.ok(finding.evidence.every((entry) => entry.source.includes("ILLUSTRATIVE")));
    }
  }
  const report = demo.health(demo.defaultPid);
  report.findings[0].title = "modified";
  assert.notEqual(demo.health(demo.defaultPid).findings[0].title, "modified");
});
