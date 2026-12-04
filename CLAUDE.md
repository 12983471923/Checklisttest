# CLAUDE.md

Project setup, commands, dev login and Firebase caveats live in AGENTS.md — read it there, don't duplicate it here:

@AGENTS.md

## Where things are

- `src/App.jsx` — main app: login gate, initials prompt, shift UI, handover notes, wake-up calls, breakfast times. Large file; read only the section you need.
- `src/App.css` + `src/components/*.css` — styles.
- `src/components/` — UI pieces (`ChecklistTable`, `Sidebar`, `ShiftSelector`, `ProgressBar`, `WeatherWidget`, admin/audit/backup widgets).
- `src/Checklists/` — shift task data (`night.js`, `morning.js`, `evening.js`).
- `src/hooks/`, `src/firebase/`, `src/utils/` — data, sync, auth and security logic.
- Ignore `src/App_backup.jsx` and `src/App_test.jsx` unless asked.

## How to work

- Current focus is UI/UX and frontend. Use the `minimal-edit` skill for every code change.
- Inspect only the files relevant to the task. Grep for the component or class first; don't reread the whole codebase per request.
- Make minimal, targeted changes. Don't touch unrelated components or refactor unprompted.
- Preserve existing functionality and design decisions unless I ask for a change. Don't redesign the app on your own initiative.
- After editing: review `git diff` and run `npm run build` when code changed.
- For UI/UX requests, use the `ui-ux-pro-max` skill for design guidance, but apply only what I asked for — it informs changes, it doesn't license a redesign.
- Superpowers workflows (brainstorming, plans, worktrees, TDD) are for larger features. For small, targeted edits, `minimal-edit` takes precedence; skip worktrees and plans unless I ask.
- Do not modify authentication, passwords (`src/users.js`), Firebase configuration (`src/firebase/config.js`, `firebase.json`), Firestore rules, or database logic unless explicitly asked. If a design change would require it, explain why and ask first.
