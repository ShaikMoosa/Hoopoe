import { useEffect } from "react";
import type { JSX } from "react";
import { IconHelp } from "./Icons";
import "../styles/command-menu.css";

/** What `?` opens: the two things a local app can honestly help with. */
export function HelpMenu({
  open,
  onClose,
  onShortcuts,
}: {
  open: boolean;
  onClose: () => void;
  onShortcuts: () => void;
}): JSX.Element | null {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "Enter") {
        e.preventDefault();
        onShortcuts();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose, onShortcuts]);

  if (!open) return null;
  return (
    <div className="cm-backdrop" onMouseDown={onClose}>
      <div
        className="cm-panel is-picker"
        role="dialog"
        aria-modal="true"
        aria-label="Help"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="cm-chip-row">
          <span className="cm-chip">Help</span>
        </div>
        <div className="cm-list" role="listbox">
          <div
            className="cm-row is-on"
            role="option"
            aria-selected="true"
            onClick={onShortcuts}
          >
            <div className="cm-row-inner">
              <span className="cm-row-icon">
                <IconHelp size={16} />
              </span>
              <span className="cm-row-label">Keyboard shortcuts</span>
              <span className="cm-row-shortcut">
                <kbd className="cm-kbd">Ctrl</kbd>
                <kbd className="cm-kbd">/</kbd>
              </span>
            </div>
          </div>
        </div>
        <p className="help-note">
          Hoopoe keeps your issues, projects and cycles on this machine. Press Ctrl K
          anywhere to search, or C to file a new issue.
        </p>
      </div>
    </div>
  );
}
