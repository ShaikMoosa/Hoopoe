import { useEffect, useMemo, useRef, useState } from "react";
import { PALETTE } from "../palette";
import type { JSX, ReactNode } from "react";
import { useApp } from "../store";
import { issueKey, visibleIssues } from "../selectors";
import {
  IconCalendar,
  IconCube,
  IconDocuments,
  IconPerson,
  IconSearch,
  IconViews,
  StatusIcon,
} from "./Icons";
import type { Cycle, Document, Issue, Member, Project, SavedView, Team } from "../backend/types";
import "../styles/command-menu.css";

export interface PickerItem {
  key: string;
  label: string;
  suffix: string | null;
  icon: ReactNode;
  /** More words the search matches, such as an issue's title or a key. */
  search?: string;
}

/** One searchable list, opened from `O` then a letter. Every picker is this
 *  same panel, so they all open, search and answer keys the same way. */
function Picker({
  open,
  title,
  placeholder,
  empty,
  items,
  onClose,
  onPick,
}: {
  open: boolean;
  title: string;
  placeholder: string;
  empty: string;
  items: PickerItem[];
  onClose: () => void;
  onPick: (key: string) => void;
}): JSX.Element | null {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(needle) ||
        (item.search ?? "").toLowerCase().includes(needle),
    );
  }, [items, query]);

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
        setIndex((i) => (shown.length ? (i + 1) % shown.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => (shown.length ? (i - 1 + shown.length) % shown.length : 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const item = shown[index];
        if (item) {
          onPick(item.key);
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, shown, index, onClose, onPick]);

  if (!open) return null;
  const active = shown.length ? Math.min(index, shown.length - 1) : 0;

  return (
    <div className="cm-backdrop" onMouseDown={onClose}>
      <div
        className="cm-panel is-picker"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="cm-search">
          <IconSearch size={16} color={PALETTE.icon} />
          <input
            ref={inputRef}
            className="cm-input"
            value={query}
            placeholder={placeholder}
            spellCheck={false}
            autoComplete="off"
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="cm-list" role="listbox">
          {shown.map((item, i) => (
            <div
              key={item.key}
              className={i === active ? "cm-row is-on" : "cm-row"}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setIndex(i)}
              onClick={() => {
                onPick(item.key);
                onClose();
              }}
            >
              <div className="cm-row-inner">
                <span className="cm-row-icon">{item.icon}</span>
                <span className="cm-row-label">{item.label}</span>
                {item.suffix ? <span className="cm-row-suffix">{item.suffix}</span> : null}
              </div>
            </div>
          ))}
          {shown.length === 0 ? (
            <div className="cm-row">
              <div className="cm-row-inner">
                <span className="cm-row-label">{empty}</span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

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
  const projects = (snap?.store.projects ?? []).filter((p) => !p.archived);
  const items = projects.map<PickerItem>((p) => ({
    key: p.name,
    label: p.name,
    suffix: p.status,
    search: p.key,
    icon: <IconCube size={16} color={`rgb(${p.rgb.join(",")})`} />,
  }));
  return (
    <Picker
      open={open}
      title="Open a project"
      placeholder="Search projects..."
      empty="No projects found"
      items={items}
      onClose={onClose}
      onPick={(name) => {
        const project = projects.find((p) => p.name === name);
        if (project) onPick(project);
      }}
    />
  );
}

export function IssuePicker({
  open,
  onClose,
  onPick,
  title = "Open an issue",
  exclude,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (issue: Issue) => void;
  title?: string;
  /** Issues not to offer, such as those a document already links. */
  exclude?: number[];
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const issues = (snap ? visibleIssues(snap.store) : []).filter(
    (i) => !exclude?.includes(i.number),
  );
  const items = issues.map<PickerItem>((issue) => {
    const key = issueKey(issue, snap!.store.teams);
    return {
      key: String(issue.number),
      label: `${key} ${issue.title}`,
      suffix: issue.status,
      search: `${key} ${issue.title} ${issue.number}`,
      icon: <StatusIcon status={issue.status} size={16} />,
    };
  });
  return (
    <Picker
      open={open}
      title={title}
      placeholder="Search issues..."
      empty="No issues found"
      items={items}
      onClose={onClose}
      onPick={(number) => {
        const issue = issues.find((i) => String(i.number) === number);
        if (issue) onPick(issue);
      }}
    />
  );
}

export function ViewPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (view: SavedView) => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const views = snap?.store.views ?? [];
  const items = views.map<PickerItem>((v) => ({
    key: v.name,
    label: v.name,
    suffix: "View",
    icon: <IconViews size={16} color={PALETTE.icon} />,
  }));
  return (
    <Picker
      open={open}
      title="Open a view"
      placeholder="Search views..."
      empty="No views yet"
      items={items}
      onClose={onClose}
      onPick={(name) => {
        const view = views.find((v) => v.name === name);
        if (view) onPick(view);
      }}
    />
  );
}

export type FavouriteTarget =
  | { kind: "issue"; issue: Issue }
  | { kind: "project"; project: Project }
  | { kind: "view"; view: SavedView };

export function FavouritePicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (target: FavouriteTarget) => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  if (!snap) return null;
  const { store } = snap;
  const starred = visibleIssues(store).filter((i) => store.favourites.includes(i.number));
  const projects = store.projects.filter((p) => store.favourite_projects.includes(p.name));
  const views = store.views.filter((v) => store.favourite_views.includes(v.name));
  const items: PickerItem[] = [
    ...starred.map<PickerItem>((issue) => {
      const key = issueKey(issue, store.teams);
      return {
        key: `issue:${issue.number}`,
        label: `${key} ${issue.title}`,
        suffix: issue.status,
        search: `${key} ${issue.title} ${issue.number}`,
        icon: <StatusIcon status={issue.status} size={16} />,
      };
    }),
    ...projects.map<PickerItem>((project) => ({
      key: `project:${project.name}`,
      label: project.name,
      suffix: "Project",
      search: `${project.name} project`,
      icon: <IconCube size={16} color={PALETTE.icon} />,
    })),
    ...views.map<PickerItem>((view) => ({
      key: `view:${view.name}`,
      label: view.name,
      suffix: "View",
      search: `${view.name} view`,
      icon: <IconViews size={16} color={PALETTE.icon} />,
    })),
  ];
  return (
    <Picker
      open={open}
      title="Open a favourite"
      placeholder="Search favourites..."
      empty="Nothing starred yet"
      items={items}
      onClose={onClose}
      onPick={(key) => {
        const [kind, ...rest] = key.split(":");
        const name = rest.join(":");
        if (kind === "issue") {
          const issue = starred.find((i) => String(i.number) === name);
          if (issue) onPick({ kind: "issue", issue });
        } else if (kind === "project") {
          const project = projects.find((p) => p.name === name);
          if (project) onPick({ kind: "project", project });
        } else if (kind === "view") {
          const view = views.find((v) => v.name === name);
          if (view) onPick({ kind: "view", view });
        }
      }}
    />
  );
}

export function DocumentPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (document: Document) => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const documents = snap?.store.documents ?? [];
  const items = documents.map<PickerItem>((d) => ({
    key: String(d.id),
    label: d.title,
    suffix: d.author,
    search: d.body,
    icon: <IconDocuments size={16} color={PALETTE.icon} />,
  }));
  return (
    <Picker
      open={open}
      title="Open a document"
      placeholder="Search documents..."
      empty="No documents yet"
      items={items}
      onClose={onClose}
      onPick={(id) => {
        const document = documents.find((d) => String(d.id) === id);
        if (document) onPick(document);
      }}
    />
  );
}

export function TeamPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (team: Team) => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const teams = snap?.store.teams ?? [];
  const items = teams.map<PickerItem>((t) => ({
    key: t.name,
    label: t.name,
    suffix: t.key,
    search: t.key,
    icon: <IconCube size={16} color={`rgb(${t.rgb.join(",")})`} />,
  }));
  return (
    <Picker
      open={open}
      title="Open a team"
      placeholder="Search teams..."
      empty="No teams yet"
      items={items}
      onClose={onClose}
      onPick={(name) => {
        const team = teams.find((t) => t.name === name);
        if (team) onPick(team);
      }}
    />
  );
}

export function CyclePicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (cycle: Cycle) => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const cycles = snap?.store.cycles ?? [];
  const items = cycles.map<PickerItem>((c) => ({
    key: c.name,
    label: c.name,
    suffix: c.closed ? "Closed" : "Active",
    icon: <IconCalendar size={16} color={PALETTE.icon} />,
  }));
  return (
    <Picker
      open={open}
      title="Open a cycle"
      placeholder="Search cycles..."
      empty="No cycles yet"
      items={items}
      onClose={onClose}
      onPick={(name) => {
        const cycle = cycles.find((c) => c.name === name);
        if (cycle) onPick(cycle);
      }}
    />
  );
}

export function UserPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (member: Member) => void;
}): JSX.Element | null {
  const snap = useApp((s) => s.snap);
  const members = snap?.store.members ?? [];
  const items = members.map<PickerItem>((m) => ({
    key: m.name,
    label: m.name,
    suffix: m.handle,
    search: `${m.initials} ${m.handle}`,
    icon: <IconPerson size={16} color={`rgb(${m.rgb.join(",")})`} />,
  }));
  return (
    <Picker
      open={open}
      title="Open a user"
      placeholder="Search people..."
      empty="No people yet"
      items={items}
      onClose={onClose}
      onPick={(name) => {
        const member = members.find((m) => m.name === name);
        if (member) onPick(member);
      }}
    />
  );
}
