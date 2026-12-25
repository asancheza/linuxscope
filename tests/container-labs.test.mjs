import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import test from "node:test";

const binary = new URL("../target/debug/linuxscope", import.meta.url).pathname;
const enabled = process.env.LINUXSCOPE_NATIVE_LABS === "1";

test("native disposable labs reach actual failure thresholds and remove only their own container", {
  skip: !enabled, timeout: 180000,
}, async () => {
  for (const family of ["fd-exhaustion", "zombies", "deleted-open", "cpu-throttling"]) {
    const child = spawn(binary, ["lab-container", family, "--allow-container", "--hold", "2"],
      { env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let errors = "";
    let id;
    let config;
    let inspectionError;
    child.stderr.on("data", (bytes) => { errors += bytes; });
    child.stdout.on("data", (bytes) => {
      output += bytes;
      id ??= output.match(/Only container ([a-f0-9]{64}) is owned/)?.[1];
      if (id && !config && !inspectionError && output.includes('"event": "started"')) {
        try {
          config = JSON.parse(execFileSync("docker", ["inspect", id], { encoding: "utf8", timeout: 15000 }))[0];
        } catch (error) { inspectionError = error; }
      }
    });
    const code = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", resolve);
    });
    assert.equal(code, 0, `${family}: ${errors}\n${output}`);
    assert.ok(id, output);
    assert.ifError(inspectionError);
    assert.ok(config, "inspect the actual running owned container, not source constants");
    assert.equal(config.Config.User, "65534:65534");
    assert.equal(config.HostConfig.NetworkMode, "none");
    assert.equal(config.HostConfig.Privileged, false);
    assert.equal(config.HostConfig.ReadonlyRootfs, true);
    assert.equal(config.HostConfig.Memory, 64 * 1024 * 1024);
    assert.equal(config.HostConfig.MemorySwap, 64 * 1024 * 1024);
    assert.equal(config.HostConfig.NanoCpus, 250000000);
    assert.equal(config.HostConfig.PidsLimit, 32);
    assert.equal(config.HostConfig.Init, true);
    assert.ok(config.HostConfig.AutoRemove);
    assert.ok(config.HostConfig.CapDrop.includes("ALL"));
    assert.ok(config.HostConfig.SecurityOpt.some((value) => value.startsWith("no-new-privileges")));
    assert.ok(!config.HostConfig.Binds?.length);
    assert.ok(config.Mounts.every((mount) => mount.Type === "tmpfs"), "no image-declared or persistent volumes");
    const events = output.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line));
    assert.ok(events.some((event) => event.event === "complete"));
    const observed = events.find((event) => event.event === ({
      "fd-exhaustion": "fd-exhaustion", zombies: "zombie",
      "deleted-open": "deleted-open", "cpu-throttling": "cpu-throttling",
    })[family]);
    assert.ok(observed, output);
    if (family === "fd-exhaustion") {
      assert.equal(observed.errno, 24);
      assert.equal(observed.highest_fd, 63);
      assert.equal(observed.soft_limit, 64);
      assert.ok(events.some((event) => event.open_succeeded === true));
    } else if (family === "zombies") {
      assert.equal(observed.state, "Z");
      assert.ok(events.some((event) => event.wait_exit_status === 23 && event.proc_entry_exists === false));
    } else if (family === "deleted-open") {
      assert.equal(observed.nlink, 0);
      assert.equal(observed.path_exists, false);
      assert.equal(observed.read_after_unlink, "L");
      assert.equal(observed.size_bytes, 1024 * 1024);
      assert.ok(events.some((event) => event.descriptor_closed === true));
    } else {
      assert.ok(observed.interval.nr_throttled > 0);
      assert.ok(observed.interval.throttled_usec > 0);
      assert.ok(observed.process_cpu_seconds / observed.wall_seconds < 0.55);
    }
    assert.throws(() => execFileSync("docker", ["inspect", id],
      { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"] }), /no such object/i);
  }
});

test("missing opt-in never starts a container", { skip: !enabled }, () => {
  assert.throws(() => execFileSync(binary, ["lab-container", "fd-exhaustion"],
    { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"] }), /explicit --allow-container/);
});

test("missing local image fails without pulling or starting a workload", { skip: !enabled }, () => {
  assert.throws(() => execFileSync(binary, ["lab-container", "fd-exhaustion", "--allow-container"],
    { env: { ...process.env, LINUXSCOPE_LAB_IMAGE: "linuxscope:missing-learning-lab-image" },
      encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] }), /no image was pulled/);
});

test("interrupted host CLI still leaves a bounded auto-removed owned container", {
  skip: !enabled, timeout: 35000,
}, async () => {
  const child = spawn(binary, ["lab-container", "zombies", "--allow-container", "--hold", "5"],
    { env: process.env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  let id;
  let interrupted = false;
  child.stderr.resume();
  child.stdout.on("data", (bytes) => {
    output += bytes;
    id ??= output.match(/Only container ([a-f0-9]{64}) is owned/)?.[1];
    if (id && !interrupted && output.includes('"event": "started"')) {
      interrupted = true;
      child.kill("SIGINT");
    }
  });
  await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  assert.ok(interrupted && id, output);
  const deadline = Date.now() + 25000;
  let removed = false;
  while (Date.now() < deadline) {
    try {
      execFileSync("docker", ["inspect", id], { timeout: 3000, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      if (/no such object/i.test(String(error.stderr))) { removed = true; break; }
      throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!removed) execFileSync("docker", ["rm", "--force", id], { timeout: 15000 });
  assert.ok(removed, "container must finish/remove independently after host CLI interruption");
});

test("workload startup failure cleans up its exact created container", {
  skip: !enabled || !process.env.LINUXSCOPE_LAB_NO_PYTHON_IMAGE, timeout: 35000,
}, () => {
  let failure;
  try {
    execFileSync(binary, ["lab-container", "fd-exhaustion", "--allow-container", "--hold", "0"],
      { env: { ...process.env, LINUXSCOPE_LAB_IMAGE: process.env.LINUXSCOPE_LAB_NO_PYTHON_IMAGE },
        encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) { failure = error; }
  assert.ok(failure, "an image without python3 must not report success");
  const id = failure.stdout.match(/Only container ([a-f0-9]{64}) is owned/)?.[1];
  assert.ok(id, failure.stderr);
  assert.match(failure.stderr, /container lab failed/);
  assert.throws(() => execFileSync("docker", ["inspect", id],
    { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"] }), /no such object/i);
});

test("image-declared volumes are rejected before creating a container", {
  skip: !enabled || !process.env.LINUXSCOPE_LAB_VOLUME_IMAGE,
}, () => {
  assert.throws(() => execFileSync(binary, ["lab-container", "deleted-open", "--allow-container"],
    { env: { ...process.env, LINUXSCOPE_LAB_IMAGE: process.env.LINUXSCOPE_LAB_VOLUME_IMAGE },
      encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] }),
  /lab images must not declare volumes/);
});
