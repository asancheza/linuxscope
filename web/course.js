"use strict";

let courseEntries = [];
let courseIndex = -1;

function courseList(parent, values) {
  const list = el("ul", "course-list");
  for (const value of values) list.append(el("li", "", value));
  parent.append(list);
}

function courseSection(id, title) {
  const section = el("section", "course-section");
  section.id = id;
  section.append(el("h3", "", title));
  return section;
}

function courseOpenType(name) {
  if (kernelReport?.type_name !== name) renderKernel(null);
  $("kernel-type-name").value = name;
  setView("kernel");
}

function courseRenderSyllabus() {
  const opened = new Set(all("#course-syllabus details[open]").map((node) => node.dataset.module));
  $("course-syllabus").replaceChildren();
  for (const module of window.LinuxScopeCourse.modules) {
    const section = el("details", "course-module");
    section.dataset.module = module.id;
    section.open = opened.has(module.id) || courseEntries[courseIndex]?.module.id === module.id;
    section.append(el("summary", "", `${module.title} (${module.lessons.length})`));
    const list = el("ol");
    for (const lesson of module.lessons) {
      const item = el("li");
      const button = el("button", "course-lesson-link", lesson.title);
      button.type = "button";
      button.dataset.lessonId = lesson.id;
      if (courseEntries[courseIndex]?.lesson.id === lesson.id) button.setAttribute("aria-current", "step");
      button.addEventListener("click", () => courseShowLesson(lesson.id, true));
      item.append(button); list.append(item);
    }
    section.append(el("p", "subtle", module.outcome), list);
    $("course-syllabus").append(section);
  }
}

function courseShowLesson(id, focus = false) {
  courseIndex = courseEntries.findIndex((entry) => entry.lesson.id === id);
  const container = $("course-lesson");
  container.replaceChildren();
  $("course-previous").disabled = courseIndex <= 0;
  $("course-next").disabled = courseIndex < 0 || courseIndex === courseEntries.length - 1;
  if (courseIndex < 0) {
    text("course-position", "Lesson unavailable");
    container.append(el("h2", "", "This lesson was not found"),
      el("p", "error-notice", "Choose a lesson from the syllabus. No different lesson has been silently substituted."));
    courseRenderSyllabus();
    return;
  }
  const { module, lesson } = courseEntries[courseIndex];
  text("course-position", `Lesson ${courseIndex + 1} of ${courseEntries.length}`);
  const title = el("h2", "", lesson.title);
  title.id = "course-lesson-title";
  title.tabIndex = -1;
  container.append(el("p", "section-label", module.title), title,
    el("p", "course-outcome", `By the end: ${lesson.outcome}`));

  const model = courseSection("course-model", "1. Build the mental model");
  for (const paragraph of lesson.model) model.append(el("p", "", paragraph));
  container.append(model);

  const diagram = courseSection("course-diagram", "2. Follow the relationships");
  const figure = el("figure");
  const drawing = el("pre", "course-diagram", lesson.diagram);
  drawing.tabIndex = 0;
  drawing.setAttribute("aria-label", `Schematic mental model: ${lesson.title}`);
  figure.append(drawing, el("figcaption", "", "Schematic teaching diagram, not a captured kernel graph, live values or a complete implementation."));
  diagram.append(figure); container.append(diagram);
  if (lesson.interactiveModel) {
    if (typeof courseRenderInteractive === "function") courseRenderInteractive(container, lesson.interactiveModel);
    else container.append(el("p", "error-notice", "Interactive teaching models could not be loaded; no live state has been substituted."));
  }

  const observation = courseSection("course-observe", "3. Observe it in LinuxScope");
  courseList(observation, lesson.observe.steps);
  observation.append(el("p", "course-caveat", `Evidence boundary: ${lesson.observe.limit}`));
  const actions = el("div", "course-actions");
  const open = el("button", "button secondary", `Open ${views[lesson.observe.view][0]}`);
  open.type = "button";
  open.dataset.courseView = lesson.observe.view;
  open.addEventListener("click", () => {
    if (lesson.observe.type) courseOpenType(lesson.observe.type);
    else setView(lesson.observe.view);
  });
  actions.append(open);
  for (const type of lesson.types ?? []) {
    const button = el("button", "text-button mono", `${type} layout`);
    button.type = "button";
    button.addEventListener("click", () => courseOpenType(type));
    actions.append(button);
  }
  if (lesson.concept) {
    const button = el("button", "text-button", "Related guided investigation");
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    button.addEventListener("click", () => openConcept(lesson.concept, null, true, button));
    actions.append(button);
  }
  observation.append(actions,
    el("p", "subtle", "Reading this lesson starts no collection. Evidence views may sample read-only data; native tracing, capture, scans and pahole retain their explicit controls."));
  container.append(observation);

  const commands = courseSection("course-commands", "4. Inspect safely in a terminal");
  commands.append(el("p", "", "Reading suggestions only. Check the target, scope and tool availability first. No command is run by this page."));
  for (const command of lesson.commands) {
    const block = el("div", "course-command");
    const code = el("pre", "", command.text);
    code.tabIndex = 0;
    const copy = el("button", "text-button", "Copy");
    copy.type = "button";
    copy.setAttribute("aria-label", `Copy command: ${command.text}`);
    copy.addEventListener("click", () => copyCommand(command.text));
    const prepare = el("button", "text-button", "Prepare in terminal");
    prepare.type = "button";
    prepare.addEventListener("click", () => prepareTerminalCommand(command.text, `Course: ${lesson.title}. ${command.note}`));
    block.append(code, copy, prepare, el("p", "", command.note));
    commands.append(block);
  }
  container.append(commands);
  if (lesson.labs?.length) courseRenderLabs(container, lesson);

  const pitfalls = courseSection("course-pitfalls", "5. Avoid the tempting wrong conclusion");
  courseList(pitfalls, lesson.pitfalls);
  container.append(pitfalls);

  const question = courseSection("course-question", "6. Make a diagnosis, then check your reasoning");
  question.append(el("p", "course-prompt", lesson.question.prompt),
    el("p", "subtle", "Before revealing: what is observed, what is only a hypothesis, and which check would distinguish alternatives?"));
  const answer = el("details", "course-answer");
  answer.append(el("summary", "", "Reveal a reasoned answer"), el("p", "", lesson.question.answer));
  question.append(answer); container.append(question);
  if (lesson.check && typeof courseRenderCheck === "function") courseRenderCheck(container, lesson.check);

  const references = courseSection("course-references", "Read the primary references");
  for (const source of module.references) {
    const link = el("a", "", source.label);
    link.href = source.url; link.target = "_blank"; link.rel = "noopener noreferrer";
    references.append(link);
  }
  container.append(references);
  const link = new URL(location.href);
  link.searchParams.set("view", "learn");
  link.searchParams.set("lesson", lesson.id);
  $("course-permalink").href = link.href;
  if (state.view === "learn") history.replaceState(null, "", link);
  courseRenderSyllabus();
  if (focus) {
    if (matchMedia("(max-width: 900px)").matches) $("course-syllabus-box").open = false;
    title.focus();
  }
}

function courseRenderLabs(parent, lesson) {
  const section = courseSection("course-labs", "Practice in an isolated disposable container");
  section.append(el("p", "course-caveat",
    "Native / CLI opt-in only. This page never runs or records a terminal command. Docker must already be configured with a Linux engine and the explicitly prepared, digest-locked Python image. No automatic install or pull. The public demo cannot observe these labs."));
  const preparation = window.LinuxScopeCourse.labPreparation;
  if (preparation) {
    const details = el("details", "learning-lab");
    details.append(el("summary", "", "Prepare the locked lab image explicitly"),
      el("p", "", preparation.note), el("pre", "", `Default: ${preparation.image}\nLocked base: ${preparation.base}`));
    for (const command of [preparation.localCommand, preparation.fetchCommand]) {
      const code = el("pre", "", command);
      code.tabIndex = 0;
      const copy = el("button", "text-button", "Copy preparation command");
      const prepare = el("button", "text-button", "Prepare image command");
      copy.type = prepare.type = "button";
      copy.addEventListener("click", () => copyCommand(command));
      prepare.addEventListener("click", () => prepareTerminalCommand(command,
        "Explicit lab image preparation from the LinuxScope checkout. Review build/pull consent; nothing executes automatically."));
      details.append(code, copy, prepare);
    }
    section.append(details);
  }
  for (const id of lesson.labs) {
    const lab = window.LinuxScopeCourse.labs[id];
    if (!lab) {
      section.append(el("p", "error-notice", `Lab unavailable: ${id}`));
      continue;
    }
    const block = el("article", "learning-lab");
    block.append(el("h4", "", lab.title), el("p", "", `Predict: ${lab.predict}`),
      el("p", "", lab.scope));
    const command = `linuxscope lab-container ${id} --allow-container --hold 5`;
    const code = el("pre", "", command);
    code.tabIndex = 0;
    const copy = el("button", "text-button", "Copy lab command");
    const prepare = el("button", "text-button", "Prepare lab command");
    copy.type = prepare.type = "button";
    copy.addEventListener("click", () => copyCommand(command));
    prepare.addEventListener("click", () => prepareTerminalCommand(command,
      `Native disposable lab: ${lab.title}. Requires your explicit execution; never a host PID lab.`));
    block.append(code, copy, prepare);
    courseList(block, lab.steps);
    block.append(el("h4", "", "Evaluate the result, not just the exit code"));
    courseList(block, lab.evaluation ?? []);
    block.append(el("p", "course-caveat", "The host CLI independently checks ordered measured records, Docker-inspected isolation and exact-ID removal before evaluation passes. A trusted-local image override is not an image attestation; these lab results do not diagnose a different host workload."));
    block.append(el("p", "course-caveat",
      "Container PIDs are not desktop-host PIDs. Use only the exact owned container ID printed by this run. The CLI limits CPU, memory, tasks, FDs and lifetime; network and host mounts are disabled. Never run this workload directly on the host."));
    if (typeof courseRenderCheck === "function") courseRenderCheck(block, lab.check, `lab-check-${id}`);
    section.append(block);
  }
  parent.append(section);
}

function initializeCourse() {
  const catalog = window.LinuxScopeCourse;
  if (!catalog?.modules?.length) {
    $("course-lesson").append(el("p", "error-notice", "The English curriculum could not be loaded. No lesson data has been substituted."));
    return;
  }
  courseEntries = catalog.modules.flatMap((module) => module.lessons.map((lesson) => ({ module, lesson })));
  if (!courseEntries.length || courseEntries.some(({ lesson }) => !Object.hasOwn(views, lesson.observe.view))) {
    $("course-lesson").append(el("p", "error-notice", "The curriculum contains an unavailable evidence view. Lesson navigation is disabled."));
    courseEntries = [];
    return;
  }
  text("course-introduction", catalog.introduction);
  text("course-safety", catalog.safety);
  text("course-count", `${catalog.modules.length} modules / ${courseEntries.length} lessons / English`);
  text("course-source", demo ? "Demo / no host access" : "Static course");
  $("course-previous").addEventListener("click", () => {
    if (courseIndex > 0) courseShowLesson(courseEntries[courseIndex - 1].lesson.id, true);
  });
  $("course-next").addEventListener("click", () => {
    if (courseIndex >= 0 && courseIndex < courseEntries.length - 1) courseShowLesson(courseEntries[courseIndex + 1].lesson.id, true);
  });
  if (matchMedia("(max-width: 900px)").matches) $("course-syllabus-box").open = false;
  courseShowLesson(new URLSearchParams(location.search).get("lesson") ?? courseEntries[0].lesson.id);
}
