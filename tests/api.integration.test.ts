// Test integrasi: 12 handler API dijalankan terhadap Postgres sungguhan (PGlite di dalam proses).
// Tidak butuh Vercel, Neon, atau koneksi internet.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { todayWIB } from '../public/assets/app.js';

type Fn = { fetch(request: Request): Promise<Response> };

const PASSWORD = 'password-test-123';
const PG_PORT = 55000 + Math.floor(Math.random() * 5000);

let pglite: PGlite;
let socket: PGLiteSocketServer;
let closePool: () => Promise<void>;
let query: <T>(text: string, params?: unknown[]) => Promise<T[]>;
let createToken: (now?: number) => Promise<string>;
const h: Record<string, Fn> = {};
let cookie = '';

before(async () => {
  pglite = await PGlite.create();
  await pglite.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  socket = new PGLiteSocketServer({ db: pglite, port: PG_PORT, host: '127.0.0.1' });
  await socket.start();

  process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres?sslmode=disable`;
  process.env.PG_POOL_MAX = '1';
  process.env.JWT_SECRET = 'integration-secret-yang-panjangnya-lebih-dari-32';
  process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash(PASSWORD, 4);

  const db = await import('../lib/db.js');
  closePool = db.closePool;
  query = db.query;
  createToken = (await import('../lib/auth.js')).createToken;

  const load = async (p: string) => (await import(p)).default as Fn;
  h.login = await load('../api/auth/login.js');
  h.logout = await load('../api/auth/logout.js');
  h.me = await load('../api/auth/me.js');
  h.dashboard = await load('../api/dashboard.js');
  h.todos = await load('../api/todos/index.js');
  h.todo = await load('../api/todos/[id].js');
  h.projects = await load('../api/projects/index.js');
  h.project = await load('../api/projects/[id].js');
  h.expenses = await load('../api/expenses/index.js');
  h.expense = await load('../api/expenses/[id].js');
  h.materis = await load('../api/materi/index.js');
  h.materi = await load('../api/materi/[id].js');
});

after(async () => {
  await closePool?.();
  await socket?.stop();
  await pglite?.close();
});

interface CallOptions {
  body?: unknown;
  cookie?: string | null;
  ip?: string;
  headers?: Record<string, string>;
}

async function call(fn: Fn, method: string, path: string, opts: CallOptions = {}) {
  const headers = new Headers(opts.headers);
  const c = opts.cookie === undefined ? cookie : opts.cookie;
  if (c) headers.set('cookie', c);
  if (opts.ip) headers.set('x-real-ip', opts.ip);
  let body: string | undefined;
  if (opts.body !== undefined) {
    body = JSON.stringify(opts.body);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  }
  const res = await fn.fetch(new Request(`http://localhost${path}`, { method, headers, body }));
  const text = await res.text();
  return { status: res.status, headers: res.headers, data: text ? JSON.parse(text) : null };
}

const FAKE_ID = '00000000-0000-4000-8000-000000000000';

describe('tanpa login', () => {
  test('semua endpoint selain login membalas 401', async () => {
    const cases: Array<[string, string, string]> = [
      ['logout', 'POST', '/api/auth/logout'],
      ['me', 'GET', '/api/auth/me'],
      ['dashboard', 'GET', '/api/dashboard'],
      ['todos', 'GET', '/api/todos'],
      ['todos', 'POST', '/api/todos'],
      ['todo', 'PATCH', `/api/todos/${FAKE_ID}`],
      ['todo', 'DELETE', `/api/todos/${FAKE_ID}`],
      ['projects', 'GET', '/api/projects'],
      ['projects', 'POST', '/api/projects'],
      ['project', 'PATCH', `/api/projects/${FAKE_ID}`],
      ['project', 'DELETE', `/api/projects/${FAKE_ID}`],
      ['expenses', 'GET', '/api/expenses'],
      ['expenses', 'POST', '/api/expenses'],
      ['expense', 'PATCH', `/api/expenses/${FAKE_ID}`],
      ['expense', 'DELETE', `/api/expenses/${FAKE_ID}`],
      ['materis', 'GET', '/api/materi'],
      ['materis', 'POST', '/api/materi'],
      ['materi', 'PATCH', `/api/materi/${FAKE_ID}`],
      ['materi', 'DELETE', `/api/materi/${FAKE_ID}`],
    ];
    for (const [name, method, path] of cases) {
      const body = method === 'POST' || method === 'PATCH' ? {} : undefined;
      const res = await call(h[name]!, method, path, { cookie: null, body });
      assert.equal(res.status, 401, `${method} ${path}`);
      assert.equal(res.data.error.code, 'UNAUTHORIZED');
    }
  });

  test('token kedaluwarsa ditolak', async () => {
    const old = await createToken(Date.now() - 8 * 24 * 3600 * 1000);
    const res = await call(h.me!, 'GET', '/api/auth/me', { cookie: `bf_session=${old}` });
    assert.equal(res.status, 401);
  });
});

describe('login dan rate limit', () => {
  test('password salah → 401 tanpa cookie', async () => {
    const res = await call(h.login!, 'POST', '/api/auth/login', { cookie: null, ip: '198.51.100.1', body: { password: 'salah' } });
    assert.equal(res.status, 401);
    assert.equal(res.data.error.code, 'INVALID_CREDENTIALS');
    assert.equal(res.headers.get('set-cookie'), null);
  });

  test('password benar → 200 dan cookie sesi', async () => {
    const res = await call(h.login!, 'POST', '/api/auth/login', { cookie: null, ip: '198.51.100.1', body: { password: PASSWORD } });
    assert.equal(res.status, 200);
    const setCookie = res.headers.get('set-cookie')!;
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=604800']) assert.ok(setCookie.includes(part), part);
    cookie = setCookie.split(';')[0]!;
    const rows = await query<{ n: number }>('SELECT count(*)::int AS n FROM login_attempts WHERE ip = $1', ['198.51.100.1']);
    assert.equal(rows[0]!.n, 0, 'login berhasil menghapus catatan gagal');
    assert.equal((await call(h.me!, 'GET', '/api/auth/me')).status, 200);
  });

  test('gagal 5 kali → percobaan ke-6 dibalas 429 walau password benar', async () => {
    const ip = '203.0.113.9';
    for (let i = 0; i < 5; i++) {
      const r = await call(h.login!, 'POST', '/api/auth/login', { cookie: null, ip, body: { password: `x${i}` } });
      assert.equal(r.status, 401);
    }
    const blocked = await call(h.login!, 'POST', '/api/auth/login', { cookie: null, ip, body: { password: PASSWORD } });
    assert.equal(blocked.status, 429);
    const retry = Number(blocked.headers.get('retry-after'));
    assert.ok(retry > 0 && retry <= 900, `Retry-After=${retry}`);
    // IP lain tidak ikut terblokir.
    const other = await call(h.login!, 'POST', '/api/auth/login', { cookie: null, ip: '203.0.113.10', body: { password: PASSWORD } });
    assert.equal(other.status, 200);
  });

  test('login non-JSON → 415', async () => {
    const res = await call(h.login!, 'POST', '/api/auth/login', {
      cookie: null,
      body: 'x',
      headers: { 'content-type': 'text/plain' },
    });
    assert.equal(res.status, 415);
  });
});

describe('to do', () => {
  test('CRUD lengkap', async () => {
    const created = await call(h.todos!, 'POST', '/api/todos', {
      body: { title: '  Kerjakan PR  ', note: 'Bab 3', priority: 'Tinggi', is_today: true },
    });
    assert.equal(created.status, 201);
    const todo = created.data.item;
    assert.equal(todo.title, 'Kerjakan PR');
    assert.equal(todo.done, false);

    const list = await call(h.todos!, 'GET', '/api/todos');
    assert.ok(list.data.items.some((t: { id: string }) => t.id === todo.id));

    const patched = await call(h.todo!, 'PATCH', `/api/todos/${todo.id}`, { body: { done: true } });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.item.done, true);
    assert.equal(patched.data.item.title, 'Kerjakan PR');

    assert.equal((await call(h.todo!, 'PATCH', `/api/todos/${todo.id}`, { body: {} })).status, 400);
    assert.equal((await call(h.todo!, 'PATCH', '/api/todos/bukan-uuid', { body: { done: true } })).status, 400);
    assert.equal((await call(h.todo!, 'PATCH', `/api/todos/${FAKE_ID}`, { body: { done: true } })).status, 404);

    const removed = await call(h.todo!, 'DELETE', `/api/todos/${todo.id}`);
    assert.deepEqual(removed.data, { ok: true, id: todo.id });
    assert.equal((await call(h.todo!, 'DELETE', `/api/todos/${todo.id}`)).status, 404);
  });

  test('validasi: judul kosong → 400 dengan fields.title', async () => {
    const res = await call(h.todos!, 'POST', '/api/todos', { body: { title: '' } });
    assert.equal(res.status, 400);
    assert.equal(res.data.error.fields.title, 'Nama tugas wajib diisi');
  });

  test('POST non-JSON → 415', async () => {
    const res = await call(h.todos!, 'POST', '/api/todos', { body: 'x', headers: { 'content-type': 'text/plain' } });
    assert.equal(res.status, 415);
  });

  test('method tidak didukung → 405 dengan Allow', async () => {
    const res = await call(h.todos!, 'DELETE', '/api/todos');
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'GET, POST');
  });

  test('input berisi HTML disimpan apa adanya (dirender sebagai teks di frontend)', async () => {
    const res = await call(h.todos!, 'POST', '/api/todos', { body: { title: '<img src=x onerror=alert(1)>' } });
    assert.equal(res.data.item.title, '<img src=x onerror=alert(1)>');
    await call(h.todo!, 'DELETE', `/api/todos/${res.data.item.id}`);
  });
});

describe('project', () => {
  test('buat, urut deadline, ubah progres, hapus', async () => {
    const late = await call(h.projects!, 'POST', '/api/projects', { body: { name: 'B', deadline: '2030-12-01' } });
    const soon = await call(h.projects!, 'POST', '/api/projects', {
      body: { name: 'A', description: 'x', start_date: '2030-01-01', deadline: '2030-02-01', progress: 10 },
    });
    assert.equal(late.status, 201);
    assert.equal(soon.data.item.start_date, '2030-01-01');
    assert.equal(soon.data.item.deadline, '2030-02-01');

    const list = await call(h.projects!, 'GET', '/api/projects');
    const names = list.data.items.map((p: { name: string }) => p.name);
    assert.ok(names.indexOf('A') < names.indexOf('B'));

    assert.equal((await call(h.project!, 'PATCH', `/api/projects/${soon.data.item.id}`, { body: { progress: 150 } })).status, 400);
    const done = await call(h.project!, 'PATCH', `/api/projects/${soon.data.item.id}`, { body: { progress: 100 } });
    assert.equal(done.data.item.progress, 100);

    await call(h.project!, 'DELETE', `/api/projects/${soon.data.item.id}`);
    await call(h.project!, 'DELETE', `/api/projects/${late.data.item.id}`);
  });

  test('tanggal mulai setelah deadline → 400', async () => {
    const res = await call(h.projects!, 'POST', '/api/projects', {
      body: { name: 'X', start_date: '2030-05-02', deadline: '2030-05-01' },
    });
    assert.equal(res.status, 400);
    assert.ok(res.data.error.fields.start_date);
  });
});

describe('pengeluaran', () => {
  test('default tanggal hari ini (WIB) dan total bulan ini', async () => {
    const today = todayWIB();
    const firstOfMonth = `${today.slice(0, 7)}-01`;
    const lastMonth = new Date(`${firstOfMonth}T00:00:00Z`);
    lastMonth.setUTCDate(0); // hari terakhir bulan lalu
    const lastDayPrevMonth = lastMonth.toISOString().slice(0, 10);

    const a = await call(h.expenses!, 'POST', '/api/expenses', { body: { item: 'Makan', amount: 25000, category: 'Makan' } });
    assert.equal(a.status, 201);
    assert.equal(a.data.item.spent_on, today);
    assert.equal(a.data.item.amount, 25000);

    await call(h.expenses!, 'POST', '/api/expenses', { body: { item: 'Awal bulan', amount: 1000, category: 'Lainnya', spent_on: firstOfMonth } });
    await call(h.expenses!, 'POST', '/api/expenses', { body: { item: 'Bulan lalu', amount: 500000, category: 'Kuliah', spent_on: lastDayPrevMonth } });

    const list = await call(h.expenses!, 'GET', '/api/expenses');
    assert.equal(list.data.month_total, 26000);
    assert.equal(list.data.items[0].spent_on >= list.data.items.at(-1).spent_on, true);

    const edited = await call(h.expense!, 'PATCH', `/api/expenses/${a.data.item.id}`, { body: { amount: 30000 } });
    assert.equal(edited.data.item.amount, 30000);
    assert.equal((await call(h.expenses!, 'GET', '/api/expenses')).data.month_total, 31000);

    assert.equal((await call(h.expenses!, 'POST', '/api/expenses', { body: { item: 'X', amount: -5, category: 'Makan' } })).status, 400);
  });
});

describe('materi', () => {
  test('buat, ubah status, status tidak valid, hapus', async () => {
    const m = await call(h.materis!, 'POST', '/api/materi', { body: { course: 'Basis Data', topic: 'ERD', note: 'https://contoh.ac.id' } });
    assert.equal(m.status, 201);
    assert.equal(m.data.item.status, 0);
    assert.equal(m.data.item.due_date, null);
    assert.equal((await call(h.materi!, 'PATCH', `/api/materi/${m.data.item.id}`, { body: { status: 3 } })).status, 400);
    const s = await call(h.materi!, 'PATCH', `/api/materi/${m.data.item.id}`, { body: { status: 1 } });
    assert.equal(s.data.item.status, 1);
    assert.equal((await call(h.materi!, 'DELETE', `/api/materi/${m.data.item.id}`)).status, 200);
  });
});

describe('dashboard', () => {
  test('ringkasan sesuai isi database', async () => {
    await query('DELETE FROM todos');
    await query('DELETE FROM projects');
    await query('DELETE FROM expenses');
    await query('DELETE FROM materi');

    await call(h.todos!, 'POST', '/api/todos', { body: { title: 'T1', is_today: true, done: true } });
    await call(h.todos!, 'POST', '/api/todos', { body: { title: 'T2', is_today: true } });
    await call(h.todos!, 'POST', '/api/todos', { body: { title: 'Bukan hari ini' } });

    for (const [name, deadline, progress] of [
      ['Lewat', '2020-01-01', 50],
      ['P1', '2031-01-01', 0],
      ['P2', '2031-02-01', 0],
      ['P3', '2031-03-01', 0],
      ['Selesai', '2019-01-01', 100],
    ] as const) {
      await call(h.projects!, 'POST', '/api/projects', { body: { name, deadline, progress } });
    }

    await call(h.materis!, 'POST', '/api/materi', { body: { course: 'Tanpa tenggat', topic: 'x' } });
    await call(h.materis!, 'POST', '/api/materi', { body: { course: 'Tenggat dekat', topic: 'x', due_date: '2030-01-01', status: 1 } });
    await call(h.materis!, 'POST', '/api/materi', { body: { course: 'Sudah selesai', topic: 'x', status: 2 } });
    for (let i = 0; i < 4; i++) await call(h.materis!, 'POST', '/api/materi', { body: { course: `M${i}`, topic: 'x' } });

    for (const [item, amount] of [['E1', 1000], ['E2', 2000], ['E3', 3000], ['E4', 4000]] as const) {
      await call(h.expenses!, 'POST', '/api/expenses', { body: { item, amount, category: 'Makan' } });
    }

    const res = await call(h.dashboard!, 'GET', '/api/dashboard');
    assert.equal(res.status, 200);
    const d = res.data;
    assert.equal(d.today, todayWIB());
    assert.deepEqual(d.stats, {
      today_done: 1,
      today_total: 2,
      projects_running: 4,
      materi_unfinished: 6,
      month_expense_total: 10000,
    });
    assert.deepEqual(d.agenda.map((t: { title: string }) => t.title), ['T1', 'T2']);
    assert.equal(d.materi_waiting.length, 5);
    assert.equal(d.materi_waiting[0].course, 'Tenggat dekat');
    assert.ok(!d.materi_waiting.some((m: { status: number }) => m.status === 2));
    assert.deepEqual(d.projects_upcoming.map((p: { name: string }) => p.name), ['Lewat', 'P1', 'P2']);
    assert.deepEqual(d.expenses_recent.map((e: { item: string }) => e.item), ['E4', 'E3', 'E2']);
  });
});

describe('logout', () => {
  test('menghapus cookie; method lain → 405', async () => {
    assert.equal((await call(h.logout!, 'GET', '/api/auth/logout')).status, 405);
    const res = await call(h.logout!, 'POST', '/api/auth/logout', { body: {} });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('set-cookie')!, /^bf_session=; Max-Age=0;/);
  });
});
