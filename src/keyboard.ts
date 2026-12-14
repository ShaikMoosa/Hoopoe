/**
 * The keyboard model: one table that both the key handler and the shortcuts
 * drawer read, so what the drawer advertises is what the app answers.
 */

export type Section = "General" | "Navigation" | "Issues";

export interface Shortcut {
  id: string;
  label: string;
  /** Written the way the drawer shows it, e.g. "G then I" or "Ctrl Shift Q". */
  keys: string;
  section: Section;
}

export const SHORTCUTS: Shortcut[] = [
  { id: "command-menu", label: "Open command menu", keys: "Ctrl K", section: "General" },
  { id: "save", label: "Save or submit", keys: "Ctrl Enter", section: "General" },
  { id: "send-comment", label: "Send comment", keys: "Enter", section: "General" },
  { id: "back", label: "Back", keys: "Esc", section: "General" },
  { id: "search", label: "Open search", keys: "/", section: "General" },
  { id: "help", label: "Open help menu", keys: "?", section: "General" },
  { id: "shortcuts", label: "View keyboard shortcuts", keys: "Ctrl Alt /", section: "General" },
  { id: "advanced-search", label: "Advanced search", keys: "Ctrl /", section: "General" },
  { id: "switch-workspace", label: "Switch workspace", keys: "O then W", section: "General" },
  { id: "log-out", label: "Log out", keys: "Alt Shift Q", section: "General" },

  { id: "toggle-left-sidebar", label: "Toggle left sidebar", keys: "[", section: "Navigation" },
  { id: "toggle-right-sidebar", label: "Toggle right sidebar", keys: "]", section: "Navigation" },
  { id: "open-issue", label: "Open issue", keys: "O then I", section: "Navigation" },
  { id: "open-parent-issue", label: "Open parent issue", keys: "Ctrl Shift Up", section: "Navigation" },
  { id: "go-team", label: "Go to team", keys: "Ctrl Shift 1-9", section: "Navigation" },
  { id: "go-rail-item", label: "Go to rail item", keys: "1-9", section: "Navigation" },
  { id: "go-view-tab", label: "Go to view tab", keys: "Alt 1-9", section: "Navigation" },
  { id: "go-split-view-tab", label: "Go to split view tab", keys: "Alt Shift 1-9", section: "Navigation" },
  { id: "go-inbox", label: "Go to inbox", keys: "G then I", section: "Navigation" },
  { id: "go-agent", label: "Go to Agent", keys: "G then J", section: "Navigation" },
  { id: "go-issues", label: "Go to issues", keys: "G then M", section: "Navigation" },
  { id: "go-triage", label: "Go to triage", keys: "G then T", section: "Navigation" },
  { id: "go-drafts", label: "Go to drafts", keys: "G then D", section: "Navigation" },
  { id: "go-active-issues", label: "Go to active issues", keys: "G then A", section: "Navigation" },
  { id: "go-backlog", label: "Go to backlog", keys: "G then B", section: "Navigation" },
  { id: "go-team-archive", label: "Open team archive", keys: "G then X", section: "Navigation" },
  { id: "go-all-issues", label: "Go to all issues", keys: "G then E", section: "Navigation" },
  { id: "go-cycles", label: "Go to cycles", keys: "G then C", section: "Navigation" },
  { id: "go-automations", label: "Go to Automations", keys: "G then L", section: "Navigation" },
  { id: "go-current-cycle", label: "Go to current cycle", keys: "G then V", section: "Navigation" },
  { id: "go-upcoming-cycle", label: "Go to upcoming cycle", keys: "G then W", section: "Navigation" },
  { id: "go-projects", label: "Go to projects", keys: "G then P", section: "Navigation" },
  { id: "go-reviews", label: "Go to reviews", keys: "G then R", section: "Navigation" },
  { id: "go-preferences", label: "Go to preferences", keys: "G then S", section: "Navigation" },
  { id: "go-workspace-settings", label: "Go to workspace settings", keys: "G then K", section: "Navigation" },
  { id: "go-initiatives", label: "Go to initiatives", keys: "G then N", section: "Navigation" },
  { id: "go-dashboards", label: "Go to dashboards", keys: "G then -", section: "Navigation" },
  { id: "go-customers", label: "Go to customers", keys: "G then Q", section: "Navigation" },
  { id: "open-favourite", label: "Open a favourite", keys: "O then F", section: "Navigation" },
  { id: "open-project", label: "Open a project", keys: "O then P", section: "Navigation" },
  { id: "open-cycle", label: "Open a cycle", keys: "O then C", section: "Navigation" },
  { id: "open-user", label: "Open a user", keys: "O then U", section: "Navigation" },
  { id: "open-team", label: "Open a team", keys: "O then T", section: "Navigation" },
  { id: "open-view", label: "Open view", keys: "O then V", section: "Navigation" },
  { id: "open-document", label: "Open a document", keys: "O then D", section: "Navigation" },
  { id: "open-initiative", label: "Open initiative", keys: "O then N", section: "Navigation" },
  { id: "open-customer", label: "Open a customer", keys: "O then Q", section: "Navigation" },
  { id: "open-last-toast-link", label: "Open link from last toast", keys: "Ctrl Alt O", section: "Navigation" },
  { id: "dismiss-toasts", label: "Dismiss all toasts", keys: "Ctrl Alt X", section: "Navigation" },
  { id: "display-options", label: "Show display options", keys: "Shift V", section: "Navigation" },

  { id: "new-issue", label: "New issue", keys: "C", section: "Issues" },
  { id: "new-issue-template", label: "New issue from template", keys: "Alt C", section: "Issues" },
  { id: "new-issue-fullscreen", label: "Open in full screen view", keys: "V", section: "Issues" },
  { id: "assign-issue", label: "Assign issue to user", keys: "A", section: "Issues" },
  { id: "assign-me", label: "Assign to me", keys: "I", section: "Issues" },
  { id: "apply-template", label: "Apply template to issue", keys: "Ctrl Alt Shift T", section: "Issues" },
  { id: "change-labels", label: "Change labels", keys: "L", section: "Issues" },
  { id: "change-status", label: "Change issue status", keys: "S", section: "Issues" },
  { id: "change-priority", label: "Change priority", keys: "P", section: "Issues" },
  { id: "change-estimate", label: "Change estimate", keys: "Shift E", section: "Issues" },
  { id: "set-due-date", label: "Set due date", keys: "Shift D", section: "Issues" },
  { id: "remove-due-date", label: "Remove due date", keys: "Ctrl Shift D", section: "Issues" },
  { id: "rename", label: "Rename", keys: "Shift R", section: "Issues" },
  { id: "focus-description", label: "Focus issue description input", keys: "Ctrl Shift I", section: "Issues" },
  { id: "mark-favourite", label: "Mark as favorite", keys: "Alt F", section: "Issues" },
  { id: "remind", label: "Remind about issue", keys: "Shift H", section: "Issues" },
  { id: "move-team", label: "Move to another team", keys: "Ctrl Shift M", section: "Issues" },
  { id: "delete-issue", label: "Delete issue", keys: "Ctrl Delete", section: "Issues" },
  { id: "restore-issue", label: "Restore issue", keys: "#", section: "Issues" },
  { id: "subscribe", label: "Subscribe to issue", keys: "Shift S", section: "Issues" },
  { id: "manage-subscribers", label: "Manage issue subscribers", keys: "Ctrl Shift S", section: "Issues" },
  { id: "mark-blocked", label: "Mark as blocked", keys: "M then B", section: "Issues" },
  { id: "mark-blocking", label: "Mark as blocking", keys: "M then X", section: "Issues" },
  { id: "reference-related", label: "Reference related issue", keys: "M then R", section: "Issues" },
  { id: "mark-duplicate", label: "Mark as duplicate of another issue", keys: "M then M", section: "Issues" },
  { id: "link-url", label: "Link any URL to issue...", keys: "Ctrl Alt L", section: "Issues" },
  { id: "copy-id", label: "Copy issue id", keys: "Ctrl .", section: "Issues" },
  { id: "copy-branch", label: "Copy git branch name", keys: "Ctrl Shift .", section: "Issues" },
  { id: "copy-url", label: "Copy issue URL", keys: "Ctrl Shift ,", section: "Issues" },
  { id: "copy-title", label: "Copy issue title", keys: "Ctrl Shift '", section: "Issues" },
  { id: "copy-markdown", label: "Copy everything as Markdown", keys: "Ctrl Alt C", section: "Issues" },
  { id: "copy-prompt", label: "Copy as prompt", keys: "Ctrl Alt P", section: "Issues" },
  { id: "create-sub-issue", label: "Create sub-issue", keys: "Ctrl Shift O", section: "Issues" },
  { id: "add-to-cycle", label: "Add to cycle", keys: "Shift C", section: "Issues" },
  { id: "add-to-project", label: "Add to project", keys: "Shift P", section: "Issues" },
  { id: "add-to-milestone", label: "Add to project milestone", keys: "Shift M", section: "Issues" },
];

/**
 * The shortcuts the app actually answers today. The drawer marks anything
 * outside this set as not available rather than advertising a key that does
 * nothing.
 */
export const IMPLEMENTED = new Set([
  // General. Save and send only mean something while typing, so the composer
  // and the comment box answer them there.
  "command-menu",
  "save",
  "send-comment",
  "search",
  "advanced-search",
  "help",
  "shortcuts",
  "back",
  // Navigation
  "toggle-left-sidebar",
  "toggle-right-sidebar",
  "display-options",
  "open-issue",
  "open-parent-issue",
  "go-team",
  "go-rail-item",
  "go-view-tab",
  "go-inbox",
  "go-issues",
  "go-active-issues",
  "go-backlog",
  "go-all-issues",
  "go-projects",
  "go-cycles",
  "go-triage",
  "go-drafts",
  "go-current-cycle",
  "go-upcoming-cycle",
  "go-workspace-settings",
  "open-favourite",
  "open-project",
  "open-view",
  // Issues
  "new-issue",
  "new-issue-template",
  "new-issue-fullscreen",
  "apply-template",
  "assign-issue",
  "assign-me",
  "change-labels",
  "change-status",
  "change-priority",
  "change-estimate",
  "set-due-date",
  "remove-due-date",
  "rename",
  "focus-description",
  "mark-favourite",
  "delete-issue",
  "restore-issue",
  "subscribe",
  "manage-subscribers",
  "copy-id",
  "copy-branch",
  "copy-url",
  "copy-title",
  "copy-markdown",
  "copy-prompt",
  "add-to-cycle",
  "add-to-project",
  "add-to-milestone",
  "mark-blocked",
  "mark-blocking",
  "reference-related",
  "mark-duplicate",
  "link-url",
  "create-sub-issue",
]);

/** Shortcuts the focused editor answers rather than the dispatcher, so the
 *  command menu leaves them out: running one from a menu has nothing to act on. */
export const NEEDS_FOCUS = new Set(["save", "send-comment"]);

/** "Ctrl Shift Q" -> the key the browser reports, e.g. "ctrl+shift+q". */
function normalise(combo: string): string {
  const parts = combo.trim().split(/\s+/);
  const mods: string[] = [];
  let key = "";
  for (const p of parts) {
    const lower = p.toLowerCase();
    if (["ctrl", "alt", "shift"].includes(lower)) mods.push(lower);
    else key = lower;
  }
  mods.sort();
  return [...mods, key].join("+");
}

interface Parsed {
  id: string;
  prefix: string | null;
  key: string;
}

const PARSED: Parsed[] = SHORTCUTS.map((s) => {
  const m = /^(.+?) then (.+)$/i.exec(s.keys);
  if (m) return { id: s.id, prefix: m[1].toLowerCase(), key: normalise(m[2]) };
  return { id: s.id, prefix: null, key: normalise(s.keys) };
});

const DIRECT = new Map<string, string>();
const CHORDS = new Map<string, Map<string, string>>();
for (const p of PARSED) {
  if (p.prefix) {
    const m = CHORDS.get(p.prefix) ?? new Map<string, string>();
    m.set(p.key, p.id);
    CHORDS.set(p.prefix, m);
  } else {
    DIRECT.set(p.key, p.id);
  }
}

/** What a key event is called here: "ctrl+k", "g", "?", "shift+v", "1". */
export function keyName(e: KeyboardEvent): string {
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push("ctrl");
  if (e.altKey) mods.push("alt");
  if (e.shiftKey) mods.push("shift");
  let key = e.key.toLowerCase();
  if (key === " ") key = "space";
  if (key === "escape") key = "esc";
  if (key === "arrowup") key = "up";
  if (key === "arrowdown") key = "down";
  mods.sort();
  return [...mods, key].join("+");
}

/** Shift turns some keys into a different character, so the event says ">" or
 *  "?" where the shortcut is written "Ctrl Shift ." or "?". */
const SHIFTED: Record<string, string> = {
  "?": "/",
  ">": ".",
  "<": ",",
  '"': "'",
  ":": ";",
  "~": "`",
  "{": "[",
  "}": "]",
  "|": "\\",
  "+": "=",
  "_": "-",
  "!": "1",
  "@": "2",
  "#": "3",
  "$": "4",
  "%": "5",
  "^": "6",
  "&": "7",
  "*": "8",
  "(": "9",
  ")": "0",
};

/** The other names one event answers to: the base key with Shift kept, and the
 *  character itself with Shift dropped, which is how "?" and "#" are written. */
function altNames(e: KeyboardEvent): string[] {
  if (!e.shiftKey) return [];
  const key = e.key.toLowerCase();
  const base = SHIFTED[key];
  if (!base) return [];
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push("ctrl");
  if (e.altKey) mods.push("alt");
  mods.push("shift");
  mods.sort();
  const bare: string[] = [];
  if (e.ctrlKey || e.metaKey) bare.push("ctrl");
  if (e.altKey) bare.push("alt");
  bare.sort();
  return [[...mods, base].join("+"), [...bare, key].join("+")];
}

/** Looks a name up, letting a range entry such as "alt+1-9" answer any digit
 *  inside the range. */
function lookup(table: Map<string, string> | undefined, name: string): string | null {
  const direct = table?.get(name);
  if (direct) return direct;
  for (const [pattern, id] of table ?? []) {
    const m = /^(.*)(\d)-(\d)$/.exec(pattern);
    if (!m || !name.startsWith(m[1])) continue;
    const tail = name.slice(m[1].length);
    if (tail.length !== 1) continue;
    const n = Number(tail);
    if (n >= Number(m[2]) && n <= Number(m[3])) return id;
  }
  return null;
}

/** Resolves a key event to a shortcut id, or null. Chords are two presses. */
export class Keyboard {
  private prefix: string | null = null;
  private at = 0;

  resolve(e: KeyboardEvent, now: number): string | null {
    const names = [keyName(e), ...altNames(e)];
    const find = (table: Map<string, string> | undefined) => {
      for (const name of names) {
        const id = lookup(table, name);
        if (id) return id;
      }
      return null;
    };

    if (this.prefix && now - this.at < 1500) {
      const id = find(CHORDS.get(this.prefix));
      this.prefix = null;
      return id;
    }
    this.prefix = null;

    if (CHORDS.has(names[0])) {
      this.prefix = names[0];
      this.at = now;
      return null;
    }
    return find(DIRECT);
  }

  reset() {
    this.prefix = null;
  }
}

/** Whether a dialog, menu or popover is open. The list's own cursor keys
 *  stand aside while one is, the way the global shortcuts do. */
let overlayOpen = false;

export function setOverlayOpen(open: boolean) {
  overlayOpen = open;
}

export function isOverlayOpen(): boolean {
  return overlayOpen;
}

/** Typing in a field must not fire shortcuts. */
export function isTyping(target: EventTarget | null): boolean {
  // The registry is a plain module so it can be tested without a window; in a
  // test there is no DOM, and nothing can be typed into.
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) return false;
  // A field that has been taken off the page is not being typed into. The
  // focus can stay on one after a dialog closes, and it would otherwise
  // swallow every shortcut until something else took focus.
  if (!target.isConnected) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}
