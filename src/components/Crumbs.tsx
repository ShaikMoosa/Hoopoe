import { PALETTE } from "../palette";
import { useApp } from "../store";
import { teamIssuesTab } from "../navigation";
import type { Tab, Team } from "../backend/types";
import { IconArrowRight, IconIssues } from "./Icons";

// The pieces every header's breadcrumb is built from, so the list, issue and
// project headers draw and behave the same.

/** The team's coloured square; plain when there is no team to colour it. */
export function TeamGlyph({ team }: { team?: Team }) {
  return (
    <span
      className="header-team-glyph"
      style={team ? { background: `rgb(${team.rgb.join(",")})` } : undefined}
    >
      <IconIssues size={11} color={PALETTE.white} />
    </span>
  );
}

/** The team segment: its glyph and name, opening the team's issues. A header
 *  that must leave a covering view first (the full-screen issue) passes its
 *  own `onOpenTab`. */
export function TeamCrumb({ team, onOpenTab }: { team: Team; onOpenTab?: (tab: Tab) => void }) {
  const storeOpenTab = useApp((s) => s.openTab);
  const open = onOpenTab ?? storeOpenTab;
  return (
    <>
      <TeamGlyph team={team} />
      <button
        className="header-crumb"
        title={`Open ${team.name} issues`}
        onClick={() => open(teamIssuesTab(team.name))}
      >
        {team.name}
      </button>
    </>
  );
}

/** The arrow between two segments. */
export function CrumbSep() {
  return (
    <span className="header-sep">
      <IconArrowRight size={13} color={PALETTE.dim} />
    </span>
  );
}
