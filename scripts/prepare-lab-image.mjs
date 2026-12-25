import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const image = "linuxscope-labs:python3.12-v1";
const recipe = readFileSync(new URL("lab-image/Dockerfile", import.meta.url), "utf8");
const base = recipe.match(/^FROM (python:[^\s]+@sha256:[a-f0-9]{64})$/m)?.[1];

function docker(args, options = {}) {
  const result = spawnSync("docker", args, {
    encoding: "utf8", timeout: 15000, maxBuffer: 1024 * 1024, ...options,
  });
  if (result.error) throw new Error(`Docker unavailable: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`Docker ${args[0]} failed: ${result.stderr?.trim()}`);
  return result.stdout.trim();
}

function inspect(reference) {
  return JSON.parse(docker(["image", "inspect", reference]))[0];
}

function prepare() {
  const args = new Set(process.argv.slice(2));
  if (!args.has("--allow-build") || [...args].some((arg) => !["--allow-build", "--allow-pull"].includes(arg))) {
    throw new Error("Explicit preparation only: node scripts/prepare-lab-image.mjs --allow-build [--allow-pull]. Without --allow-pull the digest-locked base must already be local. No build, pull or workload was started.");
  }
  if (!base) throw new Error("The lab recipe must pin one official Python base digest");
  if (docker(["info", "--format", "{{.OSType}}"]) !== "linux") throw new Error("A configured Linux Docker engine is required");
  if (args.has("--allow-pull")) docker(["pull", base], { timeout: 300000 });
  let parent;
  try { parent = inspect(base); }
  catch (error) { throw new Error(`Locked base is unavailable; nothing was built. Explicitly add --allow-pull to fetch only ${base}. ${error.message}`); }
  if (parent.Os !== "linux") throw new Error("Locked base is not a Linux image");
  const context = mkdtempSync(join(tmpdir(), "linuxscope-image-"));
  try {
    // Empty context: never send the user's checkout or credentials to the builder.
    docker(["build", "--pull=false", "--network", "none", "--file", "-", "--tag", image, context],
      { input: recipe, timeout: 300000 });
  } finally { rmSync(context, { recursive: true, force: true }); }
  const prepared = inspect(image);
  if (prepared.Os !== "linux" || prepared.Config.User !== "65534:65534" ||
      Object.keys(prepared.Config.Volumes ?? {}).length ||
      prepared.Config.Labels?.["org.linuxscope.lab.base"] !== base ||
      JSON.stringify(prepared.RootFS.Layers) !== JSON.stringify(parent.RootFS.Layers)) {
    throw new Error("Prepared image disagrees with the locked config-only recipe; do not run labs with it");
  }
  const version = docker(["run", "--rm", "--pull", "never", "--network", "none",
    "--user", "65534:65534", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--read-only", "--memory", "64m", "--memory-swap", "64m", "--cpus", "0.25",
    "--pids-limit", "32", "--ulimit", "nofile=64:64", "--entrypoint", "python3",
    prepared.Id, "-c", "import sys; print('.'.join(map(str, sys.version_info[:3])))"]);
  if (version !== "3.12.12") throw new Error(`Prepared runtime version disagrees: ${version}`);
  console.log(JSON.stringify({ event: "lab-image-prepared", image, image_id: prepared.Id,
    base, platform: `${prepared.Os}/${prepared.Architecture}`, python: version,
    evaluation: "version and config-only filesystem layers checked; lab failures were not injected" }));
  console.log("Next, explicitly run: linuxscope lab-container fd-exhaustion --allow-container --hold 5");
}

try { prepare(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
