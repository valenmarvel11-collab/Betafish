# Design: Beta Fish Full-Stack

## 1. Ringkasan

Browser memuat halaman HTML statis dari CDN Vercel. JavaScript di halaman memanggil `/api/*` dengan cookie sesi. Setiap file di `/api` menjadi satu Vercel Function (Node.js 24). Function memeriksa JWT, memvalidasi input dengan zod, lalu menjalankan SQL terparameter ke Neon Postgres lewat connection pool `pg`.

```
Browser (HTML + ES modules)
   │  fetch, cookie bf_session (HttpOnly)
   ▼
Vercel CDN ── /login, /, /todo, ...  → public/*.html  (cleanUrls)
   │
   └─ /api/* → Vercel Functions (sin1, Fluid compute)
                 lib/http.ts      route(), json(), readJson(), error
                 lib/auth.ts      JWT, cookie, bcrypt, rate limit
                 lib/validate.ts  schema zod
                 lib/db.ts        Pool pg + attachDatabasePool
                    │ TCP (DATABASE_URL, pooled)
                    ▼
                 Neon Postgres (Singapore)
```

## 2. Keputusan teknis

Sumber dokumentasi diambil pada sesi ini: Vercel Functions API Reference, Supported Node.js Versions, Functions Runtimes (batas function), Vercel KB "Connection Pooling with Vercel Functions", serta Neon "Vercel-Managed Integration" dan "Connecting to Neon from Vercel".

| Keputusan | Pilihan | Alternatif | Alasan |
|---|---|---|---|
| Driver database | `pg` dengan `Pool` dan `attachDatabasePool` dari `@vercel/functions` | `@neondatabase/serverless` (HTTP) | Dokumentasi Vercel dan Neon kini merekomendasikan TCP dengan pool untuk Fluid compute, yang aktif default di proyek baru. `attachDatabasePool` menutup koneksi idle sebelum instance disuspend. |
| Signature function | `export default { fetch(request) }` (Web Standard) | `export function GET/POST` | Satu pintu masuk per file memudahkan auth, 405 dengan header `Allow`, dan penanganan error yang seragam dalam format JSON. |
| Jumlah function | 12 file sesuai struktur yang diminta | 1 function dengan router dan rewrite | Struktur sudah ditetapkan. 12 tepat di batas Hobby ("limited to 12 Vercel Functions per deployment" untuk proyek tanpa framework). Konsekuensinya, endpoint baru harus digabung ke file yang ada atau proyek pindah ke pola 1 function. |
| Format modul | ESM (`"type": "module"`), import relatif memakai ekstensi `.js` | CommonJS | `jose` 6 hanya ESM. Dokumentasi Vercel meminta `"type": "module"` untuk proyek tanpa framework. |
| Versi TypeScript | `~5.9` | 7.x (terbaru, berbasis Go) | `@vercel/node` memakai API JS TypeScript untuk mengompilasi function. Belum ada kepastian API itu kompatibel dengan TS 7, jadi dipakai 5.9 untuk mengurangi risiko build gagal. Versi pastinya dicek saat implementasi. |
| Penyimpanan rate limit | Tabel `login_attempts` | Map di memori | Map di memori tidak berbagi antar instance dan hilang saat instance dimatikan. Satu tabel kecil sudah cukup untuk satu pengguna. |
| Sesi | JWT stateless di cookie | Tabel sesi di database | Sesuai permintaan (jose). Kekurangannya: logout tidak mencabut token yang sudah bocor (asumsi A11). |
| CSRF | `SameSite=Lax` dan wajib `Content-Type: application/json` untuk POST/PATCH | Token CSRF | Form HTML lintas situs tidak bisa mengirim `application/json`, dan `fetch` lintas situs dengan tipe itu memicu preflight CORS yang tidak kita izinkan. DELETE lintas situs juga memicu preflight. |
| Region | `sin1`, Neon Singapura | `iad1` (default) | Pengguna di Indonesia. Function dan database harus di region yang sama. |

## 3. Struktur proyek

```
/public
  login.html  index.html  todo.html  project.html  pengeluaran.html  materi.html
  input-todo.html  input-project.html  input-materi.html
  /assets
    style.css
    app.js                 helper bersama (dipakai semua halaman)
    /pages                 logika per halaman (asumsi A7)
      login.js  dashboard.js  todo.js  project.js  pengeluaran.js  materi.js
      input-todo.js  input-project.js  input-materi.js
/api                       12 file = 12 function
  /auth  login.ts  logout.ts  me.ts
  dashboard.ts
  /todos     index.ts  [id].ts
  /projects  index.ts  [id].ts
  /expenses  index.ts  [id].ts
  /materi    index.ts  [id].ts
/lib  db.ts  auth.ts  validate.ts  http.ts
/db   schema.sql  seed.sql
/scripts  migrate.ts  seed.ts  hash-password.ts
/tests    *.test.ts
vercel.json  package.json  tsconfig.json  .env.example  .gitignore  README.md
```

File prototipe `public/Beta Fish.html` dipindah ke `prototype/Beta Fish.html` agar tidak ikut dipublikasikan. Selain itu nama file yang mengandung spasi bermasalah dengan URL bersih.

## 4. Database

### 4.1 Skema (`db/schema.sql`)

Semua perintah idempotent (`CREATE ... IF NOT EXISTS`). `gen_random_uuid()` sudah tersedia di Postgres 13 ke atas tanpa ekstensi.

```sql
CREATE TABLE IF NOT EXISTS todos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  note        text NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  priority    text NOT NULL DEFAULT 'Sedang' CHECK (priority IN ('Tinggi','Sedang','Rendah')),
  is_today    boolean NOT NULL DEFAULT false,
  done        boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS todos_is_today_idx ON todos (is_today);

CREATE TABLE IF NOT EXISTS projects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  start_date  date NULL,
  deadline    date NOT NULL,
  progress    integer NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projects_dates_chk CHECK (start_date IS NULL OR start_date <= deadline)
);
CREATE INDEX IF NOT EXISTS projects_deadline_idx ON projects (deadline);

CREATE TABLE IF NOT EXISTS expenses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item        text NOT NULL CHECK (length(btrim(item)) BETWEEN 1 AND 200),
  amount      bigint NOT NULL CHECK (amount >= 0 AND amount <= 1000000000000),
  category    text NOT NULL CHECK (category IN ('Makan','Transport','Kebutuhan','Kuliah','Lainnya')),
  spent_on    date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS expenses_spent_on_idx ON expenses (spent_on);

CREATE TABLE IF NOT EXISTS materi (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course      text NOT NULL CHECK (length(btrim(course)) BETWEEN 1 AND 120),
  topic       text NOT NULL CHECK (length(btrim(topic)) BETWEEN 1 AND 200),
  status      smallint NOT NULL DEFAULT 0 CHECK (status IN (0,1,2)),
  due_date    date NULL,
  note        text NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS materi_status_idx ON materi (status);

CREATE TABLE IF NOT EXISTS login_attempts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip           text NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_ip_time_idx ON login_attempts (ip, attempted_at);
```

Catatan: `note` dan `description` disimpan sebagai string kosong, bukan NULL, agar frontend cukup memeriksa satu kondisi. Kolom bertanda "null" di permintaan (`start_date`, `due_date`) tetap nullable.

### 4.2 Seed (`db/seed.sql`, dijalankan lewat `npm run db:seed`)

Berisi data prototipe: 3 todo hari ini, 2 project (deadline hari ini +5 dan +12 hari), 2 pengeluaran hari ini, dan 3 materi. Setiap blok berbentuk `INSERT ... SELECT ... WHERE NOT EXISTS (SELECT 1 FROM <tabel>)`, jadi hanya mengisi tabel yang kosong. Tanggal relatif dihitung dari `(now() AT TIME ZONE 'Asia/Jakarta')::date`.

### 4.3 Migrasi (`scripts/migrate.ts`)

1. Baca `DATABASE_URL_UNPOOLED`, atau `DATABASE_URL` jika yang pertama tidak ada. Hentikan dengan pesan jelas jika keduanya kosong.
2. Buka satu `pg.Client`, jalankan `BEGIN`, isi `schema.sql`, lalu `COMMIT`. Jika gagal, `ROLLBACK` dan exit dengan kode 1.
3. Cetak "Migrasi selesai" dan daftar tabel.

Script dijalankan dengan `tsx --env-file-if-exists=.env.local`, sehingga bisa memakai `.env.local` hasil `vercel env pull` atau env yang diset di shell.

## 5. Modul `/lib`

### 5.1 `lib/db.ts`

```ts
import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';

pg.types.setTypeParser(1082, (v) => v);      // date → 'YYYY-MM-DD' apa adanya
pg.types.setTypeParser(20, (v) => Number(v)); // bigint/count → number (amount maks 1e12, aman)

let pool: pg.Pool | undefined;
export function getPool(): pg.Pool {          // dibuat saat pertama dipakai, bukan saat import
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new ConfigError('DATABASE_URL belum diset');
    pool = new pg.Pool({ connectionString: url, idleTimeoutMillis: 5000, max: Number(process.env.PG_POOL_MAX ?? 5) });
    attachDatabasePool(pool);
  }
  return pool;
}
export async function query<T>(text: string, params: unknown[] = []): Promise<T[]>
```

Parser 1082 mencegah `pg` mengubah tipe `date` menjadi `Date` di zona waktu server, yang bisa menggeser tanggal satu hari. `PG_POOL_MAX` hanya dipakai server lokal (PGlite menerima satu koneksi). Di Vercel nilai default 5 dipakai, mengikuti saran Vercel agar pool tidak bernilai 1.

### 5.2 `lib/http.ts`

```ts
type Ctx = { request: Request; url: URL; params: { id?: string } };
type Handler = (ctx: Ctx) => Promise<Response>;

export function route(handlers: Partial<Record<'GET'|'POST'|'PATCH'|'DELETE', Handler>>,
                      opts?: { public?: boolean }): { fetch(req: Request): Promise<Response> }
export function json(data: unknown, status = 200, headers?: HeadersInit): Response
export function fail(status: number, code: string, message: string, fields?: Record<string,string>): Response
export async function readJson(request: Request): Promise<unknown>   // 415, 413, 400
export function idFrom(url: URL): string                              // 400 jika bukan UUID
export class HttpError extends Error { status; code; fields? }
```

Alur `route()` untuk setiap request:

1. Method tidak ada di `handlers`: balas 405 dengan header `Allow`.
2. `opts.public` tidak true: panggil `requireSession(request)`. Jika gagal, balas 401.
3. Jalankan handler di dalam try/catch:
   - `HttpError` → `fail(status, code, message, fields)`.
   - `ZodError` → 400 `VALIDATION_ERROR` dengan `fields` berisi pesan per field dalam bahasa Indonesia.
   - Error Postgres `23514` (check violation) → 400. `22P02` (input tidak valid) → 400.
   - `ConfigError` → 500 `CONFIG_ERROR`.
   - Error lain → `console.error` (nama dan pesan error saja, tanpa body request) lalu 500 `INTERNAL_ERROR`.
4. Semua respons mendapat header `Content-Type: application/json; charset=utf-8` dan `Cache-Control: no-store`.

`readJson()`: tolak dengan 415 jika `content-type` tidak diawali `application/json`. Baca `request.text()` dan tolak dengan 413 jika lebih dari 64 KB. Tolak dengan 400 `INVALID_JSON` jika `JSON.parse` gagal.

`idFrom(url)`: ambil `url.searchParams.get('id')`, atau segmen terakhir pathname jika kosong, lalu validasi dengan `z.uuid()`. Kedua sumber dicek karena dokumentasi Vercel tidak menjelaskan apakah segmen dinamis `[id]` ikut dikirim sebagai query parameter pada handler Web Standard.

### 5.3 `lib/auth.ts`

```ts
export const COOKIE = 'bf_session';
export const MAX_AGE = 60 * 60 * 24 * 7;
export async function createToken(): Promise<string>        // SignJWT HS256, sub 'owner', iat, exp 7d
export async function verifyToken(token: string): Promise<boolean>  // jwtVerify, algorithms ['HS256']
export function sessionCookie(token: string): string        // HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800
export function clearCookie(): string                       // ...; Max-Age=0
export function readCookie(request: Request, name: string): string | undefined
export async function requireSession(request: Request): Promise<void>  // throw HttpError 401
export async function checkPassword(password: string): Promise<boolean> // bcrypt.compare dengan ADMIN_PASSWORD_HASH
export function clientIp(request: Request): string          // ipAddress() dari @vercel/functions, lalu x-forwarded-for, lalu 'unknown'
export async function loginBlockedFor(ip: string): Promise<number | null>  // detik tersisa, atau null
export async function recordFailure(ip: string): Promise<void>
export async function clearFailures(ip: string): Promise<void>
```

- Kunci JWT: `new TextEncoder().encode(JWT_SECRET)`. Jika secret kurang dari 32 karakter, lempar `ConfigError`.
- Rate limit: `SELECT count(*), min(attempted_at) FROM login_attempts WHERE ip=$1 AND attempted_at > now() - interval '15 minutes'`. Jika jumlahnya >= 5, `Retry-After` = 15 menit dikurangi selisih waktu sejak percobaan tertua di jendela itu.
- Pembersihan: `DELETE FROM login_attempts WHERE attempted_at < now() - interval '1 day'` dijalankan di setiap login.
- Saat password salah, server menunggu tambahan 300 ms untuk memperlambat percobaan beruntun. bcrypt cost 12 sendiri sudah butuh sekitar 200 ms.

### 5.4 `lib/validate.ts`

Semua schema memakai `z.strictObject` agar field tak dikenal ditolak. String di-trim sebelum dicek panjangnya.

```ts
const date = z.iso.date();                          // YYYY-MM-DD dan tanggal harus valid
const title = z.string().trim().min(1).max(200);
const note  = z.string().max(2000);

export const todoCreate   = z.strictObject({ title, note: note.default(''), priority: z.enum(['Tinggi','Sedang','Rendah']).default('Sedang'),
                                             is_today: z.boolean().default(false), done: z.boolean().default(false) });
export const todoPatch    = todoCreate.partial() tanpa default + refine(minimal 1 field)
export const projectCreate = z.strictObject({ name, description, start_date: date.nullable().optional(), deadline: date,
                                             progress: z.int().min(0).max(100).default(0) }).refine(start <= deadline)
export const projectPatch = z.strictObject({ progress: z.int().min(0).max(100) })
export const expenseCreate = z.strictObject({ item, amount: z.int().min(0).max(1e12), category: z.enum([...]), spent_on: date.optional() })
export const expensePatch = partial + refine(minimal 1 field)
export const materiCreate = z.strictObject({ course, topic, status: z.union([z.literal(0),z.literal(1),z.literal(2)]).default(0),
                                             due_date: date.nullable().optional(), note })
export const materiPatch  = z.strictObject({ status: 0|1|2 })
export const loginBody    = z.strictObject({ password: z.string().min(1).max(200) })
export function fieldErrors(err: ZodError): Record<string, string>   // pesan bahasa Indonesia
```

Pesan error per field ditulis dalam bahasa Indonesia lewat parameter `error` di setiap schema, misalnya "Nama tugas wajib diisi" dan "Progres harus 0–100".

## 6. API

### 6.1 Pola handler

```ts
// api/todos/[id].ts
import { route, json, readJson, idFrom, HttpError } from '../../lib/http.js';
import { query } from '../../lib/db.js';
import { todoPatch } from '../../lib/validate.js';

const COLS = ['title', 'note', 'priority', 'is_today', 'done'] as const;

export default route({
  async PATCH({ request, url }) {
    const id = idFrom(url);
    const body = todoPatch.parse(await readJson(request));
    const keys = COLS.filter((k) => body[k] !== undefined);          // nama kolom hanya dari daftar tetap
    const set = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
    const rows = await query(`UPDATE todos SET ${set} WHERE id = $1 RETURNING *`, [id, ...keys.map((k) => body[k])]);
    if (!rows[0]) throw new HttpError(404, 'NOT_FOUND', 'Tugas tidak ditemukan');
    return json({ item: rows[0] });
  },
  async DELETE({ url }) { /* DELETE ... RETURNING id → 404 jika kosong */ },
});
```

Tiga file `[id].ts` lainnya memakai pola yang sama. Tiap file punya daftar kolom yang boleh diubah: projects hanya `progress`, materi hanya `status`, dan expenses `item`, `amount`, `category`, `spent_on`.

### 6.2 Daftar endpoint

| Method & path | Body | Sukses | Error khusus |
|---|---|---|---|
| POST /api/auth/login | `{password}` | 200 `{ok:true}` dan Set-Cookie | 401 `INVALID_CREDENTIALS`, 429 `RATE_LIMITED` |
| POST /api/auth/logout | `{}` | 200 `{ok:true}` dan cookie dihapus | 401 |
| GET /api/auth/me | – | 200 `{user:{name:'owner'}}` | 401 |
| GET /api/dashboard | – | 200 (lihat 6.3) | 401 |
| GET /api/todos | – | 200 `{items}` | |
| POST /api/todos | todoCreate | 201 `{item}` | 400, 415 |
| PATCH /api/todos/:id | todoPatch | 200 `{item}` | 400, 404 |
| DELETE /api/todos/:id | – | 200 `{ok:true,id}` | 400, 404 |
| GET/POST /api/projects, PATCH/DELETE /api/projects/:id | projectCreate / projectPatch | sama | sama |
| GET /api/expenses | – | 200 `{items, month_total}` | |
| POST /api/expenses, PATCH/DELETE /api/expenses/:id | expenseCreate / expensePatch | sama | sama |
| GET/POST /api/materi, PATCH/DELETE /api/materi/:id | materiCreate / materiPatch | sama | sama |

`POST /api/auth/logout` tetap membutuhkan sesi agar sesuai Requirement 3.1.

### 6.3 Query dashboard

Ringkasan dashboard memakai beberapa query yang dijalankan paralel dengan `Promise.all` di pool yang sama. Variabel `today` dihitung sekali di setiap query dengan `(now() AT TIME ZONE 'Asia/Jakarta')::date`.

```sql
-- stats
SELECT
  (now() AT TIME ZONE 'Asia/Jakarta')::date::text                         AS today,
  (SELECT count(*) FILTER (WHERE done) FROM todos WHERE is_today)          AS today_done,
  (SELECT count(*) FROM todos WHERE is_today)                             AS today_total,
  (SELECT count(*) FROM projects WHERE progress < 100)                    AS projects_running,
  (SELECT count(*) FROM materi WHERE status < 2)                          AS materi_unfinished,
  (SELECT coalesce(sum(amount), 0)::bigint FROM expenses
     WHERE spent_on >= date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')::date
       AND spent_on <  (date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta') + interval '1 month')::date) AS month_expense_total;
-- agenda
SELECT * FROM todos WHERE is_today ORDER BY created_at, id;
-- materi_waiting
SELECT * FROM materi WHERE status < 2 ORDER BY due_date ASC NULLS LAST, created_at LIMIT 5;
-- projects_upcoming
SELECT * FROM projects WHERE progress < 100 ORDER BY deadline, created_at LIMIT 3;
-- expenses_recent
SELECT * FROM expenses ORDER BY spent_on DESC, created_at DESC LIMIT 3;
```

Rentang bulan memakai perbandingan `>=` dan `<` pada kolom `spent_on`, sehingga index `expenses_spent_on_idx` bisa dipakai. Query `month_total` di `GET /api/expenses` memakai ekspresi yang sama.

## 7. Frontend

### 7.1 Kerangka halaman

Setiap HTML hanya berisi kerangka. Sidebar dan isi halaman dirender oleh JavaScript.

```html
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>To do List · Beta Fish</title>
  <link rel="stylesheet" href="/assets/style.css">
  <script type="module" src="/assets/pages/todo.js"></script>
</head>
<body data-page="todo">
  <aside id="sidebar"></aside>
  <main id="main">
    <h1>To do List</h1><p class="sub">Semua tugas yang perlu dilakukan</p>
    <div id="notice" role="status" aria-live="polite"></div>
    <section id="content"><p class="loading">Memuat...</p></section>
  </main>
</body>
</html>
```

Judul halaman ditulis langsung di HTML agar langsung tampil sebelum JavaScript selesai dimuat.

### 7.2 `assets/app.js` (helper bersama)

| Export | Fungsi |
|---|---|
| `api(path, {method, body})` | `fetch` dengan `credentials: 'same-origin'`. Body dikirim sebagai JSON dengan header `Content-Type: application/json`. Respons 401 memicu redirect ke `/login?next=...`. Error lain dilempar sebagai `ApiError {status, code, message, fields}`. Error jaringan diberi pesan "Tidak dapat terhubung ke server. Periksa koneksi internet." |
| `requireAuth()` | `await api('/api/auth/me')`, lalu memanggil `renderSidebar()`. |
| `renderSidebar(page)` | Membangun logo, menu, label grup "Input Data", dan tombol "Keluar" dengan `el()`. Menu aktif mendapat class `on` dan `aria-current="page"`. |
| `el(tag, attrs, ...children)` | Pembuat elemen DOM. Anak berupa string dijadikan text node, sehingga tidak ada jalur ke `innerHTML`. Atribut `on*` tidak didukung. Event dipasang lewat `addEventListener`. |
| `loadInto(container, loader, render)` | Menampilkan "Memuat...", menjalankan `loader()`, lalu memanggil `render(data)`. Jika gagal, menampilkan pesan error dan tombol "Coba lagi" yang menjalankan ulang langkah yang sama. |
| `notify(message, type)` | Menampilkan pesan di `#notice`, hilang sendiri setelah 5 detik untuk pesan sukses. |
| `emptyState(text)` | `<div class="empty">`. |
| `formatRupiah(n)` | `Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR', maximumFractionDigits:0})`. |
| `formatDate('YYYY-MM-DD')` | Mem-parse tanggal sebagai UTC lalu format `id-ID` dengan `timeZone:'UTC'`, agar tanggal tidak bergeser. |
| `todayWIB()` | `Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Jakarta'})` menghasilkan `YYYY-MM-DD`. |
| `daysUntil(date, today)` | Selisih hari dari dua tanggal UTC (bilangan bulat). |
| `deadlineInfo(date, today)` | Fungsi murni yang mengembalikan `{label, tone}` dengan `tone` berisi `danger`, `warn`, atau `info`, sesuai aturan Requirement 12.6. |
| `deadlinePill(date, today)` | Membungkus `deadlineInfo` menjadi elemen pill. |
| `progressBar(pct)` | `.bar > div`, lebar diatur lewat `style.width`. CSP tetap aman karena pengaturan lewat CSSOM tidak diblokir `style-src 'self'`. |
| `safeUrl(text)` | Mengembalikan objek `URL` jika protokolnya `http:` atau `https:`, dan null jika tidak. |
| `confirmDelete(label)` | `window.confirm('Hapus "<label>"?')`. |
| `bindForm(form, submit)` | Mengatur tombol nonaktif dan label "Menyimpan...", menampilkan error di atas form, dan menandai field salah dengan `aria-invalid` serta pesan di bawah field. |
| `row`, `todoRow`, `materiRow`, `projectRow`, `expenseRow` | Komponen baris yang dipakai bersama oleh Dashboard dan halaman list. |

### 7.3 Logika per halaman (`assets/pages/*.js`)

- `login.js`: panggil `/api/auth/me` dulu dan redirect ke `/` jika sudah login. Form password memanggil `POST /api/auth/login`. Pesan 401: "Password salah". Pesan 429: "Terlalu banyak percobaan. Coba lagi dalam N menit". Setelah berhasil, buka `next` jika lolos `isSafeNext`, atau `/` jika tidak.
- `dashboard.js`: `requireAuth`, lalu `loadInto` dengan `/api/dashboard` dan render 4 kartu statistik dan 4 card. Toggle agenda mengirim PATCH lalu memuat ulang dashboard, agar statistik dan heartbeat ikut berubah.
- `todo.js`, `project.js`, `materi.js`, `pengeluaran.js`: muat daftar, render baris, lalu tangani aksi. Setelah aksi berhasil, halaman memuat ulang data dari server. Pembaruan optimistis tidak dipakai agar UI selalu sama dengan isi database.
- `input-*.js`: `bindForm`, lalu POST. Jika berhasil, `location.assign('/todo')` (atau halaman list terkait).

### 7.4 CSS (`assets/style.css`)

CSS diambil dari prototipe dengan token warna yang sama (`--ac:#2a5fb5`, `--wa:#ff842b`, `--bg:#ffeceb`, `--card:#fff`). Tambahannya:

- `.loading`, `.error-box` (border merah dan tombol "Coba lagi"), dan `#notice`.
- `.field-error` dan `[aria-invalid=true]` untuk error form.
- `.btn-logout` di bagian bawah sidebar.
- `:focus-visible` dengan outline biru untuk navigasi keyboard.
- `.beats i.d` biru (`--ac`), sama dengan prototipe. Permintaan menyebut "hijau/biru", dan biru dipilih karena sesuai warna utama.
- Media query `max-width: 800px` dari prototipe dipertahankan.

## 8. Konfigurasi deploy

### 8.1 `vercel.json`

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": null,
  "outputDirectory": "public",
  "cleanUrls": true,
  "regions": ["sin1"],
  "functions": { "api/**/*.ts": { "maxDuration": 10 } },
  "headers": [
    { "source": "/(.*)", "headers": [
      { "key": "Content-Security-Policy", "value": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" },
      { "key": "X-Content-Type-Options", "value": "nosniff" },
      { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
      { "key": "X-Frame-Options", "value": "DENY" },
      { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=(), payment=()" },
      { "key": "Strict-Transport-Security", "value": "max-age=63072000; includeSubDomains" }
    ]}
  ]
}
```

### 8.2 `package.json`

```json
{
  "name": "beta-fish",
  "private": true,
  "type": "module",
  "engines": { "node": "24.x" },
  "scripts": {
    "dev": "vercel dev",
    "db:migrate": "tsx --env-file-if-exists=.env.local scripts/migrate.ts",
    "db:seed": "tsx --env-file-if-exists=.env.local scripts/seed.ts",
    "hash-password": "tsx scripts/hash-password.ts",
    "typecheck": "tsc --noEmit",
    "test": "tsx --test tests/*.test.ts"
  },
  "dependencies": { "pg", "@vercel/functions", "zod", "jose", "bcryptjs" },
  "devDependencies": { "typescript", "tsx", "@types/pg", "@types/node" }
}
```

Versi dikunci dengan `^` ke versi terbaru saat implementasi. Versi yang dicek di sesi ini: pg 8.23.1, @vercel/functions 3.12.1, zod 4.6.7, jose 6.2.19, bcryptjs 3.0.3, tsx 4.23.15. Proyek ini sengaja tidak punya script `build`, sehingga Vercel langsung menyajikan `public/` dan mengompilasi `/api`.

### 8.3 `tsconfig.json`

`target: ES2023`, `module` dan `moduleResolution: NodeNext`, `strict: true`, `noEmit: true`, `skipLibCheck: true`, `include: ["api", "lib", "scripts", "tests"]`.

### 8.4 Environment variables

| Nama | Sumber | Keterangan |
|---|---|---|
| `DATABASE_URL` | Otomatis dari integrasi Neon | Connection string dengan pooling, dipakai function. |
| `DATABASE_URL_UNPOOLED` | Otomatis dari integrasi Neon | Opsional, dipakai migrasi. |
| `JWT_SECRET` | Diisi manual | Minimal 32 karakter acak. README memberi perintah untuk membuatnya. |
| `ADMIN_PASSWORD_HASH` | Diisi manual | Hasil `npm run hash-password`. Di file `.env`, nilainya dibungkus tanda kutip tunggal karena mengandung `$`. Di dashboard Vercel, tempel apa adanya. |

## 9. Pengujian

Test ditulis dengan `node:test` dan dijalankan lewat `tsx --test`. Tidak ada framework test tambahan.

| Lapisan | Isi | Butuh database |
|---|---|---|
| Unit | Schema zod (input valid, invalid, field asing), `fieldErrors`, `idFrom`, cookie, JWT (sign/verify, kedaluwarsa, tanda tangan salah), `readJson` (415, 413, 400), `route` (405 dengan `Allow`, 401) | Tidak |
| Unit frontend | `formatRupiah`, `formatDate`, `daysUntil`, `deadlineInfo` (batas -1, 0, 3, 4 hari), `isSafeNext`, `safeUrl`. Diuji dengan Node karena fungsi murni di `app.js` tidak menyentuh DOM saat di-import. | Tidak |
| Integrasi (jika P1 disetujui) | Memanggil `default.fetch(new Request(...))` setiap handler terhadap PGlite: 401 di 11 endpoint tanpa cookie, CRUD 4 resource, 404 dan 400, ringkasan dashboard, `month_total` di batas bulan, 429 pada percobaan ke-6 | PGlite |
| Manual | Checklist di README, dijalankan pemilik di URL produksi | Neon |

Server lokal (jika P1 disetujui): `scripts/local-server.ts` memakai `node:http`. Server ini menyajikan `public/` dengan aturan cleanUrls dan header dari `vercel.json`, mengubah request Node menjadi `Request` Web, lalu meneruskannya ke tabel 12 handler yang di-import langsung. Jika `DATABASE_URL` kosong, server menyalakan PGlite dengan socket di localhost, menjalankan schema dan seed, lalu memakai `PG_POOL_MAX=1`. Script ini hanya alat bantu lokal dan tidak dipakai di Vercel. `npm run dev` tetap `vercel dev`.

## 10. README (garis besar)

1. Apa ini, dan isi folder proyek.
2. Prasyarat: Git, Node.js 24, akun GitHub, akun Vercel. Catatan Windows: pakai `npm.cmd` jika PowerShell memblokir `npm.ps1`, atau ubah execution policy untuk CurrentUser.
3. Langkah deploy berurutan: buat repo GitHub dan push → Import di Vercel (Framework Preset: Other) → Storage, lalu Neon (region Singapura), lalu Connect ke project → buat `JWT_SECRET` dan `ADMIN_PASSWORD_HASH` lalu isi di Settings > Environment Variables → `vercel env pull .env.local` lalu `npm run db:migrate` (dan opsional `npm run db:seed`) → Redeploy → test.
4. Menjalankan lokal dengan `vercel dev` (butuh `npm i -g vercel`, `vercel link`, `vercel env pull`).
5. Rollback: Deployments, pilih deployment lama, lalu "Instant Rollback" (atau `vercel rollback`). Catatan: rollback tidak membatalkan perubahan database.
6. Mengganti password dan mencabut semua sesi.
7. Asumsi (A1–A12 dan jawaban P1–P3).
8. Checklist pengujian manual.
9. Troubleshooting: 500 `CONFIG_ERROR`, tabel belum ada (migrasi belum jalan), env tidak terbaca (perlu redeploy setelah mengubah env).
