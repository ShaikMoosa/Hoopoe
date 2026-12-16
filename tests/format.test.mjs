// The document editor's formatting. Run with `node --test tests/`.
import test from "node:test";
import assert from "node:assert/strict";
import { insertBlock, link, slashQuery, wrap } from "../src/format.ts";

test("a mark wraps the selection and comes off again", () => {
  const bold = wrap("a word here", 2, 6, "**");
  assert.equal(bold.text, "a **word** here");
  assert.equal(wrap(bold.text, bold.start, bold.end, "**").text, "a word here");
});

test("a link selects the address", () => {
  const out = link("see docs", 4, 8);
  assert.equal(out.text, "see [docs](url)");
  assert.equal(out.text.slice(out.start, out.end), "url");
});

test("a slash opens the menu only at a line start or after a space", () => {
  assert.deepEqual(slashQuery("/head", 5), { from: 0, query: "head" });
  assert.deepEqual(slashQuery("note /", 6), { from: 5, query: "" });
  assert.equal(slashQuery("and/or", 6), null);
});

test("a block replaces the slash word", () => {
  assert.equal(insertBlock("one\ntwo /h2", 8, 11, "h2").text, "one\n## two ");
  assert.equal(insertBlock("/code", 0, 5, "code").text, "```\n\n```");
});
