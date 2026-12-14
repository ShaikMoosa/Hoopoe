// The measured design tokens: styles take their colours and metrics from
// tokens.css, and the component palette carries no hex of its own.
// Run with `node --test "tests/*.test.mjs"`.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const styles = path.join(root, "src", "styles");
const tokensText = fs.readFileSync(path.join(styles, "tokens.css"), "utf8");
const token = (name) => {
  const m = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(tokensText);
  return m ? m[1].trim() : null;
};

test("the measured surfaces, lines and text are tokens", () => {
  assert.equal(token("--bg-sidebar"), "#090909");
  assert.equal(token("--bg-tabstrip"), "#06090e");
  assert.equal(token("--bg-header"), "#111111");
  assert.equal(token("--bg-content"), "#121212");
  assert.equal(token("--bg-strip"), "#1a1a1a");
  assert.equal(token("--bg-card"), "#1c1c1c");
  assert.equal(token("--bg-popover"), "#212121");
  assert.equal(token("--line"), "#1b1b1b");
  assert.equal(token("--text-id"), "#e9e9eb");
  assert.equal(token("--text-side"), "#989898");
  assert.equal(token("--text-secondary"), "#9a9a9a");
  assert.equal(token("--text-count"), "#9d989e");
});

test("the measured metrics are tokens", () => {
  assert.equal(token("--sidebar-w"), "244px");
  assert.equal(token("--row-h"), "44px");
  assert.equal(token("--strip-h"), "36px");
  assert.equal(token("--titlebar-h"), "23px");
  assert.equal(token("--tabstrip-h"), "42px");
  assert.equal(token("--header-h"), "43px");
  assert.equal(token("--viewtabs-h"), "43px");
});

test("no stylesheet outside tokens.css hard-codes a colour", () => {
  const offenders = [];
  for (const name of fs.readdirSync(styles)) {
    if (!name.endsWith(".css") || name === "tokens.css") continue;
    const text = fs.readFileSync(path.join(styles, name), "utf8");
    for (const m of text.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
      // A mask gradient is alpha, not a colour.
      if (m[0].toLowerCase() === "#000") continue;
      offenders.push(`${name}: ${m[0]}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("no component hard-codes a colour", () => {
  const offenders = [];
  const files = [
    path.join(root, "src", "App.tsx"),
    ...fs
      .readdirSync(path.join(root, "src", "components"))
      .filter((n) => n.endsWith(".tsx"))
      .map((n) => path.join(root, "src", "components", n)),
  ];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
      offenders.push(`${path.basename(file)}: ${m[0]}`);
    }
  }
  assert.deepEqual(offenders, []);
});
