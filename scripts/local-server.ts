// Server pengembangan lokal TANPA Vercel dan TANPA Neon.
// Menyajikan public/ (dengan aturan cleanUrls dan header dari vercel.json) dan meneruskan /api/*
// ke 12 handler yang sama persis dengan yang dipakai Vercel.
//
// Pemakaian: npm run local   lalu buka http://localhost:3000
// - Jika DATABASE_URL kosong, server menyalakan PGlite (Postgres di dalam Node) dan menyimpan
//   datanya di folder .local-db/, jadi data tetap ada setelah server dimatikan.
// - Jika JWT_SECRET / ADMIN_PASSWORD_HASH kosong, nilai sementara dibuat otomatis dan
//   password lokal dicetak di terminal.
// Script ini hanya untuk komputer sendiri dan tidak dipakai di Vercel.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_DIR = resolve(ROOT, 'public');
const PORT = Number(process.env.PORT ?? 3000);
const PG_PORT = Number(process.env.LOCAL_PG_PORT ?? 54329);

// ---------- Environment ----------
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = randomBytes(32).toString('base64url');
  console.log('[lokal] JWT_SECRET sementara dibuat (sesi hilang saat server di-restart).');
}
if (!process.env.ADMIN_PASSWORD_HASH) {
  const password = process.env.LOCAL_PASSWORD ?? 'betafish-lokal';
  process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync(password, 10);
  console.log(`[lokal] Password login lokal: ${password}  (ubah dengan env LOCAL_PASSWORD)`);
}

let stopDatabase: (() => Promise<void>) | undefined;
if (!process.env.DATABASE_URL) {
  const { PGlite } = await import('@electric-sql/pglite');
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  // LOCAL_DB_DIR=memory:// → database di memori (hilang saat server dimatikan).
  const dataDir = process.env.LOCAL_DB_DIR === 'memory://' ? 'memory://' : resolve(ROOT, process.env.LOCAL_DB_DIR ?? '.local-db');
  const db = await PGlite.create(dataDir);
  await db.exec(await readFile(resolve(ROOT, 'db/schema.sql'), 'utf8'));
  if (process.env.LOCAL_SEED !== '0') await db.exec(await readFile(resolve(ROOT, 'db/seed.sql'), 'utf8'));
  const socket = new PGLiteSocketServer({ db, port: PG_PORT, host: '127.0.0.1' });
  await socket.start();
  process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres?sslmode=disable`;
  process.env.PG_POOL_MAX = '1'; // PGlite melayani satu koneksi pada satu waktu.
  stopDatabase = async () => {
    await socket.stop();
    await db.close();
  };
  console.log(`[lokal] Database PGlite di ${dataDir} (port ${PG_PORT}).`);
} else {
  console.log('[lokal] Memakai DATABASE_URL dari environment.');
}

// Handler di-import setelah env siap.
const { closePool } = await import('../lib/db.js');
type Fn = { fetch(request: Request): Promise<Response> };
const load = async (path: string): Promise<Fn> => (await import(path)).default as Fn;
const routes: Array<{ pattern: RegExp; handler: Fn }> = [
  { pattern: /^\/api\/auth\/login$/, handler: await load('../api/auth/login.js') },
  { pattern: /^\/api\/auth\/logout$/, handler: await load('../api/auth/logout.js') },
  { pattern: /^\/api\/auth\/me$/, handler: await load('../api/auth/me.js') },
  { pattern: /^\/api\/dashboard$/, handler: await load('../api/dashboard.js') },
  { pattern: /^\/api\/todos$/, handler: await load('../api/todos/index.js') },
  { pattern: /^\/api\/todos\/[^/]+$/, handler: await load('../api/todos/[id].js') },
  { pattern: /^\/api\/projects$/, handler: await load('../api/projects/index.js') },
  { pattern: /^\/api\/projects\/[^/]+$/, handler: await load('../api/projects/[id].js') },
  { pattern: /^\/api\/expenses$/, handler: await load('../api/expenses/index.js') },
  { pattern: /^\/api\/expenses\/[^/]+$/, handler: await load('../api/expenses/[id].js') },
  { pattern: /^\/api\/materi$/, handler: await load('../api/materi/index.js') },
  { pattern: /^\/api\/materi\/[^/]+$/, handler: await load('../api/materi/[id].js') },
];

// Header keamanan diambil dari vercel.json agar perilakunya sama dengan produksi.
const vercelConfig = JSON.parse(await readFile(resolve(ROOT, 'vercel.json'), 'utf8')) as {
  headers: Array<{ headers: Array<{ key: string; value: string }> }>;
};
const SECURITY_HEADERS = vercelConfig.headers.flatMap((h) => h.headers);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function applySecurityHeaders(res: ServerResponse): void {
  for (const { key, value } of SECURITY_HEADERS) {
    // HSTS tidak berguna di http://localhost.
    if (key.toLowerCase() !== 'strict-transport-security') res.setHeader(key, value);
  }
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL, handler: Fn): Promise<void> {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else if (value !== undefined) headers.set(key, value);
  }
  headers.set('x-forwarded-for', req.socket.remoteAddress ?? '127.0.0.1');
  const method = req.method ?? 'GET';
  const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req);
  const request = new Request(url, { method, headers, body: body && body.length ? new Uint8Array(body) : undefined });
  const response = await handler.fetch(request);
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key !== 'set-cookie') res.setHeader(key, value);
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end(Buffer.from(await response.arrayBuffer()));
}

/** cleanUrls: /todo → todo.html, / → index.html, /todo.html → redirect ke /todo. */
async function handleStatic(res: ServerResponse, url: URL): Promise<void> {
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.statusCode = 400;
    res.end('Bad request');
    return;
  }
  if (pathname.endsWith('.html')) {
    const clean = pathname.slice(0, -'.html'.length);
    res.statusCode = 308;
    res.setHeader('Location', (clean === '/index' ? '/' : clean) + url.search);
    res.end();
    return;
  }
  const relative = pathname === '/' ? 'index.html' : extname(pathname) ? pathname : `${pathname}.html`;
  const file = resolve(PUBLIC_DIR, normalize(join('.', relative)));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + sep)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(await readFile(file));
  } catch {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('404 Halaman tidak ditemukan');
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  applySecurityHeaders(res);
  try {
    if (url.pathname.startsWith('/api/')) {
      const route = routes.find((r) => r.pattern.test(url.pathname));
      if (route) await handleApi(req, res, url, route.handler);
      else {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Endpoint tidak ditemukan' } }));
      }
    } else {
      await handleStatic(res, url);
    }
  } catch (error) {
    console.error('[lokal] error:', error);
    if (!res.headersSent) res.statusCode = 500;
    res.end();
  }
  console.log(`${req.method} ${url.pathname} → ${res.statusCode}`);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[lokal] Beta Fish berjalan di http://localhost:${PORT}  (Ctrl+C untuk berhenti)`);
});

async function shutdown(): Promise<void> {
  server.close();
  await closePool().catch(() => undefined);
  await stopDatabase?.().catch(() => undefined);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
