import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.JWT_SECRET = 'test-secret-yang-panjangnya-lebih-dari-32-karakter';

const auth = await import('../lib/auth.js');
const { ConfigError } = await import('../lib/db.js');

test('cookie sesi: HttpOnly, Secure, SameSite=Lax, 7 hari', () => {
  const cookie = auth.sessionCookie('abc');
  assert.match(cookie, /^bf_session=abc;/);
  for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=604800']) {
    assert.ok(cookie.includes(part), part);
  }
  assert.match(auth.clearSessionCookie(), /^bf_session=; Max-Age=0;/);
});

test('readCookie mengambil nilai yang tepat', () => {
  const req = new Request('http://x/', { headers: { cookie: 'a=1; bf_session=tok.en; b=2' } });
  assert.equal(auth.readCookie(req, 'bf_session'), 'tok.en');
  assert.equal(auth.readCookie(req, 'none'), undefined);
});

test('JWT: valid, kedaluwarsa, dan tanda tangan salah', async () => {
  const token = await auth.createToken();
  assert.equal(await auth.verifyToken(token), true);

  const old = await auth.createToken(Date.now() - 8 * 24 * 3600 * 1000);
  assert.equal(await auth.verifyToken(old), false);

  const tampered = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
  assert.equal(await auth.verifyToken(tampered), false);
  assert.equal(await auth.verifyToken('bukan-jwt'), false);
});

test('JWT_SECRET pendek → ConfigError, bukan 401 diam-diam', async () => {
  const saved = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'pendek';
  await assert.rejects(auth.createToken(), ConfigError);
  await assert.rejects(auth.verifyToken('x'), ConfigError);
  process.env.JWT_SECRET = saved;
});

test('checkPassword dengan ADMIN_PASSWORD_HASH (termasuk yang terbungkus kutip)', async () => {
  const hash = await bcrypt.hash('rahasia123', 4);
  process.env.ADMIN_PASSWORD_HASH = hash;
  assert.equal(await auth.checkPassword('rahasia123'), true);
  assert.equal(await auth.checkPassword('salah'), false);
  process.env.ADMIN_PASSWORD_HASH = `'${hash}'`;
  assert.equal(await auth.checkPassword('rahasia123'), true);
  process.env.ADMIN_PASSWORD_HASH = 'bukan-hash';
  await assert.rejects(auth.checkPassword('x'), ConfigError);
  delete process.env.ADMIN_PASSWORD_HASH;
  await assert.rejects(auth.checkPassword('x'), ConfigError);
});

test('clientIp: x-real-ip, lalu x-forwarded-for, lalu unknown', () => {
  assert.equal(auth.clientIp(new Request('http://x/', { headers: { 'x-real-ip': '1.2.3.4' } })), '1.2.3.4');
  assert.equal(auth.clientIp(new Request('http://x/', { headers: { 'x-forwarded-for': '5.6.7.8, 9.9.9.9' } })), '5.6.7.8');
  assert.equal(auth.clientIp(new Request('http://x/')), 'unknown');
});
