# Hoopoe

A desktop issue tracker: projects, cycles, sub-issues, an issue list grouped by
status, priority or project, saved views and labels, an editable issue panel with
comments, an inbox of recent comments, and a quick-search palette. Everything is
stored on this machine.

## Run it

```
cargo run
```

Or build once and start the program directly:

```
cargo build
target\debug\hoopoe.exe
```

## What it does

- **Issue list** grouped by status (or priority, or project), with the columns
  Issue, Labels, Status, Due and Who. Tabs narrow the list to everything, active
  work, or the backlog. Click a row to open it on the right.
- **Board** — the same issues as columns of cards, one column per group, chosen
  with the List / Board switch next to the tabs. Drag a card onto another column
  to change it: status, priority or project, whichever the board is grouped by.
  A card you only click opens its issue instead of moving it.
- **Issue panel**: edit the title and description in place, and change status,
  priority, assignee, labels, project, cycle, due date and estimate from the
  menus on each row. The bin at the top right deletes the issue after asking
  once — and takes its sub-issues with it.
- **Sub-issues**: the panel lists what sits under an issue, with a `0 of 2`
  progress count, and a field at the bottom files another one as you type.
  Clicking one opens it; a small crumb at the top jumps back to the parent. In
  the list, a sub-issue steps in under its parent and the parent's chevron folds
  the whole run away.
- **Cycles**: time boxes in the sidebar, each with its own count and a `+` to
  start another (two weeks from today). Click one to see only what was committed
  to it; the panel's Cycle row moves an issue between them. Right-click a cycle
  to open or delete it.
- **Picking several issues**: Ctrl-click adds a row to the set, Shift-click takes
  a run from the last row you clicked. While more than one is picked the toolbar
  becomes the set's toolbar: set status, priority, assignee or cycle for all of
  them at once, or clear the set.
- **Due dates**: the menu has quick choices (today, tomorrow, in three days, in
  a week, in two weeks) and a month calendar for any other day.
- **New issue** (`C`, or the purple button): title, description, project,
  status, priority and labels. It lands in the project you are looking at.
- **Projects, views and labels** each have a `+` beside their heading. A project
  has a short key that prefixes its issue numbers (`GLY-101`). Right-click a
  project, view or label to rename or delete it; deleting a project moves its
  issues to another project rather than losing them.
- **Views** remember the filters in force when you saved them: a project, a
  label, a set of statuses, "assigned to me", and the text in the filter box.
- **Filter** narrows by label, status and who; the chips under the tabs show
  what is on and clear it with one click. **Display** hides completed issues,
  collapses or expands every group, and saves the current list as a view.
- **Inbox** lists every comment in the workspace, newest first, with a count of
  what arrived since you last looked. Click a line to open its issue.
- **Search** (`Ctrl+K`) finds an issue by number or words in its title, or starts
  a new one.
- **The workspace menu** (top left) jumps to all issues, your issues or the
  inbox, and can start over from the sample workspace after asking first.

## Take a picture of the window

```
target\debug\hoopoe.exe --screenshot shots\now.png
```

The window opens without taking focus (and on Windows behind other windows),
draws about 120 frames, saves the picture and exits. Started without the option
it opens normally.

## Where your issues are kept

`%LOCALAPPDATA%\Hoopoe Workspace\store.json`

Delete that file to go back to the starting sample workspace, or use the
workspace menu. Picture runs read the sample workspace and never write, so
taking a screenshot cannot change your own issues.

## Keyboard

| Key | Action |
| --- | --- |
| `C` | New issue |
| `Ctrl+K` | Search issues / commands |
| `↑` `↓` or `J` `K` | Move through the list |
| `/` | Jump to the text filter |
| `Enter` | Send the comment, or file the sub-issue, you are typing |
| `Esc` | Close the menu, dialog or issue panel |
| `Ctrl+Enter` | Create the issue from the dialog |

## Tests

```
cargo test
```

Three groups run: the domain rules, the workspace on disk (save, reopen, a
damaged file), and `tests/e2e.rs`, which opens the real window offscreen and
clicks it — every button, menu, dialog, filter and the calendar — checking what
the window actually did afterwards.

