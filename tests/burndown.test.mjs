// The cycle burndown: a descending line from full scope to what remains, one
// point per day from the cycle's start.
// Run with `node --test "tests/*.test.mjs"`.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
const cache = path.join(root, "node_modules", ".cache");
fs.mkdirSync(cache, { recursive: true });
const scratch = fs.mkdtempSync(path.join(cache, "hoopoe-burndown-"));
const harness = path.join(scratch, "burndown-harness.tsx");
const bundle = path.join(scratch, "burndown-harness.mjs");
const modulePath = path.join(root, "src", "components", "Cycles.tsx").split(path.sep).join("/");

// Only the pure helper is needed; stub React so the module imports cleanly.
fs.writeFileSync(
  harness,
  `export { burndown } from "${modulePath}";\n`,
);
await build({
  entryPoints: [harness],
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  external: ["react", "react-dom"],
  logLevel: "silent",
});
const { burndown } = await import(pathToFileURL(bundle).href);

const finished = (day) => ({
  status: "Done",
  events: [{ kind: "Status", day, to: "Done" }],
});
const open = { status: "Todo", events: [] };

test("the line falls as issues complete and holds for open work", () => {
  const issues = [finished(10), finished(12), open, open];
  // Cycle runs 10..16, observed on day 14.
  const points = burndown(issues, 10, 16, 14);
  assert.equal(points.length, 5, "one point per day from start to today");
  assert.equal(points[0].day, 10);
  assert.equal(points[0].remaining, 4, "everything is outstanding at the start");
  assert.equal(points.at(-1).day, 14);
  assert.equal(points.at(-1).remaining, 2, "two issues remain on day 14");
  // Never increases.
  for (let i = 1; i < points.length; i += 1) {
    assert.ok(points[i].remaining <= points[i - 1].remaining);
  }
});

test("a cycle observed after its end stops at the end", () => {
  const points = burndown([finished(10), open], 10, 12, 30);
  assert.equal(points.at(-1).day, 12, "no points past the cycle's end");
  assert.equal(points.at(-1).remaining, 1);
});

test("an empty cycle has a flat line at zero", () => {
  const points = burndown([], 10, 12, 11);
  assert.ok(points.every((p) => p.remaining === 0));
});
