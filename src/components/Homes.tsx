import { useEffect, useState } from "react";
import { useApp } from "../store";
import { documentsForTab, teamMembers } from "../selectors";
import { PALETTE } from "../palette";
import type { Team } from "../backend/types";
import {
  IconCube,
  IconDocuments,
  IconPerson,
  IconPlus,
  IconStarFilled,
} from "./Icons";
import "../styles/library.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (day: number) => {
  const d = new Date(day * 86400000);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};

/** The workspace home: Overview and Documents tabs over the workspace's own
 *  documents, with an import card that really creates one. */
export function WorkspaceHome({
  onOpenDocument,
  onNewDocument,
  onOpenDocuments,
  onOpenMembers,
}: {
  onOpenDocument: (id: number) => void;
  onNewDocument: () => void;
  onOpenDocuments: () => void;
  onOpenMembers: () => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [tab, setTab] = useState<"overview" | "documents">("overview");
  const [editing, setEditing] = useState<"name" | "description" | null>(null);
  const [name, setName] = useState(store.workspace);
  const [description, setDescription] = useState(store.workspace_description ?? "");

  useEffect(() => {
    setName(store.workspace);
    setDescription(store.workspace_description ?? "");
  }, [store.workspace, store.workspace_description]);

  const save = (nextName: string, nextDescription: string) => {
    setEditing(null);
    void run({ type: "UpdateWorkspace", name: nextName, description: nextDescription });
  };
  const docs = documentsForTab(store.documents, store.me, "recent");

  return (
    <div className="home-screen">
      <div className="screen-bar">
        <div className="screen-tabs">
          <button
            className={`screen-tab${tab === "overview" ? " on" : ""}`}
            onClick={() => setTab("overview")}
          >
            Overview
          </button>
          <button
            className={`screen-tab${tab === "documents" ? " on" : ""}`}
            onClick={() => setTab("documents")}
          >
            Documents
          </button>
        </div>
        <button className="btn-primary" onClick={onNewDocument}>
          <IconPlus size={13} color={PALETTE.white} />
          New document
        </button>
      </div>

      <div className="home-hero">
        <span className="home-glyph" style={{ background: `rgb(${store.teams[0]?.rgb.join(",") ?? PALETTE.accentRgb})` }}>
          {store.workspace.slice(0, 1).toUpperCase()}
        </span>
        {editing === "name" ? (
          <input
            className="home-name-input"
            aria-label="Workspace name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => save(name, description)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save(name, description);
              } else if (e.key === "Escape") {
                e.preventDefault();
                setName(store.workspace);
                setEditing(null);
              }
            }}
          />
        ) : (
          <h1 className="home-name" onClick={() => setEditing("name")}>
            {store.workspace}
          </h1>
        )}
        {editing === "description" ? (
          <input
            className="home-desc-input"
            aria-label="Workspace description"
            autoFocus
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => save(name, description)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save(name, description);
              } else if (e.key === "Escape") {
                e.preventDefault();
                setDescription(store.workspace_description ?? "");
                setEditing(null);
              }
            }}
          />
        ) : (
          <p
            className={`home-desc${description ? "" : " is-empty"}`}
            onClick={() => setEditing("description")}
          >
            {description || "Add a description..."}
          </p>
        )}
        <button className="home-members" onClick={onOpenMembers}>
          <IconPerson size={13} color={PALETTE.icon} />
          {store.members.length} {store.members.length === 1 ? "member" : "members"}
        </button>
      </div>

      {tab === "overview" ? (
        <div className="home-import">
          <div className="import-art">
            <span className="import-card" />
            <span className="import-card" />
            <span className="import-card" />
          </div>
          <h2>Import your existing documents</h2>
          <p>Bring over what you already have, or start a new page here.</p>
          <div className="empty-actions">
            <button
              className="btn-primary"
              onClick={() =>
                void run({
                  type: "CreateDocument",
                  title: "Imported handbook",
                  body: "Imported from another tool. Replace this text with your own.",
                  team: store.teams[0]?.name ?? null,
                }).then(() => {
                  const docs = useApp.getState().snap?.store.documents ?? [];
                  const newest = docs.slice().sort((a, b) => b.id - a.id)[0];
                  if (newest) onOpenDocument(newest.id);
                })
              }
            >
              Import with Agent
            </button>
            <button className="btn-ghost" onClick={onNewDocument}>
              Create document
            </button>
          </div>
        </div>
      ) : (
        <div className="home-docs">
          {docs.length === 0 ? (
            <p className="docs-blank">No documents yet.</p>
          ) : (
            docs.map((d) => (
              <button className="home-doc-row" key={d.id} onClick={() => onOpenDocument(d.id)}>
                <IconDocuments size={14} color={PALETTE.icon} />
                <span className="home-doc-title">{d.title}</span>
                <span className="home-doc-meta">{d.team ?? "Private"}</span>
                <span className="home-doc-meta">{shortDay(d.updated)}</span>
              </button>
            ))
          )}
          <button className="home-all" onClick={onOpenDocuments}>
            All documents
          </button>
        </div>
      )}
    </div>
  );
}

/** A team's home: its own documents and a setup prompt that goes once the
 *  home has content. */
export function TeamHome({
  team,
  onOpenDocument,
  onNewTeamDocument,
  onOpenMembers,
  onOpenDocuments,
}: {
  team: Team;
  onOpenDocument: (id: number) => void;
  onNewTeamDocument: () => void;
  onOpenMembers: () => void;
  onOpenDocuments: () => void;
}) {
  const snap = useApp((s) => s.snap)!;
  const run = useApp((s) => s.run);
  const { store } = snap;
  const [tab, setTab] = useState<"overview" | "documents" | "automations">("overview");
  const [choosing, setChoosing] = useState(false);
  const members = teamMembers(store, team.name);
  const teamDocs = store.documents.filter((d) => d.team === team.name);
  const pinned = teamDocs.filter((d) => d.pinned);
  const unpinned = teamDocs.filter((d) => !d.pinned);
  const setup = teamDocs.length === 0;

  return (
    <div className="home-screen">
      <div className="screen-bar">
        <div className="screen-tabs">
          <button
            className={`screen-tab${tab === "overview" ? " on" : ""}`}
            onClick={() => setTab("overview")}
          >
            Overview
          </button>
          <button
            className={`screen-tab${tab === "documents" ? " on" : ""}`}
            onClick={() => setTab("documents")}
          >
            Documents
          </button>
          <button
            className={`screen-tab${tab === "automations" ? " on" : ""}`}
            onClick={() => setTab("automations")}
          >
            Automations
          </button>
        </div>
      </div>

      <div className="home-hero">
        <span
          className="home-glyph is-team"
          style={{ background: `rgb(${team.rgb.join(",")})` }}
        >
          <IconCube size={18} color={PALETTE.white} />
        </span>
        <h1 className="home-name">{team.name}</h1>
        <button className="home-members" onClick={onOpenMembers}>
          <IconPerson size={13} color={PALETTE.icon} />
          {members.length} {members.length === 1 ? "member" : "members"}
        </button>
      </div>

      {tab === "overview" ? (
        <>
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
            </div>
          ) : (
            <div className="pinned-empty">
              <IconDocuments size={18} color={PALETTE.icon} />
              <span className="pinned-title">Pinned documents</span>
              <span className="pinned-note">
                Keep the documents your team uses most at the top
              </span>
              {choosing ? (
                <div className="pinned-choices">
                  {unpinned.length === 0 ? (
                    <span className="pinned-note">Add a document first.</span>
                  ) : (
                    unpinned.map((d) => (
                      <button
                        key={d.id}
                        onClick={() =>
                          void run({
                            type: "UpdateDocument",
                            id: d.id,
                            patch: { pinned: true },
                          })
                        }
                      >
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

          {setup ? (
            <section className="setup-home">
              <h2>Set up this home</h2>
              <p>Group related documents and links into sections your team can browse</p>
              <div className="empty-actions">
                <button className="btn-ghost" onClick={onNewTeamDocument}>
                  <IconPlus size={12} color={PALETTE.icon} />
                  Add document
                </button>
                <button className="btn-ghost" disabled title="Not in Hoopoe yet">
                  Add section
                </button>
              </div>
            </section>
          ) : null}
        </>
      ) : tab === "documents" ? (
        <div className="home-docs">
          {teamDocs.length === 0 ? (
            <p className="docs-blank">No documents for {team.name} yet.</p>
          ) : (
            teamDocs
              .slice()
              .sort((a, b) => b.updated - a.updated)
              .map((d) => (
                <button className="home-doc-row" key={d.id} onClick={() => onOpenDocument(d.id)}>
                  <IconDocuments size={14} color={PALETTE.icon} />
                  <span className="home-doc-title">{d.title}</span>
                  <span className="home-doc-meta">{shortDay(d.updated)}</span>
                </button>
              ))
          )}
          <button className="home-all" onClick={onOpenDocuments}>
            All documents
          </button>
        </div>
      ) : (
        <div className="home-empty">
          <p>Automations are not in Hoopoe yet.</p>
          <p className="docs-blank">The reference's template gallery is tracked separately.</p>
        </div>
      )}
    </div>
  );
}
