import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { JSX } from "react";
import { inTauri } from "../backend";
import { IconClose, IconSearch } from "./Icons";
import "../styles/shortcuts-drawer.css";

interface Shortcut {
  label: string;
  keys: readonly string[];
  /** Chords draw the word "then" between their two key chips. */
  chord?: boolean;
}

interface Section {
  title: string;
  items: readonly Shortcut[];
}

const keys = (label: string, ...chips: string[]): Shortcut => ({ label, keys: chips });

const chord = (label: string, first: string, second: string): Shortcut => ({
  label,
  keys: [first, second],
  chord: true,
});

/**
 * Transcribed from reference/24-shortcuts-cheatsheet.png through
 * reference/27-shortcuts-4.png, in the order the drawer shows them.
 */
const SECTIONS: readonly Section[] = [
  {
    title: "General",
    items: [
      keys("Open command menu", "Ctrl", "K"),
      keys("Save or submit", "Ctrl", "Enter"),
      keys("Send comment", "Enter"),
      keys("Back", "Esc"),
      keys("Open search", "/"),
      keys("Open help menu", "?"),
      keys("View keyboard shortcuts", "Ctrl", "/"),
      chord("Switch workspace", "O", "W"),
      keys("Log out", "Alt", "⇧", "Q"),
    ],
  },
  {
    title: "Navigation",
    items: [
      keys("Toggle left sidebar", "["),
      keys("Toggle right sidebar", "]"),
      chord("Open issue", "O", "I"),
      keys("Open parent issue", "Ctrl", "⇧", "↑"),
      keys("Go to team", "Ctrl", "⇧", "1-9"),
      keys("Go to rail item", "1-9"),
      keys("Go to view tab", "Alt", "1-9"),
      keys("Go to split view tab", "Alt", "⇧", "1-9"),
      chord("Go to inbox", "G", "I"),
      chord("Go to Agent", "G", "J"),
      chord("Go to issues", "G", "M"),
      chord("Go to triage", "G", "T"),
      chord("Go to drafts", "G", "D"),
      chord("Go to active issues", "G", "A"),
      chord("Go to backlog", "G", "B"),
      chord("Open team archive", "G", "X"),
      chord("Go to all issues", "G", "E"),
      chord("Go to cycles", "G", "C"),
      chord("Go to Automations", "G", "L"),
      chord("Go to current cycle", "G", "V"),
      chord("Go to upcoming cycle", "G", "W"),
      chord("Go to projects", "G", "P"),
      chord("Go to reviews", "G", "R"),
      chord("Go to preferences", "G", "S"),
      chord("Go to workspace settings", "G", "K"),
      chord("Open a favorite", "O", "F"),
      chord("Open a project", "O", "P"),
      chord("Open a cycle", "O", "C"),
      chord("Open a user", "O", "U"),
      chord("Open a team", "O", "T"),
      chord("Open view", "O", "V"),
      chord("Open a document", "O", "D"),
      chord("Go to initiatives", "G", "N"),
      chord("Go to dashboards", "G", "-"),
      chord("Open initiative", "O", "N"),
      chord("Go to customers", "G", "Q"),
      chord("Open a customer", "O", "Q"),
      keys("Open link from last toast", "Ctrl", "Alt", "O"),
      keys("Dismiss all toasts", "Ctrl", "Alt", "X"),
      keys("Show display options", "⇧", "V"),
    ],
  },
  {
    title: "Issues",
    items: [
      keys("New issue", "C"),
      keys("New issue from template", "Alt", "C"),
      keys("New issue in full screen view", "V"),
      keys("Assign issue to user", "A"),
      keys("Assign to me", "I"),
      keys("Apply template to issue", "Ctrl", "Alt", "⇧", "T"),
      keys("Change labels", "L"),
      keys("Change issue status", "S"),
      keys("Change priority", "P"),
      keys("Change estimate", "⇧", "E"),
      keys("Set due date", "⇧", "D"),
      keys("Remove due date", "Ctrl", "⇧", "D"),
      keys("Rename", "⇧", "R"),
      keys("Focus issue description input", "Ctrl", "⇧", "I"),
      keys("Mark as favorite", "Alt", "F"),
      keys("Remind about issue", "⇧", "H"),
      keys("Move to another team", "Ctrl", "⇧", "M"),
      keys("Delete issue", "Ctrl", "Delete"),
      keys("Restore issue", "#"),
      keys("Subscribe to issue", "⇧", "S"),
      keys("Manage issue subscribers", "Ctrl", "⇧", "S"),
      chord("Mark as blocked", "M", "B"),
      chord("Mark as blocking", "M", "X"),
      chord("Reference related issue", "M", "R"),
      chord("Mark as duplicate of another issue", "M", "M"),
      keys("Link any URL to issue...", "Ctrl", "Alt", "L"),
      keys("Copy issue id", "Ctrl", "."),
      keys("Copy git branch name", "Ctrl", "⇧", "."),
      keys("Copy issue URL", "Ctrl", "⇧", ","),
      keys("Copy issue title", "Ctrl", "⇧", "'"),
      keys("Copy everything as Markdown", "Ctrl", "Alt", "C"),
      keys("Copy as prompt", "Ctrl", "Alt", "P"),
      keys("Create sub-issue", "Ctrl", "⇧", "O"),
      keys("Add to cycle", "⇧", "C"),
      keys("Add to project", "⇧", "P"),
      keys("Add to project milestone", "⇧", "M"),
    ],
  },
];

export function ShortcutsDrawer(props: {
  open: boolean;
  onClose: () => void;
}): JSX.Element | null {
  const { open, onClose } = props;
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    if (listRef.current) listRef.current.scrollTop = 0;
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const sections = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return SECTIONS;
    return SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter((item) => item.label.toLowerCase().includes(needle)),
    })).filter((section) => section.items.length > 0);
  }, [query]);

  if (!open) return null;

  /* In a browser the fake window frame occupies the top 23px, inside Tauri it does not. */
  const chrome = inTauri() ? undefined : "1";

  return (
    <>
      <div className="sd-scrim" data-chrome={chrome} />
      <aside
        className="sd-drawer"
        data-chrome={chrome}
        role="dialog"
        aria-label="Keyboard Shortcuts"
      >
        <header className="sd-header">
          <h2 className="sd-title">Keyboard Shortcuts</h2>
          <button className="sd-close" type="button" aria-label="Close" onClick={onClose}>
            <IconClose size={16} />
          </button>
          <label className="sd-search">
            <IconSearch size={16} className="sd-search-icon" />
            <input
              ref={inputRef}
              className="sd-input"
              type="text"
              placeholder="Search shortcuts"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
          </label>
        </header>

        <div className="sd-list" ref={listRef}>
          {sections.map((section) => (
            <section className="sd-section" key={section.title}>
              <h3 className="sd-heading">{section.title}</h3>
              {section.items.map((item) => (
                <div className="sd-row" key={item.label}>
                  <span className="sd-label">{item.label}</span>
                  <span className="sd-keys">
                    {item.keys.map((key, i) => (
                      <Fragment key={i}>
                        {i > 0 && item.chord ? <span className="sd-then">then</span> : null}
                        <kbd className="sd-key">{key}</kbd>
                      </Fragment>
                    ))}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </div>
      </aside>
    </>
  );
}
