<p align="center">
  <img src="assets/logo.png" alt="Hoopoe: an orange hoopoe bird with a fanned crest" width="150">
</p>

<h1 align="center">Hoopoe</h1>

<p align="center">
  A local-first desktop issue tracker for Windows.<br>
  Projects, cycles, sub-issues, boards and saved views — everything stays on your machine.
</p>

<p align="center">
  <a href="https://github.com/ShaikMoosa/Hoopoe/actions/workflows/checks.yml"><img alt="Checks" src="https://github.com/ShaikMoosa/Hoopoe/actions/workflows/checks.yml/badge.svg"></a>
  <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows-0078D4">
  <img alt="Shell: Tauri 2" src="https://img.shields.io/badge/shell-Tauri%202-24C8DB">
  <img alt="Front end: React 19 and TypeScript" src="https://img.shields.io/badge/front%20end-React%2019%20%2B%20TypeScript-61DAFB">
  <img alt="Core: Rust" src="https://img.shields.io/badge/core-Rust-000000">
</p>

![The Hoopoe issue list grouped by status, with labels, projects and assignees](assets/app-list.png)

## About

Hoopoe is an issue tracker you run yourself. There is no account, no server and
no sync: open the app and your issues are there, on the same machine, in a JSON
file you own. It is built for solo work and small teams where a hosted tracker
is more ceremony than help — plan a few projects, commit issues to cycles, break
work into sub-issues and watch the list move.

Everything you would expect from a tracker is here: a grouped issue list, a
board, saved views, labels, due dates, estimates, milestones, comments and an
inbox. It is keyboard-first, and the shortcuts it advertises are the ones it
answers.

## Features

**Issues**
- A list grouped by status, priority or project, with tabs for all issues,
  active work and the backlog.
- Click a row to open it: edit the title and description in place, and change
  status, priority, assignee, labels, project, cycle, due date, estimate and
  milestone from the properties rail. The header steps to the previous or
  next issue with a position counter, and moves the issue to another team.
- Descriptions and comments are Markdown: headings, lists, task items, code,
  quotes, links and emphasis render as text, never as HTML.
- Sub-issues with a progress count, filed by typing; relations (blocked,
  blocking, related, duplicate) and links to URLs.
- Workflow states are workspace data: add, rename, recolour and reorder the
  states an issue moves through in Settings › Issues › Workflow.
- Comments with activity history; the author can edit or delete their own,
  and the inbox filters All / Unread and archives what is done.

**Documents and templates**
- Long-form documents with a pinned strip, a table by month and an editor;
  a document links to issues and opens from the issue's link.
- Issue templates: `Alt C` starts from one, `Ctrl Alt Shift T` applies one, and
  the issue menu saves an issue as a template.
- Workspace and team homes, Reviews (pull requests as ready to merge, draft and
  merged), Triage, drafts kept when a composer is abandoned, and Members, Teams
  and Customize sidebar under More.

**Planning**
- Projects with short keys that prefix issue numbers (`GLY-101`), target dates,
  milestones, progress and their own labels.
- Cycles: two-week time boxes, each with its own count, that issues are
  committed to.
- Initiatives group projects under one outcome, with an owner, target and
  updates, and show the projects' combined progress.
- Due dates with quick choices and a month calendar; a per-team estimate
  scale (Fibonacci, exponential, linear, T-shirt or none).
- Reminders (`Shift H`) that arrive as an inbox notification once due.

**Views**
- A board layout with one column per group; drag a card onto another column to
  change the property the board is grouped by, and split the window to show two
  screens side by side.
- Filter by label, status and assignee; display options hide completed issues,
  collapse groups and switch between list and board.
- Saved views remember the filters in force when you saved them.
- A command menu (`Ctrl K`) finds issues by number or title, and starts new
  ones.

**Working in bulk**
- `Ctrl`-click and `Shift`-click to pick several issues, then set status,
  priority, assignee or cycle for all of them at once.

**Local and durable**
- Every save lands in a temp file first and is moved into place, so a crash
  mid-write cannot leave a file that will not open.
- A store that no longer parses is kept beside the workspace as
  `store.damaged.json` rather than overwritten.

## Screenshots

![The issue view: properties rail, sub-issues, relations, links and activity](assets/app-issue.png)

## Tech stack

| Layer | What it is |
| --- | --- |
| Shell | [Tauri 2](https://tauri.app) — a native window around the web UI |
| Front end | React 19, TypeScript, Vite 8, Zustand |
| Core | `hoopoe-core`, a Rust crate with the domain model, store and command layer |
| Storage | JSON on disk under `%LOCALAPPDATA%` |

## Architecture

The window is a React app; the rules are Rust. Every change goes through one
command layer in `hoopoe-core`, so the same validation and the same persistence
apply whether the change comes from the bundled app or from the dev server.

```
React UI (src/)  ──invoke──▶  Tauri shell (src-tauri/)  ──▶  hoopoe-core
                                                              ├─ model   (statuses, issues, projects, cycles)
                                                              ├─ store   (the workspace in memory)
                                                              └─ persist (store.json, ui.json)
```

In a plain browser, with no Tauri shell around it, `src/backend/fixture.ts`
answers the same commands in memory against the sample workspace in `seed/`.
That is how a screen can be drawn and measured without building the app.

## Getting started

You need:

- **Windows 10 or 11** with the WebView2 runtime (included with Windows 11).
- **Node.js 24** — the version CI uses.
- **Rust** with the MSVC toolchain, installed through [rustup](https://rustup.rs).
  The exact compiler version is pinned in `rust-toolchain.toml`.

Clone, install and run:

```sh
git clone https://github.com/ShaikMoosa/Hoopoe.git
cd Hoopoe
npm ci
npm run tauri dev
```

The app opens on a sample workspace. Change anything you like — it is yours from
that point on.

To build an installer:

```sh
npm run tauri build
```

The NSIS setup and the executable land under `target/release/bundle/`.

## Where your issues are kept

`%LOCALAPPDATA%\Hoopoe Workspace\store.json` holds your issues, and `ui.json`
beside it holds the open tabs and the display options of each view.

Copy `store.json` and `ui.json` somewhere safe to back the workspace up; copy
them back to restore it. Delete the folder to go back to the starting sample
workspace. A picture run (`hoopoe.exe --screenshot`) shows the sample workspace
and writes nothing, so it cannot change your own issues. Installing a newer
version over an older one keeps the folder untouched.

## MCP server

The app is also an MCP server. Point an MCP client at the installed
`hoopoe.exe` with the `--mcp` argument, and an AI agent can read and change the
same workspace the window uses. There is no second program to install and no
network service or account.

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

It offers read tools (`workspace_info`, `list_teams`, `list_issues`,
`get_issue`, `list_comments`, `list_projects`, `get_project`, `list_cycles`,
`list_documents`, `get_document`, `search`) and write tools for issues
(`create_issue`, `update_issue`, `delete_issue`, `restore_issue`,
`add_comment`), projects (`create_project`, `update_project`, `delete_project`,
`add_project_update`, `add_project_resource`, `remove_project_resource`),
cycles (`create_cycle`, `update_cycle`, `delete_cycle`), documents
(`create_document`, `update_document`, `delete_document`, `link_document`,
`unlink_document`), milestones (`create_milestone`, `update_milestone`,
`delete_milestone`) and issue relations and links (`add_issue_relation`,
`remove_issue_relation`, `add_issue_link`, `remove_issue_link`). Issues can be
deleted into the trash and restored, and triaged issues can be listed and
worked. Writes go through the same commands as the app and are saved to
`store.json` atomically. Both the app and the server take a lock on the
workspace folder for the whole read-modify-write, so an edit made in either one
is kept.

Building from source also produces a standalone `hoopoe-mcp` binary for
development, and `npm run mcp:smoke` builds it and drives it end to end over
stdio against a throwaway workspace: initialize, list tools, create an issue,
update it, comment, read it back and check the file on disk.

## Keyboard

Hoopoe is built to be driven from the keyboard. Press `Ctrl /` in the app for
the full list.

| Key | Action |
| --- | --- |
| `C` | New issue |
| `Alt C` | New issue from a template |
| `V` | Open the issue (or the composer) full screen |
| `Ctrl K` | Command menu |
| `Ctrl /` | Advanced search |
| `/` | Search |
| `?` | Help menu |
| `Ctrl Alt /` | Keyboard shortcuts |
| `O` then `I` / `O` then `F` | Open an issue / open a favourite |
| `G` then `I` | Go to the inbox |
| `G` then `M` / `G` then `A` / `G` then `B` | Issues / active / backlog |
| `G` then `P` / `G` then `R` | Projects / reviews |
| `G` then `C` / `G` then `V` / `G` then `W` | Cycles / current / upcoming |
| `G` then `T` / `G` then `D` | Triage / drafts |
| `[` / `]` | Toggle the left / right sidebar |
| `Shift V` | Display options |
| `A` / `I` | Assign the issue / assign it to me |
| `L` / `S` / `P` | Change labels / status / priority |
| `Shift E` / `Shift D` | Change estimate / set due date |
| `Shift C` / `Shift P` / `Shift M` | Add to a cycle / project / milestone |
| `M` then `B` / `M` then `X` | Mark as blocked / blocking |
| `M` then `R` / `M` then `M` | Related / duplicate of another issue |
| `Ctrl Alt L` | Link a URL, pull request or document |
| `Ctrl Shift O` | File a sub-issue |
| `Ctrl Alt Shift T` | Apply a template to the issue |
| `Ctrl .` | Copy the issue ID |
| `Ctrl Delete` / `#` | Delete / restore the issue |
| `Esc` | Back, or close the open panel |

## Development

CI runs seven gates on every pull request and on `main`, and a release workflow builds the installer from a tag. Run the same ones before
you open a PR:

| Check | Command |
| --- | --- |
| Formatting | `cargo fmt --all --check` |
| Lint the core | `cargo clippy -p hoopoe-core --all-targets -- -D warnings` |
| Rust tests | `cargo test --locked -p hoopoe-core` |
| Front-end types | `npx tsc --noEmit` |
| Front-end tests | `npm test` |
| End-to-end checks | `npm run e2e` |
| Bundle the UI | `npm run build` |

The Rust tests cover the domain rules (`crates/core/tests/store.rs`), the
workspace on disk (`persist.rs` — save, reopen, an old file, a damaged file, a
picture run that never writes) and every command the window sends
(`commands.rs`, one check per command through the same JSON the window uses).

### End-to-end checks

`npm run e2e` loads the app headless in Chromium against the in-memory browser
workspace and drives six flows — opening an issue, filing one from the composer,
switching to the board, setting a due date from the calendar, applying a
template and marking the inbox read — asserting what changed each time. No file
on disk is written, so the person's store is never touched. `npm run release`
runs the build, both test suites and these checks.

### Screenshot parity

`npm run parity` renders the app at 1920×1032, screenshots nine screens into
`parity/shots/`, and compares each with its capture in `../reference` using
`reference/compare.py`. The run uses the browser build, whose workspace lives in
memory, so it never touches your store, and Chromium runs headless, so it never
takes focus. Scores are kept in `parity/baseline.json`; a screen that drops more
than a point is named and the command exits non-zero. Chromium comes from
`npx playwright install chromium` once.

### Project layout

```
crates/core/    hoopoe-core — domain model, store, persistence, commands
crates/mcp/     hoopoe-mcp — the MCP server, linked into the app and a standalone binary
src/            React + TypeScript UI
src/backend/    the Tauri bridge, and the browser fixture that stands in for it
src-tauri/      the Tauri shell: window, commands, bundling
seed/           the sample workspace the app starts on
tests/          front-end unit tests
assets/         logo and screenshots
```

## What's new in 0.3.0

- Documents: a model, a list with tabs and a pinned strip, a month table and an
  editor, linked to issues both ways.
- Issue templates, from `Alt C`, the issue menu and Settings › Templates.
- Settings: Overview, project statuses as data, Initiatives, Templates and
  Labels.
- Workspace and team homes, Reviews, Triage, drafts, Members, Teams and
  Customize sidebar.
- A measured design system enforced by tests, `npm run parity` against the
  reference captures, and `npm run e2e` in CI.
- A Windows installer built from a tag, with the workspace kept across upgrades.

## Contributing

Issues and pull requests are welcome. Keep a change focused, add a test for the
rule or the command you touched, and make the six checks above pass — CI runs
exactly those.

## License

No license file is included yet, so the default copyright applies: all rights
reserved.
