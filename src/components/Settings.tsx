import { useMemo, useState } from "react";
import { PALETTE } from "../palette";
import { useApp } from "../store";
import { ShellFrame } from "./Shell";
import { IconSearch } from "./Icons";
import { SettingsLabels, SettingsProjectLabels } from "./SettingsLabels";
import { SettingsWorkflow } from "./SettingsWorkflow";
import { SettingsEmojis } from "./SettingsPages";
import { NotInHoopoe } from "./NotInHoopoe";
import {
  SettingsInitiatives,
  SettingsOverview,
  SettingsStatuses,
  SettingsTemplates,
} from "./SettingsPages";
import "../styles/settings.css";

export type SettingsPage = { id: string; label: string; group: string; blurb: string };

/** The pages the settings sidebar lists, in the captured order. */
export const SETTINGS_PAGES: SettingsPage[] = [
  { id: "overview", label: "Overview", group: "", blurb: "Manage your workspace and make the most of it" },
  { id: "issue-labels", label: "Labels", group: "Issues", blurb: "Labels group issues across teams" },
  { id: "issue-templates", label: "Templates", group: "Issues", blurb: "Reusable issue bodies" },
  { id: "issue-slas", label: "SLAs", group: "Issues", blurb: "Time targets for incoming issues" },
  { id: "issue-workflow", label: "Workflow", group: "Issues", blurb: "The states an issue moves through" },
  { id: "project-labels", label: "Labels", group: "Projects", blurb: "Labels for projects" },
  { id: "project-templates", label: "Templates", group: "Projects", blurb: "Reusable project bodies" },
  { id: "project-statuses", label: "Statuses", group: "Projects", blurb: "The statuses a project can take" },
  { id: "project-updates", label: "Updates", group: "Projects", blurb: "How project updates are written" },
  { id: "ai-agents", label: "AI & agents", group: "Features", blurb: "Agents that work on issues" },
  { id: "code", label: "Hoopoe Code", group: "Features", blurb: "Link branches and pull requests" },
  { id: "automations", label: "Automations", group: "Features", blurb: "Rules that run on their own" },
  { id: "reviews", label: "Reviews", group: "Features", blurb: "Where review requests arrive" },
  { id: "initiatives", label: "Initiatives", group: "Features", blurb: "Groups of projects" },
  { id: "documents", label: "Documents", group: "Features", blurb: "Docs kept beside the work" },
  { id: "customer-requests", label: "Customer requests", group: "Features", blurb: "Requests from customers" },
  { id: "releases", label: "Releases", group: "Features", blurb: "What ships when" },
  { id: "pulse", label: "Pulse", group: "Features", blurb: "A digest of recent activity" },
  { id: "asks", label: "Asks", group: "Features", blurb: "Questions for the team" },
  { id: "emojis", label: "Emojis", group: "Features", blurb: "Custom emoji for reactions" },
];

const GROUPS = ["Issues", "Projects", "Features"];

/** Settings pages for features Hoopoe leaves out on purpose (see SMO-425). */
const NOT_IN_HOOPOE = new Set([
  "issue-slas",
  "project-templates",
  "ai-agents",
  "code",
  "automations",
  "customer-requests",
  "releases",
  "pulse",
  "asks",
]);

/** What the sidebar lists. Left-out features keep their page, so an old tab
 *  or link still lands somewhere that explains, but they are not offered. */
const LISTED_PAGES = SETTINGS_PAGES.filter((p) => !NOT_IN_HOOPOE.has(p.id));

export function SettingsScreen({
  page,
  onPage,
  onBack,
}: {
  page: string;
  onPage: (id: string) => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState("");
  const current = SETTINGS_PAGES.find((p) => p.id === page) ?? SETTINGS_PAGES[0];
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? LISTED_PAGES.filter((p) => p.label.toLowerCase().includes(q)) : LISTED_PAGES;
  }, [query]);
  const groups = GROUPS.filter((g) => shown.some((p) => p.group === g));
  const top = shown.filter((p) => p.group === "");

  const row = (p: SettingsPage) => (
    <button
      key={p.id}
      className={p.id === current.id ? "set-nav on" : "set-nav"}
      onClick={() => onPage(p.id)}
    >
      {p.label}
    </button>
  );

  const sidebar = (
    <aside className="set-sidebar">
      <button className="set-back" onClick={onBack}>
        ‹ Back to app
      </button>
      <div className="set-search">
        <IconSearch size={13} color={PALETTE.icon} />
        <input
          value={query}
          placeholder="Search..."
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="set-list">
        {top.map(row)}
        {groups.map((g) => (
          <div className="set-group" key={g}>
            <div className="set-group-name">{g}</div>
            {shown.filter((p) => p.group === g).map(row)}
          </div>
        ))}
        {shown.length === 0 ? <div className="set-none">No settings found</div> : null}
      </div>
    </aside>
  );

  const openTab = useApp((s) => s.openTab);
  // Pages whose feature is descoped say why, instead of pretending to have
  // settings; a built feature that needs none (`built`) says where it lives.
  const deferred: Record<
    string,
    { reason: string; built?: boolean; action?: { label: string; run: () => void } }
  > = {
    "issue-slas": {
      reason:
        "SLAs need a policy engine and a clock that keeps running. Hoopoe has neither, so it does not track time targets.",
    },
    "project-templates": {
      reason:
        "Templates cover issues. Project templates would need a project body model the workspace does not have.",
    },
    "ai-agents": {
      reason: "An agent needs a hosted model and an environment. Hoopoe runs locally and talks to nothing.",
    },
    code: {
      reason:
        "Pull requests and branches are links on issues. Hoopoe does not connect to a code host.",
    },
    automations: {
      reason:
        "Automations need a scheduler that runs when the window is closed. Hoopoe has none; nothing runs on its own.",
    },
    reviews: {
      built: true,
      reason:
        "Reviews are the pull-request links on issues, shown in the Reviews screen. There is nothing to configure.",
      action: {
        label: "Open Reviews",
        run: () =>
          openTab({
            id: "reviews::all",
            kind: "reviews",
            team: null,
            target: null,
            view: "all",
            title: "Reviews",
          }),
      },
    },
    documents: {
      built: true,
      reason: "Documents are created from the Documents screen. There is nothing to configure.",
      action: {
        label: "Open Documents",
        run: () =>
          openTab({
            id: "documents::all",
            kind: "documents",
            team: null,
            target: null,
            view: "all",
            title: "Documents",
          }),
      },
    },
    "customer-requests": {
      reason:
        "Customer requests need a hosted inbox for customers to write to. Hoopoe has none.",
    },
    releases: {
      reason: "Releases need a code host to know what shipped. Hoopoe has none.",
    },
    pulse: {
      reason:
        "Pulse is a hosted digest. The Inbox and each project's Activity already show what changed.",
    },
    asks: { reason: "Asks are a hosted question-and-answer surface. Hoopoe has none." },
  };
  const placeholderPage = deferred[current.id];
  if (placeholderPage) {
    return (
      <ShellFrame title={`Settings › ${current.label}`} sidebar={sidebar}>
        <div className="set-page">
          <h1>{current.label}</h1>
          <p className="set-blurb">{current.blurb}</p>
          <NotInHoopoe
            title={
              placeholderPage.built ? "Nothing to configure" : `${current.label} is not part of Hoopoe`
            }
            reason={placeholderPage.reason}
            action={placeholderPage.action}
          />
        </div>
      </ShellFrame>
    );
  }

  const pageBody =
    current.id === "issue-labels" ? (
      <SettingsLabels />
    ) : current.id === "project-labels" ? (
      <SettingsProjectLabels />
    ) : current.id === "emojis" ? (
      <SettingsEmojis />
    ) : current.id === "issue-workflow" ? (
      <SettingsWorkflow />
    ) : current.id === "overview" ? (
      <SettingsOverview onPage={onPage} />
    ) : current.id === "project-statuses" ? (
      <SettingsStatuses />
    ) : current.id === "initiatives" ? (
      <SettingsInitiatives onPage={onPage} />
    ) : current.id === "issue-templates" ? (
      <SettingsTemplates />
    ) : null;
  if (pageBody) {
    return (
      <ShellFrame title={`Settings › ${current.label}`} sidebar={sidebar}>
        {pageBody}
      </ShellFrame>
    );
  }

  return (
    <ShellFrame title={`Settings › ${current.label}`} sidebar={sidebar}>
      <div className="set-page">
        <h1>{current.label}</h1>
        <p className="set-blurb">{current.blurb}</p>
        <SettingsBody page={current} />
      </div>
    </ShellFrame>
  );
}

function Empty({ what }: { what: string }) {
  return (
    <section className="set-card">
      <h2>Nothing here yet</h2>
      <p>{what}</p>
    </section>
  );
}

/** What each settings page shows. Pages whose data the workspace does not
 *  carry yet say so instead of drawing controls that would do nothing. */
function SettingsBody({ page: current }: { page: SettingsPage }) {
  const page = current.id;
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;

  switch (page) {
    case "project-updates": {
      const updates = store.projects.flatMap((p) =>
        p.updates.map((u) => ({ project: p.name, ...u })),
      );
      return (
        <>
        <p className="set-note">
          The reference configures update reminders here. Hoopoe has no reminders; this lists the
          updates already written on each project.
        </p>
        <section className="set-card">
          <h2>Project updates</h2>
          <ul className="set-rows">
            {updates.map((u, i) => (
              <li key={i}>
                <span className="set-row-name">{u.project}</span>
                <span className="set-row-body">{u.body}</span>
                <span className="set-row-count">{u.author}</span>
              </li>
            ))}
            {updates.length === 0 ? (
              <li className="set-row-empty">No project updates yet</li>
            ) : null}
          </ul>
        </section>
        </>
      );
    }
    default:
      return (
        <Empty
          what={`No ${current.label.toLowerCase()} yet. This page lists ${current.blurb.toLowerCase()} once the workspace has them.`}
        />
      );
  }
}
