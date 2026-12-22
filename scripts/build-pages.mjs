import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const destination = new URL("dist/", root);
await mkdir(destination, { recursive: true });
for (const name of ["app.js", "demo-data.js", "style.css", "favicon.svg", "InterVariable.woff2", "Inter-LICENSE.txt"]) {
  await cp(new URL(`web/${name}`, root), new URL(name, destination));
}
const html = await readFile(new URL("web/index.html", root), "utf8");
if (!html.includes('data-source="live"')) throw new Error("Missing explicit live/demo source marker");
await writeFile(new URL("index.html", destination), html.replace('data-source="live"', 'data-source="demo"'));
await cp(new URL("LICENSE", root), new URL("LICENSE.txt", destination));
await writeFile(new URL(".nojekyll", destination), "");
console.log(`Built explicit static demo: ${fileURLToPath(destination)}`);
