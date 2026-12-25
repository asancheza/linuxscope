import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const context = { window: {} };
for (const file of ["course-data.js", "learning-models.js"]) {
  vm.runInNewContext(await readFile(new URL(`../web/${file}`, import.meta.url), "utf8"), context);
}
const course = context.window.LinuxScopeCourse;
const models = context.window.LinuxScopeLearning.models;
const lessons = course.modules.flatMap((module) => module.lessons);

test("all five schematic models require predictions and link to observed evidence views", () => {
  assert.deepEqual(Object.keys(models), ["exec", "faults", "dup-fork", "dns", "boot"]);
  for (const [id, model] of Object.entries(models)) {
    assert.ok(lessons.some((lesson) => lesson.interactiveModel === id), id);
    assert.ok(model.boundary && model.view);
    assert.ok(model.frames.length >= 4);
    for (const frame of model.frames) {
      assert.ok(frame.state && frame.diagram.includes("\n") && frame.prompt);
      assert.ok(frame.choices.length >= 2 && frame.choices[frame.correct] && frame.reason);
    }
  }
  assert.match(models.exec.frames[2].reason, /per descriptor/);
  assert.match(models.faults.frames[1].reason, /does not mean crash or disk read/);
  assert.match(models["dup-fork"].frames[2].reason, /share OFD/);
  assert.match(models.dns.frames[0].reason, /not resolver function internals/);
  assert.match(models.boot.frames[3].reason, /container init/);
});

test("native lab links are explicit CLI opt-ins, separate from read-only lesson commands", () => {
  assert.deepEqual(Object.keys(course.labs), ["fd-exhaustion", "zombies", "deleted-open", "cpu-throttling"]);
  for (const [id, lab] of Object.entries(course.labs)) {
    assert.ok(lessons.some((lesson) => lesson.labs?.includes(id)), id);
    assert.ok(lab.predict && lab.scope && lab.steps.length >= 3 && lab.check.reason);
  }
  assert.match(course.labs["fd-exhaustion"].steps.join(" "), /highest_fd=63/);
  assert.match(course.labs.zombies.steps.join(" "), /wait_exit_status=23/);
  assert.match(course.labs["deleted-open"].steps.join(" "), /nlink=0/);
  assert.match(course.labs["cpu-throttling"].steps.join(" "), /positive nr_throttled/);
  for (const lesson of lessons) {
    for (const command of lesson.commands) assert.doesNotMatch(command.text, /lab-container/);
  }
});

test("new formation exercises distinguish diagnosis from absent proof", () => {
  for (const id of ["locks-contention", "deadlocks-lock-order", "slab-kernel-objects",
    "numa-huge-pages", "journaling-durability", "routing-mtu-retransmissions", "boot-failure-triage"]) {
    const lesson = lessons.find((entry) => entry.id === id);
    assert.ok(lesson, id);
    assert.ok(lesson.model.some((text) => text.includes("Exercise:")), id);
    assert.ok(lesson.check.choices[lesson.check.correct] && lesson.check.reason, id);
  }
});
