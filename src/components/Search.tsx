import { useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { PALETTE } from "../palette";
import { useApp } from "../store";
import { issueKey, visibleIssues } from "../selectors";
import type { Store } from "../backend/types";
import { IconCube, StatusIcon } from "./Icons";
import "../styles/search.css";

const TABS = ["All", "Issues", "Projects", "Documents", "Reviews"] as const;
type SearchTab = (typeof TABS)[number];
type Kind = Exclude<SearchTab, "All">;

export interface SearchHit {
  kind: Kind;
  key: string;
  /** The issue number, project name or document id to open. */
  target: number | string;
  title: string;
  detail: string;
  status?: string;
}

/** Everything whose text holds every word typed, grouped by kind. */
export function searchWorkspace(store: Store, query: string): SearchHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const matches = (text: string) => {
    const haystack = text.toLowerCase();
    return words.every((w) => haystack.includes(w));
  };
  const issues = visibleIssues(store);
  const hits: SearchHit[] = [];
  for (const i of issues) {
    const key = issueKey(i, store.teams);
    const comments = i.comments.map((c) => c.body).join(" ");
    if (matches(`${key} ${i.title} ${i.description} ${comments}`)) {
      hits.push({ kind: "Issues", key, target: i.number, title: i.title, detail: i.status, status: i.status });
    }
  }
  for (const p of store.projects) {
    if (!p.archived && matches(`${p.name} ${p.description}`)) {
      hits.push({ kind: "Projects", key: p.name, target: p.name, title: p.name, detail: p.status });
    }
  }
  for (const d of store.documents) {
    if (matches(`${d.title} ${d.body}`)) {
      hits.push({ kind: "Documents", key: `doc-${d.id}`, target: d.id, title: d.title, detail: d.author });
    }
  }
  for (const i of issues) {
    for (const link of i.links) {
      if (link.kind !== "PullRequest") continue;
      const key = issueKey(i, store.teams);
      if (matches(`${link.label} ${link.url} ${key} ${i.title}`)) {
        hits.push({
          kind: "Reviews",
          key: `${key}-${link.url}`,
          target: i.number,
          title: link.label,
          detail: `${key} · ${link.state ?? "Link"}`,
        });
      }
    }
  }
  return hits;
}

/** The search page `/` opens: one box, a tab per kind of thing. */
export function SearchScreen({ onOpen }: { onOpen: (hit: SearchHit) => void }): JSX.Element {
  const store = useApp((s) => s.snap!.store);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<SearchTab>("All");
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const found = searchWorkspace(store, query);
  const hits = tab === "All" ? found : found.filter((h) => h.kind === tab);
  const at = Math.min(cursor, Math.max(0, hits.length - 1));

  return (
    <div className="search-screen">
      <input
        ref={input}
        className="search-box"
        aria-label="Search the workspace"
        placeholder="Search issues, projects and documents..."
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setCursor(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setCursor(Math.min(hits.length - 1, at + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setCursor(Math.max(0, at - 1));
          } else if (e.key === "Enter" && hits[at]) {
            e.preventDefault();
            onOpen(hits[at]);
          } else if (e.key === "Escape") {
            e.preventDefault();
            if (query) setQuery("");
            else input.current?.blur();
          }
        }}
      />
      <div className="search-tabs" role="tablist">
        {TABS.map((name) => (
          <button
            key={name}
            role="tab"
            aria-selected={tab === name}
            className={tab === name ? "viewtab on" : "viewtab"}
            onClick={() => {
              setTab(name);
              setCursor(0);
              input.current?.focus();
            }}
          >
            {name}
            {query && name !== "All" ? ` ${found.filter((h) => h.kind === name).length}` : ""}
          </button>
        ))}
      </div>
      <div className="search-results">
        {hits.length === 0 ? (
          <p className="search-empty">
            {query ? "Nothing matches that." : "Find issues, projects, documents and reviews."}
          </p>
        ) : (
          hits.map((hit, index) => (
            <button
              key={`${hit.kind}-${hit.key}`}
              className={index === at ? "search-hit is-cursor" : "search-hit"}
              onMouseEnter={() => setCursor(index)}
              onClick={() => onOpen(hit)}
            >
              {hit.status ? (
                <StatusIcon status={hit.status} size={14} />
              ) : (
                <IconCube size={14} color={PALETTE.icon} />
              )}
              {hit.kind === "Issues" ? <span className="search-key">{hit.key}</span> : null}
              <span className="search-title">{hit.title}</span>
              <span className="search-detail">
                {tab === "All" ? `${hit.kind.slice(0, -1)} · ` : ""}
                {hit.detail}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
