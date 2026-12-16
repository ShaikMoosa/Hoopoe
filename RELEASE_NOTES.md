# Hoopoe 0.12.0

The gaps a side-by-side comparison with Linear turned up.

Right-click an issue in a list or on a board for its actions. Filters narrow by
priority, creator and due, created or updated date, and F opens them. Drag
issues between groups, and under Manual ordering they stay where you drop
them. / opens a search page with tabs for issues, projects, documents and
reviews.

Triage issues stay out of lists and boards until accepted, and can be marked
duplicate or snoozed, with 1, 2, 3 and H. Cycles can repeat every few weeks,
and closing one offers to carry unfinished issues into the next. The new issue
window has Create more and a file attachment. The Projects screen has New
project, filters and ordering.

The document editor has a formatting toolbar, a / menu for headings, lists and
code, comments, and earlier versions you can restore. Initiatives have Active,
Planned and All tabs, members and teams can be searched, and an inbox item can
be snoozed until tomorrow.

Project progress counts canceled and duplicate issues as closed on every
screen.

# Hoopoe 0.11.0

Two QA passes of fixes: navigation, feedback, split view and small windows.

Breadcrumbs link back to the team and project, and previous/next on an issue
walks the list it was opened from (filters, grouping and board columns
included). Statuses are read by name everywhere, so renamed workflow states
sort, filter and show in Reviews and Ctrl K as they should. Confirms and
alerts are in-app dialogs instead of system pop-ups; deleting an issue offers
Undo, and filing one says so with a link to open it. New issues start with no
project. Comments and status changes on an issue show in the order they
happened. Features Hoopoe doesn't have (agent, automations, dashboards,
customers, integrations) no longer show in the sidebar, shortcuts or Settings.

Split view works pane by pane: anything done in the right pane changes the
right pane, it has its own display and filter panels, and with one tab it
opens a copy rather than showing the same tab twice. Every screen fits the
window down to the app's minimum size: the issue page moves its properties
under the issue when narrow, list rows keep their titles and drop chips, and
the Projects table drops columns instead of scrolling sideways. Scrollbars are
dark and thin throughout.

Initiatives has a sidebar entry once switched on in Settings and a "Go to
initiatives" command. Setting a reminder confirms it with Undo and shows its
day by the bell. Documents link issues through the searchable issue picker and
delete with a bin icon.

# Hoopoe 0.10.0

Workflow states per team, and initiatives.

Issue statuses are now workspace data, not a fixed enum. Settings › Issues ›
Workflow lists the states grouped by type (backlog, unstarted, started,
completed, canceled) with a default new issues start in; a team can add,
rename, recolour, reorder and delete states, and every surface — the composer,
rail, board, filters, saved views and the MCP — reads them. Renaming a state
moves its issues and saved-view filters; deleting one keeps at least one per
group and moves its issues over.

Initiatives are real: an initiative groups projects under one outcome with an
owner, status, target and updates, its own screen showing each project's
combined progress, and a project rail row to join one. The MCP covers both
(workflow states and initiatives), and the browser fixture mirrors every
command.

# Hoopoe 0.9.0

Per-team estimates, project labels, custom emoji, reminders and split view.

Each team picks its estimate scale (none, Fibonacci, exponential, linear or
T-shirt) from Teams; the issue rail, chips and MCP validation follow it, and a
T-shirt scale reads as sizes. Projects get their own label set, managed in
Settings › Projects › Labels and set from the project rail, kept apart from
issue labels. Custom emoji added in Settings › Features › Emojis join the
reaction picker. A due reminder (`Shift H`, or MCP `remind`) becomes one inbox
notification the next time the app opens. A tab can be split so two screens
show side by side (`Alt ⇧ 1-9` picks the right pane).

# Hoopoe 0.8.0

A second parity batch: comments react, cycles chart, documents read, teams archive.

Comments take emoji reactions (a chip per emoji with a count, toggled per person,
also over MCP `toggle_reaction`). Each cycle opens a page with scope, completed
count, a progress bar and a burndown drawn from the issues' own activity; it is
the current cycle that `G V` reaches. Documents read as Markdown with Edit
switching to the textarea, matching issue pages. `G X` opens a team archive
with deleted issues (restore), archived projects (unarchive) and documents.

# Hoopoe 0.7.0

Markdown, issue stepping, comment editing, inbox filters and a shortcut sweep.

Issue descriptions and comments now render as Markdown — headings, lists,
task items, fenced code, quotes, links and inline emphasis — from React
elements, so stored HTML never runs. The issue page gains a position counter
with previous/next buttons that step through the team's issues newest first,
skipping the trash. Comments can be edited and deleted by their author, in the
page and over MCP (`edit_comment`, `delete_comment`). The inbox filters All /
Unread and archives a notification or every read one; archived notifications
leave the count. Issues can move to another team from the header (`Ctrl ⇧ M`)
or the issue menu, taking the new team's key and clearing a project that
belonged to the old team; MCP `update_issue` gains a `team` argument.

Every shortcut in the drawer now does something: `G R`, `G S`, `G J`, `G L`,
`G N`, `G -` and `G Q` route to their screens (initiatives, dashboards and
customers say plainly they are not part of Hoopoe), and `O D`, `O T`, `O C`
and `O U` open document, team, cycle and user pickers. Shortcuts that cannot
work in a single local workspace — switch workspace, log out, split view,
toasts, reminders — are no longer listed.

# Hoopoe 0.6.0

MCP coverage for the rest of the workspace, and two fixes found by testing.

An agent can now create, edit and delete cycles; create, edit, link and delete
documents; create, move and delete milestones; post project updates and manage
project resources; and relate issues (blocks, blocked by, related, duplicate)
and link them to pull requests, URLs and documents. That is 18 new tools, 37 in
all, each running the same commands as the window. Cycles gain an `UpdateCycle`
command so their dates, closed state and name can change; a rename moves the
cycle on every issue in it.

Two fixes: `update_project` now treats an explicit `null` as clearing the
field, so `"health": null` empties it instead of silently doing nothing (the
`clear` list still works); and `delete_project` counts only live issues in
`issues_moved`, leaving trashed ones out of the tally.

# Hoopoe 0.5.0

MCP issue lifecycle, triage and a clear-labels fix.

An agent can now delete an issue into the trash and bring it back: `delete_issue`
takes the issue and its sub-issues, `restore_issue` returns them, and both
refuse the wrong state. `list_issues` gained a `triage` filter and every issue
result now says whether it waits in triage, so an agent can work the triage
queue: accept with `triage: false` and a status, decline with Canceled, or send
it back. `update_issue` now also accepts `labels` in `clear`, which the schema
promised but the call refused, and commenting on a deleted issue returns a
clear error instead of writing to the trash.

# Hoopoe 0.4.2

MCP project tools.

An agent can now create a project, change its name, description, lead, dates,
status, health, priority, members and archived flag, and delete it. Deleting a
project moves its issues to another project rather than deleting them, and the
result says where they went.

# Hoopoe 0.4.1

MCP fixes found by testing the installed server end to end.

The list tools (teams, issues, comments, projects, cycles, documents) now
return their results inside an object, as MCP requires, so clients that read
structured content get the data. `list_issues` also accepts a `priority`
filter, which it previously ignored.

# Hoopoe 0.4.0

The app is an MCP server too.

Point an MCP client at the installed `hoopoe.exe` with the `--mcp` argument,
and an AI agent can read and change the same workspace the window uses: teams,
issues, comments, projects, cycles, documents and search, plus creating and
updating issues and adding comments. There is no second program to install and
no network service. Writes go through the same rules as the window and are
saved under a lock both sides take, so an agent and the window cannot overwrite
each other.

```json
{
  "mcpServers": {
    "hoopoe": {
      "command": "C:\\Users\\<you>\\AppData\\Local\\Hoopoe\\hoopoe.exe",
      "args": ["--mcp"]
    }
  }
}
```

# Hoopoe 0.3.2

No terminal behind the window.

The launcher started as a console program, so a command prompt opened with the
app. Release builds are now a GUI program; debug builds keep their console for
logging. The logo from 0.3.1 is unchanged and still appears on the window and
the taskbar.

# Hoopoe 0.3.1

The app's own logo, everywhere it was missing.

## Logo

The workspace home, the browser title bar and the favicon now show the hoopoe
logo instead of a letter, and the window and installer icons are generated from
the same image.

# Hoopoe 0.3.0

The last of the reference's screens, and the checks that keep them honest.

## Documents

Long-form pages with a title, a body, an author, dates and a pin. They open in
their own tab, link to issues, and the issue shows the link and opens the page.
The Documents screen has Recent, My documents and Shared with me tabs, a pinned
strip and a table grouped by month.

## Templates

Reusable issue bodies and properties. `Alt C` starts the composer on a template
picker, `Ctrl Alt Shift T` applies one to the open issue, and the issue menu
saves an issue as a template. Settings › Templates edits them.

## Settings

An Overview with setup cards, a changelog and integrations; project statuses as
named data inside their five groups, with add, rename, recolour and remove;
Initiatives with a persisted toggle and update schedule; Templates; Labels.

## Screens and views

Workspace and team homes, Reviews grouped as ready to merge, draft and merged,
Triage with accept, move and decline, drafts kept when a composer is abandoned,
and Members, Teams and Customize sidebar. Views carry filters as chips, have a
default per screen, and cycles have their own screen and tab.

## Design and checks

Colours, type and metrics come from the measured table in one token file, menus
and popovers share a surface and a keyboard cursor, and `npm run parity` scores
nine screens against the reference captures. `npm run e2e` drives six flows in a
headless browser on every pull request.
