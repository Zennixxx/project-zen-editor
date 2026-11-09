# zen-editor — Implementation Plan

**Stack:** Wails v3 (Go 1.27) · React 19 + Vite + TypeScript · Tailwind CSS v4 · Zustand · `@codingame/monaco-vscode-api` + `monaco-languageclient` · xterm.js · dockview
**Platform:** Windows (designed to support Linux/macOS later)
**Purpose:** personal tool. No code signing, auto-update or public installer
**UI language:** English
**Environment:** ✅ Go 1.27.0 · Node 24.13 · Git 2.53 · Wails CLI v3.1.0 · Python 3.12.10 · .NET SDK 9.0.310 (all on PATH)

---

## Key Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Desktop framework | **Wails v3** | Multi-window (detachable panels), service model, typed TS bindings |
| Editor engine | **monaco-vscode-api** | TextMate highlighting for hundreds of languages, VS Code themes, LSP client, groundwork for VS Code extensions |
| Layout | **dockview for the entire workbench** | Free docking, floating groups, layout serialization to JSON |
| Detached panels | **Wails v3 windows** (not `window.open`) | Real native windows; state synced through Go |
| Source of truth | **Go backend** | Terminals, git, LSP, agent and files live in Go, so any window can attach to them |
| Streaming data | **Wails events + batching** (fallback: local WebSocket) | Terminal and LSP traffic must not freeze the UI |
| Process spawning | **Single `internal/proc` wrapper** | `CREATE_NO_WINDOW` (no flashing consoles), Job Objects (kill the whole process tree) |
| Stage order | **Design (Stage D) before Stage 0; LSP before the AI agent** | Look is decided on mockups before any real code |
| Theme | **Dark only (`Zen Dark`, Graphite palette)** + accent color, token overrides in `settings.json` | Personal tool; light theme and more palettes can be added later through tokens |
| Typography | **Inter** (UI) and **JetBrains Mono** (code), default density, UI 13 px / code 14 px (sizes adjustable) | Decided in Stage D |

---

## Architecture

```mermaid
flowchart LR
  subgraph FE["Frontend (same bundle for main and popout windows)"]
    DV["Workbench (dockview)"] --> EX[Explorer]
    DV --> ED["Editor groups (monaco-vscode-api)"]
    DV --> TE["Terminal (xterm.js)"]
    DV --> SC["Source Control"]
    DV --> AI["Agent Chat"]
    DV --> PR["Problems / Output / Search"]
    CMD["Commands + Keybindings (when-contexts)"]
    SVC["services/ - Wails adapter"]
  end
  subgraph BE["Backend (Go, Wails v3 services)"]
    WIN["window: main + popout windows, layout"]
    FS["fs: tree, read/write, encoding/EOL, watcher"]
    PTY["terminal: go-pty, output batching"]
    GIT["git: git CLI"]
    LSP["lsp: server manager, JSON-RPC"]
    RUN["tasks: run code"]
    AGT["agent: genai, tool loop, checkpoints"]
    CFG["settings: user/workspace + keyring"]
    PROC["proc: hidden windows, Job Objects"]
  end
  SVC <-->|"bindings (RPC)"| BE
  SVC <-->|"events (streams, batched)"| BE
  GIT --> PROC
  LSP --> PROC
  PTY --> PROC
  RUN --> PROC
  AGT --> PROC
  LSP --> PYR["basedpyright + ruff"]
  LSP --> CSL[csharp-ls]
  AGT --> GEM[("Gemini API")]
```

**Frontend ↔ backend communication**
- Calls go through the generated Wails v3 bindings. Streams (terminal output, LSP messages, AI streaming, file changes) go through events.
- The frontend talks to Wails **only through `frontend/src/services/`**. This gives us mocks for tests, the ability to run the UI in a regular browser, and a single place to swap the transport.
- Event names are typed constants (`events.ts` ↔ `events.go`).
- **Terminal:** PTY output is buffered in Go and sent in batches (every ~16 ms or at ≥32 KB); the frontend acknowledges receipt (backpressure).
- **LSP:** a custom `MessageReader/Writer` for monaco-languageclient on top of events. If performance becomes a problem, switch to a local WebSocket (`127.0.0.1`, random port, one-time token).

**Multi-window**
- A popout window is the same frontend app loaded with `?window=<id>&panel=<id>`.
- Terminals, the agent, git and LSP live in Go, so detaching a view just reattaches it to the same session.
- Editors in popouts: the document model (text + dirty state) lives in a Go `documents` service and windows sync via events. **In the MVP only views (terminal, chat, SCM, Problems) can be detached; editors come later.**

---

## Project Structure

```
project-zen-editor/
├── design/                  # Stage D playground: static mockups, tokens, primitives (see DESIGN_PLAN.md)
├── main.go                  # Wails v3 app, service registration
├── Taskfile.yml, build/     # Wails v3 build
├── internal/
│   ├── proc/        # exec without console windows, Job Objects, timeouts, env
│   ├── window/      # main/popout windows, geometry persistence
│   ├── fs/          # tree, read/write (encoding, BOM, EOL), watcher, Recycle Bin
│   ├── search/      # ripgrep (bundled rg.exe), file index for Quick Open
│   ├── terminal/    # go-pty sessions, batching, shell selection
│   ├── git/         # porcelain v2 -z, stage/commit/diff/branch/push/pull
│   ├── lsp/         # server config, launch, framing, restart, workspace/configuration
│   ├── tasks/       # run code (python/dotnet), tasks.json
│   ├── agent/       # genai client, model capability map, tool loop, checkpoints, history
│   ├── settings/    # user (%APPDATA%zen-editor) + workspace (.zen/), JSON Schema, keyring
│   └── logx/        # slog → file, panic recovery in goroutines
└── frontend/src/
    ├── services/    # the ONLY layer that knows about Wails
    ├── workbench/   # dockview, ActivityBar, StatusBar, titlebar, layout persistence
    ├── features/    # explorer/ editor/ terminal/ scm/ search/ agent/ problems/ tasks/
    ├── commands/    # command registry, palette (QuickPick from Stage D), keybindings + when-contexts
    ├── icons/       # generated material-icon-theme mapping
    ├── theme/       # tokens → CSS variables + Monaco theme
    ├── ui/          # UI primitives (Button, Input, Menu, Dialog, …) from Stage D
    └── store/       # Zustand
```

---

## Stages

Each stage has a **DoD** (Definition of Done): a verifiable acceptance scenario.

### Stage D — Design
Full plan: [DESIGN_PLAN.md](DESIGN_PLAN.md)
- Browser playground in `design/` (React + Vite + Tailwind v4, no Wails): static, non-functional mockups of every screen from Stages 1–8
- Visual direction chosen: **Hybrid** (JetBrains-style islands + VS Code-style accent line on the active tab + Zed-style dock toggles in the status bar), applied to all screens
- Design system: tokens, typography, density, icons, UI primitives
- Dark theme only (Graphite) + customization: accent color, `workbench.colorCustomizations` overrides

**DoD:** a direction is chosen · every screen is in the gallery · accent/overrides recolor everything · tokens and primitives are ready to move into `frontend/`

### Stage 0 — Foundation
- `wails3 init` (React-TS template), Tailwind v4 (`@tailwindcss/vite`), ESLint + Prettier, `golangci-lint`
- `services/` layer, typed events, `internal/proc`, `internal/logx`, `internal/settings`
- GitHub Actions: `go test`, `golangci-lint`, `tsc --noEmit`, ESLint, Vitest
- **monaco-vscode-api spike** (1–2 days): Vite config, workers, TextMate highlighting, the `Zen Dark` theme. Confirms the provisional editor metrics from Stage D. Done before the main editor work

Notes: `frontend/` stays on TypeScript 6.0 because typescript-eslint does not support 7 yet. JSON Schema for settings moves to Stage 8 and the keyring to Stage 6, where they are first used. `ZEN_REMOTE_DEBUG_PORT` opens the WebView2 debug port so UI tests can drive the real app. The spike runs at `/?spike=monaco`.

**DoD:** CI is green · `wails3 dev` opens a window · logs are written to a file · the spike highlights `.py`/`.cs`/`.toml` in Monaco · editor metrics are compared with the mockups and the tokens updated

### Stage 1 — Workbench and Layout
- Frameless window with a custom titlebar (drag region, window controls), ActivityBar, StatusBar
- **dockview everywhere:** sidebar, secondary sidebar and panel are docking zones; views can be dragged between them
- Panel position (bottom/right) and sidebar position (left/right); every part can be hidden and resized
- **Free docking** like Visual Studio/JetBrains, floating groups
- **Detach views into a separate window** (Wails v3 window) and dock them back
- Layout is saved globally and per workspace; **Reset Layout** command; Zen Mode
- Command registry, **Command Palette** (Ctrl+Shift+P), keybindings with `when`-contexts (`editorFocus`, `terminalFocus`, …)
- Move `theme/`, `ui/` and the shell from `design/` into `frontend/src/`
- Dark theme (`Zen Dark`, Graphite) with accent color and `workbench.colorCustomizations`: one token set → CSS variables + editor theme (see DESIGN_PLAN.md)

Notes: the sidebar shows one activity at a time, matching the Stage D single-tab header. Closing a popout returns its view to the main window. Dropping a tab outside the window detaches it. The saved layout is in `%APPDATA%zen-editor`; the per-workspace copy is keyed by the folder passed on the command line until Stage 2 adds Open Folder.

**DoD:** a view can be dragged into any zone and into a separate window · layout and windows are restored after restart · commands work from the palette and via shortcuts

### Stage 2 — Explorer and Editor
- **Explorer:** open folder, recent workspaces, lazy **virtualized** tree
  - create / rename / delete (**to the Recycle Bin**), drag&drop, multi-select, copy/cut/paste
  - Copy Path, Reveal in File Explorer, Open in Terminal, keyboard navigation
  - `files.exclude`, dimmed files from `.gitignore`
- **Watcher:** fsnotify (not recursive on Windows). Watch only expanded folders, exclusions (`node_modules`, `.git`, `bin`, `obj`, `.venv`), ~100 ms debounce
- **Icons:** a build script reads the `material-icon-theme` manifest (`fileExtensions`, `fileNames`, `folderNames`, open-folder variants, light variants) and generates the mapping. SVGs are lazy-loaded. MIT license attribution
- **Editor:**
  - tabs, preview tab, dirty indicator, Ctrl+S, split groups
  - TextMate grammars (hundreds of languages), language detection by extension and filename
  - **Encoding/EOL:** detect and preserve UTF-8 / UTF-8 BOM / UTF-16 and CRLF/LF, with StatusBar indicators
  - **Conflict:** if a file changes on disk while it has unsaved edits, show a Compare / Overwrite / Reload dialog
  - large files (above a threshold → reduced mode), binary files, image preview
  - auto save, **hot exit** (restore tabs and unsaved buffers)
- **Quick Open** (Ctrl+P, fuzzy match over an `rg --files` index), **project-wide search and replace** (ripgrep)

Notes: `rg.exe` comes from the `@vscode/ripgrep` npm package and `frontend/scripts/copy-rg.mjs` puts it next to the app. Icons and their mapping are generated by `frontend/scripts/gen-icons.mjs` and not tracked; common extensions go through the language ids of the bundled grammar extensions. All `@codingame/*` packages must stay on one exact version, because a mismatch bundles a separate copy of the API per package. Files are written in place, so attributes and ACLs survive. Beyond the plan: Windows 1251 reopen/save, pinned tabs. "Open in Terminal" only reveals the Terminal view until Stage 3 passes it a working directory. Ctrl+N creates a file through the Explorer, because there are no untitled buffers. Breadcrumbs from the mockups stay in Stage 8.

**DoD:** a 50k-file project opens without lag · editing a UTF-8 BOM + CRLF `.cs` file saves without changing its encoding · external file changes are handled · tabs and unsaved edits survive a restart

### Stage 3 — Terminal
- `aymanbagabas/go-pty` (ConPTY on Windows, PTY on Unix), xterm.js + `fit`, `webgl`, `search`, `web-links`, `unicode11` addons
- Multiple terminals, split, rename, shell selection (PowerShell 7 / Windows PowerShell / cmd / Git Bash) with auto-detection, cwd = workspace
- Output batching + backpressure. Closing a tab kills the whole process tree (Job Object)
- xterm is not recreated when a tab is dragged or detached (the session lives in Go, the buffer is restored)

**DoD:** `npm install` / `dotnet build` don't freeze the UI · the terminal works in a popout window · closing a tab kills all child processes

### Stage 4 — Git Source Control
- `git status --porcelain=v2 -z`, `-c core.quotepath=off`, `GIT_TERMINAL_PROMPT=0`, authentication via Git Credential Manager
- stage/unstage, commit (+ amend), discard, branches (create/checkout), push/pull/fetch, init
- Monaco **DiffEditor**, **quick diff in the editor gutter**, git decorations in Explorer (M/U/A/D), branch and ahead/behind in the StatusBar
- Refresh triggered by watching `.git/index` and `.git/HEAD`. Check that git is installed
- Later: stash, hunk staging, merge conflicts, history graph

**DoD:** full change → diff → stage → commit → push cycle on a repository with Cyrillic paths, with no flashing console windows

### Stage 5 — Python and C# (LSP) + Running Code
- **Go LSP manager:** per-language server config, `Content-Length` framing, `initialize` with workspaceFolders, `workspace/configuration` responses, `didChangeWatchedFiles`, auto-restart on crash, `$/progress` in the StatusBar
- **Frontend:** monaco-languageclient — completion, hover, signature help, go-to-definition / references, rename, diagnostics → **Problems** panel, formatting, code actions
- **Python:** `basedpyright` + **Ruff** (`ruff server`, lint and format). Interpreter auto-detection (`.venv`, `venv`, conda, PATH), selectable from the StatusBar
- **C#:** `csharp-ls` (requires .NET SDK), choose a `.sln`/`.csproj` when there are several
- **Server installation:** if a server is missing, show a notification with the ready-made command (`pip install basedpyright ruff`, `dotnet tool install -g csharp-ls`) and a "Run in terminal" button
- **Running code:** ▶ button / F5-like command (`python <file>`, `dotnet run`) in a dedicated terminal tab, simple `.zen/tasks.json`
- New languages are added through config

**DoD:** completion, hover, go-to-definition, diagnostics and formatting work in `.py` and `.cs` · a killed server restarts · ▶ runs the current file or project

### Stage 6 — AI Agent (Gemini)
- **Client:** `google.golang.org/genai`, requests made only from Go. API key stored in Windows Credential Manager (`zalando/go-keyring`)
- **Models:** list from `models.list` (only those supporting `generateContent`) + a **capability map** (JSON config)
  - Gemini 3+: `thinkingLevel`; the set of values depends on the model (`minimal` / `low` / `medium` / `high`)
  - Gemini 2.5: `thinkingBudget` (`-1` = dynamic, `0` = off; cannot be disabled on Pro)
  - **Never send both parameters at once.** On a validation error, fall back to the model default
- **UI:** chat panel (detachable), model and thinking-level pickers, streaming, thought summaries (`includeThoughts`), token usage from `usageMetadata`, **Stop** button (`context.Cancel`)
- **Modes:**
  - **Ask**: read-only. `list_dir`, `read_file`, `grep`, `find_files`
  - **Agent**: Ask tools plus `replace_in_file(path, old, new)` (with a unique-match check), `create_file`, `delete_file`, `run_command`
- **Context:** `@file`, `@folder`, selection, active file, diagnostics from Problems. The system prompt includes the OS and shell (Windows/PowerShell)
- **Tool loop:** iteration limit, parallel function calls, tool errors returned to the model, truncation of large results, retries on 429/503 with backoff
- **Checkpoints:** before each agent turn, snapshot the affected files; a "Revert to this point" button rolls the changes back
- **Safety:**
  - edits appear as a diff preview and are applied only after Accept/Reject (per file or all)
  - `run_command` runs only after confirmation, in a visible terminal tab, with a timeout; the allowlist is set by the user
  - paths: `EvalSymlinks` + check that the path is inside the workspace; no writes to `.git/`; confirmation before reading `.env*`
  - file contents are treated as untrusted (prompt injection), so nothing executes automatically
- **History:** stored on disk **as full `Content` with parts, including `thoughtSignature`** (without it, function calling on Gemini 3+ fails with 400). Size kept in check with `countTokens` and compaction of older turns

**DoD:** in Ask mode the agent answers questions about the project code · in Agent mode it finds and fixes a bug through a diff preview · "Revert" restores the files · Stop interrupts instantly · history continues after a restart

### Stage 7 — Debugging (DAP)
- Go DAP manager; UI: gutter breakpoints, Run and Debug view, call stack, variables, watch, debug console
- Python: `debugpy`, C#: `netcoredbg`, `.zen/launch.json`

**DoD:** a breakpoint is hit in `.py` and `.cs`; variables and the call stack are visible

### Stage 8 — Polish
- Settings UI (built on JSON Schema), keybindings editor, VS Code theme import
- Outline, breadcrumbs, minimap settings, Markdown preview
- Detaching editors into separate windows (`documents` service)
- Portable build (`wails3 build` → single exe + `rg.exe`), `THIRD_PARTY_NOTICES`

---

## Verification
- **Go:** unit tests for
  - `fs`: encoding/EOL, path validation
  - `git`: on a temporary repository, with Cyrillic filenames
  - `lsp`: framing; integration test initialize → completion
  - `agent`: tool loop with recorded responses (golden files); check that thought signatures are preserved
  - `proc`: process-tree kill
- **Frontend:** Vitest for stores, command registry, `when`-contexts and icon mapping. Playwright UI tests in the browser with mocked `services/`
- **Manual:** run each stage's DoD scenario via `wails3 dev`

## Risks

| Risk | Mitigation |
|---|---|
| monaco-vscode-api integration with Vite and Wails is complex | Spike in Stage 0, before the main work |
| Wails v3 is new (stable since 2026-10-26) | All Wails access goes through `services/` and a thin layer in `main.go` |
| IPC slowdowns on streaming data | Batching + backpressure, fallback to a local WebSocket |
| State sync between windows | Go is the source of truth; only views are detachable in the MVP |
| Gemini API changes | Capability map in config, models from `models.list` |
| Destructive agent actions | Checkpoints, diff preview, confirmations, path validation |

> [!NOTE]
> We start with **Stage D** (design), then **Stages 0–2**: after them we will already have a working editor with a customizable layout.
