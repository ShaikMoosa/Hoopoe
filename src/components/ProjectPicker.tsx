import { useEffect, useMemo, useRef, useState } from "react";
import type { JSX } from "react";
import { useApp } from "../store";
import { IconCube, IconSearch } from "./Icons";
import type { Project } from "../backend/types";
import "../styles/command-menu.css";

export function ProjectPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (project: Project) => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const projects = useMemo(() => {
    const all = (snap?.store.projects ?? []).filter((p) => !p.archived);
    const needle = query.trim().toLowerCase();
    return needle ? all.filter((p) => p.name.toLowerCase().includes(needle)) : all;
  }, [snap, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => (projects.length ? (i + 1) % projects.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => (projects.length ? (i - 1 + projects.length) % projects.length : 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const project = projects[index];
        if (project) {
          onPick(project);
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, projects, index, onClose, onPick]);

  if (!open) return null;
  const active = projects.length ? Math.min(index, projects.length - 1) : 0;

  return (
    <div className="cm-backdrop" onMouseDown={onClose}>
      <div
        className="cm-panel is-picker"
        role="dialog"
        aria-modal="true"
        aria-label="Open a project"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="cm-search">
          <IconSearch size={16} color="#8a8f98" />
          <input
            ref={inputRef}
            className="cm-input"
            value={query}
            placeholder="Search projects..."
            spellCheck={false}
            autoComplete="off"
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="cm-list" role="listbox">
          {projects.map((p, i) => (
            <div
              key={p.name}
              className={i === active ? "cm-row is-on" : "cm-row"}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setIndex(i)}
              onClick={() => {
                onPick(p);
                onClose();
              }}
            >
              <div className="cm-row-inner">
                <span className="cm-row-icon">
                  <IconCube size={16} color={`rgb(${p.rgb.join(",")})`} />
                </span>
                <span className="cm-row-label">{p.name}</span>
                <span className="cm-row-suffix">{p.status}</span>
              </div>
            </div>
          ))}
          {projects.length === 0 ? (
            <div className="cm-row">
              <div className="cm-row-inner">
                <span className="cm-row-label">No projects found</span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
