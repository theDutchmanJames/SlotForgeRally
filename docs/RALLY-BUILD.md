# SlotForge Rally: build notes for everyone working in this repo

SlotForge Rally is a **full fork of SlotForge Timing 2.12.2** (first commit of this repo), being turned into a **slot car rally** app. The plan and
approved designs live outside the repo in `C:\Users\theDutchmanJames\Documents\CLAUDE\Rally\`: `PLAN.md` (start here), `UI-SPEC.md` (work packages),
`ENGINE-SPEC.md`, `PROTOCOL-DRAFT.md`, `CONCEPT-rally-systems.md`, `docs/previews/*.html` (approved mockups) and `docs/previews/DATA.md` (sample event).

1. **Keep it working at every step**: `npm run build`, `npm run typecheck`, `npm run lint`, and the full `npm test` before every commit.
2. **Remove cleanly**: UI entry points, IPC handlers, preload functions, schema, settings, help, Find entries, tests and source files together.
3. **Never run the app on a real profile from a script**: QA scripts use a temporary profile.
4. **Rally stands alone**: no Paddock, shared library, Telemetry or Circuit import. English only. No real championship, club or organisation names.
5. **Local only**: no GitHub remote, push or release until the user says so. The coordinator reviews and commits.
6. Findings and open points go in `docs/RALLY-TODO.md`.
