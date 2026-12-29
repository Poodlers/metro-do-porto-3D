# Changelog

## 2026-12-29
- Added a Rust server (`server/`) for `dist/` and `/api/`. Why: a fast server was asked for. The Vercel setup is unchanged.
- No WebAssembly. Why: the likely cost is drawing, which WebAssembly does not speed up.
- Timetable building stays in TypeScript. Why: it runs at build time, not while the site is in use.
