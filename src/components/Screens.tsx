import { useEffect, useRef, useState } from "react";
import { arrowMenuKeys } from "../menus";
import { PALETTE } from "../palette";
import { useApp } from "../store";
import { askConfirm, showToast } from "../feedback";
import {
  describeView,
  issuesForSavedView,
  isClosedStatus,
  isSnoozed,
  issueKey,
  orderedStates,
  statusFlavor,
  listedIssues,
  PRIORITY_LABEL,
  PRIORITY_ORDER,
} from "../selectors";
import "../styles/screens.css";
import "../styles/filter.css";
import type { Issue, Project, SavedView } from "../backend/types";
import {
  Avatar,
  IconAt,
  IconComment,
  IconBell,
  IconCube,
  IconDocuments,
  IconGear,
  IconInbox,
  IconMore,
  IconPerson,
  IconPlus,
  IconProjects,
  IconReview,
  IconStar,
  IconStarFilled,
  IconStatusChange,
  IconViews,
  PriorityIcon,
  ProgressRing,
  StatusIcon,
} from "./Icons";

type SortKey = "name" | "health" | "priority" | "lead" | "target" | "issues" | "status";

function formatDay(day: number): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = new Date(day * 86400000);
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function daysAgo(day: number): string {
  const n = Math.floor(Date.now() / 86400000) - day;
  if (n <= 0) return "today";
  if (n === 1) return "1d ago";
  return `${n}d ago`;
}

type ProjectField = "status" | "lead" | "health" | "priority";
const projectValue = (p: Project, field: ProjectField): string => p[field] ?? "";
const SORT_CHOICES: [SortKey, string][] = [
  ["name", "Name"],
  ["health", "Health"],
  ["priority", "Priority"],
  ["lead", "Lead"],
  ["target", "Target date"],
  ["issues", "Issues"],
  ["status", "Progress"],
];

const HEALTH_DOT: Record<string, string> = {
  OnTrack: PALETTE.success,
  AtRisk: PALETTE.warn,
  OffTrack: PALETTE.dangerSoft,
};

export function ProjectsScreen({
  team = null,
  onOpenProject,
  onNewProject,
}: {
  /** A team screen shows only that team's projects. */
  team?: string | null;
  onOpenProject: (p: Project) => void;
  onNewProject: () => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  const [archived, setArchived] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const [panel, setPanel] = useState<"filter" | "display" | null>(null);
  /** One value per field; a field that is not set shows everything. */
  const [narrow, setNarrow] = useState<Partial<Record<ProjectField, string>>>({});

  const issuesOf = (p: Project) => store.issues.filter((i) => i.project === p.name && !i.deleted);
  const progressOf = (p: Project) => {
    const issues = issuesOf(p);
    const done = issues.filter((i) => isClosedStatus(store.workflow_states, i.status)).length;
    return issues.length === 0 ? 0 : Math.round((done / issues.length) * 100);
  };
  const leadOf = (p: Project) => store.members.find((m) => m.name === p.lead) ?? null;
  const healthRank = (p: Project) =>
    p.health === "OffTrack" ? 0 : p.health === "AtRisk" ? 1 : p.health === "OnTrack" ? 2 : 3;

  const projects = store.projects
    .filter((p) => (team ? p.team === team : true))
    .filter((p) => (archived ? true : !p.archived))
    .filter((p) =>
      (Object.keys(narrow) as ProjectField[]).every((field) => projectValue(p, field) === narrow[field]),
    )
    .sort((a, b) => {
      if (!sort) return 0;
      const by: Record<SortKey, (p: Project) => string | number> = {
        name: (p) => p.name.toLowerCase(),
        health: healthRank,
        priority: (p) => PRIORITY_ORDER.indexOf(p.priority),
        lead: (p) => (p.lead ?? "\uffff").toLowerCase(),
        target: (p) => p.target ?? Number.MAX_SAFE_INTEGER,
        issues: (p) => issuesOf(p).length,
        status: progressOf,
      };
      const x = by[sort.key](a);
      const y = by[sort.key](b);
      const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return cmp * sort.dir;
    });

  const header = (key: SortKey, label: string) => (
    <button
      className={sort?.key === key ? "th on" : "th"}
      onClick={() =>
        setSort((s) =>
          s?.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 },
        )
      }
    >
      {label}
      {sort?.key === key ? <span className="th-arrow">{sort.dir === 1 ? "↑" : "↓"}</span> : null}
    </button>
  );

  const filterChoices: [ProjectField, string, [string, string][]][] = [
    ["status", "Status", store.project_statuses.map((s) => [s.name, s.name])],
    ["lead", "Lead", [["", "No lead"], ...store.members.map((m): [string, string] => [m.name, m.name])]],
    ["health", "Health", [["OnTrack", "On track"], ["AtRisk", "At risk"], ["OffTrack", "Off track"], ["", "No updates"]]],
    ["priority", "Priority", PRIORITY_ORDER.map((p) => [p, PRIORITY_LABEL[p]])],
  ];
  const filtering = Object.keys(narrow).length > 0;
  const choose = (field: ProjectField, value: string) =>
    setNarrow((current) => {
      const next = { ...current };
      if (next[field] === value) delete next[field];
      else next[field] = value;
      return next;
    });

  return (
    <>
      <div className="viewtabs">
        <div className="viewtabs-left">
          <button className="viewtab on">All projects</button>
          <button className="viewtab-gear" title="View settings">
            <IconGear size={14} color={PALETTE.icon} />
          </button>
        </div>
        <div className="viewtabs-right">
          <button
            className={archived ? "viewtab on" : "viewtab"}
            title="Show archived projects"
            onClick={() => setArchived((v) => !v)}
          >
            Archived
          </button>
          <button
            className={filtering || panel === "filter" ? "viewtab on" : "viewtab"}
            aria-expanded={panel === "filter"}
            onClick={() => setPanel((v) => (v === "filter" ? null : "filter"))}
          >
            Filter
          </button>
          <button
            className={panel === "display" ? "viewtab on" : "viewtab"}
            aria-expanded={panel === "display"}
            onClick={() => setPanel((v) => (v === "display" ? null : "display"))}
          >
            Display
          </button>
          <button className="btn-primary" onClick={onNewProject}>
            New project
          </button>
        </div>
      </div>
      {panel === "filter" ? (
        <div className="project-panel" role="group" aria-label="Filter projects">
          {filterChoices.map(([field, heading, choices]) => (
            <div className="project-panel-row" key={field}>
              <span className="project-panel-name">{heading}</span>
              {choices.map(([value, label]) => (
                <button
                  key={value}
                  className={narrow[field] === value ? "fp-chip on" : "fp-chip"}
                  aria-pressed={narrow[field] === value}
                  onClick={() => choose(field, value)}
                >
                  {label}
                </button>
              ))}
            </div>
          ))}
          {filtering ? (
            <button className="btn-ghost" onClick={() => setNarrow({})}>
              Clear all
            </button>
          ) : null}
        </div>
      ) : null}
      {panel === "display" ? (
        <div className="project-panel" role="group" aria-label="Order projects">
          <div className="project-panel-row">
            <span className="project-panel-name">Ordering</span>
            {SORT_CHOICES.map(([key, label]) => (
              <button
                key={key}
                className={sort?.key === key ? "fp-chip on" : "fp-chip"}
                onClick={() => setSort((s) => ({ key, dir: s?.key === key && s.dir === 1 ? -1 : 1 }))}
              >
                {label}
                {sort?.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
              </button>
            ))}
            {sort ? (
              <button className="btn-ghost" onClick={() => setSort(null)}>
                Reset
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="table">
        <div className="table-head">
          {header("name", "Name")}
          {header("health", "Health")}
          {header("priority", "Priority")}
          {header("lead", "Lead")}
          {header("target", "Target date")}
          {header("issues", "Issues")}
          {header("status", "Status")}
        </div>
        {projects.map((p) => {
          const issues = issuesOf(p);
          const lead = leadOf(p);
          const percent = progressOf(p);
          return (
            <div
              className={p.archived ? "table-row archived" : "table-row"}
              key={p.name}
              onClick={() => onOpenProject(p)}
            >
              <span className="cell-name">
                <IconCube size={15} color={`rgb(${p.rgb.join(",")})`} />
                {p.name}
                {p.archived ? <span className="archived-tag">Archived</span> : null}
              </span>
              <span className="cell-health">
                {p.health ? (
                  <>
                    <i className="health-dot" style={{ background: HEALTH_DOT[p.health] }} />
                    {p.health === "OnTrack" ? "On track" : p.health === "AtRisk" ? "At risk" : "Off track"}
                  </>
                ) : (
                  <>
                    <i className="health-ring" />
                    <span className="dim">No updates</span>
                  </>
                )}
              </span>
              <span className="cell-priority">
                <PriorityIcon priority={p.priority} size={14} />
              </span>
              <span className="cell-lead">
                {lead ? (
                  <>
                    <Avatar initials={lead.initials} rgb={lead.rgb} size={16} />
                    {lead.name}
                  </>
                ) : null}
              </span>
              <span className="cell-target">
                {p.target !== null ? formatDay(p.target) : null}
              </span>
              <span className="cell-issues">{issues.length}</span>
              <span className="cell-status" title={p.status}>
                <ProgressRing done={percent} total={100} size={14} />
                {percent}%
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function ViewsScreen({
  tab,
  onTab,
  onOpenView,
}: {
  tab: "issues" | "projects";
  onTab: (next: "issues" | "projects") => void;
  onOpenView: (view: SavedView) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const setUi = useApp((s) => s.setUi);
  const { store } = snap;
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [project, setProject] = useState<string>("");
  const [statuses, setStatuses] = useState<string[]>([]);
  const [label, setLabel] = useState("");
  const [assignee, setAssignee] = useState("");
  const [text, setText] = useState("");
  const [mine, setMine] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuUp, setMenuUp] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");

  // A view pinned to a project belongs under Projects; the rest are issue views.
  const defaultName = snap.ui.defaultView?.[tab] ?? null;
  const views = store.views
    .filter((v) => (tab === "projects" ? v.project !== null : v.project === null))
    .sort((a, b) =>
      a.name === defaultName ? -1 : b.name === defaultName ? 1 : a.name.localeCompare(b.name),
    );
  const me = store.me;

  // The row menu closes on Escape or a click outside it.
  useEffect(() => {
    if (!menuFor) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-view-menu]")) return;
      setMenuFor(null);
      setRenaming(null);
    };
      const onKey = (e: KeyboardEvent) => {
      if (arrowMenuKeys(e, document.querySelector("[data-view-menu] .view-menu"))) return;
      if (e.key === "Escape") {
        e.preventDefault();
        setMenuFor(null);
        setRenaming(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [menuFor]);

  // A menu near the bottom of the window opens upwards.
  useEffect(() => {
    if (!menuFor) {
      setMenuUp(false);
      return;
    }
    const el = menuRef.current;
    if (!el) return;
    setMenuUp(el.getBoundingClientRect().bottom > window.innerHeight - 8);
  }, [menuFor]);

  const openCreate = () => {
    setName("");
    setProject("");
    setStatuses([]);
    setLabel("");
    setAssignee("");
    setText("");
    setMine(false);
    setCreating(true);
  };

  const submit = () => {
    const title = name.trim();
    if (!title) return;
    void run({
      type: "CreateView",
      name: title,
      view: {
        name: title,
        filter_label: label || null,
        filter_status: statuses,
        project: project || null,
        mine,
        filter_assignee: assignee || null,
        filter_text: text.trim(),
      },
    });
    setCreating(false);
  };

  const setDefault = (viewName: string) => {
    const defaults = { ...(snap.ui.defaultView ?? {}) };
    if (defaults[tab] === viewName) delete defaults[tab];
    else defaults[tab] = viewName;
    setUi({ defaultView: defaults });
    setMenuFor(null);
  };

  const duplicate = (viewName: string) => {
    void run({ type: "DuplicateView", name: viewName });
    setMenuFor(null);
  };

  const remove = async (viewName: string) => {
    setMenuFor(null);
    const ok = await askConfirm({
      title: `Delete ${viewName}?`,
      confirmLabel: "Delete view",
      danger: true,
    });
    if (!ok) return;
    const defaults = { ...(snap.ui.defaultView ?? {}) };
    if (defaults[tab] === viewName) {
      delete defaults[tab];
      setUi({ defaultView: defaults });
    }
    void run({ type: "DeleteView", name: viewName });
  };

  const rename = (viewName: string) => {
    const next = renameDraft.trim();
    setMenuFor(null);
    setRenaming(null);
    if (!next || next === viewName) return;
    const defaults = { ...(snap.ui.defaultView ?? {}) };
    if (defaults[tab] === viewName) {
      defaults[tab] = next;
      setUi({ defaultView: defaults });
    }
    void run({ type: "RenameView", name: viewName, new_name: next });
  };

  const toggleStatus = (s: string) =>
    setStatuses((current) =>
      current.includes(s) ? current.filter((x) => x !== s) : [...current, s],
    );

  return (
    <>
      <div className="viewtabs">
        <div className="viewtabs-left">
          <button
            className={`viewtab${tab === "issues" ? " on" : ""}`}
            onClick={() => onTab("issues")}
          >
            Issues
          </button>
          <button
            className={`viewtab${tab === "projects" ? " on" : ""}`}
            onClick={() => onTab("projects")}
          >
            Projects
          </button>
          <button className="viewtab-gear" title="View settings">
            <IconGear size={14} color={PALETTE.icon} />
          </button>
        </div>
        <div className="viewtabs-right" />
      </div>
      {creating ? (
        <div className="view-create">
          <input
            className="view-name"
            value={name}
            placeholder="View name"
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setCreating(false);
              }
            }}
          />
          <div className="view-fields">
            <select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">Any project</option>
              {store.projects
                .filter((p) => !p.archived)
                .map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
            </select>
            <div className="view-statuses">
              {/* Every workflow state a view can narrow to, custom ones too;
                  the canceled group is left out as it was before. */}
              {orderedStates(store)
                .filter((st) => st.group !== "Canceled")
                .map(({ name: s }) => (
                  <button
                    key={s}
                    className={statuses.includes(s) ? "view-status on" : "view-status"}
                    onClick={() => toggleStatus(s)}
                  >
                    <StatusIcon status={statusFlavor(store, s)} size={12} />
                    {s}
                  </button>
                ))}
            </div>
            <select aria-label="Filter by label" value={label} onChange={(e) => setLabel(e.target.value)}>
              <option value="">Any label</option>
              {store.labels.map((l) => (
                <option key={l.name} value={l.name}>
                  {l.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by assignee"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">Any assignee</option>
              <option value="Unassigned">Unassigned</option>
              {store.members.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
            <input
              className="view-text"
              aria-label="Filter by text"
              placeholder="Contains text..."
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <label className="view-mine">
              <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
              Assigned to me
            </label>
          </div>
          <div className="empty-actions">
            <button className="btn-primary" disabled={!name.trim()} onClick={submit}>
              Save view
            </button>
            <button className="btn-ghost" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      <div className="empty-state">
        {views.length === 0 ? (
          <>
            <div className="empty-art" />
            <h2>Create a view</h2>
            <p>
              Save a filtered, grouped and ordered look at your issues so you can come back to it.
            </p>
            {creating ? null : (
              <div className="empty-actions">
                <button className="btn-primary" onClick={openCreate}>
                  <IconPlus size={13} color={PALETTE.white} />
                  Create new view
                </button>
                <button className="btn-ghost">Documentation</button>
              </div>
            )}
          </>
        ) : (
          <div className="views-list">
            {views.map((v) => {
              const count = issuesForSavedView(listedIssues(store), v, me).length;
              const isDefault = v.name === defaultName;
              const starred = store.favourite_views.includes(v.name);
              return (
                <div className={`view-row${isDefault ? " is-default" : ""}`} key={v.name}>
                  <button className="view-row-main" onClick={() => onOpenView(v)}>
                    <IconViews size={15} color={PALETTE.icon} />
                    <span className="view-row-name">{v.name}</span>
                    {isDefault ? <span className="view-badge">Default</span> : null}
                    <span className="view-row-desc">{describeView(v)}</span>
                    <span className="view-row-count">{count}</span>
                  </button>
                  <button
                    className="view-row-star"
                    title={starred ? "Remove from favourites" : "Add to favourites"}
                    onClick={() =>
                      void run({
                        type: "SetViewFavourite",
                        name: v.name,
                        favourite: !starred,
                      })
                    }
                  >
                    {starred ? (
                      <IconStarFilled size={14} />
                    ) : (
                      <IconStar size={14} color={PALETTE.icon} />
                    )}
                  </button>
                  <div className="view-row-menu-wrap" data-view-menu>
                    <button
                      className="view-row-more"
                      title="View actions"
                      onClick={() => {
                        setRenaming(null);
                        setMenuFor(menuFor === v.name ? null : v.name);
                      }}
                    >
                      <IconMore size={14} color={PALETTE.icon} />
                    </button>
                    {menuFor === v.name ? (
                      <div ref={menuRef} className={menuUp ? "view-menu is-up" : "view-menu"}>
                        {renaming === v.name ? (
                          <input
                            className="view-menu-input"
                            aria-label="New view name"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                rename(v.name);
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setRenaming(null);
                              }
                            }}
                          />
                        ) : (
                          <button
                            onClick={() => {
                              setRenameDraft(v.name);
                              setRenaming(v.name);
                            }}
                          >
                            Rename
                          </button>
                        )}
                        <button onClick={() => duplicate(v.name)}>Duplicate</button>
                        <button onClick={() => setDefault(v.name)}>
                          {isDefault ? "Clear default" : "Set as default"}
                        </button>
                        <button className="danger" onClick={() => remove(v.name)}>
                          Delete
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

export function InboxScreen({ onOpenIssue }: { onOpenIssue: (issue: Issue) => void }) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [selected, setSelected] = useState<number | null>(null);
  const setUi = useApp((s) => s.setUi);
  const filter = snap.ui.inboxFilter ?? "all";

  // A notification is read by one person; a file written before it carried a
  // recipient counts as the current person's. Archived ones leave the inbox.
  const mine = (n: { to: string; archived: boolean }) => (n.to === "" || n.to === store.me) && !n.archived;
  const live = [...store.notifications]
    .filter((n) => mine(n) && !isSnoozed(n))
    .filter((n) => {
      const issue = store.issues.find((i) => i.number === n.issue);
      return !issue || !issue.deleted;
    })
    .sort((a, b) => b.day - a.day || b.id - a.id);
  const rows = filter === "unread" ? live.filter((n) => !n.read) : live;
  const current = rows.find((n) => n.id === selected) ?? null;
  const issueOf = (n: { issue: number }) => store.issues.find((i) => i.number === n.issue);
  const unread = live.filter((n) => !n.read).length;
  const anyArchivable = live.some((n) => n.read);
  const kindIcon = (kind: string, size = 15) =>
    kind === "Reminder" ? (
      <IconBell size={size} color={PALETTE.icon} />
    ) : kind === "Mention" ? (
      <IconAt size={size} color={PALETTE.icon} />
    ) : kind === "Assigned" ? (
      <IconPerson size={size} color={PALETTE.icon} />
    ) : kind === "StatusChange" ? (
      <IconStatusChange size={size} color={PALETTE.icon} />
    ) : kind === "Review" ? (
      <IconReview size={size} color={PALETTE.icon} />
    ) : (
      <IconComment size={size} color={PALETTE.icon} />
    );

  const verb = (kind: string) =>
    kind === "Comment"
      ? "commented on"
      : kind === "Mention"
        ? "mentioned you in"
        : kind === "Assigned"
          ? "assigned you"
          : kind === "StatusChange"
            ? "changed the status of"
            : kind === "Reminder"
              ? "reminded you about"
              : "requested your review of";

  return (
    <div className="inbox">
      <div className="inbox-list">
        <div className="inbox-head">
          <span className="inbox-head-title">Inbox</span>
          <div className="inbox-filters">
            <button
              className={filter === "all" ? "inbox-filter on" : "inbox-filter"}
              onClick={() => void setUi({ inboxFilter: "all" })}
            >
              All
            </button>
            <button
              className={filter === "unread" ? "inbox-filter on" : "inbox-filter"}
              onClick={() => void setUi({ inboxFilter: "unread" })}
            >
              Unread{unread > 0 ? ` ${unread}` : ""}
            </button>
          </div>
          {unread > 0 ? (
            <button className="inbox-mark" onClick={() => void run({ type: "MarkNotificationsRead" })}>
              Mark all as read
            </button>
          ) : null}
          {anyArchivable ? (
            <button
              className="inbox-mark"
              onClick={() => void run({ type: "ArchiveReadNotifications" })}
            >
              Archive read
            </button>
          ) : null}
        </div>
        {rows.map((n) => {
          const issue = issueOf(n);
          const identifier = issue
            ? `${store.teams.find((t) => t.name === issue.team)?.key ?? store.teams[0]?.key ?? "ISS"}-${issue.number}`
            : "an issue";
          return (
            <div
              key={n.id}
              role="button"
              tabIndex={0}
              aria-pressed={selected === n.id}
              className={`inbox-row${selected === n.id ? " on" : ""}${n.read ? "" : " unread"}`}
              onClick={() => {
                setSelected(n.id);
                if (!n.read) void run({ type: "SetNotificationRead", id: n.id });
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                setSelected(n.id);
                if (!n.read) void run({ type: "SetNotificationRead", id: n.id });
              }}
            >
              <span className="inbox-dot" />
              {kindIcon(n.kind)}
              <span className="inbox-text">
                <b>{n.actor}</b>
                <span className="inbox-preview">
                  {verb(n.kind)} {identifier}
                  {n.body ? ` · ${n.body}` : ""}
                </span>
                <span className="inbox-when">{daysAgo(n.day)}</span>
              </span>
              <button
                className="inbox-archive"
                title="Snooze until tomorrow"
                onClick={(e) => {
                  e.stopPropagation();
                  const until = Math.floor(Date.now() / 86400000) + 1;
                  void run({ type: "SnoozeNotification", id: n.id, until });
                  showToast("Snoozed until tomorrow", {
                    label: "Undo",
                    run: () => void run({ type: "SnoozeNotification", id: n.id, until: null }),
                  });
                }}
              >
                Snooze
              </button>
              <button
                className="inbox-archive"
                title="Archive"
                onClick={(e) => {
                  e.stopPropagation();
                  void run({ type: "ArchiveNotification", id: n.id, archived: true });
                }}
              >
                Archive
              </button>
            </div>
          );
        })}
        {rows.length === 0 ? (
          <div className="inbox-empty">
            {filter === "unread" ? "Nothing unread" : "You are all caught up"}
          </div>
        ) : null}
      </div>
      <div className="inbox-detail">
        {current ? (
          <div className="inbox-card">
            <div className="inbox-card-head">
              {kindIcon(current.kind, 18)}
              <b>{current.actor}</b>
              <span className="inbox-card-when">{daysAgo(current.day)}</span>
            </div>
            <p className="inbox-card-line">
              {verb(current.kind)}{" "}
              {(() => {
                const issue = issueOf(current);
                return issue
                  ? `${store.teams.find((t) => t.name === issue.team)?.key ?? "ISS"}-${issue.number}`
                  : "an issue";
              })()}
            </p>
            {current.body ? <p>{current.body}</p> : null}
            {(() => {
              const issue = issueOf(current);
              if (!issue) return null;
              const key = `${store.teams.find((t) => t.name === issue.team)?.key ?? "ISS"}-${issue.number}`;
              return (
                <button className="inbox-issue" onClick={() => onOpenIssue(issue)}>
                  <StatusIcon status={issue.status} size={14} />
                  <span className="inbox-issue-key">{key}</span>
                  <span className="inbox-issue-title">{issue.title}</span>
                  <span className="inbox-issue-open">Open issue</span>
                </button>
              );
            })()}
          </div>
        ) : (
          <div className="inbox-none">
            <IconInbox size={44} color={PALETTE.track} />
            <p>No notification selected</p>
            {unread > 0 ? <p className="inbox-unread-count">{unread} unread</p> : null}
          </div>
        )}
      </div>
    </div>
  );
}

/** Team › Archive: the issues, projects and documents a team has put away,
 *  each with a way back. */
export function ArchiveScreen({
  team,
  onOpenIssue,
}: {
  team: string;
  onOpenIssue: (issue: Issue) => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [tab, setTab] = useState<"issues" | "projects" | "documents">("issues");

  const issues = store.issues.filter((i) => i.team === team && i.deleted);
  const projects = store.projects.filter((p) => p.team === team && p.archived);
  const documents = store.documents.filter((d) => d.team === team);

  return (
    <div className="archive-screen">
      <div className="screen-tabs">
        {(
          [
            ["issues", `Issues ${issues.length}`],
            ["projects", `Projects ${projects.length}`],
            ["documents", `Documents ${documents.length}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={`screen-tab${tab === id ? " on" : ""}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "issues" ? (
        issues.length > 0 ? (
          <div className="archive-list">
            {issues.map((i) => (
              <div className="archive-row" key={i.number}>
                <StatusIcon status={i.status} size={14} />
                <span className="archive-key">{issueKey(i, store.teams)}</span>
                <span className="archive-title">{i.title}</span>
                <button className="btn-ghost" onClick={() => onOpenIssue(i)}>
                  View
                </button>
                <button
                  className="btn-ghost"
                  onClick={() => void run({ type: "RestoreIssue", number: i.number })}
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="archive-empty">No deleted issues for this team.</p>
        )
      ) : tab === "projects" ? (
        projects.length > 0 ? (
          <div className="archive-list">
            {projects.map((p) => (
              <div className="archive-row" key={p.name}>
                <IconProjects size={14} />
                <span className="archive-title">{p.name}</span>
                <span className="archive-key">{p.key}</span>
                <button
                  className="btn-ghost"
                  onClick={() =>
                    void run({ type: "UpdateProject", name: p.name, patch: { archived: false } })
                  }
                >
                  Unarchive
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="archive-empty">No archived projects for this team.</p>
        )
      ) : documents.length > 0 ? (
        <div className="archive-list">
          {documents.map((d) => (
            <div className="archive-row" key={d.id}>
              <IconDocuments size={14} />
              <span className="archive-title">{d.title}</span>
              <span className="archive-key">{d.author}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="archive-empty">No documents for this team.</p>
      )}
    </div>
  );
}
