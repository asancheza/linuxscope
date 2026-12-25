import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

test("schematic predictions, native prepare-only links and mobile/static isolation", {
  skip: !process.env.PLAYWRIGHT_MODULE, timeout: 120000,
}, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const root = new URL("../web/", import.meta.url);
  const context = { window: {} };
  for (const file of ["course-data.js", "learning-models.js"]) {
    vm.runInNewContext(await readFile(new URL(file, root), "utf8"), context);
  }
  const server = createServer(async (request, response) => {
    const file = new URL(request.url, "http://local").pathname.slice(1) || "index.html";
    if (!/^[a-zA-Z0-9_.-]+$/.test(file)) { response.writeHead(404).end(); return; }
    try {
      const bytes = await readFile(new URL(file, root));
      const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" :
        file.endsWith(".woff2") ? "font/woff2" : file.endsWith(".svg") ? "image/svg+xml" : "text/html";
      response.writeHead(200, { "Content-Type": type }).end(bytes);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const errors = [];
    const requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/api/**", (route) => {
      requests.push(route.request().url());
      return route.fulfill({ status: 500, json: { error: "Course demo must make no native requests" } });
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const lessons = context.window.LinuxScopeCourse.modules.flatMap((module) => module.lessons);
    for (const [id, model] of Object.entries(context.window.LinuxScopeLearning.models)) {
      const lesson = lessons.find((entry) => entry.interactiveModel === id);
      await page.goto(`${origin}/?demo=1&view=learn&lesson=${lesson.id}`);
      const section = page.locator("#course-interactive");
      await section.waitFor();
      const next = section.getByRole("button", { name: "Next state", exact: true });
      assert.ok(await next.isDisabled());
      await section.getByRole("button", { name: model.frames[0].choices[1 - model.frames[0].correct], exact: true }).click();
      assert.match(await section.locator(".learning-feedback").textContent(), /Reconsider/);
      assert.ok(await next.isDisabled(), "incorrect predictions cannot advance the model");
      for (let index = 0; index < model.frames.length; index++) {
        const frame = model.frames[index];
        await section.getByRole("button", { name: frame.choices[frame.correct], exact: true }).click();
        assert.match(await section.locator(".learning-feedback").textContent(), /Supported prediction/);
        if (index < model.frames.length - 1) {
          assert.ok(await next.isEnabled());
          await next.click();
        }
      }
      assert.match(await section.locator(".learning-feedback").textContent(), /not verification of a live machine/);
      assert.ok(await next.isDisabled());
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${id}: mobile overflow`);
      await section.getByRole("button", { name: "Reset model", exact: true }).click();
      assert.ok(await next.isDisabled());
      assert.match(await section.textContent(), /Model state 1/);
      await section.getByRole("button", { name: /Open .* evidence/ }).click();
      assert.ok(await page.locator(`#${model.view}-view`).isVisible());
    }
    for (const lessonId of ["syscalls-errors", "zombies-orphans-reaping", "paths-unlink", "affinity-quota"]) {
      await page.goto(`${origin}/?demo=1&view=learn&lesson=${lessonId}`);
      const lab = page.locator("#course-labs");
      await lab.waitFor();
      await lab.getByRole("button", { name: "Prepare lab command", exact: true }).click();
      assert.match(await page.locator("#terminal-preview").inputValue(), /^linuxscope lab-container [a-z-]+ --allow-container --hold 5$/);
      assert.match(await page.locator("#terminal-command-context").textContent(), /nothing sent or executed/);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, [], "course models and prepare links never issue native APIs in static demo");
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
