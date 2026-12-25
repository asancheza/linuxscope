import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";

const root = new URL("../", import.meta.url);
const script = new URL("scripts/prepare-lab-image.mjs", root).pathname;
const binary = new URL("target/debug/linuxscope", root).pathname;
const base = readFileSync(new URL("scripts/lab-image/Dockerfile", root), "utf8").match(/^FROM (.+)$/m)[1];
const prepared = "linuxscope-labs:python3.12-v1";

function mockPreparation(args, scenario) {
  const directory = mkdtempSync(join(tmpdir(), "linuxscope-prep-test-"));
  try {
    const log = join(directory, "calls.jsonl");
    const docker = join(directory, "docker");
    writeFileSync(docker, `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.LAB_TEST_LOG, JSON.stringify(args) + "\\n");
const scenario = process.env.LAB_TEST_SCENARIO;
if (args[0] === "info") console.log("linux");
else if (args[0] === "pull" || args[0] === "build") console.log("prepared");
else if (args[0] === "run") console.log(scenario === "wrong-version" ? "0.0.0" : "3.12.12");
else if (args[0] === "image") {
  const parent = args[2] === process.env.LAB_TEST_BASE;
  if (parent && scenario === "missing") { console.error("No such image"); process.exit(1); }
  console.log(JSON.stringify([{ Id: "sha256:" + "1".repeat(64), Os: "linux", Architecture: "arm64",
    Config: { User: parent ? "" : "65534:65534",
      Volumes: !parent && scenario === "volumes" ? { "/data": {} } : null,
      Labels: { "org.linuxscope.lab.base": process.env.LAB_TEST_BASE } },
    RootFS: { Layers: [!parent && scenario === "layers" ? "untrusted-layer" : "locked-layer"] } }]));
} else process.exit(1);
`);
    chmodSync(docker, 0o755);
    const result = spawnSync(process.execPath, [script, ...args], {
      encoding: "utf8", timeout: 15000,
      env: { ...process.env, PATH: `${directory}:${process.env.PATH}`, LAB_TEST_LOG: log,
        LAB_TEST_SCENARIO: scenario, LAB_TEST_BASE: base },
    });
    assert.ifError(result.error);
    const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map(JSON.parse) : [];
    return { result, calls };
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

test("image preparation refuses absent/ambiguous consent before calling Docker", () => {
  for (const args of [[], ["--allow-pull"], ["--allow-build", "--unknown"]]) {
    const { result, calls } = mockPreparation(args, "valid");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Explicit preparation only/);
    assert.deepEqual(calls, []);
  }
});

test("missing base never causes an implicit pull or build", () => {
  const { result, calls } = mockPreparation(["--allow-build"], "missing");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /nothing was built/);
  assert.equal(calls.some(([command]) => ["pull", "build", "run"].includes(command)), false);
});

test("explicit preparation only pulls its locked digest and uses an empty/no-network context", () => {
  const { result, calls } = mockPreparation(["--allow-build", "--allow-pull"], "valid");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(calls.find(([command]) => command === "pull"), ["pull", base]);
  const build = calls.find(([command]) => command === "build");
  assert.ok(build.includes("--pull=false") && build.includes("none") && build.includes(prepared));
  assert.match(build.at(-1), /linuxscope-image-/);
  assert.equal(existsSync(build.at(-1)), false, "private build context is cleaned up");
  const probe = calls.find(([command]) => command === "run");
  assert.ok(probe.includes("never") && probe.includes("65534:65534") && probe.includes("--read-only"));
});

test("disagreeing image layers/volumes/version cannot report preparation success", () => {
  for (const scenario of ["layers", "volumes", "wrong-version"]) {
    const { result, calls } = mockPreparation(["--allow-build"], scenario);
    assert.equal(result.status, 1, scenario);
    assert.doesNotMatch(result.stdout, /lab-image-prepared/);
    if (scenario !== "wrong-version") assert.equal(calls.some(([command]) => command === "run"), false);
  }
});

test("prepared image passes real four-family evaluation and verified cleanup", {
  skip: process.env.LINUXSCOPE_NATIVE_LABS !== "1", timeout: 180000,
}, () => {
  for (const family of ["fd-exhaustion", "zombies", "deleted-open", "cpu-throttling"]) {
    const output = execFileSync(binary, ["lab-container", family, "--allow-container", "--hold", "0"],
      { env: { ...process.env, LINUXSCOPE_LAB_IMAGE: prepared }, encoding: "utf8", timeout: 45000 });
    const events = output.split("\n").filter((line) => line.startsWith("{")).map(JSON.parse);
    const result = events.find((event) => event.event === "evaluation");
    assert.equal(result?.status, "passed", output);
    assert.equal(result.family, family);
    assert.ok(result.criteria && result.boundary);
    const id = output.match(/Only container ([a-f0-9]{64}) is owned/)?.[1];
    assert.ok(id);
    assert.throws(() => execFileSync("docker", ["inspect", id],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 15000 }), /no such object/i);
  }
});

test("malicious zero-exit/oversized output images cannot substitute success for bounded evidence", {
  skip: process.env.LINUXSCOPE_NATIVE_LABS !== "1", timeout: 60000,
}, () => {
  const directory = mkdtempSync(join(tmpdir(), "linuxscope-false-lab-"));
  const tag = `linuxscope-false-lab:${basename(directory).toLowerCase()}`;
  const built = [];
  try {
    execFileSync("docker", ["image", "inspect", prepared], { stdio: "ignore" });
    writeFileSync(join(directory, "Dockerfile"),
      `FROM ${prepared}\nCOPY --chmod=0755 fake-python /usr/local/bin/python3\n`);
    for (const [index, payload] of [
      "printf '%s\\n' '{\"event\":\"complete\",\"family\":\"fd-exhaustion\"}'",
      "head -c 300000 /dev/zero",
    ].entries()) {
      const image = `${tag}-${index}`;
      writeFileSync(join(directory, "fake-python"), `#!/bin/sh\nsleep 1\n${payload}\nexit 0\n`);
      execFileSync("docker", ["build", "--pull=false", "--network", "none", "--tag", image, directory],
        { stdio: ["ignore", "pipe", "pipe"], timeout: 30000 });
      built.push(image);
      let failure;
      try {
        execFileSync(binary, ["lab-container", "fd-exhaustion", "--allow-container", "--hold", "0"],
          { env: { ...process.env, LINUXSCOPE_LAB_IMAGE: image }, encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"], timeout: 30000 });
      } catch (error) { failure = error; }
      assert.ok(failure, "the fake python3 exits zero but must fail evaluation");
      assert.match(failure.stderr, index === 0 ? /evaluation.*|five ordered evidence/ : /256 KiB limit/);
      assert.doesNotMatch(failure.stdout, /"status":"passed"/);
      const id = failure.stdout.match(/Only container ([a-f0-9]{64}) is owned/)?.[1];
      assert.ok(id, failure.stdout);
      assert.throws(() => execFileSync("docker", ["inspect", id],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 15000 }), /no such object/i);
    }
  } finally {
    try {
      for (const image of built) execFileSync("docker", ["image", "rm", image], { stdio: ["ignore", "pipe", "pipe"], timeout: 15000 });
    } finally { rmSync(directory, { recursive: true, force: true }); }
  }
});
