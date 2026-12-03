# Beta Fish

Beta Fish is a personal dashboard for one user (the owner). It tracks today's agenda, to-dos, projects, expenses, and course material. Data is stored in a PostgreSQL database (Neon), not in the browser, so it stays put after a refresh and is the same on every device.

- **Frontend:** 9 static HTML pages, CSS, and vanilla JavaScript (ES modules). No framework, no build step.
- **Backend:** 12 Vercel Functions (Node.js 24, TypeScript) in `/api`.
- **Database:** PostgreSQL through Neon (Vercel Marketplace). Queries are parameterized and use the `pg` driver, with no ORM.
- **Security:** single-password login (bcrypt), JWT session in an HttpOnly cookie, login rate limiting, zod validation, and CSP headers.

## Contents

1. [Folder structure](#folder-structure)
2. [Prerequisites](#prerequisites)
3. [Try it locally without an account (fastest)](#try-it-locally-without-an-account)
4. [Deploy to Vercel step by step](#deploy-to-vercel-step-by-step)
5. [Run locally with `vercel dev`](#run-locally-with-vercel-dev)
6. [Rollback](#rollback)
7. [Change the password and revoke sessions](#change-the-password-and-revoke-sessions)
8. [API summary](#api-summary)
9. [Assumptions](#assumptions)
10. [Manual testing checklist](#manual-testing-checklist)
11. [Troubleshooting](#troubleshooting)

---

## Folder structure

```
public/                 Static files served by Vercel (outputDirectory)
  login.html  index.html  todo.html  project.html  pengeluaran.html  materi.html
  input-todo.html  input-project.html  input-materi.html
  assets/style.css      Color tokens and shared components
  assets/app.js         Shared helpers: fetch, sidebar, auth guard, date and Rupiah formatting
  assets/pages/*.js     Per-page logic
api/                    12 files = 12 Vercel Functions
  auth/login.ts  auth/logout.ts  auth/me.ts  dashboard.ts
  todos/index.ts  todos/[id].ts      projects/index.ts  projects/[id].ts
  expenses/index.ts  expenses/[id].ts  materi/index.ts  materi/[id].ts
lib/                    Shared modules (not counted as functions)
  db.ts  auth.ts  validate.ts  http.ts
db/schema.sql           Database schema (idempotent)
db/seed.sql             Optional sample data
scripts/                migrate.ts, seed.ts, hash-password.ts, local-server.ts
tests/                  Unit tests and API integration tests
prototype/              The original single-file HTML prototype (not deployed)
vercel.json  package.json  tsconfig.json  .env.example  .gitignore
```

> **Function limit:** the Vercel Hobby plan allows at most 12 functions per deployment for projects without a framework. `/api` has exactly 12 files. If you add an endpoint, merge it into an existing file. Do not add a new file under `/api`.

## Prerequisites

1. **Node.js 24**: <https://nodejs.org> (pick the 24.x LTS). Check with `node --version`.
2. **Git**: <https://git-scm.com/download/win>. Check with `git --version`. (At the time of writing, Git was not installed on this computer yet.)
3. A **GitHub** account (<https://github.com>) and a **Vercel** account (<https://vercel.com>, you can sign up with GitHub).

> **Windows note:** if PowerShell says *"running scripts is disabled on this system"* when you run `npm`, use `npm.cmd` (for example `npm.cmd install`), or allow scripts once for your user:
> `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`

Install the dependencies once:

```powershell
npm install
```

## Try it locally without an account

This mode doesn't need Vercel, Neon, or the internet. The database runs inside Node (PGlite) and its data is saved in the `.local-db/` folder.

```powershell
npm run local
```

Open <http://localhost:3000> and log in with the password printed in the terminal (default: `betafish-lokal`). Stop the server with `Ctrl+C`.

Options (set them as env vars before running):

| Env | Purpose |
|---|---|
| `LOCAL_PASSWORD` | Local login password (if `ADMIN_PASSWORD_HASH` is not set) |
| `LOCAL_DB_DIR=memory://` | In-memory database, wiped when the server stops |
| `LOCAL_SEED=0` | Don't fill in sample data |
| `PORT` | Server port (default 3000) |
| `DATABASE_URL` | If set, the local server uses this database (for example Neon) instead of PGlite |

> Session cookies use the `Secure` attribute. Chrome, Edge, and Firefox accept them on `http://localhost`. Safari doesn't, so use another browser for local testing.

Automated tests (typecheck plus 46 unit and integration tests against PGlite):

```powershell
npm run typecheck
npm test
```

## Deploy to Vercel step by step

### 1. Prepare the two secrets

Run these in the project folder:

```powershell
# a) JWT_SECRET: a random string of at least 32 characters
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"

# b) ADMIN_PASSWORD_HASH: type a new password (minimum 8 characters; it won't show on screen)
npm run hash-password
```

Save both outputs somewhere private for now. **Never commit them to Git.**

### 2. Push to GitHub

1. Go to <https://github.com/new> and create a new **private** repository, for example `beta-fish`. Don't check "Add a README".
2. In the project folder, run:

   ```powershell
   git init
   git add .
   git commit -m "Beta Fish full-stack"
   git branch -M main
   git remote add origin https://github.com/<username>/beta-fish.git
   git push -u origin main
   ```

   `.gitignore` already excludes `node_modules`, `.env*` (except `.env.example`), `.vercel`, and `.local-db`. Make sure no `.env.local` file shows up in `git status` before you commit.

### 3. Import into Vercel

1. Open <https://vercel.com/new> and choose **Import** on the `beta-fish` repository.
2. **Framework Preset:** `Other`. Leave **Root Directory** at `./`. Don't change Build and Output Settings, because `vercel.json` already sets `outputDirectory: public`.
3. Open **Environment Variables** and add:
   - `JWT_SECRET` = the output of step 1a
   - `ADMIN_PASSWORD_HASH` = the output of step 1b (paste it **as is**, without quotes)
4. Click **Deploy**. The first deploy will succeed, but the API isn't usable until the database exists.

### 4. Add the Neon database from the Marketplace

1. Open the project in Vercel, go to the **Storage** tab, then **Create Database** (or **Browse Marketplace**), and pick **Neon**.
2. Choose the region **AWS Asia Pacific (Singapore)** so it matches the function region `sin1` in `vercel.json`. The free plan is enough.
3. **Connect** the database to the `beta-fish` project. Check the **Development**, **Preview**, and **Production** environments.
4. Vercel automatically adds `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and related variables. Check them under **Settings > Environment Variables**.

### 5. Run the migration (create the tables)

Pick **one** of these:

**Option A: from your computer (recommended)**

```powershell
npm install -g vercel        # use vercel.cmd if PowerShell blocks vercel
vercel login
vercel link                  # pick the beta-fish project
vercel env pull .env.local   # downloads DATABASE_URL and friends to .env.local (don't commit it)
npm run db:migrate           # creates the tables
npm run db:seed              # optional: sample data, only fills tables that are still empty
```

**Option B: without the CLI.** In Vercel, go to **Storage**, pick the database, then **Open in Neon**, then **SQL Editor**. Paste the full contents of `db/schema.sql` and click **Run**. For sample data, paste and run `db/seed.sql` too.

`schema.sql` is safe to run more than once.

### 6. Redeploy

New environment variables only apply to new deployments. In the **Deployments** tab, open the `⋮` menu on the latest deployment and choose **Redeploy**.

### 7. Test

Open the production URL (for example `https://beta-fish-xxxx.vercel.app`), log in with the password from step 1b, and run through the [manual testing checklist](#manual-testing-checklist).

From then on, every `git push` to `main` deploys to production automatically.

## Run locally with `vercel dev`

`vercel dev` runs the functions the way Vercel does and uses the env vars from `.env.local`.

```powershell
npm install -g vercel
vercel link
vercel env pull .env.local
npm run dev          # = vercel dev, open http://localhost:3000
```

Notes:

- `vercel env pull` only pulls variables for the **Development** environment. Make sure the database is connected to that environment (step 4.3). Add `JWT_SECRET` and `ADMIN_PASSWORD_HASH` to Development too.
- If you write `ADMIN_PASSWORD_HASH` by hand in `.env.local`, wrap the value in single quotes because the hash contains `$`.
- With `vercel dev`, the database is the real Neon database. Use `npm run local` if you want to try things without touching real data.

## Rollback

If a new deployment breaks:

1. Open the project in Vercel. On the **Production Deployment** tile, click **Instant Rollback**. (Or: **Deployments** tab, the `⋮` menu on an older deployment, then **Instant Rollback**.)
2. Pick the target deployment and confirm. On the Hobby plan, you can only roll back to the deployment right before the current one.
3. After a rollback, Vercel stops auto-assigning the production domain. Once the fix is pushed, go back to normal with **Manage** on the Production Deployment tile, then promote the new deployment (or run `vercel promote <url>`).

Rollback **does not** undo database changes or change environment variables. If a schema change caused the problem, fix it with SQL in the Neon SQL Editor. Neon also offers point-in-time restore from its console.

## Change the password and revoke sessions

- **Change the password:** run `npm run hash-password`, replace `ADMIN_PASSWORD_HASH` under **Settings > Environment Variables**, then redeploy.
- **Log out every device:** logout only deletes the cookie in the current browser, and other sessions stay valid for up to 7 days. To revoke all of them, replace `JWT_SECRET` with a new random value, then redeploy.

## API summary

Every endpoint returns JSON. Every endpoint except `POST /api/auth/login` requires a session (otherwise **401**). POST and PATCH must send `Content-Type: application/json` (otherwise **415**). Error format: `{ "error": { "code", "message", "fields"? } }`.

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/api/auth/login` | `{ password }` | 200 + session cookie; 401 wrong password; 429 after 5 failures in 15 minutes |
| POST | `/api/auth/logout` | `{}` | 200, cookie deleted |
| GET | `/api/auth/me` | | 200 `{ user }` |
| GET | `/api/dashboard` | | `{ today, stats, agenda, materi_waiting, projects_upcoming, expenses_recent }` |
| GET, POST | `/api/todos` | `title`, `note?`, `priority?`, `is_today?`, `done?` | `{ items }` / 201 `{ item }` |
| PATCH, DELETE | `/api/todos/:id` | at least one todo field | `{ item }` / `{ ok, id }` |
| GET, POST | `/api/projects` | `name`, `description?`, `start_date?`, `deadline`, `progress?` | |
| PATCH, DELETE | `/api/projects/:id` | `{ progress }` | |
| GET, POST | `/api/expenses` | `item`, `amount`, `category`, `spent_on?` | `{ items, month_total }` / 201 |
| PATCH, DELETE | `/api/expenses/:id` | at least one expense field | |
| GET, POST | `/api/materi` | `course`, `topic`, `status?`, `due_date?`, `note?` | |
| PATCH, DELETE | `/api/materi/:id` | `{ status: 0 \| 1 \| 2 }` | |

"Today" and "this month" are always computed in **Asia/Jakarta (WIB)** time, both on the server (SQL `AT TIME ZONE 'Asia/Jakarta'`) and in the browser (`Intl` with `timeZone: 'Asia/Jakarta'`).

## Assumptions

These defaults were used when the requirements didn't decide. Details are in `.kiro/specs/beta-fish-fullstack/`.

| # | Assumption |
|---|---|
| A1 | API JSON fields use snake_case, matching the database columns (`is_today`, `spent_on`). |
| A2 | The login rate limit is stored in the `login_attempts` table, because in-memory counters aren't reliable on serverless. |
| A3 | The Project Schedule page has a per-row progress input so `PATCH /api/projects/:id` can be used from the UI. |
| A4 | "Waiting List Materi" on the Dashboard shows unfinished items (Menunggu and Dikerjakan), like the prototype. The stat card is labeled "Materi belum selesai". |
| A5 | The 3 projects with the nearest deadline only include running projects (progress < 100). Overdue projects still show, at the top. |
| A6 | The sidebar has a "Keluar" (log out) button at the bottom. |
| A7 | Per-page logic lives in `public/assets/pages/*.js`, so `app.js` only holds helpers and CSP can block inline scripts. |
| A8 | `/lib` has an extra file, `http.ts` (JSON responses, body parsing, the handler wrapper). |
| A9 | The function region is `sin1` (Singapore), and Neon is recommended in Singapore too. |
| A10 | Node.js 24.x (`engines` in `package.json`), matching the local version. |
| A11 | Logout is stateless. To revoke every session, replace `JWT_SECRET`. |
| A12 | `is_today` defaults to false in the API, while the Input To do List form checks it by default (like the prototype). |
| P1 | Added a dev-only tool: PGlite plus `scripts/local-server.ts` (`npm run local`) for testing without Vercel or Neon. It isn't used in production. |
| P2 | "Masuk Agenda Hari ini" is a manual flag. It doesn't reset automatically at the start of a new day. |
| P3 | Data from the prototype's localStorage isn't imported. You can fill in sample data with `npm run db:seed`. |

Other:

- `.beats` boxes for finished tasks are blue (the primary color).
- The warning pill uses an orange border with darker orange text (`#c25600`) so it stays readable on a white background.
- The prototype `Beta Fish.html` moved to `prototype/` so it isn't published.

## Manual testing checklist

Run these against the production URL (or `npm run local`). Check each one off.

**Auth and security**

- [ ] Opening `/` in incognito (not logged in) redirects to `/login?next=%2F`.
- [ ] A wrong password shows "Password salah". After 5 failures, the 6th attempt shows "Terlalu banyak percobaan…".
- [ ] The right password goes to the Dashboard. Opening `/login` while logged in redirects to `/`.
- [ ] Opening `https://<url>/api/todos` in an incognito tab shows `{"error":{"code":"UNAUTHORIZED",...}}` (401).
- [ ] In DevTools, under Application, then Cookies, `bf_session` has HttpOnly, Secure, and SameSite=Lax set.
- [ ] Clicking "Keluar" opens `/login`, and opening `/todo` after that redirects back to login.

**Data and pages**

- [ ] **Input To do List:** add a task with "Masukkan ke Agenda Hari ini" checked. It redirects to `/todo` and the task appears.
- [ ] **Dashboard:** that task appears in "Agenda Hari ini", gets one heartbeat box, and adds 1 to the stat count.
- [ ] Checking it on the Dashboard turns its heartbeat box blue, updates the stat to "x/y", and strikes through the task.
- [ ] **To do List:** the checkbox toggles done, and the delete button asks for confirmation and then removes the task.
- [ ] **Input Project:** a deadline 2 days out shows an orange "2 hari lagi" pill. A past deadline shows a red "Lewat N hari" pill.
- [ ] **Project Schedule:** the list is sorted by deadline. Changing progress and clicking "Simpan" updates the bar.
- [ ] **Pengeluaran:** the inline form adds an item, and "Total pengeluaran bulan ini" and the Dashboard card both update.
- [ ] **Input Materi** and **List Materi:** "Ubah status" cycles Menunggu, Dikerjakan, Selesai. A note that is an `https://` link can be clicked.
- [ ] A task titled `<b>tes</b>` shows up as literal text, not bold (XSS check).
- [ ] Empty states: with no data, each list shows "Belum ada …".
- [ ] Loading and errors: with DevTools Network set to *Offline*, reloading a page shows the error message and a "Coba lagi" button.

**Persistence and devices**

- [ ] After a refresh (F5), all data is still there.
- [ ] Logging in from another device or browser shows the same data.
- [ ] At a width of 800px or less (DevTools, then device mode), the sidebar becomes a horizontal menu at the top.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Message "Server belum dikonfigurasi dengan benar" (500 `CONFIG_ERROR`) | `JWT_SECRET` (min. 32 characters), `ADMIN_PASSWORD_HASH`, or `DATABASE_URL` isn't set. Fill it in under Settings > Environment Variables, then **Redeploy**. Vercel's runtime logs (Deployments, pick a deployment, then Logs) show which variable is missing. |
| Message "Tabel database belum dibuat" (500 `DB_NOT_MIGRATED`) | The migration hasn't run. Follow step 5. |
| Correct password still gets 401 | The hash was pasted with extra spaces or line breaks, or it came from a different password. Create a new one with `npm run hash-password`. |
| Env changes have no effect | Env vars only apply to new deployments. Redeploy. |
| `npm run db:migrate` says `DATABASE_URL belum diset` | `.env.local` doesn't exist yet. Run `vercel env pull .env.local` (step 5A). |
| Can't log in at `npm run local` in Safari | Safari rejects `Secure` cookies on http://localhost. Use Chrome, Edge, or Firefox. |
