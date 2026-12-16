import { useEffect, useMemo, useRef, useState } from "react";
import { PALETTE } from "../palette";
import { useApp } from "../store";
import "../styles/composer.css";
import type { Issue, Priority, Status } from "../backend/types";
import { showToast } from "../feedback";
import {
  Avatar,
  IconClose,
  IconPaperclip,
  IconPerson,
  IconPlus,
  PriorityIcon,
  StatusIcon,
} from "./Icons";
import { issueKey, orderedStates, statusFlavor, statusLabel } from "../selectors";

const PRIORITIES: Priority[] = ["None", "Urgent", "High", "Medium", "Low"];
const PRIORITY_LABEL: Record<Priority, string> = {
  None: "No priority",
  Urgent: "Urgent",
  High: "High",
  Medium: "Medium",
  Low: "Low",
};

type Field = "status" | "priority" | "assignee" | "labels" | "project" | "template";

export function IssueComposer({
  open,
  fullscreen,
  team,
  project,
  preset,
  onClose,
  onCreated,
}: {
  /** Opens an issue the composer just filed, from the "Created" toast. */
  onCreated?: (issue: Issue) => void;
  open: boolean;
  fullscreen: boolean;
  team: string;
  project: string | null;
  /** Values a board column's + starts the new issue with. */
  preset?: {
    status?: Status;
    priority?: Priority;
    assignee?: string | null;
    project?: string;
    labels?: string[];
    /** The issue this one is filed under. */
    parent?: number | null;
    /** A draft being finished, and the text it carries. */
    title?: string;
    description?: string;
    draftId?: number;
    team?: string;
    /** Alt C opens the composer on its template picker. */
    pickTemplate?: boolean;
  } | null;
  onClose: () => void;
}) {
  const snap = useApp((s) => s.snap);
  const run = useApp((s) => s.run);
  const sidebarOpen = useApp((s) => s.snap?.ui.sidebarOpen ?? true);
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<string>("Todo");
  const [priority, setPriority] = useState<Priority>("None");
  const [assignee, setAssignee] = useState<string | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [projectName, setProjectName] = useState<string>(project ?? "");
  const [parent, setParent] = useState<number | null>(null);
  const [triage, setTriage] = useState(false);
  const [attachment, setAttachment] = useState<{ name: string; size: number } | null>(null);
  /** Keeps the window open for the next issue after one is filed. */
  const [createMore, setCreateMore] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<Field | null>(null);
  /** The team the issue is filed into: a draft or template can name its own. */
  const [targetTeam, setTargetTeam] = useState(preset?.team ?? team);
  const submitted = useRef(false);
  const wasOpen = useRef(false);
  /** The draft this composer opened to finish, kept across the close. */
  const draftId = useRef<number | null>(null);

  const store = snap?.store;
  const submitRef = useRef<() => void>(() => {});
  const projects = useMemo(
    () => (store?.projects ?? []).filter((p) => !p.archived && p.team === targetTeam),
    [store?.projects, targetTeam],
  );

  useEffect(() => {
    if (!open) return;
    setTitle(preset?.title ?? "");
    setDescription(preset?.description ?? "");
    setStatus(preset?.status ?? "Todo");
    setPriority(preset?.priority ?? "None");
    setAssignee(preset?.assignee ?? null);
    setLabels(preset?.labels ?? []);
    // A project is filled in only when the composer opens from one (its page
    // or a preset); otherwise the issue starts with no project.
    setProjectName(preset?.project ?? project ?? "");
    setParent(preset?.parent ?? null);
    setTriage(false);
    setAttachment(null);
    setTargetTeam(preset?.team ?? team);
    setMenu(preset?.pickTemplate ? "template" : null);
    submitted.current = false;
    draftId.current = preset?.draftId ?? null;
    titleRef.current?.focus();
    // Only opening resets the form: a store update must not wipe what is
    // being typed, nor the fact that it was just submitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Closing a composer with text in it keeps the text as a draft, unless the
  // draft it was finishing is still there to go back to.
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }
    if (wasOpen.current && !submitted.current && draftId.current === null) {
      const t = title.trim();
      // A draft keeps text only, so an attachment alone is not worth one.
      if (t || description.trim()) {
        void run({
          type: "SaveDraft",
          title: t,
          description,
          project: projectName,
          team: targetTeam,
          labels,
          parent,
        });
      }
    }
    wasOpen.current = false;
    // The fields are read at the moment the composer closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const canSubmit = title.trim().length > 0;

  const submit = () => {
    if (!canSubmit) return;
    submitted.current = true;
    void run({
      type: "CreateIssue",
      title: title.trim(),
      description,
      project: projectName,
      team: targetTeam,
      status,
      priority,
      labels,
      parent,
      assignee,
      triage,
      attachment,
    }).then(() => {
      // A finished draft is gone once, however many issues follow it.
      if (draftId.current !== null) {
        void run({ type: "DeleteDraft", id: draftId.current });
        draftId.current = null;
      }
      if (createMore) {
        setTitle("");
        setDescription("");
        setAttachment(null);
        submitted.current = false;
        titleRef.current?.focus();
      } else {
        onClose();
      }
      // The newest issue is the one just filed: say so, with a way to it.
      const created = useApp
        .getState()
        .snap?.store.issues.reduce<Issue | null>(
          (top, i) => (top === null || i.number > top.number ? i : top),
          null,
        );
      if (!created) return;
      const key = issueKey(created, useApp.getState().snap!.store.teams);
      showToast(`Created ${key}`, { label: "Open", run: () => onCreated?.(created) });
    });
  };

  useEffect(() => {
    submitRef.current = submit;
  });

  // Ctrl Enter creates the issue wherever the focus went, not only while
  // the title has it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        submitRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open || !store) return null;
  const parentIssue =
    parent !== null ? store.issues.find((i) => i.number === parent) : undefined;
  const toggleLabel = (name: string) =>
    setLabels((current) =>
      current.includes(name) ? current.filter((l) => l !== name) : [...current, name],
    );
  return (
    <div
      className={`cp-backdrop${sidebarOpen ? "" : " no-sidebar"}${
        fullscreen ? " is-fullscreen" : ""
      }`}
      onMouseDown={onClose}
    >
      <div
        className={`cp-panel${fullscreen ? " fullscreen" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="New issue"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {parentIssue ? (
          <div className="cp-parent">
            <span className="cp-parent-label">Sub-issue of</span>
            <span className="cp-parent-key">{issueKey(parentIssue, store.teams)}</span>
            <span className="cp-parent-title">{parentIssue.title}</span>
            <button
              className="cp-parent-clear"
              title="File it on its own"
              onClick={() => setParent(null)}
            >
              <IconClose size={11} color={PALETTE.icon} />
            </button>
          </div>
        ) : null}
        <input
          ref={titleRef}
          className="cp-title"
          value={title}
          placeholder="Issue title"
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          className="cp-description"
          value={description}
          placeholder="Add description..."
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="cp-properties">
          <button className="cp-chip" onClick={() => setMenu(menu === "status" ? null : "status")}>
            <StatusIcon status={statusFlavor(store, status)} size={14} />
            {statusLabel(store, status)}
          </button>
          <button
            className="cp-chip"
            onClick={() => setMenu(menu === "priority" ? null : "priority")}
          >
            <PriorityIcon priority={priority} size={14} />
            {PRIORITY_LABEL[priority]}
          </button>
          <button
            className="cp-chip"
            onClick={() => setMenu(menu === "assignee" ? null : "assignee")}
          >
            {assignee ? (
              <Avatar
                initials={store.members.find((m) => m.name === assignee)?.initials ?? "?"}
                rgb={store.members.find((m) => m.name === assignee)?.rgb ?? [120, 120, 120]}
                size={14}
              />
            ) : (
              <IconPerson size={14} color={PALETTE.icon} />
            )}
            {assignee ?? "Assignee"}
          </button>
          <button className="cp-chip" onClick={() => setMenu(menu === "labels" ? null : "labels")}>
            {labels.length > 0 ? `${labels.length} label${labels.length > 1 ? "s" : ""}` : "Labels"}
          </button>
          <button
            className="cp-chip"
            onClick={() => setMenu(menu === "project" ? null : "project")}
          >
            {projectName || "Project"}
          </button>
          <button
            className="cp-chip"
            title="Start from a template"
            onClick={() => setMenu(menu === "template" ? null : "template")}
          >
            Template
          </button>
          <button
            className={`cp-chip${triage ? " on" : ""}`}
            aria-pressed={triage}
            title="Send this issue to triage instead of straight to its team"
            onClick={() => setTriage((v) => !v)}
          >
            Triage
          </button>
        </div>
        {menu ? (
          <div className="cp-menu">
            {menu === "status"
              ? orderedStates(store).map((s) => (
                  <button
                    key={s.name}
                    className={`cp-option${s.name === status ? " on" : ""}`}
                    onClick={() => {
                      setStatus(s.name);
                      setMenu(null);
                    }}
                  >
                    <StatusIcon status={statusFlavor(store, s.name)} size={14} />
                    {s.name}
                  </button>
                ))
              : null}
            {menu === "priority"
              ? PRIORITIES.map((p) => (
                  <button
                    key={p}
                    className={`cp-option${p === priority ? " on" : ""}`}
                    onClick={() => {
                      setPriority(p);
                      setMenu(null);
                    }}
                  >
                    <PriorityIcon priority={p} size={14} />
                    {PRIORITY_LABEL[p]}
                  </button>
                ))
              : null}
            {menu === "assignee"
              ? store.members.map((m) => (
                  <button
                    key={m.name}
                    className={`cp-option${m.name === assignee ? " on" : ""}`}
                    onClick={() => {
                      setAssignee(m.name === assignee ? null : m.name);
                      setMenu(null);
                    }}
                  >
                    <Avatar initials={m.initials} rgb={m.rgb} size={14} />
                    {m.name}
                  </button>
                ))
              : null}
            {menu === "labels"
              ? store.labels.map((l) => (
                  <button
                    key={l.name}
                    className={`cp-option${labels.includes(l.name) ? " on" : ""}`}
                    onClick={() => toggleLabel(l.name)}
                  >
                    <i className="chip-dot" style={{ background: `rgb(${l.rgb.join(",")})` }} />
                    {l.name}
                  </button>
                ))
              : null}
            {menu === "template"
              ? store.templates.length === 0
                ? (
                    <button className="cp-option" disabled>
                      No templates yet
                    </button>
                  )
                : store.templates.map((t) => (
                    <button
                      key={t.id}
                      className="cp-option"
                      onClick={() => {
                        setTitle((current) => (t.title ? t.title + current : current));
                        setDescription(t.description);
                        setStatus(t.status ?? "Todo");
                        setPriority(t.priority ?? "None");
                        setLabels(t.labels);
                        if (t.project) setProjectName(t.project);
                        if (t.team) setTargetTeam(t.team);
                        setMenu(null);
                        titleRef.current?.focus();
                      }}
                    >
                      {t.name}
                    </button>
                  ))
              : null}
            {menu === "project"
              ? [{ name: "" }, ...projects].map((p) => (
                  <button
                    key={p.name || "none"}
                    className={`cp-option${p.name === projectName ? " on" : ""}`}
                    onClick={() => {
                      setProjectName(p.name);
                      setMenu(null);
                    }}
                  >
                    {p.name || "No project"}
                  </button>
                ))
              : null}
          </div>
        ) : null}
        <div className="cp-footer">
          <button
            className="cp-attach"
            title="Attach a file"
            aria-label="Attach a file"
            onClick={() => fileRef.current?.click()}
          >
            <IconPaperclip size={14} color={PALETTE.icon} />
          </button>
          <input
            ref={fileRef}
            type="file"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setAttachment({ name: file.name, size: file.size });
              e.target.value = "";
            }}
          />
          {attachment ? (
            <span className="cp-attachment">
              {attachment.name}
              <button title="Remove attachment" onClick={() => setAttachment(null)}>
                ×
              </button>
            </span>
          ) : null}
          <label className="cp-more">
            <input
              type="checkbox"
              checked={createMore}
              onChange={(e) => setCreateMore(e.target.checked)}
            />
            Create more
          </label>
          <span className="cp-hint">Ctrl Enter</span>
          <button className="cp-create" disabled={!canSubmit} onClick={submit}>
            <IconPlus size={13} color={PALETTE.white} />
            Create issue
          </button>
        </div>
      </div>
    </div>
  );
}