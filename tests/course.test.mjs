import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const context = { window: {} };
for (const file of ["course-data.js", "health-catalog.js", "kernel-types-examples.js"]) {
  vm.runInNewContext(await readFile(new URL(`web/${file}`, root), "utf8"), context);
}
const course = context.window.LinuxScopeCourse;

test("the learning path covers all layers with complete lesson flows and working evidence links", async () => {
  assert.deepEqual(Array.from(course.modules, (module) => module.id), [
    "foundations", "boot", "binaries", "tasks", "scheduling", "memory", "vfs-storage", "network", "isolation", "investigation",
  ]);
  const html = await readFile(new URL("web/index.html", root), "utf8");
  const views = new Set([...html.matchAll(/data-view="([^"]+)"/g)].map((match) => match[1]));
  const concepts = new Set(context.window.LinuxScopeHealthCatalog.concepts.map((item) => item.id));
  const ids = new Set();
  for (const module of course.modules) {
    assert.ok(module.outcome);
    for (const reference of module.references) assert.equal(new URL(reference.url).protocol, "https:");
    for (const lesson of module.lessons) {
      assert.match(lesson.id, /^[a-z][a-z0-9-]*$/);
      assert.equal(ids.has(lesson.id), false, `duplicate deep link: ${lesson.id}`);
      ids.add(lesson.id);
      assert.ok(lesson.title && lesson.outcome);
      assert.ok(lesson.model.length >= 2 && lesson.model.every((text) => text.trim()), lesson.id);
      assert.ok(lesson.diagram.includes("\n"), lesson.id);
      assert.ok(views.has(lesson.observe.view), lesson.id);
      assert.ok(lesson.observe.steps.length >= 2 && lesson.observe.limit, lesson.id);
      assert.ok(lesson.commands.length && lesson.commands.every((item) => item.text && item.note), lesson.id);
      assert.ok(lesson.pitfalls.length && lesson.question.prompt && lesson.question.answer, lesson.id);
      if (lesson.concept) assert.ok(concepts.has(lesson.concept), lesson.id);
      for (const type of [...(lesson.types ?? []), ...(lesson.observe.type ? [lesson.observe.type] : [])]) {
        assert.ok(context.window.LinuxScopeKernelTypeExamples[type], `missing recorded type link: ${type}`);
      }
    }
  }
  for (const id of ["firmware-bios-uefi", "bootloader-kernel-command-line", "kernel-startup",
    "initramfs-root-transition", "pid-one", "services-targets-readiness", "elf-identity",
    "elf-segments-sections", "exec-image-replacement", "dynamic-linker", "symbols-relocations-debug",
    "runtime-startup-layout", "runnable-versus-running", "sleep-wakeup", "signals-job-control",
    "zombies-orphans-reaping"]) assert.ok(ids.has(id), `missing dedicated lesson: ${id}`);
});

test("course commands remain non-mutating suggestions rather than shell programs", () => {
  const readers = new Set(["uname", "cat", "ls", "head", "readlink", "ps", "grep", "ss", "df", "id", "pahole", "date", "getconf", "lsof", "readelf", "systemctl"]);
  for (const module of course.modules) for (const lesson of module.lessons) for (const { text } of lesson.commands) {
    assert.ok(readers.has(text.split(/\s+/)[0]), `${lesson.id}: ${text}`);
    assert.doesNotMatch(text, /[;><`]|&&|\$\(/, lesson.id);
    if (text.startsWith("pahole ")) assert.doesNotMatch(text, /--btf_encode|--reorganize|(?:^|\s)-[JR](?:\s|$)/);
    if (text.startsWith("systemctl ")) assert.match(text, /^systemctl --no-pager show [a-zA-Z0-9_.@-]+(?: -p [a-zA-Z]+)+$/);
  }
});
