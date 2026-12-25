import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE ??
  "/Users/sancheza/.copilot/session-state/fffdd6a5-2678-4b55-91a2-c966b529e630/files/browser-tools/node_modules/playwright/index.mjs").href);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.setContent("<main id='panel'></main>");
  await page.addStyleTag({ content: await readFile(new URL("../web/profiling.css", import.meta.url), "utf8") });
  await page.addScriptTag({ content: await readFile(new URL("../web/profiling.js", import.meta.url), "utf8") });
  await page.evaluate(() => {
    window.calls = [];
    window.mount = window.LinuxScopeProfiling.mount(document.querySelector("#panel"), {
      enabled: true, getIdentity: () => ({ pid: 42, startTicks: "9007199254740993" }),
      api: async (path, body) => {
        window.calls.push({ path, body });
        throw new Error("perf_event_open: Operation not permitted");
      },
    });
  });
  assert.equal(await page.evaluate(() => window.calls.length), 0, "mount must not capture or poll");
  await page.getByRole("combobox").selectOption("off_cpu");
  assert.equal(await page.evaluate(() => window.calls.length), 0, "mode selection must not capture");
  await page.getByRole("button", { name: "Start profile", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Operation not permitted" }).waitFor();
  const calls = await page.evaluate(() => window.calls);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { path: "/api/profile/start", body: {
    pid: 42, start_ticks: "9007199254740993", mode: "off_cpu", duration_ms: 3000, max_samples: 10000, max_output_bytes: 4194304,
  } });
  assert.equal(await page.locator(".profile-frame").count(), 0, "failure must not show fixture");
  await page.evaluate(() => {
    window.mount.dispose();
    window.mount = window.LinuxScopeProfiling.mount(document.querySelector("#panel"), { demo: true });
  });
  assert.equal(await page.locator(".profile-frame").count(), 0);
  await page.getByRole("button", { name: "Show static fixture" }).click();
  assert.ok(await page.locator(".profile-frame").count() > 0);
  assert.match(await page.locator(".profile-status").textContent(), /STATIC FIXTURE/);
  await page.getByRole("combobox").selectOption("off_cpu");
  await page.getByRole("button", { name: "Show static fixture" }).click();
  assert.equal(await page.locator(".profile-group").count(), 3);
  await page.locator(".profile-frame").first().click();
  assert.match(await page.locator(".profile-frame-detail").first().textContent(), /STATIC FIXTURE/);
  await page.evaluate(() => {
    window.mount.dispose();
    window.mount = window.LinuxScopeProfiling.mount(document.querySelector("#panel"), {
      enabled: false, getIdentity: () => ({ pid: 42, startTicks: "1" }),
    });
  });
  assert.equal(await page.getByRole("button", { name: "Start profile", exact: true }).isDisabled(), true);
  assert.match(await page.getByRole("status").textContent(), /--enable-tracing/);
  console.log("profiling UI: explicit initiation, denial, separated fixture flames and opt-in passed");
} finally {
  await browser.close();
}
