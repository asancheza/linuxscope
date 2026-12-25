import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const root = new URL("../web/", import.meta.url);
const context = { window: {}, TextEncoder };
vm.runInNewContext(await readFile(new URL("investigation.js", root), "utf8"), context);
const { compare, validateImport, exportReport } = context.window.LinuxScopeInvestigation;
function artifact() {
  return { schema_version: 1, type: "linuxscope-investigation", redaction: { default: true, excluded: ["terminal"], note: "Redacted" },
    identity: { process: { pid: 1, start_ticks: "9007199254740993", pid_namespace: "pid:[42]", network_namespace: null }, boot_id: null, mount_namespace: null },
    symptom: "fd_leak", status: "active", stopped: false, started_unix_ms: "100", limits: {},
    samples: [{ index: 0, elapsed_ms: 200, captured_unix_ms: "300", metrics_truncated: false, coverage: [],
      metrics: [{ id: "metric-1", kind: "process-sample", key: "minor_faults", observed_unix_ms: "300", interval_ms: 200,
        value: "9007199254740993", counter: true, complete: true }] }],
    hypotheses: [{ title: "Unverified", interpretation: "Unverified", next_verification: "<img src=x onerror=alert(1)>", evidence_ids: ["metric-1"] }] };
}
test("offline import preserves exact identities, isolates active state and omits untrusted prose on re-export", () => {
  const imported = validateImport(JSON.stringify(artifact()));
  assert.equal(imported.identity.process.start_ticks, "9007199254740993");
  assert.equal(imported.samples[0].metrics[0].value, "9007199254740993");
  assert.equal(imported.status, "stopped");
  assert.equal(imported.offline_import, true);
  assert.match(imported.stop_reason, /unverified file provenance/);
  const exported = exportReport(imported);
  assert.equal(JSON.stringify(exported).includes("<img"), false);
  assert.equal(validateImport(JSON.stringify(exported)).samples.length, 1);
});
test("offline import rejects malformed, malicious, oversized and inconsistent evidence", () => {
  for (const modify of [
    (data) => data.schema_version = 2,
    (data) => data.command = "sh",
    (data) => data.identity.process.start_ticks = 9007199254740993,
    (data) => data.identity.process.pid_namespace = "https://evil.example",
    (data) => data.samples[0].metrics[0].value = "NaN",
    (data) => data.samples[0].metrics[0].counter = false,
    (data) => data.samples[0].metrics[0].value = "18446744073709551616",
    (data) => data.samples[0].metrics.push(data.samples[0].metrics[0]),
    (data) => data.samples[0].metrics[0].command = "sh",
    (data) => data.samples[0].index = 2,
    (data) => data.samples = Array.from({ length: 61 }, () => data.samples[0]),
    (data) => data.samples[0].metrics = Array.from({ length: 257 }, () => data.samples[0].metrics[0]),
    (data) => data.samples.push({ ...data.samples[0], index: 1 }),
    (data) => data.hypotheses[0].evidence_ids = ["metric-42"],
    (data) => data.annotations = [{ kind: "conclusion", text: "note", sample_index: 0, evidence_id: "metric-99", created_unix_ms: "1" }],
    (data) => data.redaction.default = false,
    (data) => data.periodic = { interval_ms: 1, duration_ms: 2000, max_samples: 2 },
  ]) {
    const data = artifact(); modify(data);
    assert.throws(() => validateImport(JSON.stringify(data)), /Invalid investigation import/);
  }
  assert.throws(() => validateImport(" ".repeat(8 * 1024 * 1024 + 1)), /8 MiB/);
  assert.throws(() => validateImport('{"__proto__": {"polluted": true}}'), /Invalid/);
  assert.equal({}.polluted, undefined);
});
test("actual native exported snapshot passes the offline schema without loss of exact identity", { skip: !process.env.LINUXSCOPE_NATIVE_EXPORT }, async () => {
  const data = JSON.parse(await readFile(process.env.LINUXSCOPE_NATIVE_EXPORT, "utf8"));
  const imported = validateImport(JSON.stringify(data));
  assert.equal(imported.identity.process.start_ticks, data.identity.process.start_ticks);
  assert.equal(imported.samples.length, data.samples.length);
  assert.equal(imported.samples[0].metrics[0].value, data.samples[0].metrics[0].value);
});
test("comparison preserves exact counters and refuses incomplete or changed scope", () => {
  const a = { id: "pid-start/netns/source/key", complete: true, counter: true, value: "9007199254740993" };
  const b = { ...a, value: "9007199254740995" };
  assert.equal(compare(a, b).delta, "+2");
  assert.equal(compare(b, a).status, "counter_reset");
  assert.equal(compare(a, { ...b, id: "new-scope" }).status, "scope_changed");
  assert.equal(compare(a, { ...b, complete: false }).status, "partial");
  assert.equal(compare(null, b).status, "missing");
  assert.equal(compare({ ...a, counter: false, value: "30" }, { ...a, counter: false, value: "20" }).delta, "-10");
});

test("native UI contract: explicit periodic POST, GET-only refresh, offline isolation and curated preparation", { skip: !process.env.PLAYWRIGHT_MODULE }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ acceptDownloads: true });
    const errors = []; page.on("pageerror", (error) => errors.push(error.message));
    await page.setContent('<div id="mount"></div>');
    await page.addScriptTag({ content: await readFile(new URL("investigation.js", root), "utf8") });
    await page.evaluate((data) => {
      window.nativeReport = { ...data, status: "active", stop_reason: null, samples: data.samples.map((sample) => ({ ...sample, errors: [], limitations: [], findings: [] })) };
      window.calls = []; window.prepared = []; window.lessons = [];
      window.identity = data.identity.process;
      window.LinuxScopeInvestigation.mount(document.querySelector("#mount"), {
        demo: false, getIdentity: () => window.identity, getSnapshot: () => null,
        el: (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; },
        renderEvidence: () => {}, openLesson: (id) => window.lessons.push(id), prepare: (...args) => window.prepared.push(args),
        api: async (path, body) => {
          window.calls.push({ path, body });
          if (path === "investigation" && window.failPoll) throw new Error("owned test read failure");
          if (path === "investigation/start") { window.nativeReport.periodic = body.periodic; return structuredClone(window.nativeReport); }
          if (path === "investigation/stop") { window.nativeReport.status = "stopped"; window.nativeReport.stop_reason = "Stopped"; return structuredClone(window.nativeReport); }
          if (path === "investigation/export") {
            const exported = window.LinuxScopeInvestigation.exportReport(window.nativeReport);
            exported.identity = { mount_namespace: exported.identity.mount_namespace, boot_id: exported.identity.boot_id, process: exported.identity.process };
            return exported;
          }
          return structuredClone(window.nativeReport);
        },
      });
    }, artifact());
    assert.deepEqual(await page.evaluate(() => window.calls), []);
    await page.locator("#investigation-periodic").check(); await page.locator("#investigation-start").click();
    assert.deepEqual(await page.evaluate(() => window.calls[0].body), {
      pid: 1, start_ticks: "9007199254740993",
      symptom: "fd_leak", periodic: { interval_ms: 5000, duration_ms: 60000, max_samples: 12 },
    });
    assert.equal(await page.locator("#investigation-sample").isDisabled(), true);
    await page.waitForTimeout(1200);
    assert.equal(await page.evaluate(() => window.calls.filter((call) => call.path === "investigation/start").length), 1);
    assert.equal(await page.evaluate(() => window.calls.some((call) => call.path === "investigation/sample")), false);
    assert.ok(await page.evaluate(() => window.calls.some((call) => call.path === "investigation" && call.body === undefined)));
    await page.getByText("Prepare verification in terminal", { exact: true }).click();
    assert.equal(await page.evaluate(() => window.prepared[0][0]), "cat /proc/1/limits");
    await page.getByText("Understand: fd-ofd-inode", { exact: true }).click();
    assert.deepEqual(await page.evaluate(() => window.lessons), ["fd-ofd-inode"]);
    await page.locator("#investigation-note").fill("native local conclusion");
    await page.locator("#investigation-save-conclusion").click();
    await page.locator("#investigation-include-notes").check();
    const exportEvent = page.waitForEvent("download"); await page.locator("#investigation-export").click();
    const nativeExport = JSON.parse(await readFile(await (await exportEvent).path(), "utf8"));
    assert.equal(nativeExport.annotations[0].text, "native local conclusion");
    validateImport(JSON.stringify(nativeExport));
    assert.equal(await page.evaluate(() => window.calls.some((call) => JSON.stringify(call.body ?? {}).includes("native local conclusion"))), false);
    await page.evaluate(() => window.failPoll = true);
    await page.waitForFunction(() => document.querySelector("#investigation-error").textContent.includes("Automatic polling stopped"));
    const pausedCalls = await page.evaluate(() => window.calls.length);
    await page.waitForTimeout(1200);
    assert.equal(await page.evaluate(() => window.calls.length), pausedCalls);
    await page.evaluate(() => window.failPoll = false);
    await page.locator("#investigation-load").click();
    await page.evaluate(() => window.identity = { pid: 2, start_ticks: "2" });
    await page.getByText("Prepare verification in terminal", { exact: true }).click();
    assert.match(await page.locator("#investigation-error").textContent(), /reselect/);
    assert.equal(await page.evaluate(() => window.prepared.length), 1);
    const beforeImport = await page.evaluate(() => window.calls.length);
    await page.locator("#investigation-import").setInputFiles({ name: "offline.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(artifact())) });
    await page.waitForFunction(() => document.querySelector("#investigation-status").textContent.startsWith("OFFLINE"));
    await page.waitForTimeout(1200);
    assert.equal(await page.evaluate(() => window.calls.length), beforeImport);
    assert.equal(await page.getByText("Prepare verification in terminal", { exact: true }).isDisabled(), true);
    await page.evaluate(() => {
      window.identity = { pid: 1, start_ticks: "9007199254740993" };
      [...document.querySelectorAll("#investigation-hypotheses button")].find((button) => button.textContent === "Prepare verification in terminal").dispatchEvent(new Event("click"));
      document.querySelector("#investigation-start").dispatchEvent(new Event("click"));
    });
    assert.equal(await page.evaluate(() => window.prepared.length), 1);
    assert.equal(await page.evaluate(() => window.calls.length), beforeImport);
    await page.evaluate(() => {
      const text = File.prototype.text;
      window.fileReads = 0;
      File.prototype.text = function () { window.fileReads++; return text.call(this); };
    });
    await page.locator("#investigation-import").setInputFiles({ name: "oversized.json", mimeType: "application/json", buffer: Buffer.alloc(8 * 1024 * 1024 + 1, 32) });
    await page.waitForFunction(() => document.querySelector("#investigation-error").textContent.includes("file was not read"));
    assert.equal(await page.evaluate(() => window.fileReads), 0);
    assert.match(await page.locator("#investigation-status").textContent(), /OFFLINE/);
    await page.locator("#investigation-return").click();
    await page.locator("#investigation-stop").click();
    const stoppedCalls = await page.evaluate(() => window.calls.length);
    await page.waitForTimeout(1200);
    assert.equal(await page.evaluate(() => window.calls.length), stoppedCalls);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("bounded history, six symptom paths, comparison, redacted download and mobile demo", { skip: !process.env.PLAYWRIGHT_MODULE }, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const files = await readdir(root);
  const assets = new Map(await Promise.all(files.filter((name) => /\.(js|css|html|svg|woff2)$/.test(name)).map(async (name) => [name, await readFile(new URL(name, root))])));
  const server = createServer((request, response) => {
    const file = new URL(request.url, "http://local").pathname.slice(1) || "index.html";
    if (!assets.has(file)) return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : file.endsWith(".woff2") ? "font/woff2" : file.endsWith(".svg") ? "image/svg+xml" : "text/html" }).end(assets.get(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ acceptDownloads: true });
    const errors = [], calls = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/api/**", (route) => { calls.push(route.request().url()); return route.fulfill({ status: 500, json: { error: "No native APIs in demo" } }); });
    await page.goto(`http://127.0.0.1:${server.address().port}/?demo=1&view=health`);
    await page.locator("#process-identity").getByText(/2481/).waitFor();
    assert.match(await page.locator("#investigation-status").textContent(), /Not started/);
    assert.equal(await page.locator("#investigation-sample").isDisabled(), true);
    for (const symptom of ["fd_leak", "memory_growth", "cpu_quota", "slow_process", "disk_full", "failed_connection"]) {
      await page.selectOption("#investigation-symptom", symptom);
      await page.locator("#investigation-start").click();
      assert.match(await page.locator("#investigation-status").textContent(), /ILLUSTRATIVE.*active.*1\/60.*PID 2481/);
      await page.locator("#investigation-sample").click();
      assert.match(await page.locator("#investigation-comparison").textContent(), /DELTA.*\+2/s);
      assert.equal(await page.locator("#investigation-chart svg circle").count(), 2);
      assert.match(await page.locator("#investigation-hypotheses").textContent(), /Hypothesis:.*Evidence:.*Next verification:/s);
      assert.equal(await page.locator("#investigation-error").isHidden(), true);
      await page.locator("#investigation-stop").click();
    }
    const downloadEvent = page.waitForEvent("download"); await page.locator("#investigation-export").click();
    const download = await downloadEvent;
    const exported = JSON.parse(await readFile(await download.path(), "utf8"));
    assert.equal(exported.redaction.default, true);
    assert.equal(exported.identity.process.pid, 2481);
    assert.equal(exported.samples.length, 2);
    assert.equal("scope" in exported.samples[0].metrics[0], false);
    assert.equal("findings" in exported.samples[0], false);
    assert.equal("terminal" in exported, false);
    const secret = "manual-secret-DO-NOT-EXPORT";
    await page.locator("#investigation-note").fill(secret);
    await page.locator("#investigation-save-conclusion").click();
    assert.match(await page.locator("#investigation-notes").textContent(), /MANUAL conclusion.*sample #2/s);
    let event = page.waitForEvent("download"); await page.locator("#investigation-export").click();
    assert.equal((await readFile(await (await event).path(), "utf8")).includes(secret), false);
    await page.locator("#investigation-include-notes").check();
    event = page.waitForEvent("download"); await page.locator("#investigation-export").click();
    const withNotes = JSON.parse(await readFile(await (await event).path(), "utf8"));
    assert.equal(withNotes.annotations_included, true);
    assert.equal(withNotes.annotations[0].text, secret);
    assert.match(withNotes.redaction.note, /UNREDACTED/);
    validateImport(JSON.stringify(withNotes));
    const malicious = structuredClone(exported);
    malicious.hypotheses[0].next_verification = "<img src=x onerror=window.importExecuted=true>";
    await page.locator("#investigation-import").setInputFiles({ name: "offline.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(malicious)) });
    await page.locator("#investigation-status").getByText(/OFFLINE/, { exact: false }).waitFor();
    assert.equal(await page.locator("#investigation-hypotheses img").count(), 0);
    assert.equal(await page.evaluate(() => window.importExecuted), undefined);
    assert.equal(await page.locator("#investigation-hypotheses").getByText("Prepare verification in terminal").isDisabled(), true);
    assert.equal(await page.locator("#investigation-start").isDisabled(), true);
    await page.locator("#investigation-return").click();
    assert.match(await page.locator("#investigation-notes").textContent(), new RegExp(secret));
    const rejected = { ...exported, command: "sh" };
    await page.locator("#investigation-import").setInputFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(rejected)) });
    await page.locator("#investigation-error").getByText(/unknown field command/).waitFor();
    assert.match(await page.locator("#investigation-status").textContent(), /ILLUSTRATIVE/);
    await page.locator("#investigation-periodic").check();
    await page.locator("#investigation-interval").fill("1"); await page.locator("#investigation-duration").fill("6"); await page.locator("#investigation-count").fill("3");
    await page.locator("#investigation-start").click();
    assert.equal(await page.locator("#investigation-sample").isDisabled(), true);
    await page.waitForFunction(() => document.querySelector("#investigation-status").textContent.includes("stopped · 3/3"), null, { timeout: 5000 });
    await page.locator("#investigation-start").click(); await page.locator("#investigation-stop").click();
    await page.waitForTimeout(1200);
    assert.match(await page.locator("#investigation-status").textContent(), /stopped.*1\/3/);
    assert.deepEqual(calls, []);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
});
