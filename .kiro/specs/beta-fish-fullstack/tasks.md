# Tasks: Beta Fish Full-Stack

No task connects, links, or deploys to Vercel. The deploy steps are in README.md and are run by the owner.

Answers used (the defaults, because there was no other answer): P1 yes (PGlite as a dev tool), P2 the agenda flag is manual, P3 no import.

- [x] 1. Project setup
  - [x] 1.1 Moved `public/Beta Fish.html` to `prototype/`. Deleted the empty folders `backend`, `data`, `style`.
  - [x] 1.2 `package.json`, `tsconfig.json`, `.gitignore`, `.env.example`, `vercel.json`. TypeScript 5.9.3.
  - [x] 1.3 `npm install` succeeded (pg 8.23.1, zod 4.6.7, jose 6.2.19, bcryptjs 3.0.3, @vercel/functions 3.12.1).

- [x] 2. Database
  - [x] 2.1 `db/schema.sql` (5 tables, CHECKs, indexes) and `db/seed.sql`.
  - [x] 2.2 `scripts/migrate.ts` and `scripts/seed.ts`.

- [x] 3. Shared `/lib` modules
  - [x] 3.1 `lib/db.ts` (plus `COLUMNS`, `MONTH_TOTAL_SQL`, `updateById`, `deleteById`, so the function files don't import each other).
  - [x] 3.2 `lib/http.ts` + `tests/http.test.ts`.
  - [x] 3.3 `lib/validate.ts` + `tests/validate.test.ts`.
  - [x] 3.4 `lib/auth.ts` + `tests/auth.test.ts`.
  - [x] 3.5 `scripts/hash-password.ts`.

- [x] 4. API endpoints (12 files)
  - [x] 4.1 auth: login, logout, me.
  - [x] 4.2 todos. 4.3 projects. 4.4 expenses. 4.5 materi. 4.6 dashboard.
  - [x] 4.7 Checkpoint: typecheck passes and `/api` has exactly 12 files.

- [x] 5. Frontend
  - [x] 5.1 `style.css`. 5.2 `app.js` + `tests/frontend-utils.test.ts`.
  - [x] 5.3–5.8 Nine HTML pages + `assets/pages/*.js`.
  - [x] 5.9 Audit: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, or inline `<script>`/`on*` attributes in `public/`.

- [x] 6. Local verification without Vercel
  - [x] 6.1 `scripts/local-server.ts` (`npm run local`).
  - [x] 6.2 `tests/api.integration.test.ts` against PGlite.
  - [x] 6.3 Smoke test through the local server: 9 pages return 200 with CSP, the API returns 401 without a cookie, and login → POST todo/expense → Dashboard shows the new data.

- [x] 7. Documentation
  - [x] 7.1 `README.md`.

- [x] 8. Final check
  - [x] 8.1 Typecheck: 0 errors. Tests: 46/46 pass. Smoke test: 25/25 PASS.
  - Not verified yet (requires the owner's accounts): Vercel build and deploy, and the connection to the real Neon database.

Differences from design.md: `loadInto()` became `createView()` with `load()` and `refresh()`, so data that is already on screen doesn't disappear when a refresh after an action fails.
