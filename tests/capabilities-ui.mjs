import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE ??
  "/Users/sancheza/.copilot/session-state/fffdd6a5-2678-4b55-91a2-c966b529e630/files/browser-tools/node_modules/playwright/index.mjs").href);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.setContent("<main id='panel'></main>");
  await page.addScriptTag({ content: await readFile(new URL("../web/capabilities.js", import.meta.url), "utf8") });
  await page.evaluate(() => {
    window.calls = [];
    window.panel = window.LinuxScopeCapabilities.mount(document.querySelector("#panel"), {
      api: async (path, body) => { window.calls.push({ path, body }); throw new Error("read-only query denied"); },
    });
  });
  assert.equal(await page.evaluate(() => window.calls.length), 0);
  await page.getByRole("button", { name: "Run read-only diagnostics" }).click();
  await page.getByRole("status").filter({ hasText: "query denied" }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.calls), [{ path: "/api/capabilities/probe", body: {} }]);
  assert.equal(await page.locator(".capabilities-check").count(), 0);
  assert.match(await page.getByRole("status").textContent(), /No fixture fallback/);
  await page.evaluate(() => {
    window.panel.dispose();
    window.panel = window.LinuxScopeCapabilities.mount(document.querySelector("#panel"), { demo: true });
  });
  assert.equal(await page.locator(".capabilities-check").count(), 0);
  await page.getByRole("button", { name: "Show static diagnostics fixture" }).click();
  assert.equal(await page.locator(".capabilities-check").count(), 3);
  assert.match(await page.getByRole("status").textContent(), /STATIC ILLUSTRATIVE/);
  assert.equal(await page.locator(".capabilities-available").count(), 1);
  assert.equal(await page.locator(".capabilities-unknown").count(), 1);
  assert.match(await page.locator(".capabilities-panel").textContent(), /Installed ≠ usable/);
  await page.evaluate(() => {
    window.panel.dispose();
    window.panel = window.LinuxScopeCapabilities.mount(document.querySelector("#panel"), {
      api: async () => ({ schema_version: 1, source: "explicit_read_only_probe", runtime: "linux",
        observed_unix_ms: "1", scope: "Current process only; no capture",
        checks: [{ id: "perf_on_cpu", status: "unknown", scope: "No capture performed",
          evidence: { sample: "<img src=x onerror='window.injected=true'>" }, blockers: ["Installed is not usable"] }],
        semantics: ["No attach"] }),
    });
  });
  await page.getByRole("button", { name: "Run read-only diagnostics" }).click();
  await page.locator(".capabilities-unknown").waitFor();
  assert.equal(await page.locator(".capabilities-output img").count(), 0);
  assert.match(await page.locator(".capabilities-output").textContent(), /<img/);
  assert.equal(await page.evaluate(() => window.injected), undefined);
  console.log("capabilities UI: explicit probes, scoped states and no fallback passed");
} finally { await browser.close(); }
