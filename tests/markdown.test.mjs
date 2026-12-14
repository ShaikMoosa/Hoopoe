// The Markdown renderer turns stored text into React elements and never into
// raw HTML, so a description cannot inject markup.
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
const scratch = fs.mkdtempSync(path.join(cache, "hoopoe-markdown-"));
const harness = path.join(scratch, "markdown-harness.tsx");
const bundle = path.join(scratch, "markdown-harness.mjs");
const modulePath = path.join(root, "src", "components", "Markdown.tsx").split(path.sep).join("/");

const source = `import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "${modulePath}";

export function render(text) {
  return renderToStaticMarkup(<Markdown text={text} />);
}
`;
fs.writeFileSync(harness, source);
await build({
  entryPoints: [harness],
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  external: ["react", "react-dom", "react-dom/server"],
  logLevel: "silent",
});
const { render } = await import(pathToFileURL(bundle).href);

test("headings, lists, code and links render as elements", () => {
  const html = render(
    [
      "# Title",
      "",
      "A paragraph with **bold**, *italic*, `code` and a [link](https://example.com).",
      "",
      "- one",
      "- two",
      "",
      "1. first",
      "2. second",
      "",
      "```",
      "const x = 1;",
      "```",
    ].join("\n"),
  );
  assert.match(html, /<h1>Title<\/h1>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<a href="https:\/\/example.com"/);
  assert.match(html, /<ul><li>one<\/li><li>two<\/li><\/ul>/);
  assert.match(html, /<ol><li>first<\/li><li>second<\/li><\/ol>/);
  assert.match(html, /<pre><code>const x = 1;<\/code><\/pre>/);
});

test("raw HTML is shown as text, never as markup", () => {
  const html = render('<script>alert("x")</script> and <b>bold</b>');
  assert.ok(!html.includes("<script>"), "a script tag must not survive");
  assert.ok(!html.includes("<b>bold</b>"), "an inline tag must not survive");
  assert.match(html, /&lt;script&gt;/);
});

test("a javascript: link is refused and kept as text", () => {
  const html = render("[click](javascript:alert(1))");
  assert.ok(!html.includes("javascript:"), "an unsafe href must not survive");
  assert.match(html, /click/);
});

test("task list items render with a checkbox glyph", () => {
  const html = render("- [x] done\n- [ ] todo");
  assert.match(html, /☑/);
  assert.match(html, /☐/);
});
