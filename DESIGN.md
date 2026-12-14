---
version: alpha
name: Hoopoe
description: A local-first issue tracker whose desktop UI is a measured copy of the Linear desktop app at 1920x1032.
colors:
  primary: "#5e6ad2"
  on-primary: "#ffffff"
  canvas: "#121212"
  sidebar: "#090909"
  tabstrip: "#06090e"
  header: "#111111"
  strip: "#1a1a1a"
  card: "#1c1c1c"
  popover: "#212121"
  input: "#131314"
  ink: "#ffffff"
  ink-heading: "#ededed"
  ink-default: "#e6e6e6"
  ink-body: "#c9c9c9"
  ink-label: "#9e9e9e"
  ink-secondary: "#9a9a9a"
  ink-muted: "#8e8d95"
  ink-count: "#9d989e"
  ink-dim: "#6b6b6b"
  ink-icon: "#8a8f98"
  ink-id: "#e9e9eb"
  ink-sidebar: "#989898"
  hairline: "#1b1b1b"
  hairline-strong: "#2a2a2c"
  hairline-popover: "#333333"
  hover: "#1c1c1c"
  selected: "#232323"
  menu-hover: "#262628"
  cursor: "#1d1d1d"
  danger: "#e5484d"
  danger-soft: "#eb5757"
  warn: "#f2c94c"
  success: "#4cb782"
  purple: "#a371f7"
typography:
  title-lg:
    fontFamily: Inter Variable
    fontSize: 24px
    fontWeight: 590
    lineHeight: 32px
    letterSpacing: -0.24px
  heading-md:
    fontFamily: Inter Variable
    fontSize: 13px
    fontWeight: 590
    lineHeight: 16px
    letterSpacing: -0.13px
  body-md:
    fontFamily: Inter Variable
    fontSize: 13px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: -0.13px
  body-sm:
    fontFamily: Inter Variable
    fontSize: 12px
    fontWeight: 400
    lineHeight: 15px
    letterSpacing: -0.12px
  label-md:
    fontFamily: Inter Variable
    fontSize: 12px
    fontWeight: 510
    lineHeight: 15px
    letterSpacing: -0.12px
  id-mono:
    fontFamily: ui-monospace
    fontSize: 13px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
  keycap:
    fontFamily: ui-monospace
    fontSize: 11px
    fontWeight: 400
    lineHeight: 14px
    letterSpacing: -0.14px
rounded:
  xs: 4px
  sm: 5px
  md: 6px
  md-lg: 7px
  lg: 8px
  xl: 10px
  pill: 14px
  full: 9999px
spacing:
  xxs: 2px
  xs: 4px
  sm: 6px
  md: 8px
  lg: 10px
  xl: 12px
  xxl: 16px
  section: 24px
components:
  row:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.heading-md}"
    height: 44px
  row-hover:
    backgroundColor: "{colors.hover}"
  row-cursor:
    backgroundColor: "{colors.cursor}"
  row-selected:
    backgroundColor: "{colors.selected}"
  group-strip:
    backgroundColor: "{colors.strip}"
    textColor: "{colors.ink-heading}"
    typography: "{typography.heading-md}"
    rounded: "{rounded.md}"
    height: 36px
  menu:
    backgroundColor: "{colors.popover}"
    textColor: "{colors.ink-default}"
    rounded: "{rounded.lg}"
    padding: "{spacing.xs}"
  menu-item:
    textColor: "{colors.ink-default}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    height: 28px
  menu-item-hover:
    backgroundColor: "{colors.menu-hover}"
  chip:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    height: 22px
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 28px
  input:
    backgroundColor: "{colors.input}"
    textColor: "{colors.ink-default}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    height: 30px
  command-palette:
    backgroundColor: "{colors.popover}"
    textColor: "{colors.ink-heading}"
    typography: "{typography.body-md}"
    rounded: "{rounded.xl}"
    width: 720px
  display-options:
    backgroundColor: "{colors.popover}"
    textColor: "{colors.ink-label}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.xl}"
    width: 302px
---

# Hoopoe — Design Contract

Hoopoe is a local-first issue tracker whose desktop window is a measured copy of
the Linear desktop app: same bands, same surfaces, same 44px rows, same quiet
hairline elevation. The contract below is what future UI work must follow, and
what `tests/tokens.test.mjs` and `npm run parity` enforce.

The values were measured from the captured app in `../reference` (see
`reference/SCREENS.md`). A separate marketing-site style reference (near-black
`#08090a`, acid-lime `#e4f222`, Berkeley Mono, 0.5px borders) was reviewed and
**not** adopted: it describes linear.app's marketing pages, not the desktop app
this project copies. Its typographic craft — tight tracking, a 400–590 weight
band, mono issue IDs — is adopted because it matches the app and measurably
improves parity.

## Overview

The product should feel like a precision instrument in a dark room: near-black
surfaces, paper-white type, one muted indigo accent, and almost no ornament.
Hierarchy comes from surface steps and hairlines, not shadows. Density is high:
13px text, 44px rows, 6–12px radii, and controls that sit flat until hovered.

## Colors

Roles, all defined in `src/styles/tokens.css`:

- **Surfaces** step from the sidebar (`#090909`) through the tab strip
  (`#06090e`), header (`#111111`) and content (`#121212`) to raised strips
  (`#1a1a1a`), cards (`#1c1c1c`), inputs (`#131314`) and popovers (`#212121`).
- **Hairlines**: `#1b1b1b` between bands and around raised strips; `#2a2a2c` on
  menu edges; `#333333` on popovers and dialogs.
- **Text** steps from white (`#ffffff`) through headings (`#ededed`), default
  body (`#e6e6e6`), secondary (`#9a9a9a`), muted counts (`#8e8d95`–`#9d989e`)
  to dim (`#6b6b6b`). Issue IDs are `#e9e9eb`; sidebar items `#989898`.
- **Interaction**: hover rows `#1c1c1c`, the keyboard cursor `#1d1d1d`,
  selection `#232323`, menu hover and focus `#262628`.
- **Accents**: primary `#5e6ad2` (the only chromatic action colour), danger
  `#e5484d`, warning `#f2c94c`, success `#4cb782`, tag purple `#a371f7`.

Status and priority icons carry their own colours; never recolour them, and
never use the accent for decoration.

## Typography

Inter Variable is the only UI family (`@fontsource-variable/inter`) with
`-0.01em` tracking. Weights stay inside 400–590: 400 body, 510 labels and tabs,
590 titles and headings. There is no bold. The packaged Inter subsets expose no
cv alternates, so the app renders Inter's default glyphs.

Issue IDs use the system monospace stack as a stand-in for the app's Berkeley
Mono: rows, board cards, command-menu rows, advanced-search results, relation
rows, inbox keys and the composer's parent breadcrumb. Keys that sit inside a
title string (the header breadcrumb, a board card's parent line) stay in Inter.
Keycaps stay proportional: the system mono is wider than Berkeley Mono and
measurably costs parity.

Sizes: 24px issue title, 13px rows, headers, IDs and the rail, 12px chips,
section headings and view tabs, 11px keycaps and captions.

## Layout

- Four bands above the content: title bar 23px, tab strip 42px, header 43px,
  view tabs 43px (0–22, 23–64, 66–108, 110–152 with 1px hairlines).
- Sidebar 244px; list rows 44px tall; group headers 36px; sidebar items 28px on
  a 29px pitch.
- Row geometry: title starts 35px in, each sub-issue level steps 24px, the tree
  line sits 7px past the title, the fold control 23px before it.
- The layout holds at the 900×560 minimum window without horizontal overflow or
  clipping; the composer centres on the content area, not the window.

## Elevation & Depth

Elevation is hairlines and surface steps. Floating surfaces (menus, popovers,
palettes, the shortcuts drawer) carry a soft dark drop shadow, sized to their
depth; cards, rows and strips use a 1px hairline and never a drop shadow.

## Shapes

Radii: 4px badges and keycaps, 5px menu items, 6px chips, buttons and inputs,
7px small fields, 8px menus and cards, 10px popovers and dialogs, 14px view-tab
pills. Search fields in settings and the shortcuts drawer round to 15–22px, and
counts use the full pill.

## Components

- **Issue row** (`row`): priority icon, mono ID, status icon, title, then
  right-aligned chips. Hover paints `hover`, the keyboard cursor `cursor`,
  picked rows `selected`. Rows never carry a border or a shadow.
- **Group strip** (`group-strip`): a raised 36px strip with a disclosure
  triangle, status icon, 590-weight name, dim count and a `+` at the right.
- **Menus** (`menu`, `menu-item`, `menu-item-hover`): popover surface, hairline
  edge, 4px padding, 28px items at radius 5. The pointer row and the keyboard
  row share `menu-hover`; Escape closes the top layer; a click outside closes;
  menus scroll and flip upwards near the window edge; a menu never covers the
  control that opened it.
- **Chips** (`chip`): 22px, 6px radius, hairline, secondary text; label chips
  carry an 8px colour dot.
- **Buttons** (`button-primary`): the accent fill is the only chromatic
  action; everything else is ghost, hover-only.
- **Inputs** (`input`): the input surface, hairline, 6px radius, accent border
  on focus.
- **Dialogs**: the command palette is a popover-surface panel with a 10px
  radius centred on the window, with no page dimming (the captures show none);
  the display-options popover is anchored under its trigger; the composer is a
  720px panel centred on the content area. All three use the popover surface and
  a hairline.

States must be explicit: hover, keyboard cursor, selected, focus-visible,
disabled (dim text, no hover), empty (an explanatory panel with one action).
Focus-visible uses the same `menu-hover` fill as the pointer, with no outline.

## Do's and Don'ts

**Do**

- Take every colour, radius, size and layer from `tokens.css`; components take
  colours from `src/palette.ts`. `tests/tokens.test.mjs` fails otherwise.
- Keep type at 400–590 and 12–13px in product UI; use the 24px title only for
  the issue page.
- Use hairlines and surface steps for depth; reserve shadows for floating
  popovers.
- Keep row pitch at 44px and group strips at 36px.
- Check any visual change with `npm run parity`; a screen must not drop.

**Don't**

- Don't introduce the marketing palette (acid lime, `#08090a`, 0.5px borders):
  it is a different product surface and breaks parity.
- Don't add chromatic actions beyond the primary accent.
- Don't use bold (700+) weights, gradients, or glow.
- Don't hard-code a hex, a band height, or a menu layer in a component.
- Don't let a menu cover its trigger or run off the window.

## Responsive Behavior

The window is desktop-only, minimum 900×560. Below 1200px the content column
shrinks; chips wrap before titles truncate. Menus scroll and flip. The sidebar
collapses to a 40px rail through the shell toggle; the right rail hides through
its own toggle.

## Known Gaps

- The app's Berkeley Mono is substituted with the system monospace stack for
  IDs; glyph shapes and widths differ slightly from the capture, and keycaps
  stay in Inter because the substitute measured worse.
- Inter Variable carries every weight, but the reference's exact 510/590
  rendering may differ by a hair from the captured static instances.
- The packaged Inter subsets carry no cv alternates, so feature settings would
  be inert and are not used.
- At the 560px minimum height the display-options popover scrolls, and a select
  menu opened from its lowest rows can be clipped by the scroll container.
- There is no motion system: the app uses no transitions, matching the capture.
