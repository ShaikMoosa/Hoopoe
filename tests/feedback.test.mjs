// Toasts, the in-app confirm, Markdown links and the issue tree.
// Run with `node --test tests/`.
import test from "node:test";
import assert from "node:assert/strict";
import { answerConfirm, askConfirm, dismissToast, showToast, useFeedback } from "../src/feedback.ts";
import { linkAt } from "../src/markdown.ts";
import { bucketOf, issueTree } from "../src/selectors.ts";

test("a confirm resolves with the answer and then closes", async () => {
  const yes = askConfirm({ title: "Delete DSN-1?", confirmLabel: "Delete issue", danger: true });
  assert.equal(useFeedback.getState().confirm?.title, "Delete DSN-1?");
  answerConfirm(true);
  assert.equal(await yes, true);
  assert.equal(useFeedback.getState().confirm, null);

  const no = askConfirm({ title: "Delete DSN-2?", confirmLabel: "Delete issue" });
  answerConfirm(false);
  assert.equal(await no, false);
});

test("a second confirm answers the first with no", async () => {
  const first = askConfirm({ title: "First", confirmLabel: "Go" });
  const second = askConfirm({ title: "Second", confirmLabel: "Go" });
  assert.equal(await first, false, "the replaced ask does not go ahead");
  assert.equal(useFeedback.getState().confirm?.title, "Second");
  answerConfirm(true);
  assert.equal(await second, true);
});

test("toasts keep the three newest and can be dismissed", () => {
  for (const n of [1, 2, 3, 4]) showToast(`Toast ${n}`);
  const shown = useFeedback.getState().toasts;
  assert.deepEqual(shown.map((t) => t.text), ["Toast 2", "Toast 3", "Toast 4"]);
  dismissToast(shown[0].id);
  assert.equal(useFeedback.getState().toasts.length, 2);
  for (const t of useFeedback.getState().toasts) dismissToast(t.id);
});

test("a Markdown link keeps balanced parentheses in its URL", () => {
  assert.deepEqual(linkAt("[bird](https://en.wikipedia.org/wiki/Hoopoe_(bird)) after"), {
    label: "bird",
    url: "https://en.wikipedia.org/wiki/Hoopoe_(bird)",
    length: "[bird](https://en.wikipedia.org/wiki/Hoopoe_(bird))".length,
  });
  // The whole unsafe link is one span, so no stray ")" is left behind.
  const bad = linkAt("[x](javascript:alert(1)) tail");
  assert.equal(bad?.url, "javascript:alert(1)");
  assert.equal(bad?.length, "[x](javascript:alert(1))".length);
  assert.equal(linkAt("[x](two words)"), null, "a URL cannot hold whitespace");
  assert.equal(linkAt("[x]()"), null, "an empty URL is not a link");
  assert.equal(linkAt("[x](unclosed"), null);
  assert.equal(linkAt("plain"), null);
});

test("an issue's tree holds every sub-issue at any depth", () => {
  const issues = [
    { number: 1, parent: null },
    { number: 2, parent: 1 },
    { number: 3, parent: 2 },
    { number: 4, parent: null },
  ];
  assert.deepEqual([...issueTree(issues, 1)].sort(), [1, 2, 3]);
  assert.deepEqual([...issueTree(issues, 4)], [4]);
});

test("an issue with no project groups under No project", () => {
  const [bucket] = bucketOf({ project: "", status: "Todo", labels: [] }, "Project");
  assert.equal(bucket.label, "No project");
});
