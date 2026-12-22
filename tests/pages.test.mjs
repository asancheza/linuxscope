import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import "../scripts/build-pages.mjs";

const root = new URL("../", import.meta.url);
const source = await readFile(new URL("web/demo-data.js", root), "utf8");
const context = { window: {}, structuredClone };
vm.runInNewContext(source, context);
const demo = context.window.LinuxScopeDemo;

test("demo observations are explicit, consistent and independent", () => {
  const state = demo.snapshot(demo.defaultPid);
  assert.equal(state.system.hostname, "demo-linux");
  assert.equal(state.selected.descriptors.length, state.selected.process.fd_count);
  assert.ok(state.processes.length > 1);
  assert.ok(state.selected.descriptors.some((fd) => fd.unlinked));
  assert.ok(!state.selected.graph.nodes.some((node) => node.kind === "ofd"));
  for (const process of state.processes) {
    const inspection = demo.snapshot(process.pid).selected;
    assert.equal(inspection.descriptors.length, process.fd_count);
    for (const socket of inspection.sockets) {
      assert.ok(inspection.descriptors.some((fd) => fd.fd === socket.fd && fd.inode === socket.inode));
    }
  }
  state.processes[0].name = "modified";
  assert.notEqual(demo.snapshot(null).processes[0].name, "modified");
  assert.throws(() => demo.snapshot(999999), /not in the demo dataset/);
});

test("Pages build uses relative assets and explicitly selects demo without changing live HTML", async () => {
  const output = await readFile(new URL("dist/index.html", root), "utf8");
  const live = await readFile(new URL("web/index.html", root), "utf8");
  assert.ok(output.includes('data-source="demo"'));
  assert.ok(live.includes('data-source="live"'));
  assert.ok(output.includes("Illustrative data, not your machine"));
  const assets = [...output.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((match) => match[1]);
  assert.ok(assets.includes("./app.js"));
  for (const asset of assets) await access(new URL(`dist/${asset}`, root));
  await access(new URL("dist/.nojekyll", root));
});
