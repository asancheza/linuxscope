import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const root = new URL("../web/", import.meta.url);
const context = { window: {} };
vm.runInNewContext(await readFile(new URL("investigation.js", root), "utf8"), context);
const { compare } = context.window.LinuxScopeInvestigation;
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
    assert.deepEqual(calls, []);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
});
