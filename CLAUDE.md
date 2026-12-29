# Rules for agents
- With every change to the project, add to CHANGELOG.md each decision and its reason.
- Before finishing, run `npm run typecheck` and `npm test`; for `server/`, `cargo build --release`.
- The API exists twice, in `api/` (Vercel) and `server/`: change both together.
