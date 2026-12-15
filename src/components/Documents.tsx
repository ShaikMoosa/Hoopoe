import { useEffect, useMemo, useState } from "react";
import { useApp } from "../store";
import { askConfirm } from "../feedback";
import { documentsForTab, groupDocumentsByMonth, issueKey, type DocumentTab } from "../selectors";
import { PALETTE } from "../palette";
import type { Document, Issue } from "../backend/types";
import { Avatar, IconCalendar, IconCheck, IconCube, IconDocuments, IconLink, IconPlus, IconStar, IconStarFilled, IconClose, StatusIcon } from "./Icons";
import { Markdown } from "./Markdown";
import "../styles/library.css";

const TABS: { id: DocumentTab; label: string }[] = [
  { id: "recent", label: "Recent" },
  { id: "mine", label: "My documents" },
  { id: "shared", label: "Shared with me" },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (day: number) => {
  const d = new Date(day * 86400000);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};

/** The documents screen: tabs, a pinned strip and a table by month. */
export function DocumentsScreen({
  onOpenDocument,
  onNewDocument,
}: {
  onOpenDocument: (id: number) => void;
  onNewDocument: () => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [tab, setTab] = useState<DocumentTab>("recent");
  const [choosing, setChoosing] = useState(false);

  const pinned = store.documents.filter((d) => d.pinned);
  const unpinned = store.documents.filter((d) => !d.pinned);
  const shown = documentsForTab(store.documents, store.me, tab);
  const groups = useMemo(() => groupDocumentsByMonth(shown), [shown]);

  const pin = (d: Document) =>
    void run({ type: "UpdateDocument", id: d.id, patch: { pinned: true } });

  return (
    <div className="docs-screen">
      <div className="screen-bar">
        <div className="screen-tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`screen-tab${tab === t.id ? " on" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button className="btn-primary" onClick={onNewDocument}>
          <IconPlus size={13} color={PALETTE.white} />
          New document
        </button>
      </div>

      {pinned.length > 0 ? (
        <div className="pinned-row">
          {pinned.map((d) => (
            <div className="pinned-card" key={d.id}>
              <button className="pinned-main" onClick={() => onOpenDocument(d.id)}>
                <IconDocuments size={14} color={PALETTE.icon} />
                <span>{d.title}</span>
              </button>
              <button
                className="pinned-unpin"
                title="Unpin this document"
                onClick={() =>
                  void run({ type: "UpdateDocument", id: d.id, patch: { pinned: false } })
                }
              >
                <IconStarFilled size={13} />
              </button>
            </div>
          ))}
          <button
            className="pinned-more"
            title="Pin another document"
            onClick={() => setChoosing(true)}
          >
            <IconPlus size={13} color={PALETTE.icon} />
          </button>
          {choosing ? (
            <div className="pinned-choices">
              {unpinned.map((d) => (
                <button key={d.id} onClick={() => pin(d)}>
                  {d.title}
                </button>
              ))}
              <button className="pinned-cancel" onClick={() => setChoosing(false)}>
                Done
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="pinned-empty">
          <IconDocuments size={18} color={PALETTE.icon} />
          <span className="pinned-title">Pinned documents</span>
          <span className="pinned-note">Keep the documents you go back to most at the top</span>
          {choosing ? (
            <div className="pinned-choices">
              {unpinned.length === 0 ? (
                <span className="pinned-note">Create a document first.</span>
              ) : (
                unpinned.map((d) => (
                  <button key={d.id} onClick={() => pin(d)}>
                    {d.title}
                  </button>
                ))
              )}
              <button className="pinned-cancel" onClick={() => setChoosing(false)}>
                Done
              </button>
            </div>
          ) : (
            <button className="pinned-choose" onClick={() => setChoosing(true)}>
              Choose documents
            </button>
          )}
        </div>
      )}

      <div className="docs-table">
        <div className="docs-head">
          <span>Name</span>
          <span>Visibility</span>
          <span>Last activity</span>
        </div>
        {groups.map((group) => (
          <div className="docs-group" key={group.label}>
            <div className="docs-group-head">
              <span className="docs-caret">▾</span>
              <span>{group.label}</span>
              <span className="docs-group-count">{group.docs.length}</span>
            </div>
            {group.docs.map((d) => (
              <div className="docs-row" key={d.id}>
                <button className="docs-name" onClick={() => onOpenDocument(d.id)}>
                  <IconDocuments size={14} color={PALETTE.icon} />
                  <span>{d.title}</span>
                </button>
                <span className="docs-vis">
                  <IconCube size={12} color={PALETTE.icon} />
                  {d.team ?? "Private"}
                </span>
                <span className="docs-activity">
                  {d.updated === d.created ? "Created" : "Updated"} on {shortDay(d.updated)}
                </span>
              </div>
            ))}
          </div>
        ))}
        {shown.length === 0 ? (
          <div className="docs-blank">
            <p>No documents here yet.</p>
            <button className="btn-primary" onClick={onNewDocument}>
              New document
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** One document, opened in its own tab, with an editor and issue links. */
export function DocumentPage({
  id,
  onOpenIssue,
  onDeleted,
}: {
  id: number;
  onOpenIssue: (n: number) => void;
  onDeleted: () => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const setUi = useApp((s) => s.setUi);
  const { store } = snap;
  const doc = store.documents.find((d) => d.id === id);
  const [title, setTitle] = useState(doc?.title ?? "");
  const [body, setBody] = useState(doc?.body ?? "");
  const [linkTo, setLinkTo] = useState("");
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setTitle(doc?.title ?? "");
    setBody(doc?.body ?? "");
    setLinkTo("");
    // Only opening another document resets the editor, not a save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!doc) {
    return (
      <div className="doc-page">
        <p className="docs-blank">This document is gone.</p>
      </div>
    );
  }

  const commitTitle = () => {
    const next = title.trim();
    if (!next || next === doc.title) {
      setTitle(doc.title);
      return;
    }
    void run({ type: "UpdateDocument", id: doc.id, patch: { title: next } });
    setUi({
      tabs: snap.ui.tabs.map((t) =>
        t.kind === "document" && t.target === String(doc.id) ? { ...t, title: next } : t,
      ),
    });
  };
  const commitBody = () => {
    if (body !== doc.body) void run({ type: "UpdateDocument", id: doc.id, patch: { body } });
  };
  const author = store.members.find((m) => m.name === doc.author);
  const linked = doc.issues
    .map((n) => store.issues.find((i) => i.number === n))
    .filter((i): i is Issue => i !== undefined && !i.deleted);

  return (
    <div className="doc-page">
      <div className="doc-head">
        <IconDocuments size={16} color={PALETTE.icon} />
        <input
          className="doc-title"
          aria-label="Document title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <button
          className="round-btn"
          title={doc.pinned ? "Unpin this document" : "Pin this document"}
          onClick={() =>
            void run({ type: "UpdateDocument", id: doc.id, patch: { pinned: !doc.pinned } })
          }
        >
          {doc.pinned ? <IconStarFilled size={15} /> : <IconStar size={15} color={PALETTE.icon} />}
        </button>
        <button
          className="round-btn"
          title="Delete this document"
          onClick={() =>
            void askConfirm({
              title: `Delete ${doc.title}?`,
              confirmLabel: "Delete document",
              danger: true,
            }).then((ok) => {
              if (ok) void run({ type: "DeleteDocument", id: doc.id }).then(onDeleted);
            })
          }
        >
          <IconClose size={14} color={PALETTE.icon} />
        </button>
      </div>

      <div className="doc-meta">
        {author ? <Avatar initials={author.initials} rgb={author.rgb} size={16} /> : null}
        <span>{doc.author}</span>
        <span className="doc-dot">·</span>
        <IconCalendar size={13} color={PALETTE.icon} />
        <span>Created {shortDay(doc.created)}</span>
        <span className="doc-dot">·</span>
        <span>Updated {shortDay(doc.updated)}</span>
        <span className="doc-dot">·</span>
        <span>{doc.team ?? "Private"}</span>
      </div>

      {editing ? (
        <textarea
          className="doc-body"
          aria-label="Document body"
          placeholder="Start writing..."
          autoFocus
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onBlur={() => {
            commitBody();
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              (e.target as HTMLTextAreaElement).blur();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setBody(doc.body);
              setEditing(false);
            }
          }}
        />
      ) : (
        <div
          className="doc-body-view"
          role="button"
          tabIndex={0}
          title="Click to edit"
          onClick={() => setEditing(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setEditing(true);
            }
          }}
        >
          {doc.body.trim() ? (
            <Markdown text={doc.body} />
          ) : (
            <span className="docs-blank">Start writing...</span>
          )}
        </div>
      )}

      <section className="doc-links">
        <div className="doc-links-head">
          <IconLink size={14} color={PALETTE.icon} />
          <span>Linked issues</span>
        </div>
        {linked.length > 0 ? (
          linked.map((i) => (
            <div className="doc-link-row" key={i.number}>
              <StatusIcon status={i.status} size={14} />
              <button className="doc-link-issue" onClick={() => onOpenIssue(i.number)}>
                {issueKey(i, store.teams)} {i.title}
              </button>
              <button
                className="rel-remove"
                title="Unlink this issue"
                onClick={() =>
                  void run({ type: "UnlinkDocument", document: doc.id, number: i.number })
                }
              >
                <IconClose size={12} color={PALETTE.icon} />
              </button>
            </div>
          ))
        ) : (
          <p className="docs-blank">No issues linked yet.</p>
        )}
        <div className="doc-link-form">
          <select
            aria-label="Issue to link"
            value={linkTo}
            onChange={(e) => setLinkTo(e.target.value)}
          >
            <option value="">Choose an issue...</option>
            {store.issues
              .filter((i) => !i.deleted && !doc.issues.includes(i.number))
              .map((i) => (
                <option key={i.number} value={i.number}>
                  {issueKey(i, store.teams)} {i.title}
                </option>
              ))}
          </select>
          <button
            className="btn-primary"
            disabled={!linkTo}
            onClick={() => {
              void run({ type: "LinkDocument", document: doc.id, number: Number(linkTo) });
              setLinkTo("");
            }}
          >
            <IconCheck size={12} color={PALETTE.white} />
            Link
          </button>
        </div>
      </section>
    </div>
  );
}
