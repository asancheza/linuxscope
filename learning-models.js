"use strict";

// All states below are authored teaching scenarios, never captured kernel objects.
window.LinuxScopeLearning = {
  models: {
    exec: {
      title: "Step through exec image replacement", view: "binary",
      boundary: "Schematic successful exec path, not a complete loader or live pointer inspection. The failed-exec branch is a prediction check.",
      frames: [
        { state: "PID 42 runs shell image A; FD 3 is open and FD 4 has FD_CLOEXEC.", diagram: "PID 42 -> image A\nFD 3 -> file X\nFD 4 (CLOEXEC) -> file Y", prompt: "What does successful execve create?", choices: ["A new PID and parent", "A replacement program image in PID 42"], correct: 1, reason: "Successful exec replaces the calling task's image; it is not fork. Some task attributes change and other threads are terminated." },
        { state: "The kernel validates the executable and prepares the replacement image.", diagram: "execve -> validate ELF / permissions / interpreter\n       -> establish new mappings", prompt: "An early validation failure returns ENOENT. What should the caller assume?", choices: ["The old program continues with a failure result", "A fully running new program exists"], correct: 0, reason: "Ordinary early exec failures return to the existing image. Rare failures after the point of no return have different semantics; this model does not cover them." },
        { state: "The successful transition discards old user mappings and closes FD 4.", diagram: "PID 42 -> image B\nFD 3 -> file X (same reference)\nFD 4 -> closed\nold stack / mappings -> replaced", prompt: "Does retaining FD 3 prove its offset was reset?", choices: ["Yes; all offsets reset at exec", "No; the retained open-file state keeps its offset"], correct: 1, reason: "FD_CLOEXEC is per descriptor. A retained descriptor still refers to its open file description, including its offset; unrelated mappings are replaced." },
        { state: "For a dynamic ELF, the declared interpreter runs before normal application startup.", diagram: "ELF PT_INTERP -> user-space loader\n              -> relocations / runtime initialization\n              -> application", prompt: "Which observation can test the declared loader hypothesis?", choices: ["ELF program headers and actual mapped objects, with scope", "The mere presence of a new PID"], correct: 0, reason: "Binary & ELF reports declared interpreter/segments. Mappings are additional runtime evidence; DT_NEEDED alone is not the resolved transitive dependency graph." },
      ],
    },
    faults: {
      title: "Step through a page fault", view: "memory",
      boundary: "Schematic anonymous demand-zero and copy-on-write examples. No page contents, physical addresses or live page-table entries are read.",
      frames: [
        { state: "A process reserves a writable anonymous region but has not touched its pages.", diagram: "VMA: writable virtual range\nPTE: not present\nRSS: no private page from this untouched range yet", prompt: "Does virtual reservation guarantee resident physical memory?", choices: ["No; residency follows backing and access", "Yes; virtual bytes always equal RAM bytes"], correct: 0, reason: "Virtual extent and resident memory answer different questions. The simplified example excludes prefaulting and huge-page policies." },
        { state: "The first write raises a not-present page fault; access is allowed by the VMA.", diagram: "write -> fault -> permission/backing check\n              -> demand-zero backing -> retry instruction", prompt: "Must this valid anonymous first touch read from disk?", choices: ["Always", "No; a minor fault can allocate/zero a page without storage I/O"], correct: 1, reason: "Fault does not mean crash or disk read. Major-fault classification concerns faults requiring I/O, not all allocation or reclaim delay." },
        { state: "After fork, parent and child initially reference shared private-mapping backing under COW.", diagram: "parent PTE --+-> shared page\nchild PTE ---+\nwrite access -> protection fault", prompt: "What does a child write generally require here?", choices: ["A private copy and an updated child mapping", "An unconditional write into the parent's private data"], correct: 0, reason: "COW permits independent private contents after a write. Both minor-fault growth and private residency can support the hypothesis, not prove every allocation's cause." },
        { state: "An access outside any allowed mapping cannot be resolved by demand paging.", diagram: "invalid address -> no valid mapping\n                -> signal/error path (typically SIGSEGV)", prompt: "Can aggregate fault counters identify this bad instruction?", choices: ["Yes; the total gives its address", "No; instruction/stack evidence needs a separate authorized investigation"], correct: 1, reason: "Memory counters give scoped totals/rates. They do not inspect live pointers or uniquely identify the faulting instruction." },
      ],
    },
    "dup-fork": {
      title: "Step through dup, fork and independent open", view: "graph",
      boundary: "Known creation history in a schematic model. Matching live inode/offset values never proves OFD identity.",
      frames: [
        { state: "Parent opens file X and duplicates FD 3 to FD 8.", diagram: "parent FD 3 --+-> OFD A, offset 0 -> inode X\nparent FD 8 --+", prompt: "Reading one byte through FD 3 then FD 8 returns what?", choices: ["A then B, because the offset is shared", "A then A, because descriptor numbers differ"], correct: 0, reason: "dup adds a reference to the same open file description; the descriptor table entries are distinct but the offset is not." },
        { state: "The parent opens X again as FD 9.", diagram: "FD 3, FD 8 -> OFD A, offset 2 -> inode X\nFD 9       -> OFD B, offset 0 -> inode X", prompt: "FD 9 reads its first byte. Which result follows?", choices: ["C; inode identity forces one offset", "A; independent open creates independent open-file state"], correct: 1, reason: "Inode identity is filesystem-object identity, not open-file-description identity." },
        { state: "fork gives the child its own table with inherited references to OFD A/B.", diagram: "parent FD 3 --+-> OFD A, offset 2\nchild FD 3 ---+\nseparate tables, shared inherited open-file state", prompt: "The child seeks inherited FD 3 to 7. What does the parent observe?", choices: ["Offset 7 through its FD 8", "Offset 2; fork always copies every OFD"], correct: 0, reason: "The inherited descriptors share OFD A. Their file offsets are not copy-on-write memory in either process." },
        { state: "The final pathname is unlinked while references remain.", diagram: "name X -> removed\nFDs -> OFDs -> inode (nlink 0)\nlast reference closes -> possible reclamation", prompt: "Is unlink alone enough to invalidate all these descriptors?", choices: ["Yes", "No; an open reference can keep the object readable"], correct: 1, reason: "Names and open references have separate lifetimes. Live allocated/reclaimable bytes need additional filesystem evidence." },
      ],
    },
    dns: {
      title: "Step through name resolution", view: "resolver",
      boundary: "Schematic files-then-DNS policy, not the actual application's NSS/cache execution. This model sends no DNS traffic.",
      frames: [
        { state: "Application asks for example.test using a resolver; the modeled policy is files then DNS.", diagram: "application -> resolver/runtime\n            -> hosts policy: files dns", prompt: "Does reading that policy establish which source this lookup used?", choices: ["No; it describes possible policy", "Yes; configuration is execution history"], correct: 0, reason: "Actual libc, runtime, cache and NSS action rules matter. LinuxScope reads selected-root configuration, not resolver function internals." },
        { state: "Branch A: a valid local hosts entry satisfies the modeled lookup.", diagram: "files -> matching address -> return\nDNS -> not needed on this branch", prompt: "Must a successful result produce UDP port 53 traffic?", choices: ["Yes", "No; local files/cache can resolve without DNS packets"], correct: 1, reason: "Absence of packets is compatible with local resolution, and can also reflect capture gaps. This frame is a model, not an observed cache hit." },
        { state: "Branch B: no local result, modeled policy continues to a resolver service.", diagram: "files miss -> configured resolver/stub\n           -> optional upstream exchange\n           -> answer or timeout", prompt: "Does resolv.conf's stub address prove the final upstream resolver?", choices: ["No; the stub can forward elsewhere", "Yes; no intermediary is possible"], correct: 0, reason: "Configuration of a local service is a separate layer. Shared-namespace DNS traffic also does not uniquely identify its original caller." },
        { state: "A bounded packet observation is available in the correct network namespace.", diagram: "query/response bytes + timestamp + capture scope\n                     != complete application request", prompt: "Which conclusion is supported by a matching response?", choices: ["Every application request succeeded", "Those captured bytes contain a response; caller use still needs evidence"], correct: 1, reason: "Capture has explicit scope, loss/truncation and timing limits. Connecting a response to application outcome requires correlation." },
      ],
    },
    boot: {
      title: "Step through boot and a failure branch", view: "boot",
      boundary: "Schematic boot chain with a hypothetical missing-root failure. Current-boot observations cannot reconstruct firmware menus or a discarded initramfs.",
      frames: [
        { state: "Firmware selects a loader/kernel path; the loader supplies image, initramfs and arguments.", diagram: "firmware -> selected loader -> kernel entry\n                          + initramfs + arguments", prompt: "Can current /proc/cmdline prove which saved menu entry ran?", choices: ["No; it exposes current arguments, not menu history", "Yes; it is a firmware recording"], correct: 0, reason: "Current kernel identity/arguments are observed evidence. Saved loader configuration can differ from the running selection." },
        { state: "The kernel initializes enough machinery to run early user-space /init.", diagram: "kernel initialization -> initial rootfs -> /init\n                                            (user space)", prompt: "Where do early-init storage utilities run?", choices: ["Always as kernel instructions", "In early user space; they need available early-root code"], correct: 1, reason: "Tools on the not-yet-mounted final root cannot rescue that stage merely by existing there." },
        { state: "Failure branch: early init cannot locate the configured root device.", diagram: "/init -> root discovery -> missing root\n                      -> emergency/failure branch", prompt: "Which evidence distinguishes a bad root identifier from a missing driver?", choices: ["Stage-specific boot logs, arguments and early-image contents", "The current desktop service's FD count"], correct: 0, reason: "Preserve logs and inspect exact failure stage and image provenance. Do not edit boot arguments, rebuild initramfs or reboot just to force a symptom." },
        { state: "Successful branch: prepared root becomes usable; PID 1 transitions into final init.", diagram: "early /init (PID 1) -> root handover / exec\n                    -> final init -> services", prompt: "Does a container application's PID 1 prove this host boot chain?", choices: ["Yes", "No; its namespace starts after the shared kernel has booted"], correct: 1, reason: "Boot evidence must distinguish host/kernel scope from container init. Current service readiness is not a complete retrospective boot timeline." },
      ],
    },
  },
};

function courseRenderInteractive(parent, modelId) {
  const model = window.LinuxScopeLearning.models[modelId];
  if (!model) {
    parent.append(el("p", "error-notice", "The requested schematic model is unavailable."));
    return;
  }
  const section = courseSection("course-interactive", model.title);
  section.append(el("p", "course-caveat", `Schematic / no collection. ${model.boundary}`));
  const body = el("div", "learning-frame");
  const feedback = el("p", "learning-feedback");
  feedback.setAttribute("role", "status");
  feedback.setAttribute("aria-live", "polite");
  const controls = el("div", "course-actions");
  const back = el("button", "button secondary", "Previous state");
  const next = el("button", "button secondary", "Next state");
  const reset = el("button", "text-button", "Reset model");
  const evidence = el("button", "text-button", `Open ${views[model.view][0]} evidence`);
  for (const button of [back, next, reset, evidence]) button.type = "button";
  evidence.addEventListener("click", () => setView(model.view));
  let index = 0;
  const solved = new Set();
  function render() {
    body.replaceChildren();
    feedback.textContent = "";
    const frame = model.frames[index];
    body.append(el("p", "section-label", `Model state ${index + 1} of ${model.frames.length}`),
      el("p", "", frame.state));
    const drawing = el("pre", "course-diagram", frame.diagram);
    drawing.tabIndex = 0;
    body.append(drawing, el("p", "course-prompt", `Predict before advancing: ${frame.prompt}`));
    const choices = el("div", "learning-choices");
    frame.choices.forEach((choice, choiceIndex) => {
      const button = el("button", "button secondary", choice);
      button.type = "button";
      button.addEventListener("click", () => {
        const correct = choiceIndex === frame.correct;
        if (correct) solved.add(index);
        feedback.textContent = `${correct ? "Supported prediction." : "Reconsider this prediction."} ${frame.reason}`;
        next.disabled = !solved.has(index) || index === model.frames.length - 1;
        if (correct && index === model.frames.length - 1) feedback.textContent += " Model complete; this is not verification of a live machine.";
      });
      choices.append(button);
    });
    body.append(choices);
    back.disabled = index === 0;
    next.disabled = !solved.has(index) || index === model.frames.length - 1;
  }
  back.addEventListener("click", () => { index--; render(); });
  next.addEventListener("click", () => { index++; render(); });
  reset.addEventListener("click", () => { index = 0; solved.clear(); render(); });
  controls.append(back, next, reset, evidence);
  section.append(body, feedback, controls);
  parent.append(section);
  render();
}

function courseRenderCheck(parent, check, id = "course-check") {
  const section = courseSection(id, "Check your interpretation");
  section.append(el("p", "course-prompt", check.prompt));
  const feedback = el("p", "learning-feedback");
  feedback.setAttribute("role", "status");
  const choices = el("div", "learning-choices");
  check.choices.forEach((choice, index) => {
    const button = el("button", "button secondary", choice);
    button.type = "button";
    button.addEventListener("click", () => {
      feedback.textContent = `${index === check.correct ? "Supported." : "Not established."} ${check.reason}`;
    });
    choices.append(button);
  });
  section.append(choices, feedback);
  parent.append(section);
}
