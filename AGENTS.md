# AGENTS.md

Personal desktop code editor. Plans: [PLAN.md](docs/PLAN.md) (stages), [DESIGN_PLAN.md](docs/DESIGN_PLAN.md) (Stage D mockups).
Stack: Wails v3 (Go) · React 19 + Vite + TS · Tailwind v4 · Zustand · dockview · monaco-vscode-api · xterm.js. Windows first.

## Communication (save tokens)
- No chat text while working: no plans, narration or "now I will…". Just use tools.
- At the end: one compact summary — what changed (file links), what's left, open questions. No restating code or plans.
- Ask only when blocked or a decision is irreversible; otherwise pick the sensible default and mention it in the summary.
- Reply in the user's language; all files, code, comments and commits in English.

## Working efficiently
- Read only what's needed: targeted searches and line ranges, not whole large files. Don't re-read files you just wrote.
- Prefer small targeted edits over rewriting files.
- Batch independent tool calls.
- Don't create docs, READMEs or example files unless asked.
- Don't run long builds/tests repeatedly; run the relevant check once after a batch of changes.

## Code style
- Comments: English only, only where logic is non-obvious (mostly in large functions). No comments restating code, no commented-out code, no change-log comments.
- Keep existing comments unrelated to your change.
- No speculative abstractions or unused options; follow existing patterns in the codebase.
- TS: strict, no `any`. Go: `gofmt`, errors wrapped with context, no panics in goroutines without recovery.

## Project rules
- Frontend talks to Wails only through `frontend/src/services/`.
- Colors only via theme tokens (CSS variables); no raw hex/rgb in components.
- Spawn processes only through `internal/proc` (no console windows, Job Objects).
- Go is the source of truth for terminals, git, LSP, agent and files.
- When a stage's DoD is met, update the matching section of the plan only if something changed.

