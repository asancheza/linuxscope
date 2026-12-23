import { readFile, writeFile } from "node:fs/promises";

const path = process.argv[2];
if (!path) throw new Error("Usage: node scripts/record-kernel-type-examples.mjs <native-recording.json>");
const recording = JSON.parse(await readFile(path, "utf8"));
if (!recording.task_struct) throw new Error("A real task_struct recording is required");
for (const [name, report] of Object.entries(recording)) {
  if (name !== report.type_name || !report.command.successful || !report.command.stdout
      || !report.source || !report.captured_unix_ms || !report.tool_version) {
    throw new Error(`Incomplete native recording: ${name}`);
  }
}
await writeFile(new URL("../web/kernel-types-examples.js", import.meta.url),
  "// Recorded native pahole type metadata, NOT live objects or the viewer's kernel.\n"
  + `window.LinuxScopeKernelTypeExamples = ${JSON.stringify(recording, null, 2)};\n`);
