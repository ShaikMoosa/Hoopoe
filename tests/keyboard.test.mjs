// The keyboard registry, tested without a window. Run with `node --test tests/`.
import test from "node:test";
import assert from "node:assert/strict";
import { IMPLEMENTED, Keyboard, SHORTCUTS, isTyping } from "../src/keyboard.ts";

const KEY_FOR = { Up: "ArrowUp", Down: "ArrowDown", Delete: "Delete", "1-9": "1" };
const MODS = ["Ctrl", "Alt", "Shift"];

/** Presses one written key ("Ctrl Shift .", "G", "1-9") and returns the id. */
function press(kb, part, now) {
  const words = part.trim().split(/\s+/);
  const mods = words.filter((w) => MODS.includes(w));
  const named = words.find((w) => !MODS.includes(w)) ?? "";
  return kb.resolve(
    {
      key: KEY_FOR[named] ?? named,
      ctrlKey: mods.includes("Ctrl"),
      altKey: mods.includes("Alt"),
      shiftKey: mods.includes("Shift"),
      metaKey: false,
    },
    now,
  );
}

for (const shortcut of SHORTCUTS) {
  test(`resolves ${shortcut.keys} to ${shortcut.id}`, () => {
    const kb = new Keyboard();
    const parts = shortcut.keys.split(" then ");
    let id = null;
    parts.forEach((part, i) => {
      id = press(kb, part, 1000 + i * 10);
    });
    assert.equal(id, shortcut.id);
  });
}

test("a half-finished chord times out", () => {
  const kb = new Keyboard();
  assert.equal(press(kb, "G", 0), null, "the prefix alone resolves to nothing");
  // Too late: the chord is dropped and the key is read on its own.
  assert.equal(press(kb, "I", 5000), "assign-me");
});

test("a chord resolves inside the window", () => {
  const kb = new Keyboard();
  press(kb, "O", 0);
  assert.equal(press(kb, "P", 900), "open-project");
});

test("resetting drops a pending chord", () => {
  const kb = new Keyboard();
  press(kb, "M", 0);
  kb.reset();
  assert.equal(press(kb, "B", 10), null, "B alone is not a shortcut");
});

test("an unknown key resolves to nothing", () => {
  const kb = new Keyboard();
  assert.equal(press(kb, "Z", 0), null);
  assert.equal(press(kb, "Ctrl Z", 0), null);
});

test("a digit outside the range resolves to nothing", () => {
  const kb = new Keyboard();
  assert.equal(press(kb, "Alt 0", 0), null);
  assert.equal(press(kb, "Alt 1", 0), "go-view-tab");
  assert.equal(press(kb, "Alt 9", 0), "go-view-tab");
});

test("every implemented shortcut is one the registry declares", () => {
  const declared = new Set(SHORTCUTS.map((s) => s.id));
  for (const id of IMPLEMENTED) {
    assert.ok(declared.has(id), `${id} is implemented but not declared`);
  }
});

test("nothing is typed into outside a window", () => {
  assert.equal(isTyping(null), false);
  assert.equal(isTyping({}), false);
  assert.equal(isTyping("not an element"), false);
});

test("typing in a field is recognised", () => {
  const had = globalThis.HTMLElement;
  class FakeElement {
    constructor(tag, connected = true) {
      this.tagName = tag;
      this.isConnected = connected;
      this.isContentEditable = false;
    }
  }
  globalThis.HTMLElement = FakeElement;
  try {
    assert.equal(isTyping(new FakeElement("INPUT")), true);
    assert.equal(isTyping(new FakeElement("TEXTAREA")), true);
    assert.equal(isTyping(new FakeElement("SELECT")), true);
    assert.equal(isTyping(new FakeElement("BUTTON")), false);
    assert.equal(
      isTyping(new FakeElement("INPUT", false)),
      false,
      "a field taken off the page is not being typed into",
    );
    const editable = new FakeElement("DIV");
    editable.isContentEditable = true;
    assert.equal(isTyping(editable), true);
  } finally {
    globalThis.HTMLElement = had;
  }
});
