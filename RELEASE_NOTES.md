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
