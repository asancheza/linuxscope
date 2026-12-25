import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url);
const destination = new URL("dist/", root);
const versions = new Map();
for (const name of ["app.js", "terminal.js", "investigation.js", "profiling.js", "profiling.css", "capabilities.js", "capabilities.css", "learning-models.js", "learning.css", "demo-data.js", "kernel-types-examples.js", "health.js", "health-catalog.js", "course-data.js", "course.js", "style.css", "favicon.svg", "site.css", "site.js"]) {
  const directory = name.startsWith("site.") ? "site" : "web";
  const bytes = await readFile(new URL(`${directory}/${name}`, root));
  versions.set(name, createHash("sha256").update(bytes).digest("hex").slice(0, 12));
}
function versionAssets(source) {
  return source.replace(/(src|href)="(\.\.?\/[^"?#]+\.(?:js|css|svg))"/g, (_, attr, path) => {
    const version = versions.get(path.split("/").at(-1));
    if (!version) throw new Error(`Missing asset version: ${path}`);
    return `${attr}="${path}?v=${version}"`;
  });
}
await mkdir(destination, { recursive: true });
for (const name of ["app.js", "terminal.js", "investigation.js", "profiling.js", "profiling.css", "capabilities.js", "capabilities.css", "learning-models.js", "learning.css", "demo-data.js", "kernel-types-examples.js", "health.js", "health-catalog.js", "course-data.js", "course.js", "style.css", "favicon.svg", "InterVariable.woff2", "Inter-LICENSE.txt"]) {
  await cp(new URL(`web/${name}`, root), new URL(name, destination));
}
const html = await readFile(new URL("web/index.html", root), "utf8");
if (!html.includes('data-source="live"')) throw new Error("Missing explicit live/demo source marker");
await mkdir(new URL("demo/", destination), { recursive: true });
const demo = html.replace('data-source="live"', 'data-source="demo"')
  .replaceAll('href="./style.css"', 'href="../style.css"')
  .replaceAll('href="./favicon.svg"', 'href="../favicon.svg"')
  .replaceAll('src="./demo-data.js"', 'src="../demo-data.js"')
  .replaceAll('src="./kernel-types-examples.js"', 'src="../kernel-types-examples.js"')
  .replaceAll('src="./health-catalog.js"', 'src="../health-catalog.js"')
  .replaceAll('src="./health.js"', 'src="../health.js"')
  .replaceAll('src="./investigation.js"', 'src="../investigation.js"')
  .replaceAll('src="./profiling.js"', 'src="../profiling.js"')
  .replaceAll('href="./profiling.css"', 'href="../profiling.css"')
  .replaceAll('src="./capabilities.js"', 'src="../capabilities.js"')
  .replaceAll('href="./capabilities.css"', 'href="../capabilities.css"')
  .replaceAll('src="./learning-models.js"', 'src="../learning-models.js"')
  .replaceAll('href="./learning.css"', 'href="../learning.css"')
  .replaceAll('src="./course-data.js"', 'src="../course-data.js"')
  .replaceAll('src="./course.js"', 'src="../course.js"')
  .replaceAll('src="./app.js"', 'src="../app.js"')
  .replaceAll('src="./terminal.js"', 'src="../terminal.js"')
  .replace('class="brand" href="./"', 'class="brand" href="../" target="_top"');
await writeFile(new URL("demo/index.html", destination), versionAssets(demo));
const home = await readFile(new URL("site/index.html", root), "utf8");
await writeFile(new URL("index.html", destination), versionAssets(home));
for (const name of ["site.css", "site.js"]) {
  await cp(new URL(`site/${name}`, root), new URL(name, destination));
}
await cp(new URL("site/media/", root), new URL("media/", destination), { recursive: true });
await cp(new URL("LICENSE", root), new URL("LICENSE.txt", destination));
await writeFile(new URL(".nojekyll", destination), "");
console.log(`Built project homepage and explicit /demo/ workspace: ${fileURLToPath(destination)}`);
