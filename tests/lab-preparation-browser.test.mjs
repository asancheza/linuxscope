import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("locked-image preparation stays a manual preview with visible evaluation criteria", {
  skip: !process.env.PLAYWRIGHT_MODULE, timeout: 60000,
}, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const root = new URL("../web/", import.meta.url);
  const server = createServer(async (request, response) => {
    const file = new URL(request.url, "http://local").pathname.slice(1) || "index.html";
    if (!/^[a-zA-Z0-9_.-]+$/.test(file)) { response.writeHead(404).end(); return; }
    try {
      const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" :
        file.endsWith(".woff2") ? "font/woff2" : file.endsWith(".svg") ? "image/svg+xml" : "text/html";
      response.writeHead(200, { "Content-Type": type }).end(await readFile(new URL(file, root)));
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const requests = [];
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/api/**", (route) => {
      requests.push(route.request().url());
      return route.fulfill({ status: 500, json: { error: "No native requests from the course" } });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/?demo=1&view=learn&lesson=syscalls-errors`);
    const labs = page.locator("#course-labs");
    await labs.getByText("Prepare the locked lab image explicitly", { exact: true }).click();
    const buttons = labs.getByRole("button", { name: "Prepare image command", exact: true });
    await buttons.nth(0).click();
    assert.equal(await page.locator("#terminal-preview").inputValue(), "node scripts/prepare-lab-image.mjs --allow-build");
    assert.match(await page.locator("#terminal-command-context").textContent(), /nothing sent or executed/);
    await buttons.nth(1).click();
    assert.equal(await page.locator("#terminal-preview").inputValue(), "node scripts/prepare-lab-image.mjs --allow-build --allow-pull");
    assert.match(await labs.textContent(), /Actual EMFILE=24/);
    assert.match(await labs.textContent(), /Container exit0 or complete alone is insufficient/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
