import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const modulePath = process.env.PLAYWRIGHT_MODULE;
test("browser investigation controls, frozen sessions and demo isolation", { skip: !modulePath }, async () => {
  const { chromium } = await import(modulePath);
  const root = new URL("../web/", import.meta.url);
  const context = { window: {}, structuredClone };
  vm.runInNewContext(await readFile(new URL("demo-data.js", root), "utf8"), context);
  const fixture = context.window.LinuxScopeDemo;
  vm.runInNewContext(await readFile(new URL("kernel-types-examples.js", root), "utf8"), context);
  const kernelExamples = context.window.LinuxScopeKernelTypeExamples;
  vm.runInNewContext(await readFile(new URL("course-data.js", root), "utf8"), context);
  const lessons = context.window.LinuxScopeCourse.modules.flatMap((module) => module.lessons);
  const assets = new Map(await Promise.all(["index.html", "app.js", "demo-data.js", "kernel-types-examples.js", "health.js", "health-catalog.js", "course-data.js", "course.js", "style.css", "favicon.svg", "InterVariable.woff2"]
    .map(async (file) => [file, await readFile(new URL(file, root))])));
  const server = createServer((request, response) => {
    const file = new URL(request.url, "http://local").pathname.slice(1) || "index.html";
    if (!assets.has(file)) { response.writeHead(404).end(); return; }
    const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : file.endsWith(".woff2") ? "font/woff2" : file.endsWith(".svg") ? "image/svg+xml" : "text/html";
    response.writeHead(200, { "Content-Type": type }).end(assets.get(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const apiRequests = [];
    await page.route("**/api/**", (route) => {
      apiRequests.push(route.request().url());
      return route.fulfill({ status: 500, json: { error: "Demo must not access APIs" } });
    });
    await page.goto(`${origin}/?demo=1&view=traffic`);
    await page.locator('[data-view="sockets"]').first().click();
    await page.locator("#socket-rows button:enabled").first().click();
    assert.ok(await page.locator("#traffic-inode").inputValue());
    await page.locator("#traffic-start").click();
    await page.locator("#traffic-report").getByText("packets", { exact: false }).first().waitFor();
    await page.locator("#traffic-stop").click();
    assert.match(await page.locator("#traffic-status").textContent(), /completed/);
    await page.locator("#refresh").click();
    assert.match(await page.locator("#traffic-status").textContent(), /completed/);
    await page.selectOption("#traffic-scope", "namespace_endpoint");
    await page.locator("#traffic-endpoint-address").fill("192.0.2.53");
    await page.locator("#traffic-start").click();
    assert.match(await page.locator("#traffic-report").textContent(), /ANY process/);
    await page.locator("#traffic-stop").click();
    await page.locator('[data-view="trace"]').first().click();
    await page.locator("#trace-start").click();
    await page.locator("#trace-report table").waitFor();
    await page.locator("#trace-stop").click();
    await page.locator('[data-view="disk"]').first().click();
    await page.locator("#storage-browse").click();
    await page.locator("#storage-browser").getByText("example.log", { exact: true }).first().waitFor();
    await page.locator("#storage-scan").click();
    assert.match(await page.locator("#storage-scan-result").textContent(), /partial scan/);
    await page.locator('[data-view="resolver"]').first().click();
    await page.locator("#resolver-policy").filter({ hasText: "files" }).waitFor();
    assert.match(await page.locator("#resolver-report").textContent(), /NOT an observed timeline/);
    await page.locator('[data-view="boot"]').first().click();
    await page.locator("#boot-unit").fill("example.service");
    await page.locator("#boot-load").click();
    await page.locator("#boot-stages").getByRole("heading", { name: /Firmware/ }).waitFor();
    await page.locator("#boot-report button").first().click();
    assert.equal(await page.locator("#pid-select").inputValue(), String(fixture.defaultPid));
    await page.locator("#theme-toggle").click();
    assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
    await page.locator('.nav-item[data-view="kernel"]').click();
    await page.locator("#kernel-current").filter({ hasText: "task_struct" }).waitFor();
    assert.match(await page.locator("#kernel-status").textContent(), /RECORDED EXAMPLE.*NOT YOUR KERNEL/);
    assert.equal(await page.locator("#kernel-layout").textContent(), kernelExamples.task_struct.command.stdout);
    await page.locator("#kernel-member-filter").fill("mm_struct");
    await page.locator('#kernel-member-rows button[data-kernel-type="mm_struct"]').first().click();
    await page.locator("#kernel-current").filter({ hasText: "mm_struct" }).waitFor();
    await page.locator("#kernel-back").click();
    await page.locator("#kernel-current").filter({ hasText: "task_struct" }).waitFor();
    await page.locator("#kernel-type-name").fill("no_recorded_example");
    await page.locator("#kernel-load").click();
    await page.locator("#kernel-error").filter({ hasText: "no recorded demo example" }).waitFor();
    assert.equal(await page.locator("#kernel-content").isVisible(), false);
    await page.locator('[data-kernel-type="inode"]').first().click();
    await page.locator("#kernel-current").filter({ hasText: "inode" }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "kernel layout must not overflow mobile viewport");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator("#page-title").click();
    await page.keyboard.press("k");
    assert.equal(await page.locator("#kernel-view").isVisible(), true);
    await page.locator('.nav-item[data-view="learn"]').click();
    assert.equal(await page.locator("#course-count").textContent(),
      `${context.window.LinuxScopeCourse.modules.length} modules / ${lessons.length} lessons / English`);
    assert.equal(await page.locator(".topbar").isVisible(), false);
    assert.equal(await page.locator("#demo-notice").isVisible(), false);
    assert.equal(await page.locator("#course-source").textContent(), "Demo / no host access");
    await page.locator(".course-safety > summary").click();
    assert.equal(await page.locator("#course-safety").isVisible(), true);
    await page.locator(".course-safety > summary").click();
    for (let index = 0; index < lessons.length; index++) {
      assert.equal(await page.locator("#course-lesson-title").textContent(), lessons[index].title);
      assert.equal(await page.locator("#course-lesson .course-section").count(), 7);
      assert.equal(await page.locator("#course-diagram pre").textContent(), lessons[index].diagram);
      assert.equal(await page.locator(".course-answer").evaluate((node) => node.open), false);
      await page.locator(".course-answer > summary").click();
      assert.equal(await page.locator(".course-answer > p").textContent(), lessons[index].question.answer);
      if (index < lessons.length - 1) {
        await page.locator("#course-next").click();
        assert.equal(await page.evaluate(() => document.activeElement.id), "course-lesson-title");
      }
    }
    assert.equal(await page.locator("#course-next").isDisabled(), true);
    await page.locator('[data-lesson-id="fd-ofd-inode"]').click();
    assert.equal(new URL(page.url()).searchParams.get("lesson"), "fd-ofd-inode");
    await page.locator("#course-observe").getByRole("button", { name: "Related guided investigation" }).click();
    await page.locator("#concept-dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#course-observe").getByRole("button", { name: "file layout", exact: true }).click();
    await page.locator("#kernel-current").filter({ hasText: "struct / union file" }).waitFor();
    await page.locator('.nav-item[data-view="learn"]').click();
    assert.equal(await page.locator("#course-lesson-title").textContent(), "FD -> open file description -> inode");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#menu-toggle").click();
    await page.locator('.nav-item[data-view="overview"]').click();
    assert.equal(await page.locator(".page-heading").evaluate((node) => node.classList.contains("sr-only")), false);
    assert.equal(await page.locator("#demo-notice").isVisible(), true);
    await page.locator("#menu-toggle").click();
    await page.locator('.nav-item[data-view="learn"]').click();
    await page.locator("#course-next").click();
    assert.equal(await page.locator("#course-syllabus-box").evaluate((node) => node.open), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "course reader must not overflow mobile viewport");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${origin}/?demo=1&view=learn&lesson=dns-nss`);
    await page.locator("#course-lesson-title").filter({ hasText: "hostname lookup" }).waitFor();
    const lessonTop = await page.locator("#course-lesson-title").evaluate((node) => node.getBoundingClientRect().top);
    assert.ok(lessonTop >= 0 && lessonTop < 180, "desktop course should open directly on the lesson, not a header");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.locator("#course-lesson-title").waitFor();
    const mobileLessonTop = await page.locator("#course-lesson-title").evaluate((node) => node.getBoundingClientRect().top);
    assert.ok(mobileLessonTop >= 0 && mobileLessonTop < 230, `mobile navigation and syllabus must leave the lesson above the fold, got ${mobileLessonTop}px`);
    assert.equal(await page.locator("#menu-toggle").isVisible(), true);
    await page.setViewportSize({ width: 1280, height: 900 });
    assert.deepEqual(apiRequests, []);
    await page.goto(`${origin}/?view=learn&lesson=cgroup-scopes`);
    await page.locator("#course-lesson-title").filter({ hasText: "Cgroups constrain" }).waitFor();
    await page.waitForTimeout(3200);
    assert.ok(apiRequests.every((url) => ["/api/explain", "/api/capabilities"].includes(new URL(url).pathname)),
      "reading the native course must not collect snapshots, health, tracing or capture");
    assert.equal(await page.locator("#mode-badge").textContent(), "STATIC COURSE");
    await page.goto(`${origin}/?demo=1&view=learn&lesson=missing-lesson`);
    await page.locator("#course-lesson h2").filter({ hasText: "not found" }).waitFor();
    assert.equal(await page.locator("#course-next").isDisabled(), true);
    await page.unroute("**/api/**");

    const mutations = [];
    let active = null;
    let reusedPid = null;
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      let data;
      if (request.method() === "POST") mutations.push(url.pathname);
      if (url.pathname === "/api/snapshot") {
        data = fixture.snapshot(Number(url.searchParams.get("pid")) || null);
        if (reusedPid != null) {
          for (const process of data.processes) if (process.pid === reusedPid) process.start_ticks++;
          if (data.selected?.process.pid === reusedPid) data.selected.process.start_ticks++;
        }
      }
      else if (url.pathname === "/api/explain") data = { text: fixture.explanation };
      else if (url.pathname === "/api/capabilities") data = { capture_enabled: true, tracing_enabled: true, storage_root: ".", capture_note: "test fixture", tracing_note: "test fixture" };
      else if (url.pathname === "/api/traffic/start") {
        const body = request.postDataJSON();
        assert.equal(body.start_ticks, String(fixture.snapshot(body.pid).selected.process.start_ticks));
        active = { status: "running", identity: { pid: body.pid, start_ticks: body.start_ticks }, packets: [{ index: 1, elapsed_us: 10, wire_len: 64, direction: "outgoing", layers: [{ name: "TCP", fields: { destination_port: "8080" } }] }] };
        data = active;
      } else if (url.pathname === "/api/traffic/stop") { active.status = "stopped"; data = active; }
      else if (url.pathname === "/api/traffic") data = active;
      else return route.fulfill({ status: 422, json: { error: "Explicit test collection error" } });
      return route.fulfill({ json: data });
    });
    await page.goto(`${origin}/?view=traffic`);
    await page.locator("#mode-badge").filter({ hasText: "LIVE" }).waitFor();
    assert.deepEqual(mutations, []);
    await page.selectOption("#pid-select", String(fixture.defaultPid));
    await page.locator("#traffic-start").click();
    await page.locator("#traffic-status").filter({ hasText: "running" }).waitFor();
    await page.locator("#traffic-stop").click();
    await page.locator("#traffic-status").filter({ hasText: "stopped" }).waitFor();
    const frozen = await page.locator("#traffic-report").textContent();
    const other = fixture.snapshot(null).processes.find((p) => p.pid !== fixture.defaultPid);
    await page.selectOption("#pid-select", String(other.pid));
    await page.locator("#refresh").click();
    await page.waitForTimeout(3200);
    assert.equal(await page.locator("#traffic-report").textContent(), frozen);
    await page.locator("#traffic-report > details").last().locator("summary").first().click();
    assert.match(await page.locator("#traffic-report").textContent(), /8080/);
    await page.locator('[data-view="trace"]').first().click();
    await page.locator("#trace-start").click();
    await page.locator("#trace-error").waitFor();
    assert.match(await page.locator("#trace-error").textContent(), /Explicit test collection error/);
    reusedPid = other.pid;
    await page.locator("#refresh").click();
    await page.locator("#process-identity").filter({ hasText: "lifetime unavailable/changed" }).waitFor();
    const mutationCount = mutations.length;
    await page.locator('[data-view="traffic"]').first().click();
    await page.locator("#traffic-start").click();
    await page.locator("#traffic-error").filter({ hasText: "lifetime ended or changed" }).waitFor();
    assert.equal(mutations.length, mutationCount, "PID reuse must not silently retarget capture");
    assert.equal(await page.locator("#traffic-report").textContent(), frozen);

    let releaseKernel;
    let startKernel;
    const kernelStarted = new Promise((resolve) => { startKernel = resolve; });
    const kernelRelease = new Promise((resolve) => { releaseKernel = resolve; });
    await page.route("**/api/kernel-types?*", async (route) => {
      const name = new URL(route.request().url()).searchParams.get("name");
      if (name === "task_struct") { startKernel(); await kernelRelease; }
      const data = structuredClone(kernelExamples[name]);
      if (!data) return route.fulfill({ status: 422, json: { error: "Explicit pahole failure; no layout" } });
      if (name === "inode") data.members[0].declaration = '<img src=x onerror="window.kernelInjection=true">';
      return route.fulfill({ json: data });
    });
    await page.locator('.nav-item[data-view="kernel"]').click();
    assert.equal(await page.locator("#kernel-content").isVisible(), false, "live inspection must be explicit, not a demo fallback");
    await page.locator("#kernel-load").click();
    await kernelStarted;
    await page.locator('[data-kernel-type="inode"]').first().click();
    await page.locator("#kernel-current").filter({ hasText: "inode" }).waitFor();
    const oldResponse = page.waitForResponse((response) => response.url().endsWith("kernel-types?name=task_struct"));
    releaseKernel();
    await oldResponse;
    assert.match(await page.locator("#kernel-current").textContent(), /inode/);
    assert.equal(await page.locator("#kernel-layout").textContent(), kernelExamples.inode.command.stdout);
    assert.equal(await page.locator("#kernel-member-rows img").count(), 0);
    assert.equal(await page.evaluate(() => window.kernelInjection), undefined);
    await page.locator("#kernel-type-name").fill("missing_type");
    await page.locator("#kernel-load").click();
    await page.locator("#kernel-error").filter({ hasText: "Explicit pahole failure" }).waitFor();
    assert.equal(await page.locator("#kernel-content").isVisible(), false);
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
