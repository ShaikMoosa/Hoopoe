import { useEffect, useMemo, useRef, useState } from "react";
import type { JSX } from "react";
import { inTauri } from "../backend";
import { IMPLEMENTED, SHORTCUTS } from "../keyboard";
import { IconClose, IconSearch } from "./Icons";
import "../styles/shortcuts-drawer.css";

interface Row {
  id: string;
  label: string;
  first: string[];
  second: string[] | null;
  available: boolean;
}

const SECTION_ORDER = ["General", "Navigation", "Issues"] as const;

/** The drawer's rows come from the keyboard registry, so it can only ever
 *  advertise keys the app itself knows, and marks the ones it does not
 *  answer yet. */
function rows(): { title: string; items: Row[] }[] {
  return SECTION_ORDER.map((title) => ({
    title,
    items: SHORTCUTS.filter((s) => s.section === title).map((s) => {
      const parts = s.keys.split(" then ");
      const caps = (text: string) => text.trim().split(/\s+/);
      return {
        id: s.id,
        label: s.label,
        first: caps(parts[0]),
        second: parts.length > 1 ? caps(parts[1]) : null,
        available: IMPLEMENTED.has(s.id),
      };
    }),
  }));
}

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
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  const sections = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows()
      .map((section) => ({
        ...section,
        items: needle
          ? section.items.filter((item) => item.label.toLowerCase().includes(needle))
          : section.items,
      }))
      .filter((section) => section.items.length > 0);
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
                <div
                  className={item.available ? "sd-row" : "sd-row is-off"}
                  key={item.id}
                  title={item.available ? undefined : "Hoopoe does not answer this shortcut yet"}
                >
                  <span className="sd-label">{item.label}</span>
                  <span className="sd-keys">
                    {item.first.map((key, i) => (
                      <kbd className="sd-key" key={`a${i}`}>
                        {key}
                      </kbd>
                    ))}
                    {item.second ? <span className="sd-then">then</span> : null}
                    {item.second
                      ? item.second.map((key, i) => (
                          <kbd className="sd-key" key={`b${i}`}>
                            {key}
                          </kbd>
                        ))
                      : null}
                    {item.available ? null : <span className="sd-off">not yet</span>}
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
