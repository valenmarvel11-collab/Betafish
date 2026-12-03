# Requirements: Beta Fish Full-Stack

## Pendahuluan

Beta Fish adalah dashboard pribadi untuk satu pengguna (pemilik) yang memantau agenda harian, project, pengeluaran, dan materi kuliah. Prototipe saat ini (`public/Beta Fish.html`) adalah satu file HTML yang menyimpan data di localStorage browser. Versi ini memindahkan data ke PostgreSQL (Neon) lewat API Vercel Functions yang dilindungi login, dan memecah UI menjadi 9 halaman HTML statis.

## Ruang lingkup

Termasuk:

- 9 halaman HTML statis dengan CSS dan JavaScript vanilla (ES modules), tanpa framework dan tanpa build step.
- 12 Vercel Functions (Node.js, TypeScript) di `/api`, dengan modul bersama di `/lib`.
- Skema database, script migrasi, seed opsional, dan script pembuat hash password.
- `vercel.json`, `.env.example`, `.gitignore`, dan README untuk pemula.

Di luar ruang lingkup:

- Menyambungkan, menautkan, atau deploy ke akun Vercel, dan membuat database Neon. Pemilik menjalankan langkah ini sendiri mengikuti README. Karena itu kriteria selesai nomor 4 (deploy berhasil dan URL produksi bisa dipakai) diverifikasi oleh pemilik. Kiro hanya memastikan konfigurasinya sesuai dokumentasi Vercel terbaru.
- Multi-user, registrasi, dan reset password lewat email.
- Tema gelap.
- Impor data lama dari localStorage prototipe (lihat Pertanyaan terbuka P3).

## Glosarium

- **WIB**: zona waktu Asia/Jakarta (UTC+7, tanpa daylight saving).
- **Hari ini**: tanggal kalender saat ini menurut WIB.
- **Bulan ini**: rentang dari tanggal 1 bulan berjalan (WIB) sampai sebelum tanggal 1 bulan berikutnya.
- **Agenda hari ini**: todo dengan `is_today = true`.
- **Project berjalan**: project dengan `progress < 100`.
- **Materi belum selesai**: materi dengan status 0 (Menunggu) atau 1 (Dikerjakan).
- **Sesi**: cookie HttpOnly bernama `bf_session` yang berisi JWT.

---

## Requirement 1: Login pemilik

**User story:** Sebagai pemilik, saya ingin login dengan password agar hanya saya yang bisa melihat dan mengubah data.

**Kriteria penerimaan:**

1. KETIKA `POST /api/auth/login` menerima password yang cocok dengan `ADMIN_PASSWORD_HASH` (bcrypt), sistem HARUS membalas 200 dan memasang cookie `bf_session` dengan atribut `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, dan `Max-Age=604800` (7 hari).
2. Isi cookie HARUS berupa JWT HS256 yang ditandatangani dengan `JWT_SECRET` dan kedaluwarsa 7 hari setelah dibuat.
3. KETIKA password salah, kosong, atau tidak ada, sistem HARUS membalas 401 tanpa memasang cookie.
4. KETIKA `POST /api/auth/logout` dipanggil dengan sesi valid, sistem HARUS menghapus cookie (`Max-Age=0`) dan membalas 200.
5. KETIKA `GET /api/auth/me` dipanggil dengan sesi valid, sistem HARUS membalas 200. JIKA sesi tidak ada, rusak, kedaluwarsa, atau tanda tangannya salah, sistem HARUS membalas 401.
6. JIKA `ADMIN_PASSWORD_HASH` atau `JWT_SECRET` tidak diset, atau `JWT_SECRET` kurang dari 32 karakter, sistem HARUS membalas 500 dengan pesan konfigurasi umum tanpa menampilkan nilai env.
7. Password, hash, dan secret TIDAK BOLEH ada di kode sumber, di respons API, atau di log.
8. Repositori HARUS menyediakan `npm run hash-password`. Script ini meminta password dua kali tanpa menampilkannya di layar (jika terminal mendukung), lalu mencetak hash bcrypt dengan cost 12.

## Requirement 2: Rate limit login

**User story:** Sebagai pemilik, saya ingin percobaan tebak password dibatasi agar akun saya tidak mudah dibobol.

**Kriteria penerimaan:**

1. Sistem HARUS mencatat setiap login gagal beserta alamat IP-nya di database.
2. KETIKA satu IP sudah gagal 5 kali dalam 15 menit terakhir, sistem HARUS membalas 429 dengan header `Retry-After` (detik) tanpa memeriksa password.
3. KETIKA login berhasil, sistem HARUS menghapus catatan gagal untuk IP tersebut.
4. Sistem HARUS menghapus catatan yang lebih tua dari 1 hari setiap kali login diproses.

## Requirement 3: Proteksi dan format API

**User story:** Sebagai pemilik, saya ingin API menolak akses tanpa login dan membalas dengan format yang konsisten.

**Kriteria penerimaan:**

1. Semua endpoint `/api` kecuali `POST /api/auth/login` HARUS membalas 401 jika tidak ada sesi valid.
2. Semua respons HARUS berupa JSON (`Content-Type: application/json; charset=utf-8`) dengan header `Cache-Control: no-store`.
3. Kode status yang dipakai: 200 (baca, ubah, hapus), 201 (buat), 400 (validasi gagal, JSON rusak, id bukan UUID), 401, 404 (data tidak ditemukan), 405 (method tidak didukung, disertai header `Allow`), 413 (body lebih dari 64 KB), 415 (POST/PATCH tanpa `Content-Type: application/json`), 429, dan 500.
4. Respons error HARUS berbentuk `{ "error": { "code": "...", "message": "...", "fields": { ... } } }`. `message` berbahasa Indonesia, dan `fields` hanya ada untuk error validasi.
5. Semua body request dan parameter id HARUS divalidasi dengan zod. Field yang tidak dikenal HARUS ditolak dengan 400.
6. Semua query SQL HARUS memakai parameter (`$1`, `$2`, ...). Nama kolom pada query dinamis HANYA boleh berasal dari daftar tetap di kode.
7. KETIKA terjadi error tak terduga, sistem HARUS mencatatnya di log server tanpa data sensitif dan membalas 500 dengan pesan umum.

## Requirement 4: Database

**User story:** Sebagai pemilik, saya ingin data tersimpan permanen agar tetap ada setelah refresh dan sama di semua perangkat.

**Kriteria penerimaan:**

1. `db/schema.sql` HARUS idempotent (aman dijalankan berulang) dan membuat tabel berikut:
   - `todos`: `id` uuid PK, `title` text, `note` text, `priority` ('Tinggi' | 'Sedang' | 'Rendah', default 'Sedang'), `is_today` boolean, `done` boolean, `created_at` timestamptz.
   - `projects`: `id` uuid PK, `name` text, `description` text, `start_date` date null, `deadline` date, `progress` integer 0–100, `created_at`.
   - `expenses`: `id` uuid PK, `item` text, `amount` bigint >= 0, `category` ('Makan' | 'Transport' | 'Kebutuhan' | 'Kuliah' | 'Lainnya'), `spent_on` date default hari ini (WIB), `created_at`.
   - `materi`: `id` uuid PK, `course` text, `topic` text, `status` smallint (0 Menunggu, 1 Dikerjakan, 2 Selesai), `due_date` date null, `note` text, `created_at`.
   - `login_attempts`: tabel tambahan untuk Requirement 2.
2. Batasan nilai (enum, rentang progress, amount >= 0, `start_date <= deadline`) HARUS juga ditegakkan dengan CHECK di database.
3. Index HARUS ada pada `todos(is_today)`, `projects(deadline)`, `materi(status)`, `expenses(spent_on)`, dan `login_attempts(ip, attempted_at)`.
4. `npm run db:migrate` HARUS menjalankan `schema.sql` dalam satu transaksi. Script memakai `DATABASE_URL_UNPOOLED` jika ada, dan `DATABASE_URL` jika tidak.
5. `npm run db:seed` HARUS mengisi contoh data (mengikuti isi prototipe) hanya ke tabel yang masih kosong, sehingga aman dijalankan berulang.

## Requirement 5: API To do

**User story:** Sebagai pemilik, saya ingin membuat, melihat, mengubah, dan menghapus tugas.

**Kriteria penerimaan:**

1. `GET /api/todos` HARUS membalas 200 `{ "items": [...] }` berisi semua todo, diurutkan dari `created_at` paling lama.
2. `POST /api/todos` HARUS menerima `title` (wajib, 1–200 karakter setelah trim), `note` (opsional, maks 2000), `priority` (opsional, default 'Sedang'), `is_today` (opsional, default false), dan `done` (opsional, default false), lalu membalas 201 `{ "item": {...} }`.
3. `PATCH /api/todos/[id]` HARUS menerima minimal satu dari `title`, `note`, `priority`, `is_today`, `done` dan membalas 200 `{ "item": {...} }`. Body tanpa field HARUS ditolak 400.
4. `DELETE /api/todos/[id]` HARUS membalas 200 `{ "ok": true, "id": "..." }`.
5. JIKA `[id]` bukan UUID, sistem HARUS membalas 400. JIKA id tidak ditemukan, sistem HARUS membalas 404.

## Requirement 6: API Project

**Kriteria penerimaan:**

1. `GET /api/projects` HARUS membalas semua project, urut `deadline` naik lalu `created_at` naik.
2. `POST /api/projects` HARUS menerima `name` (wajib, 1–200), `description` (opsional, maks 2000), `start_date` (opsional, YYYY-MM-DD), `deadline` (wajib, YYYY-MM-DD), dan `progress` (opsional, bilangan bulat 0–100, default 0). JIKA `start_date` lebih besar dari `deadline`, sistem HARUS membalas 400.
3. `PATCH /api/projects/[id]` HARUS menerima `{ "progress": 0..100 }` dan membalas 200.
4. `DELETE /api/projects/[id]` serta aturan 400/404 berlaku sama seperti Requirement 5.

## Requirement 7: API Pengeluaran

**Kriteria penerimaan:**

1. `GET /api/expenses` HARUS membalas `{ "items": [...], "month_total": number }`. `items` diurutkan dari `spent_on` terbaru lalu `created_at` terbaru. `month_total` adalah jumlah `amount` di bulan ini (WIB).
2. `POST /api/expenses` HARUS menerima `item` (wajib, 1–200), `amount` (wajib, bilangan bulat 0–1.000.000.000.000), `category` (wajib, salah satu enum), dan `spent_on` (opsional, default hari ini WIB).
3. `PATCH /api/expenses/[id]` HARUS menerima minimal satu dari `item`, `amount`, `category`, `spent_on`.
4. `DELETE /api/expenses/[id]` serta aturan 400/404 berlaku sama seperti Requirement 5.

## Requirement 8: API Materi

**Kriteria penerimaan:**

1. `GET /api/materi` HARUS membalas semua materi, urut `created_at` naik (urutan tidak berubah saat status diganti).
2. `POST /api/materi` HARUS menerima `course` (wajib, 1–120), `topic` (wajib, 1–200), `status` (opsional, 0/1/2, default 0), `due_date` (opsional), dan `note` (opsional, maks 2000).
3. `PATCH /api/materi/[id]` HARUS menerima `{ "status": 0 | 1 | 2 }` dan membalas 200.
4. `DELETE /api/materi/[id]` serta aturan 400/404 berlaku sama seperti Requirement 5.

## Requirement 9: API Dashboard

**User story:** Sebagai pemilik, saya ingin satu request yang memuat semua ringkasan untuk halaman Dashboard.

**Kriteria penerimaan:**

`GET /api/dashboard` HARUS membalas 200 dengan:

1. `today`: tanggal hari ini (WIB) dalam format YYYY-MM-DD.
2. `stats`: `today_done` dan `today_total` (agenda hari ini), `projects_running`, `materi_unfinished`, dan `month_expense_total`.
3. `agenda`: semua agenda hari ini, urut `created_at` naik.
4. `materi_waiting`: maksimal 5 materi belum selesai, urut `due_date` terdekat (yang tanpa tenggat di akhir) lalu `created_at` naik.
5. `projects_upcoming`: maksimal 3 project berjalan, urut `deadline` naik. Project yang sudah lewat deadline tetap ikut dan muncul paling atas.
6. `expenses_recent`: 3 pengeluaran terbaru dengan urutan seperti Requirement 7.1.

## Requirement 10: Zona waktu dan format

**Kriteria penerimaan:**

1. Server HARUS menghitung "hari ini" dan "bulan ini" di SQL dengan `AT TIME ZONE 'Asia/Jakarta'`, sehingga hasilnya tidak bergantung pada zona waktu server.
2. Frontend HARUS menghitung "hari ini" dengan `Intl` dan `timeZone: 'Asia/Jakarta'`, bukan dari jam lokal perangkat.
3. Nilai Rupiah HARUS diformat dengan locale `id-ID` tanpa desimal, contoh "Rp 25.000".
4. Tanggal HARUS ditampilkan dengan format `id-ID`, contoh "5 Mei 2026".
5. API HARUS mengirim kolom bertipe date sebagai string YYYY-MM-DD tanpa konversi zona waktu.

## Requirement 11: Halaman, navigasi, dan auth guard

**Kriteria penerimaan:**

1. Ada 9 halaman HTML terpisah di `/public`: `login`, `index` (Dashboard), `todo`, `project`, `pengeluaran`, `materi`, `input-todo`, `input-project`, `input-materi`. Semua memakai `assets/style.css` dan `assets/app.js`.
2. Semua halaman kecuali login HARUS menampilkan sidebar yang sama: titik logo oranye dan tulisan "Beta Fish"; menu Dashboard, To do List, Project Schedule, Pengeluaran, List Materi; label grup "Input Data"; menu Input To do List, Input Project, Input Materi; dan tombol "Keluar". Menu tidak memakai emoji, dan menu halaman aktif ditandai.
3. Link antar halaman HARUS berupa link biasa dengan URL bersih (`/`, `/todo`, `/project`, `/pengeluaran`, `/materi`, `/input-todo`, `/input-project`, `/input-materi`, `/login`).
4. KETIKA halaman selain login dibuka dan `GET /api/auth/me` tidak membalas 200, halaman HARUS redirect ke `/login?next=<path saat ini>`. Data tidak dimuat sebelum sesi terkonfirmasi.
5. KETIKA login berhasil, halaman login HARUS redirect ke `next` jika nilainya path relatif yang aman (diawali `/` tetapi tidak `//`), dan ke `/` jika tidak.
6. KETIKA halaman login dibuka saat sesi masih valid, halaman HARUS redirect ke `/`.
7. KETIKA request API apa pun membalas 401 saat halaman dipakai, frontend HARUS redirect ke halaman login.
8. Tombol "Keluar" HARUS memanggil logout lalu membuka `/login`.
9. Pada lebar layar <= 800px, sidebar HARUS menjadi menu horizontal yang bisa digeser di atas konten, dan label grup disembunyikan.

## Requirement 12: Halaman Dashboard

**Kriteria penerimaan:**

1. Baris kartu statistik berisi: "Agenda hari ini selesai" (format x/y), "Project berjalan", "Materi belum selesai", dan "Pengeluaran bulan ini" (Rupiah).
2. Card pertama "Agenda Hari ini" HARUS menampilkan pill status ("Semua selesai" atau "N tersisa"), bar ala heartbeat Uptime Kuma dengan satu kotak per tugas (biru jika selesai), dan daftar tugas dengan checkbox.
3. KETIKA checkbox diklik, sistem HARUS mengirim PATCH `done`, menonaktifkan checkbox selama request, lalu memuat ulang data dashboard. JIKA gagal, checkbox kembali ke nilai sebelumnya dan pesan error tampil.
4. Card kedua "Waiting List Materi Matkul" HARUS menampilkan maksimal 5 materi dan link "Lihat semua" ke `/materi`.
5. Di bawahnya ada dua card berdampingan (bertumpuk di layar kecil): "Project Schedule" (3 project, progress bar, pill hitungan hari, link ke `/project`) dan "Pengeluaran terbaru" (3 item, link ke `/pengeluaran`).
6. Pill hitungan hari: "Lewat N hari" merah jika deadline sudah lewat; "Hari ini" oranye jika deadline hari ini; "N hari lagi" oranye jika 1–3 hari lagi; "N hari lagi" biru jika lebih dari 3 hari.

## Requirement 13: Halaman To do List

**Kriteria penerimaan:**

1. Card "Semua tugas" HARUS memiliki tombol oranye "+ Tambah tugas" yang membuka `/input-todo`.
2. Setiap baris menampilkan checkbox, judul (dicoret jika selesai), pill prioritas, catatan, dan keterangan "Bukan agenda hari ini" jika `is_today` false.
3. Checkbox mengubah status selesai lewat PATCH. Tombol hapus meminta konfirmasi, lalu mengirim DELETE dan menghapus baris dari daftar.

## Requirement 14: Halaman Project Schedule

**Kriteria penerimaan:**

1. Daftar semua project urut deadline. Setiap baris menampilkan nama, tanggal mulai (jika ada), deadline, persen dan progress bar, catatan, serta pill hitungan hari (aturan Requirement 12.6).
2. Ada tombol "+ Tambah project" ke `/input-project` dan tombol hapus dengan konfirmasi.
3. (Asumsi A3) Setiap baris memiliki input angka progres 0–100 dan tombol "Simpan" yang mengirim PATCH `progress`, agar progres bisa diperbarui setelah project dibuat.

## Requirement 15: Halaman Pengeluaran

**Kriteria penerimaan:**

1. Subjudul halaman HARUS menampilkan total pengeluaran bulan ini.
2. Form inline berisi Keterangan, Jumlah (Rp), Kategori, dan tombol "Tambah". KETIKA berhasil disimpan, form dikosongkan dan daftar serta total dimuat ulang.
3. Daftar menampilkan semua pengeluaran, yang terbaru di atas: keterangan, kategori, tanggal, dan jumlah. Setiap baris punya tombol hapus dengan konfirmasi.

## Requirement 16: Halaman List Materi

**Kriteria penerimaan:**

1. Setiap baris menampilkan mata kuliah, topik, tenggat (jika ada), catatan, dan pill status.
2. Tombol "Ubah status" mengubah status secara berputar Menunggu → Dikerjakan → Selesai → Menunggu lewat PATCH.
3. Ada tombol hapus dengan konfirmasi dan tombol "+ Tambah materi" ke `/input-materi`.
4. JIKA catatan berupa URL `http://` atau `https://` yang valid, catatan ditampilkan sebagai link yang terbuka di tab baru (`rel="noopener noreferrer"`). Selain itu catatan ditampilkan sebagai teks biasa.

## Requirement 17: Halaman input

**Kriteria penerimaan:**

1. `input-todo`: nama tugas (wajib), catatan, prioritas (default Sedang), dan checkbox "Masukkan ke Agenda Hari ini" (default tercentang, seperti prototipe).
2. `input-project`: nama project (wajib), catatan, tanggal mulai, deadline (wajib), dan progres 0–100 (default 0).
3. `input-materi`: mata kuliah (wajib), topik (wajib), status (default Menunggu), tenggat, serta catatan atau link.
4. KETIKA form dikirim, tombol simpan HARUS nonaktif dan berlabel "Menyimpan..." selama request. KETIKA berhasil, halaman redirect ke daftar terkait (`/todo`, `/project`, `/materi`). KETIKA gagal, pesan error tampil di atas form, isi form tetap ada, dan field yang salah ditandai.
5. Atribut validasi HTML (`required`, `min`, `max`, `maxlength`) dipakai sebagai bantuan. Validasi utama tetap di server.

## Requirement 18: Loading, error, dan empty state

**Kriteria penerimaan:**

1. Setiap area data HARUS menampilkan "Memuat..." selama request berlangsung.
2. JIKA request gagal (jaringan putus atau 5xx), area tersebut HARUS menampilkan pesan error yang jelas dan tombol "Coba lagi".
3. Setiap daftar kosong HARUS menampilkan teks empty state, misalnya "Belum ada tugas".
4. JIKA aksi (toggle, hapus, ubah status, ubah progres, simpan) gagal, pesan HARUS tampil di area notifikasi halaman tanpa menghapus data yang sudah tampil.

## Requirement 19: Keamanan frontend dan header

**Kriteria penerimaan:**

1. Data dari API HARUS dirender lewat `textContent` atau properti DOM. `innerHTML` TIDAK BOLEH dipakai untuk data.
2. Tidak boleh ada script inline. Semua JavaScript dimuat dari file agar CSP `script-src 'self'` bisa diterapkan.
3. `vercel.json` HARUS memasang header `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy`, dan `Strict-Transport-Security`.
4. Request tulis dari frontend HARUS memakai `Content-Type: application/json`. Bersama `SameSite=Lax`, aturan 415 di server mencegah form lintas situs mengubah data (CSRF).

## Requirement 20: Desain visual

**Kriteria penerimaan:**

1. Gaya mengikuti Uptime Kuma: sidebar tetap di kiri dan konten berupa card. Hanya tema terang.
2. Warna utama `#2a5fb5` dipakai untuk menu, tombol, link, dan progress bar.
3. Warna sekunder `#ff842b` dipakai untuk garis tepi sidebar, titik logo, menu aktif (garis kiri oranye), label grup, garis atas card, garis kiri kotak statistik, garis kecil di bawah judul halaman, tombol tambah, dan pill peringatan.
4. Latar `#ffeceb` dan card putih.
5. Nama dan judul situs "Beta Fish". Judul tab setiap halaman berformat "<Nama halaman> · Beta Fish".

## Requirement 21: Konfigurasi deploy dan dokumentasi

**Kriteria penerimaan:**

1. `vercel.json` HARUS berisi `cleanUrls: true`, `outputDirectory: "public"`, `framework: null`, header keamanan, region function `sin1`, dan `maxDuration` 10 detik untuk `/api`.
2. `package.json` HARUS berisi `"type": "module"`, `engines.node: "24.x"`, dan script `dev` (`vercel dev`), `db:migrate`, `db:seed`, `hash-password`, `typecheck`, serta `test`.
3. Jumlah file function di `/api` HARUS tepat 12, karena paket Hobby membatasi 12 function per deployment untuk proyek tanpa framework.
4. `.env.example` HARUS mendokumentasikan `DATABASE_URL`, `JWT_SECRET`, dan `ADMIN_PASSWORD_HASH`. `.gitignore` HARUS mengabaikan `.env*` (kecuali `.env.example`), `node_modules`, dan `.vercel`.
5. README HARUS berisi langkah berurutan untuk pemula: instal Git dan Node.js, push ke GitHub, import ke Vercel, tambah Neon lewat Marketplace, isi env vars, jalankan migrasi, deploy, lalu test. README juga berisi cara menjalankan lokal dengan `vercel dev`, cara rollback, daftar asumsi, dan checklist pengujian manual.

---

## Asumsi

Asumsi ini dipakai sebagai default dan akan dicatat di README. Tandai yang tidak sesuai saat review.

- **A1.** Nama field JSON di API memakai snake_case, sama dengan nama kolom database (`is_today`, `spent_on`), agar tidak perlu lapisan konversi.
- **A2.** Rate limit login disimpan di tabel `login_attempts`. Penghitung di memori tidak andal di serverless karena setiap instance punya memori sendiri dan memorinya hilang saat instance dimatikan.
- **A3.** Halaman Project Schedule mendapat input progres per baris. Tanpa input ini, endpoint `PATCH /api/projects/[id]` tidak bisa dipakai dari UI.
- **A4.** "5 materi menunggu teratas" di Dashboard berarti materi belum selesai (status 0 dan 1), sama dengan prototipe. Kartu statistiknya diberi label "Materi belum selesai".
- **A5.** "3 project dengan deadline terdekat" hanya mengambil project berjalan (progress < 100). Project yang sudah 100% tidak perlu dipantau.
- **A6.** Sidebar mendapat tombol "Keluar" di bagian bawah. Tombol ini tidak ada di daftar menu, tetapi dibutuhkan untuk logout.
- **A7.** Logika tiap halaman ditaruh di `public/assets/pages/<halaman>.js`, sedangkan `app.js` hanya berisi helper bersama. Ini menambah satu folder di luar struktur yang diminta, tetapi menjaga `app.js` tetap kecil dan memungkinkan CSP tanpa script inline.
- **A8.** `/lib` mendapat satu file tambahan, `http.ts`, untuk helper respons JSON, parsing body, dan pembungkus handler. File di `/lib` tidak dihitung sebagai function.
- **A9.** Function dijalankan di region `sin1` (Singapura), dan README menyarankan region Neon `AWS Asia Pacific (Singapore)` agar latensi dari Indonesia rendah.
- **A10.** Node.js 24.x dipakai di Vercel, sama dengan versi lokal (v24.22.1).
- **A11.** Logout bersifat stateless: cookie dihapus, tetapi JWT yang sudah bocor tetap valid sampai kedaluwarsa. Untuk mencabut semua sesi, ganti `JWT_SECRET` lalu redeploy. README menjelaskan langkah ini.
- **A12.** Nilai default `is_today` di API adalah false. Form `input-todo` mencentangnya secara default, seperti prototipe.

## Pertanyaan terbuka

- **P1. Pengujian lokal tanpa Vercel.** Usulan: tambahkan devDependency PGlite (Postgres yang berjalan di dalam Node) dan `scripts/local-server.ts` agar API dan 9 halaman bisa diuji di `http://localhost` tanpa akun Vercel atau Neon. Jika tidak disetujui, verifikasi oleh Kiro terbatas pada typecheck dan unit test, dan pengujian end-to-end dilakukan pemilik setelah deploy.
- **P2. Agenda Hari ini.** Default: `is_today` adalah tanda manual yang tetap aktif sampai dimatikan. Alternatif: tanda otomatis hilang saat ganti hari (WIB).
- **P3. Data lama di prototipe.** Default: tidak ada impor, hanya seed contoh. Alternatif: tombol impor sekali jalan dari localStorage (key `dash-pribadi-v1`).
