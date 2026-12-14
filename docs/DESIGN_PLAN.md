# zen-editor — Design Plan (Stage D)

**Goal:** decide how zen-editor looks **before** Stage 0 by building clickable, non-functional mockups of every screen from every stage of [PLAN.md](PLAN.md).
**Output:** a chosen visual direction, a design system (tokens + UI primitives), a working dark theme (Graphite) with accent and token customization through settings, and a gallery of all screens. All of it is reused directly in Stage 1.

**Stack:** React 19 + Vite + TypeScript · Tailwind CSS v4 · Shiki (static code highlighting) · dockview (layout shell, static content) · culori (OKLCH color math)
**Runs in:** a regular browser (`npm run dev` in `design/`). **No Wails, no Go, no Monaco, no xterm.js.**

---

## Scope

**In scope**
- Static mockups of every screen and important state from Stages 1–8. Content is static; "clickable" means gallery navigation, opening menus and dropdowns, switching tabs, and switching between a screen's listed states
- 3 visual directions for the main workbench (done), then the chosen direction (Hybrid) applied to all screens
- Design tokens, typography, spacing/density, iconography, UI primitives
- **Dark theme only** (`Zen Dark`, Graphite neutral ramp) + color customization: accent color and per-token overrides in settings
- A design toolbar to switch accent, font sizes, code ligatures and window size live

**Out of scope**
- Any real behavior: file system, editing, terminals, git, LSP, AI calls
- Light theme (but tokens are structured so one can be added later without touching components)
- Native window effects (Mica/Acrylic), Windows 11 snap layouts. These can't be previewed in a browser and are decided in Stage 1
- Animations beyond basic hover/focus/open transitions

**Fixed decisions (from the design Q&A)**

| Decision | Choice |
|---|---|
| Mockup format | React + Vite + Tailwind v4 in the browser, same stack as `frontend/` |
| Process | 3 directions on the key screen → pick one → apply to all screens |
| Visual direction | **Hybrid**: B islands (8 px gaps and radius) + A accent line on the active tab + C dock toggles in the status bar. Chosen 2026-11-09; A, B and C were removed from the code |
| Visual references | JetBrains New UI / Fleet, VS Code Dark Modern, Zed |
| AI agent panel | **Always on the right**, closable (secondary sidebar), its own island |
| Titlebar | Compact: menu button (hamburger) + Command Center (centered search) + layout toggles + window controls |
| Editor area | Static sample code with real highlighting (Shiki, TextMate grammars, same theme JSON that Monaco will use) |
| Palette | **Graphite** only. Midnight, Warm and OLED presets were dropped |
| Density | **Default** only (no density switch) |
| UI font | **Inter** (variable, bundled) |
| Code font | **JetBrains Mono** (variable, bundled), ligatures on/off |
| Font sizes | UI 13 px and code 14 px by default, both adjustable (UI 12–14, code 13–16) |
| Theme customization | Accent color + overriding any token in `settings.json` |

---

## Process

```mermaid
flowchart LR
  D0["D0 Playground setup (done)"] --> D1["D1 Three directions on the workbench (done)"]
  D1 --> P{"Hybrid picked"}
  P --> D2["D2 Design system: tokens and primitives"]
  D2 --> D3["D3 All screens, Stages 1-8"]
  D3 --> D4["D4 Theme customization prototype"]
  D4 --> D5["D5 Review, screenshots, freeze"]
  D5 --> S0["Stage 0 Foundation"]
```

| Phase | Content | Rough effort |
|---|---|---|
| D0 | Playground app, token pipeline with accent derivation, Shiki, fonts, design toolbar, window frame | 1–1.5 days |
| D1 | Workbench screen in 3 directions with identical mock data, dockview spike | 2.5–3.5 days |
| D2 (done) | Final tokens, type scale, density, primitives, component sheet | 2 days |
| D3 | Every screen from the screen inventory below | 4–6 days |
| D4 (done) | Full token coverage for Graphite and accent, live `settings.json` overrides, Appearance settings screen, contrast check | 1–2 days |
| D5 | Review at several window sizes, screenshots, decision log, handoff | 0.5 day |

---

## D0 — Playground Setup

### Project structure

```
design/
├── package.json, vite.config.ts, index.html, tsconfig.json
├── src/
│   ├── app/          # gallery (screen index), hash routing, design toolbar, fake window frame
│   ├── theme/        # tokens, Graphite ramp, accent derivation, resolver → CSS variables, Shiki theme   → frontend/src/theme
│   ├── ui/           # primitives: Button, Input, Tabs, TreeRow, Menu, Dialog, Toast, …          → frontend/src/ui
│   ├── shell/        # titlebar, activity bar, status bar, workbench (dockview), workbench.css   → frontend/src/workbench
│   ├── panels/       # explorer, editor, terminal, chat panels and tabs (static)
│   ├── screens/      # stage1/ … stage8/ (one file per screen, static content)
│   └── mock/         # static data: file tree, git changes, chat transcript, problems, terminal lines, code samples
└── screenshots/      # exported PNGs from D5
```

`theme/`, `ui/` and `shell/` mirror the future `frontend/src/` folders, so moving them in Stage 1 is a copy, not a rewrite.

### Gallery and routing
- `/#/` is an index of all screens grouped by stage, with thumbnails
- `/#/<screen-id>` renders one screen inside a **fake window frame** sized to a preset (1366×768, 1920×1080, 2560×1440, or fill browser)
- Hash routing, no router dependency

### Design toolbar
A floating, collapsible toolbar (toggle with `` Ctrl+` ``), visible on every screen. All values persist in `localStorage`.

| Control | Options | Status |
|---|---|---|
| Accent color | Color picker + swatches | D0 |
| Code ligatures | on / off | D0 |
| Font sizes | UI 12–14 px, code 13–16 px | D0 |
| Window size | 1366×768 · 1920×1080 · 2560×1440 · fill | D0 |
| UI icon set | Lucide is used in D1; Codicons and Phosphor only if Lucide fails review (decision #4) | D1/D2 |
| Layout | Sidebar left/right · Panel bottom/right · AI panel open/closed · Zen mode | D3 |
| Settings JSON | Drawer with a live `settings.json` editor (see D4) | D4 |

Palette, density, UI font and code font are fixed (see Fixed decisions) and have no toolbar controls.

Corner radius (8 px islands, 6 px controls) and the 8 px gap are fixed by the Hybrid direction and are not toolbar controls.

### Theme baseline
- The `theme/` resolver implements the first steps of the D4 pipeline: base tokens (Graphite neutral ramp) → accent derivation (OKLCH)
- The token set starts small (105 tokens at D1) and grows with each phase; user overrides arrive in D4
- `tokenIds.ts` is the single list of token IDs: TypeScript enforces that every token has a value, and `scripts/gen-theme-css.mjs` generates the Tailwind color utilities from it

### Assets
- **Fonts** are bundled locally through `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` (the app works offline; both are OFL)
- **File icons:** SVGs from the `material-icon-theme` package (decided in PLAN.md), a small manual mapping is enough for the mock data
- **UI icons:** Lucide (`lucide-react`) in D1; confirmed or replaced in D2 (decision #4)
- **Code highlighting:** Shiki with the `Zen Dark` TextMate theme generated from tokens. Samples: `.py`, `.cs`, `.ts`, `.json`, `.toml`, `.md`

**D0 DoD:** `npm run dev` opens the gallery · the toolbar changes accent, font sizes and ligatures on a frame · a Shiki-highlighted `.py` sample recolors when the accent changes (constants follow the accent) · accent derivation works through the resolver

**D0 status: done.**

---

## D1 — Visual Directions

All three directions render the same **key screen**: **Workbench — editing**. It has everything that defines the look:
custom titlebar · activity bar · Explorer with git decorations · two editor groups with tabs (one preview tab, one dirty) · breadcrumbs · terminal in the bottom panel · **AI chat panel open on the right** · status bar.

| | A — Modern | B — Islands | C — Minimal |
|---|---|---|---|
| Reference | VS Code Dark Modern | JetBrains New UI / Fleet | Zed |
| Area separation | 1 px borders, flat | Rounded panels ("islands") with gaps on a darker canvas, no hard borders | Hairline borders, almost no chrome |
| Activity bar | Left vertical strip, 48 px, icon + active indicator | Narrow tool-window strip, icons in groups (top/bottom), tooltips | None: dock toggles live in the status bar |
| Tabs | Rectangular, accent line on the active tab | Pills/rounded, soft background on the active tab | Flat text tabs, subtle underline |
| Density | Default for all (24 px rows); A is tight | Default rows, more padding around islands | Default rows, lots of negative space |
| Color usage | Neutral grays, accent for focus/selection | Soft contrast, accent in buttons and selection | Monochrome, accent used very sparingly |
| Status bar | Neutral, full-width, 22 px | Integrated into the canvas, breadcrumbs-like | Minimal, holds panel toggles |
| AI panel (right) | Sidebar with header and border | Separate island, same radius as others | Flat dock with hairline border |

**dockview spike** (about 0.5 day, before scoring): reproduce direction B on real dockview with static panels: rounded groups separated by gaps on the canvas, custom tabs, sashes inside the gaps, drop overlays and a floating group. B is the direction furthest from dockview's default look; A and C are scored against stock dockview theming through `--dv-*` variables. Anything that cannot be reproduced is listed as a limitation of B.

**Comparison checklist** (scored 1–5 for each direction, results go to the decision log):
- Readability of code and tree text over a long session
- Visual noise: how quickly the eye finds the active editor/focused panel
- How well it scales at 1366×768 and with UI size 12–14 / code size 13–16
- How the AI panel fits next to two editor groups
- How it looks with different accents
- Feasibility with dockview (tabs, sashes, drop overlays, floating groups), based on the spike

**Outcome:** one direction, or a documented hybrid (for example "B islands + A density + C status bar").

**D1 DoD:** the key screen exists in A, B and C with identical content · the toolbar switches between them live · the dockview spike for B is done and its limitations are recorded · the decision and its reasons are written to the decision log

**D1 status: done.** All DoD items were met; the Hybrid was chosen (decision #1) and A, B and C were removed from the code.

### D1 results

**Status:** done. The three directions were built and compared; the owner chose the Hybrid. The scoring below is kept as the record of that comparison.

**What exists**
- Gallery routes now: `#/workbench` and `#/dock-spike` (the same workbench plus a floating group)
- One `Workbench` on real `dockview-react` (v8.9). Styling is `shell/dockviewTheme.ts` (a `DockviewTheme` object) plus `shell/workbench.css`; the content (Explorer, editors, terminal, agent chat) is static mock data
- Layout: Explorer left, two editor groups (preview tab in italic, one dirty tab), breadcrumbs, bottom panel (Terminal, Problems, Output), agent chat on the right, titlebar with menu button, Command Center, layout toggles and window controls, status bar
- UI icons are Lucide, file icons come from `material-icon-theme`

**dockview spike (islands, now the Hybrid), checked in the browser**

| Check | Result |
|---|---|
| Rounded groups with 8 px gaps on a darker canvas | Works: `gap: 8` in the theme object, `--dv-*` variables and about 40 lines of CSS |
| Sashes inside the gaps | Works: 4 px sash sits in the gap, accent line on hover |
| Custom tabs (pills, italic preview, dirty dot) | Works through a custom tab component and `.dv-tab.dv-active-tab` CSS |
| Drop overlays | Works: overlay covers the island and follows its radius (checked with synthetic drag events; real mouse drag was not tested) |
| Floating group | Works: border, shadow and radius match the direction |

Limitations, to carry into Stage 1:
- Sidebar and editor islands get different backgrounds through `:has(.wb-side)`, which needs Chromium/WebView2 (fine for Wails)
- No active-island indicator out of the box; the active group is shown only by the accent line on its tab (decision #16)
- The floating group keeps dockview's 22 px titlebar strip
- The tab overflow dropdown is not restyled
- `initialWidth` / `initialHeight` are ignored for root-level panels; sizes are set with `panel.api.setSize()` after adding
- The React binding is `dockview-react`, not `dockview`

**Scoring (1–5, assessment from screenshots at 1366×768, not a user test)**

| Criterion | A Modern | B Islands | C Minimal |
|---|---|---|---|
| Code and tree readability over a long session | 4 | 4 | 4 |
| Visual noise / how fast the eye finds the active editor | 4 | 3 | 3 |
| Scales at 1366×768 and with UI/code sizes | 4 | 3 | 4 |
| AI panel next to two editor groups | 4 | 4 | 4 |
| Looks right with different accents | 4 | 4 | 3 |
| Feasibility on dockview | 5 | 4 | 5 |
| **Total** | **25** | **22** | **23** |

Notes behind the scores: A has the clearest active-group signal (accent line on the tab) and is the densest. B has the strongest hierarchy and the nicest AI island but loses about 16 px per axis to gaps and has no active-island signal yet. C uses the accent so rarely that accent choice barely shows.

**Decision:** the hybrid "B islands + A's accent line on the active tab + C's status bar toggles" (decision #1). Final shape: tool-window strip on the canvas, rectangular tabs with a 2 px accent line (muted in groups without focus), dock toggles on the left of the status bar and also in the titlebar, no borders between islands. The active island has no outline; the accent line on its tab is the only signal (decision #16).

---

## D2 — Design System

### Typography
- UI font Inter and code font JetBrains Mono are fixed (decisions #2 and #3); defaults UI 13 px, code 14 px, code line height 1.5, both sizes adjustable
- UI type scale: `11 / 12 / 13 / 14 / 16 / 20` px; weights `400 / 500 / 600`
- Monospace is used for code, terminal, paths in tooltips, and key hints

### Sizes
Single set (Default density), already in `theme/sizes.ts`. D2 may adjust values after review.

| Token | Value |
|---|---|
| `size.titlebar` | 36 |
| `size.tab` | 35 |
| `size.listRow` (tree, lists) | 24 |
| `size.statusbar` | 24 |
| `size.activitybar` | 48 |
| `space.unit` | 4 |

### Other tokens
- **Radius:** `none / sm / md / lg` = 0 / 4 / 6 / 8 px (`sm` for keys and small chips, `md` for controls, `lg` for islands, menus and dialogs)
- **Elevation:** shadows for menus, dialogs, floating groups, popout windows, Command Palette
- **Motion:** `fast 100 ms`, `normal 160 ms`, one easing curve; `prefers-reduced-motion` respected

### UI primitives (component sheet at `/#/components`)
Button (primary/secondary/ghost/danger) · IconButton · Input · Textarea · Select/Dropdown · Checkbox · Toggle · Radio · Segmented control · Tabs · TreeRow · ListRow · Badge/Counter · Tooltip · Kbd · Menu / ContextMenu (with submenu, separator, shortcut, checked) · Dialog · Toast/Notification (info/warning/error, with actions, with progress) · Card · Progress bar/spinner · Splitter/sash · Scrollbar styling · Empty state · Inline rename input · Chip (for `@file` context)

Every primitive is shown in all states: default, hover, active, focused, disabled, selected, error.

**D2 DoD:** the component sheet shows every primitive in every state · no raw color values in components (all colors come from tokens; enforced by a lint check) · the radius token affects every primitive

**D2 status: done.**

**What exists**
- `theme/scale.ts` holds radius, elevation (built on `widget.shadow`) and motion; `rootCss.ts` emits them as `--zen-radius-*`, `--zen-shadow-*`, `--zen-motion-*`, `--zen-ease`. `index.css` maps them to Tailwind (`rounded-md`, `shadow-menu`, default transition) and defines the type scale (`text-2xs` … `text-xl`). `prefers-reduced-motion` zeroes the motion tokens
- 17 new tokens for primitives (`inputOption.*`, `inputValidation.*`, `keybindingLabel.*`, `checkbox.foreground`, `sash.hoverBorder`, `zen.danger.*`, `zen.chip.*`)
- `src/ui/`: Button, IconButton, Input, Textarea, InlineRenameInput, Select, Checkbox, Radio, Toggle, Segmented, Tabs, TreeRow, ListRow, Badge, Kbd, Chip, Tooltip, MenuPanel / DropdownMenu / ContextMenu (submenu, separator, shortcut, checked), Dialog, Toast / ToastStack (progress), Card, ProgressBar, Spinner, EmptyState, Splitter
- Static states: `hover`, `active` and `focus-visible` are Tailwind variants that also match `data-force="hover|active|focus"`, so the sheet shows them without a pointer
- `/#/components` shows every primitive in its states; `npm run lint:colors` (`scripts/check-colors.mjs`) fails on raw hex/rgb/hsl/oklch values or named Tailwind colors outside `theme/` and `mock/`, and runs before `build`
- Decision #4 confirmed: Lucide stays

**Notes for later phases**
- Menus, Select and Tooltip render in place (no portal), which keeps them correct inside the scaled fake window; Stage 1 may move them to a portal
- Keyboard navigation inside Menu and Select is not built (static mockups); Stage 1 will take this from a headless library or write it

---

## D3 — Screen Inventory

Every screen is a static route in the gallery. "States" lists the variants worth seeing.

### Stage 1 — Workbench and Layout

| ID | Screen | States |
|---|---|---|
| S1.1 | Workbench shell (empty, no folder) | sidebar left/right, panel bottom/right, AI panel open/closed |
| S1.2 | Titlebar | menu open (hamburger dropdown with submenus), Command Center hover/focus, window controls hover (close = red) |
| S1.3 | Command Palette | commands with shortcuts, recently used, no results |
| S1.4 | Docking | drag in progress with drop-target overlays (edges, center, other zones) |
| S1.5 | Floating group | a view floating over the workbench |
| S1.6 | Popout window | detached terminal / chat in a separate window frame |
| S1.7 | Zen mode | editor only, centered |
| S1.8 | Context menus, tooltips, notifications | toast stack, notification center |

### Stage 2 — Explorer and Editor

| ID | Screen | States |
|---|---|---|
| S2.1 | Welcome | open folder, recent workspaces list, shortcuts |
| S2.2 | Explorer | expanded tree with material icons, multi-select, inline rename, gitignored (dimmed), drag-over folder, loading row |
| S2.3 | Editor | tabs: preview (italic), dirty dot, pinned, overflow · split groups · breadcrumbs · gutter, minimap mock, indent guides, current line |
| S2.4 | Status bar | Ln/Col, language, encoding (UTF-8 BOM), EOL (CRLF), indentation |
| S2.5 | Conflict dialog | Compare / Overwrite / Reload |
| S2.6 | Special editors | large-file banner, binary file, image preview |
| S2.7 | Quick Open | fuzzy results with highlighted matches and paths |
| S2.8 | Search view | search + replace, regex/case/word toggles, results grouped by file, replace preview |

### Stage 3 — Terminal

| ID | Screen | States |
|---|---|---|
| S3.1 | Terminal panel | static colored output (prompt, `dotnet build` log, errors) · several terminals as tabs (decision #8) · split |
| S3.2 | Shell picker | PowerShell 7 / Windows PowerShell / cmd / Git Bash dropdown |
| S3.3 | Terminal find widget | match counter, toggles |

### Stage 4 — Source Control

| ID | Screen | States |
|---|---|---|
| S4.1 | SCM view | commit message box, Commit/Amend, staged/unstaged groups, M/U/A/D badges, Cyrillic file names |
| S4.2 | Branch picker | create/checkout, remote branches |
| S4.3 | Diff editor | side-by-side and inline, added/removed/changed lines |
| S4.4 | Gutter quick diff | added/modified/deleted markers in the editor gutter |
| S4.5 | Status bar git | branch, ahead/behind, sync in progress |
| S4.6 | No git / not a repo | "Initialize repository" empty state, "git not installed" message |

### Stage 5 — LSP and Running Code

| ID | Screen | States |
|---|---|---|
| S5.1 | Problems panel | errors/warnings grouped by file, filter, counts in status bar |
| S5.2 | Editor widgets | completion list with kinds/icons, hover card, signature help, squiggles, lightbulb + code actions menu |
| S5.3 | Language status | interpreter picker (`.venv`, conda, PATH), `$/progress` indicator, project picker (`.sln`/`.csproj`) |
| S5.4 | Missing server notification | ready-made command + "Run in terminal" button |
| S5.5 | Run | ▶ button in editor title, dedicated run terminal tab, Output panel |

### Stage 6 — AI Agent (right panel)

| ID | Screen | States |
|---|---|---|
| S6.1 | Empty chat | API key not set (setup card) · ready state with suggestions |
| S6.2 | Chat header and composer | model picker, thinking-level picker, Ask/Agent mode switch, context chips (`@file`, selection, problems), token usage, Send/Stop |
| S6.3 | Conversation | user/agent messages, Markdown with code blocks, collapsible thought summary, streaming indicator |
| S6.4 | Tool calls | `read_file` / `grep` cards (collapsed/expanded), error result |
| S6.5 | Edit review | per-file diff preview with Accept/Reject, "Accept all / Reject all" bar |
| S6.6 | Command confirmation | `run_command` card with command, cwd, Allow/Deny/Always allow |
| S6.7 | Checkpoints | "Revert to this point" on a past turn, confirmation |
| S6.8 | Errors | 429/503 retry banner, validation fallback notice |
| S6.9 | Chat history list | past conversations |

### Stage 7 — Debugging

| ID | Screen | States |
|---|---|---|
| S7.1 | Run and Debug view | launch configuration picker, Start button, empty state |
| S7.2 | Debug session | breakpoints in gutter (enabled/disabled/conditional), paused line highlight, floating debug toolbar |
| S7.3 | Debug panes | call stack, variables (tree), watch, breakpoints list |
| S7.4 | Debug console | output + REPL input |

### Stage 8 — Polish

| ID | Screen | States |
|---|---|---|
| S8.1 | Settings UI | search, categories, form controls from JSON Schema, "modified" indicator, JSON view toggle |
| S8.2 | Settings → Appearance | accent, UI and code font size, ligatures, link to color overrides (built in D4) |
| S8.3 | Keybindings editor | table, search, recording a shortcut, conflict warning |
| S8.4 | Outline view | symbol tree with kinds |
| S8.5 | Markdown preview | side-by-side with the editor |

**D3 DoD:** every screen in the inventory is reachable from the gallery · workbench screens use dockview with static panels (tabs, sashes, drop overlays and floating groups are themed) · every screen looks correct at 1366×768 and with UI sizes 12–14

**D3 status:** all 48 screens are built and await the owner's review. All 108 screen states load without runtime errors. Most states were checked by eye at 1366×768 and UI size 13; UI sizes 12 and 14 were only spot-checked, so the full pass stays in D5.

**What exists**
- Routes: `/#/<screen-id>/<state-id>` (for example `#/s5-2/hover`); the bar above the window switches states
- `shell/Workbench.tsx` takes a declarative spec (`ViewSpec` per dockview panel) and the toolbar's Layout options; `shell/QuickPick.tsx` backs the palette, Quick Open and all pickers
- `app/CodeView.tsx` draws the glyph margin, quick diff, squiggles, selections, indent guides, minimap and anchored widgets
- `screens/stage1/` … `stage8/` hold one file per screen; shared views are in `panels/`, static data in `mock/workspace.ts`

**Notes for later phases**
- S1.4 draws drop targets statically through a portal into the dockview group, because dockview only creates its own overlays during a real drag; they use the same `--dv-*` colors
- The tab overflow dropdown is still not restyled (D1 limitation)
- No new tokens were added: debug, chat and symbol-kind colors reuse existing tokens until D4 adds `zen.debug.*` and `zen.chat.*`

---

## D4 — Theme System and Customization

The Graphite ramp and accent derivation exist since D0. D4 completes token coverage (semantic, syntax, terminal and diff colors) and adds overrides, the Settings JSON drawer, the Appearance screen and the contrast check.

### Model
- One base theme: **`Zen Dark`** on the **Graphite** neutral ramp (11 OKLCH steps in `theme/ramp.ts`)
- **Accent color** generates all accent-derived tokens automatically
- **Overrides:** any token can be overridden in `settings.json`, globally or per theme
- Token names follow **VS Code color IDs** (`editor.background`, `sideBar.background`, `tab.activeBorderTop`, …) where possible. This makes `workbench.colorCustomizations` familiar and keeps VS Code theme import (Stage 8) simple. zen-specific tokens use a `zen.` prefix

### Settings shape

```jsonc
{
  "workbench.colorTheme": "Zen Dark",
  "workbench.accentColor": "#4c8dff",
  "workbench.colorCustomizations": {
    "sideBar.background": "#1b1d22",
    "[Zen Dark]": { "statusBar.background": "#20232a" }
  },
  "editor.tokenColorCustomizations": {
    "comments": "#6a737d",
    "textMateRules": [
      { "scope": "keyword.control", "settings": { "fontStyle": "italic" } }
    ]
  }
}
```

### Resolution pipeline

```mermaid
flowchart LR
  B["Zen Dark base tokens (Graphite ramp)"] --> A["Accent derivation (OKLCH)"]
  A --> U["User colorCustomizations"]
  U --> W["Workspace colorCustomizations"]
  W --> R["Resolved token map"]
  R --> CSS["CSS variables: --zen-editor-background"]
  R --> TW["Tailwind v4 theme"]
  R --> SH["Shiki theme (mockups)"]
  R --> MO["Monaco theme (Stage 1+)"]
  R --> XT["xterm.js theme (Stage 3+)"]
```

- **Accent derivation** (culori, OKLCH): `focusBorder`, `button.background`, `button.hoverBackground`, `badge.background`, `tab.activeBorderTop`, `list.activeSelectionBackground`, `progressBar.background`, `textLink.foreground`, … Foreground on accent surfaces is picked automatically (light or dark text) by contrast
- **Semantic colors** are fixed per theme but overridable: error / warning / info / success, git (added, modified, deleted, untracked, ignored, conflict), diff (inserted/removed line and text), terminal ANSI 16 colors
- **Syntax colors** live in the TextMate theme generated from the same source, so Shiki in mockups and Monaco later render the same colors
- Invalid values in settings are ignored with a warning; the rest of the theme still applies

### Token inventory (187 keys)
Groups: base (`foreground`, `focusBorder`, `widget.shadow`) · titlebar · activity bar · sidebar + section headers · lists/trees · tabs + editor groups · editor (background, line highlight, selection, gutter, indent guides, whitespace) · editor widgets (suggest, hover, find) · diff · panel · terminal + ANSI · status bar · inputs, buttons, dropdowns, checkboxes · menus · notifications · badges · scrollbar · git decorations · `zen.chat.*` (user/agent bubbles, tool cards, thought summary) · `zen.debug.*`

### Prototype in the playground
- The Settings JSON drawer in the design toolbar edits a real `settings.json` object; changes apply live to every screen
- S8.2 Appearance screen drives the same model through UI controls
- A **contrast check** script runs over defined foreground/background token pairs for Graphite with the default accent and the toolbar swatches: text ≥ 4.5:1, UI components and large text ≥ 3:1 (WCAG AA). It also runs on user overrides and shows a warning in the drawer

**D4 DoD:** changing the accent recolors every screen, including code, terminal mock and diff colors · overriding any token in the drawer applies instantly · Graphite passes the contrast check with every swatch accent · the resolved token map exports as JSON

**D4 status: done.** All 113 gallery routes change with the accent and load without runtime errors; Graphite passes `npm run check:contrast` with every swatch.

**What exists**
- 187 tokens: terminal + ANSI 16, suggest and hover widgets, find matches, gutter markers, `symbolIcon.*`, `zen.chat.*` and `zen.debug.*` were added, and screens use them instead of borrowed tokens
- `theme/settings.ts` parses JSONC (`jsonc-parser`) and validates it. The `settings.json` text in the store is the single source of truth: the toolbar and S8.2 write into it and keep comments
- Settings keys beyond the shape above: `window.uiFontSize`, `editor.fontSize`, `editor.fontLigatures`
- The drawer (toolbar → Settings JSON) has User and Workspace tabs, Problems and Contrast lists, and Export (`zen-dark.resolved.json`)
- `theme/contrast.ts` holds the checked pairs and flattens translucent layers first; `npm run check:contrast` runs before `build`

**Notes for later phases**
- Diff inserted/removed and ANSI colors stay fixed per the semantic rule above. On diff and terminal screens the accent shows through code constants, chrome, and the terminal cursor and find highlights
- Line numbers and gitignored names are checked at 3:1 as secondary UI, not 4.5:1; `fgDisabled` went from L 0.48 to 0.52 to reach it
- Input and checkbox borders are not checked pairs: reaching 3:1 would change the Hybrid look

---

## D5 — Review and Freeze

- Review every screen at 1366×768 and 1920×1080, at UI size 12 and 13
- Export screenshots to `design/screenshots/` (Playwright script over all gallery routes)
- Fill in the decision log
- Editor metrics (line height, gutter width, minimap, font rendering) stay **provisional** after the freeze: they are confirmed against real Monaco in the Stage 0 spike. Everything else is frozen
- **Handoff to Stage 1:**
  - `design/src/theme/` → `frontend/src/theme/`
  - `design/src/ui/` → `frontend/src/ui/`
  - `design/src/shell/` → `frontend/src/workbench/`
  - mock data stays in `design/` (and can later back Playwright tests with mocked `services/`)
- `design/` stays in the repo as a living gallery for new screens; screenshots can later be reused for visual regression tests

**D5 DoD:** screenshots for every screen exist · decision log is complete · provisional editor metrics are listed as tokens · Stage 1 can import tokens and primitives without changes

**D5 status: done. The design is frozen** (2026-11-09): the owner reviewed all screens. The Stage 0 spike measured the editor metrics below on real Monaco; Stage 4 measured the diff widths (Monaco adds a 21 px glyph margin on the left side of a side-by-side diff).

**What exists**
- `scripts/export-screenshots.mjs` (needs a dev server on port 5173) writes 452 PNGs to `design/screenshots/<width>-ui<size>/`: 113 routes in 4 variants, 95 MB in total. The run fails on any page or console error; the last run had none. Scrolling screens (`components`, `token-swatches`) show only their first window
- `theme/editorMetrics.ts` holds the provisional metrics below; `rootCss.ts` emits them as CSS variables, and `CodeView` and `DiffView` read only those variables
- `theme/base.css` holds the Tailwind mappings, custom variants and base styles that were in `src/index.css`, so `theme/` and `ui/` no longer depend on anything outside them

| Editor metric | CSS variable | Value |
|---|---|---|
| `lineHeight` | `--zen-code-line-height` | 1.5 |
| `fontSmoothing` | `--zen-code-font-smoothing` | `antialiased` (no effect on Windows; compare real text rendering in the spike) |
| `gutterWidth` | `--zen-code-gutter-width` | 72 px (glyph margin 21 + line numbers 25 + decorations and folding 26, with `lineNumbersMinChars: 3`) |
| `glyphMarginWidth` | `--zen-code-glyph-margin-width` | 21 px (equals the line height in Monaco) |
| `minimapWidth` | `--zen-code-minimap-width` | 64 px (`minimap.maxColumn: 64`, editors at least about 600 px wide) |
| `minimapLineHeight` | `--zen-code-minimap-line-height` | 2 px |
| `diffLineNumberWidth` | `--zen-code-diff-line-number-width` | 42 px (Monaco default: 5 digits at 14 px) |
| `diffSignWidth` | `--zen-code-diff-sign-width` | 16 px |

**Review coverage**

| Window, UI size | By eye (contact sheets) | DOM layout probe |
|---|---|---|
| 1366×768, UI 12 | All routes | Yes |
| 1366×768, UI 13 | During D3 | Yes |
| 1366×768, UI 14 | No | Yes |
| 1920×1080, UI 13 | All routes, gross layout only | Yes |
| 1920×1080, UI 12 | No | Yes |

The probe looked for popups and text cut off by a parent. Everything it still reports is intended truncation (ellipsis, tab overflow, code blocks that scroll).

Fixed during the review: S7.1 empty state buttons were cut off by the sidebar (`EmptyState` actions now wrap) · the S4.1 amend message showed a half-cut line · the component sheet opened scrolled down because inline rename took focus.

**Handoff notes for Stage 1**
- `theme/` and `ui/` copy over unchanged: both typecheck alone in an empty folder. Import order in `frontend/src/index.css`: `tailwindcss`, `theme/tailwind-colors.css`, `theme/base.css`
- Also needed: `scripts/gen-theme-css.mjs`, `check-colors.mjs`, `check-contrast.mjs`, and a replacement for `app/useTheme.ts` that injects `buildRootCss()`
- `shell/` does not copy over unchanged: it imports `app/store` (`useDesign`, `LayoutOptions`), `mock/files` and `panels/*`, which Stage 1 replaces with the real store and views. `shell/workbench.css` moves with it

---

## Risks

| Risk | Mitigation |
|---|---|
| Shiki rendering differs from Monaco (line height, font rendering, bracket colors, minimap) | Same TextMate theme JSON for both; gutter/minimap mocked to Monaco's metrics; editor metrics stay provisional after D5 and are confirmed in the Stage 0 Monaco spike, which reuses the `Zen Dark` theme to compare |
| Chosen look is hard to achieve with dockview | dockview spike in D1 (done, see D1 results); D3 uses custom tab components and `--dv-*` CSS variables themed from tokens |
| Browser mockups miss native window behavior | Fake window frame with real titlebar metrics; native effects are decided in Stage 1 |
| Design phase grows too long | Fixed screen inventory, static content only, effort limits per phase |
| Theme overrides produce unreadable combinations | Contrast check with warnings; invalid values ignored |

---

## Decision Log

| # | Decision | Options | Choice | Reason | Date |
|---|---|---|---|---|---|
| 1 | Visual direction | A Modern · B Islands · C Minimal · hybrid | Hybrid: B islands + A active-tab line + C status bar toggles | Strongest hierarchy and a separate island for the AI panel from B; clearest active-group signal from A; free space on the titlebar side and the dock toggles close to the status items from C | 2026-11-09 |
| 2 | UI font | Inter · Geist · Segoe UI Variable · IBM Plex Sans | Inter | Chosen by the owner | 2026-11-09 |
| 3 | Code font | JetBrains Mono · Cascadia Code · Geist Mono · Fira Code | JetBrains Mono | Chosen by the owner | 2026-11-09 |
| 4 | UI icon set | Codicons · Lucide · Phosphor | Lucide | Used in D1 and D2, reads well at 13–16 px; confirmed after the component sheet | 2026-11-09 |
| 5 | Default density | Compact · Default · Comfortable | Default (no switch) | Chosen by the owner | 2026-11-09 |
| 6 | Default palette and accent | Graphite · Midnight · Warm · OLED + accent | Graphite; accent stays customizable (default `#4c8dff`) | Chosen by the owner; other presets removed | 2026-11-09 |
| 7 | Corner radius | 0 · 4 · 6 · 8 px | 8 px islands and dialogs, 6 px controls, 4 px small chips and keys | Part of the Hybrid direction; `sm` added in D2 | 2026-11-09 |
| 8 | Terminal list style | Tabs · side list | Tabs | Matches the bottom panel (Terminal, Problems, Output) and the editor tabs; already built that way in D1 | 2026-11-09 |
| 9 | AI agent panel position | Fixed right · free position | Always on the right, closable, its own island | Design Q&A (see Fixed decisions) | 2026-11-09 |
| 10 | Titlebar | Compact (see Fixed decisions) | Menu button + Command Center + layout toggles + window controls | Design Q&A | 2026-11-09 |
| 11 | Theme scope | Dark only · dark and light | Dark only (`Zen Dark`); tokens leave room for a light theme later | Design Q&A; personal tool | 2026-11-09 |
| 12 | Font sizes | UI 12–14, code 13–16 | UI 13 px, code 14 px by default, both adjustable | Design Q&A | 2026-11-09 |
| 13 | Theme customization | Accent only · accent + token overrides | Accent + any token in `settings.json`, using VS Code color IDs | Familiar `workbench.colorCustomizations` shape; keeps VS Code theme import simple | 2026-11-09 |
| 14 | Contrast targets | WCAG AA on all pairs · relaxed secondary UI | Text 4.5:1; line numbers and gitignored names 3:1; input and checkbox borders unchecked | Reaching 3:1 on input borders would change the Hybrid look (D4) | 2026-11-09 |
| 15 | Editor metrics | Freeze in D5 · confirm on Monaco | Provisional tokens in `theme/editorMetrics.ts`, confirmed in the Stage 0 spike | Shiki mockups cannot prove Monaco metrics | 2026-11-09 |
| 16 | Active island signal | Accent outline around the island · accent line on the tab only | Accent line on the tab only | Chosen by the owner: the outline around the whole island on every click was distracting | 2026-11-09 |

