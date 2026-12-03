import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'test-secret-yang-panjangnya-lebih-dari-32-karakter';

const { route, json, readJson, idFrom, HttpError, MAX_BODY_BYTES } = await import('../lib/http.js');
const { createToken, sessionCookie } = await import('../lib/auth.js');
const { z } = await import('zod');

const cookie = sessionCookie(await createToken()).split(';')[0]!;
const UUID = '2b1e0c0e-8f3a-4c5d-9e6f-1a2b3c4d5e6f';

const handler = route({
  async GET() {
    return json({ ok: true });
  },
  async POST({ request }) {
    const body = z.strictObject({ name: z.string() }).parse(await readJson(request));
    return json(body, 201);
  },
  async DELETE() {
    throw new HttpError(404, 'NOT_FOUND', 'Tidak ada');
  },
});

const call = (init: RequestInit & { auth?: boolean } = {}) => {
  const headers = new Headers(init.headers);
  if (init.auth !== false) headers.set('cookie', cookie);
  return handler.fetch(new Request('http://localhost/api/x', { ...init, headers }));
};

test('tanpa cookie → 401 JSON dengan no-store, termasuk method yang tidak didukung', async () => {
  for (const method of ['GET', 'PUT']) {
    const res = await call({ method, auth: false });
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-type')!, /application\/json/);
    assert.equal((await res.json()).error.code, 'UNAUTHORIZED');
  }
});

test('cookie rusak → 401', async () => {
  const res = await handler.fetch(new Request('http://localhost/api/x', { headers: { cookie: 'bf_session=abc' } }));
  assert.equal(res.status, 401);
});

test('method tidak didukung → 405 dengan header Allow', async () => {
  const res = await call({ method: 'PUT' });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, POST, DELETE');
});

test('POST tanpa Content-Type JSON → 415', async () => {
  const res = await call({ method: 'POST', body: 'name=x', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(res.status, 415);
});

test('JSON rusak → 400, body > 64 KB → 413, validasi gagal → 400 dengan fields', async () => {
  const bad = await call({ method: 'POST', body: '{', headers: { 'content-type': 'application/json' } });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.code, 'INVALID_JSON');

  const big = JSON.stringify({ name: 'x'.repeat(MAX_BODY_BYTES) });
  const large = await call({ method: 'POST', body: big, headers: { 'content-type': 'application/json' } });
  assert.equal(large.status, 413);

  const invalid = await call({ method: 'POST', body: '{"name":1,"x":2}', headers: { 'content-type': 'application/json; charset=utf-8' } });
  assert.equal(invalid.status, 400);
  const err = (await invalid.json()).error;
  assert.equal(err.code, 'VALIDATION_ERROR');
  assert.ok(err.fields.name);
  assert.equal(err.fields.x, 'Field tidak dikenal');

  const ok = await call({ method: 'POST', body: '{"name":"a"}', headers: { 'content-type': 'application/json' } });
  assert.equal(ok.status, 201);
});

test('HttpError → status dan pesan yang sesuai', async () => {
  const res = await call({ method: 'DELETE' });
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: { code: 'NOT_FOUND', message: 'Tidak ada' } });
});

test('idFrom: dari path, cadangan ?id=, dan tolak yang bukan UUID', () => {
  assert.equal(idFrom(new URL(`http://x/api/todos/${UUID}`)), UUID);
  assert.equal(idFrom(new URL(`http://x/api/todos/[id]?id=${UUID.toUpperCase()}`)), UUID);
  assert.throws(() => idFrom(new URL('http://x/api/todos/123')), (e: unknown) => e instanceof HttpError && e.status === 400);
  assert.throws(() => idFrom(new URL("http://x/api/todos/1'%20OR%201=1")), HttpError);
});
