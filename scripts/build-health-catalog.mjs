import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const catalog = JSON.parse(execFileSync("cargo", ["run", "--quiet", "--", "concepts", "--json"], {
  cwd: fileURLToPath(root), encoding: "utf8", maxBuffer: 2 * 1024 * 1024,
}));
const source = `// Generated from the Rust catalog by scripts/build-health-catalog.mjs.\nwindow.LinuxScopeHealthCatalog = ${JSON.stringify(catalog, null, 2)};\n`;
const path = new URL("web/health-catalog.js", root);
if (process.argv.includes("--check")) {
  if (await readFile(path, "utf8") !== source) throw new Error("Stale health catalog; run node scripts/build-health-catalog.mjs");
} else {
  await writeFile(path, source);
}
