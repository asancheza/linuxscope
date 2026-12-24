import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const cargo = await readFile(join(root, "Cargo.toml"), "utf8");
const dependency = cargo.match(/^resh-web = \{ git = "(https:\/\/github\.com\/asancheza\/resh)", rev = "([a-f0-9]{40})" \}$/m);
if (!dependency) throw new Error("Expected an exact 40-character resh-web git revision in Cargo.toml.");
const [, repository, revision] = dependency;
if (!cargo.includes(`resh-core = { git = "${repository}", rev = "${revision}" }`)) {
  throw new Error("resh-core and resh-web must use the same exact git revision.");
}
const check = process.argv.includes("--check");
if (process.argv.slice(2).some((arg) => arg !== "--check")) throw new Error("Usage: node scripts/update-resh.mjs [--check]");
const target = join(root, "target");
await mkdir(target, { recursive: true });
const checkout = await mkdtemp(join(target, "resh-assets-"));
const run = (program, args, cwd = checkout) => execFileSync(program, args, { cwd, stdio: "inherit" });
try {
  run("git", ["init", "--quiet"]);
  run("git", ["remote", "add", "origin", repository]);
  run("git", ["fetch", "--quiet", "--depth", "1", "origin", revision]);
  run("git", ["checkout", "--quiet", "--detach", "FETCH_HEAD"]);
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: checkout, encoding: "utf8" }).trim();
  if (head !== revision) throw new Error("Producer checkout does not match the Rust dependency revision.");
  run("npm", ["ci", "--no-audit", "--no-fund"], join(checkout, "ui"));
  run("npm", ["run", "build"], join(checkout, "ui"));
  const assets = {};
  for (const name of ["resh-ui.js", "resh-ui.js.LEGAL.txt", "resh-ui.css", "ghostty-vt.wasm", "Ghostty-LICENSE", "Resh-LICENSE"]) {
    const bytes = await readFile(name === "Resh-LICENSE" ? join(checkout, "LICENSE") : join(checkout, "ui", "dist", name));
    assets[name] = createHash("sha256").update(bytes).digest("hex");
    const destination = join(root, "web", "resh", name);
    if (check) {
      if (!(await readFile(destination)).equals(bytes)) throw new Error(`Bundled ${name} is not reproducible from ${revision}.`);
    } else {
      await mkdir(join(root, "web", "resh"), { recursive: true });
      await writeFile(destination, bytes);
    }
  }
  const provenance = `${JSON.stringify({ repository, revision, assets }, null, 2)}\n`;
  const destination = join(root, "web", "resh", "provenance.json");
  if (check) {
    if (await readFile(destination, "utf8") !== provenance) throw new Error("Resh provenance does not match the pinned build.");
  } else await writeFile(destination, provenance);
  console.log(`${check ? "Verified" : "Bundled"} Resh UI and WASM from ${revision}.`);
} finally {
  await rm(checkout, { recursive: true, force: true });
}
