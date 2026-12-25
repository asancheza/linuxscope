import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const modulePath = process.env.PLAYWRIGHT_MODULE;
test("health coverage, contextual cases, keyboard/mobile and stale PID responses", { skip: !modulePath }, async () => {
  const { chromium } = await import(modulePath);
  const root = new URL("../web/", import.meta.url);
  const context = { window: {}, structuredClone };
  vm.runInNewContext(await readFile(new URL("demo-data.js", root), "utf8"), context);
  const fixture = context.window.LinuxScopeDemo;
  const files = ["index.html", "app.js", "terminal.js", "investigation.js", "profiling.js", "profiling.css", "learning-models.js", "learning.css", "demo-data.js", "kernel-types-examples.js", "health.js", "health-catalog.js", "course-data.js", "course.js", "style.css", "favicon.svg", "InterVariable.woff2"];
  const assets = new Map(await Promise.all(files.map(async (file) => [file, await readFile(new URL(file, root))])));
  const server = createServer((request, response) => {
    const file = new URL(request.url, "http://local").pathname.slice(1) || "index.html";
    if (!assets.has(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { "Content-Type": file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : file.endsWith(".woff2") ? "font/woff2" : file.endsWith(".svg") ? "image/svg+xml" : "text/html" }).end(assets.get(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const calls = [];
    await page.route("**/api/**", (route) => {
      calls.push(route.request().url());
      return route.fulfill({ status: 500, json: { error: "No native API in demo" } });
    });
    await page.goto(`${origin}/?demo=1&view=health`);
    await page.locator("#health-findings summary").first().waitFor();
    assert.match(await page.locator("#health-source").textContent(), /ILLUSTRATIVE.*PID 2481/);
    await page.locator("#health-findings summary").first().click();
    await page.getByRole("button", { name: "Guided investigation", exact: true }).first().click();
    await page.locator("#concept-dialog").waitFor();
    assert.match(await page.locator("#concept-content").textContent(), /STATIC GUIDED CASE.*symptom-to-evidence/s);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#concept-dialog").evaluate((node) => node.open), false);
    assert.equal(await page.getByRole("button", { name: "Guided investigation", exact: true }).first().evaluate((node) => document.activeElement === node), true);
    await page.selectOption("#health-severity", "critical");
    assert.match(await page.locator("#health-findings").textContent(), /No findings match.*Other severities/);
    await page.selectOption("#health-severity", "all");
    await page.locator(".health-cases > summary").click();
    assert.equal(await page.locator("#health-case-links button").count(), 10);
    for (const button of await page.locator("#health-case-links button").all()) {
      await button.click();
      assert.equal(await page.locator("#concept-content .guided-case[open]").count(), 1);
      assert.doesNotMatch(await page.locator("#concept-title").textContent(), /unavailable/i);
      await page.keyboard.press("Escape");
    }
    await page.locator('[data-view="memory"]').first().click();
    await page.locator('#memory-view [data-concept="memory"]').first().click();
    assert.match(await page.locator("#concept-content").textContent(), /RSS|resident/);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#menu-toggle").click();
    await page.locator('.nav-item[data-view="health"]').click();
    await page.locator('#health-case-links [data-concept="permissions"]').click();
    assert.ok(await page.locator("#concept-dialog").evaluate((node) => node.scrollWidth <= node.clientWidth));
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.getElementById("concept-dialog").contains(document.activeElement)), true);
    await page.keyboard.press("Escape");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(calls, [], "all demo concepts and guided cases must avoid native APIs");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.unroute("**/api/**");

    let releaseOld;
    let oldStarted;
    const oldRequest = new Promise((resolve) => { oldStarted = resolve; });
    const release = new Promise((resolve) => { releaseOld = resolve; });
    const requests = [];
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      requests.push({ path: url.pathname, method: request.method() });
      let data;
      const pid = Number(url.searchParams.get("pid")) || null;
      if (url.pathname === "/api/snapshot") data = fixture.snapshot(pid);
      else if (url.pathname === "/api/explain") data = { text: fixture.explanation };
      else if (url.pathname === "/api/capabilities") data = {};
      else if (url.pathname === "/api/health") {
        data = fixture.health(pid);
        if (pid === fixture.defaultPid) {
          data.findings[0].title = "STALE lifetime result MUST NOT render";
          oldStarted();
          await release;
        } else {
          data.findings = [];
          data.coverage = ["unknown", "denied", "unsupported", "not_selected", "partial"].map((status) => ({ concept_id: "permissions", status, scope: "test fixture", detail: `${status} evidence` }));
        }
      } else return route.fulfill({ status: 422, json: { error: "Unexpected collection in focused health test" } });
      await route.fulfill({ json: data });
    });
    await page.goto(`${origin}/?view=health`);
    await page.locator("#health-findings").getByText(/No rule findings/).waitFor();
    for (const status of ["unknown", "denied", "unsupported", "not selected", "partial"]) {
      assert.ok((await page.locator("#health-coverage").textContent()).includes(status));
    }
    assert.match(await page.locator("#health-summary").textContent(), /not a system-health certificate/);
    await page.selectOption("#pid-select", String(fixture.defaultPid));
    await oldRequest;
    const other = fixture.snapshot(null).processes.find((entry) => entry.pid !== fixture.defaultPid);
    await page.selectOption("#pid-select", String(other.pid));
    assert.doesNotMatch(await page.locator("#health-findings").textContent(), /STALE/);
    releaseOld();
    await page.locator("#health-source").filter({ hasText: `PID ${other.pid} /` }).waitFor();
    assert.doesNotMatch(await page.locator("#health-findings").textContent(), /STALE/);
    assert.ok(requests.every((entry) => entry.method === "GET"));
    assert.ok(requests.every((entry) => !entry.path.includes("start") && !entry.path.includes("scan")));
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
