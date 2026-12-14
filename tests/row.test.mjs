// One component test: a row draws exactly the parts its display options ask
// for. The row is pure props, so it renders without a window.
// Run with `node --test "tests/*.test.mjs"`.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
// Under node_modules so the bundle resolves React the way the app does; the
// folder is gitignored and unique per run.
const cache = path.join(root, "node_modules", ".cache");
fs.mkdirSync(cache, { recursive: true });
const scratch = fs.mkdtempSync(path.join(cache, "hoopoe-row-"));
const harness = path.join(scratch, "row-harness.tsx");
const bundle = path.join(scratch, "row-harness.mjs");
const rowModule = path.join(root, "src", "components", "Row.tsx").split(path.sep).join("/");

const source = `import { renderToStaticMarkup } from "react-dom/server";
import { Row } from "${rowModule}";

export function render(props) {
  const ref = { current: () => {} };
  return renderToStaticMarkup(
    <Row {...props} onClickRef={ref} registerRow={() => {}} onToggleFold={() => {}} />,
  );
}
`;

const issue = {
  number: 5,
  title: "Export a font file from the drawing",
  description: "",
  status: "InProgress",
  priority: "High",
  assignee: "Avery Quinn",
  labels: ["Bug"],
  project: "Font preview",
  due: 20800,
  estimate: 3,
  created: 20700,
  updated: 20790,
  comments: [],
  parent: null,
  cycle: null,
  milestone: null,
  team: "Design",
  triage: false,
  creator: "Avery Quinn",
  links: [],
  subscribers: [],
  relations: [],
  status_since: 20790,
  events: [],
  deleted: false,
};

const base = {
  issue,
  depth: 0,
  ancestor: false,
  selected: false,
  cursor: false,
  rowKey: "row-5",
  properties: ["ID", "Status", "Priority", "Project", "Labels"],
  showSubIssues: true,
  canFold: false,
  folded: false,
  progress: { done: 1, total: 2 },
  issueKey: "DSN-5",
  labels: [{ name: "Bug", rgb: [229, 72, 77] }],
  assignee: { name: "Avery Quinn", initials: "AQ", rgb: [226, 62, 130], handle: "avery" },
  creator: { name: "Avery Quinn", initials: "AQ", rgb: [226, 62, 130], handle: "avery" },
  blockedByKeys: [],
};

test("a row draws the parts its display options ask for", async () => {
  fs.writeFileSync(harness, source, "utf8");
  try {
    await build({
      entryPoints: [harness],
      bundle: true,
      format: "esm",
      platform: "node",
      outfile: bundle,
      external: ["react", "react/jsx-runtime", "react-dom", "react-dom/server"],
      loader: { ".css": "empty" },
      jsx: "automatic",
      logLevel: "silent",
    });
    const { render } = await import(`${pathToFileURL(bundle).href}?v=${Date.now()}`);

    const full = render(base);
    assert.match(full, /DSN-5/, "the ID is asked for");
    assert.match(full, /Export a font file from the drawing/, "the title is always drawn");
    assert.match(full, /Font preview/, "the project chip is asked for");
    assert.match(full, /Bug/, "the label chip is asked for");
    assert.match(full, /1\/2/, "the sub-issue progress is asked for");
    assert.doesNotMatch(full, /Dec 13/, "the due date was not asked for");

    const minimal = render({
      ...base,
      properties: ["Due date"],
      progress: { done: 0, total: 0 },
    });
    assert.doesNotMatch(minimal, /DSN-5/, "the ID was not asked for");
    assert.doesNotMatch(minimal, /Font preview/, "the project was not asked for");
    assert.match(minimal, /Dec 13/, "the due date is asked for");

    const noSubs = render({ ...base, showSubIssues: false });
    assert.doesNotMatch(noSubs, /1\/2/, "sub-issue progress hides with the option");

    const blocked = render({ ...base, blockedByKeys: ["DSN-9"] });
    assert.match(blocked, /Blocked by DSN-9/, "a blocked row says what blocks it");
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
