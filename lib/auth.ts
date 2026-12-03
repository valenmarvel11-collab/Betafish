import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { ipAddress } from '@vercel/functions';
import { ConfigError, query } from './db.js';

export const SESSION_COOKIE = 'bf_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 hari, dalam detik
export const LOGIN_WINDOW_SECONDS = 15 * 60;
export const LOGIN_MAX_FAILURES = 5;

const ISSUER = 'beta-fish';
const SUBJECT = 'owner';
const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

function secretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new ConfigError('JWT_SECRET belum diset atau kurang dari 32 karakter');
  }
  return new TextEncoder().encode(secret);
}

/** Membuat JWT HS256 untuk pemilik, berlaku 7 hari. */
export async function createToken(nowMs: number = Date.now()): Promise<string> {
  const iat = Math.floor(nowMs / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(ISSUER)
    .setSubject(SUBJECT)
    .setIssuedAt(iat)
    .setExpirationTime(iat + SESSION_MAX_AGE)
    .sign(secretKey());
}

/** true jika token bertanda tangan benar, belum kedaluwarsa, dan milik pemilik. */
export async function verifyToken(token: string): Promise<boolean> {
  const key = secretKey(); // ConfigError sengaja tidak ditangkap: harus jadi 500, bukan 401.
  try {
    await jwtVerify(token, key, { algorithms: ['HS256'], issuer: ISSUER, subject: SUBJECT });
    return true;
  } catch {
    return false;
  }
}

const COOKIE_ATTRS = 'Path=/; HttpOnly; Secure; SameSite=Lax';

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Max-Age=${SESSION_MAX_AGE}; ${COOKIE_ATTRS}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Max-Age=0; ${COOKIE_ATTRS}`;
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim() || undefined;
  }
  return undefined;
}

export async function hasValidSession(request: Request): Promise<boolean> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return false;
  return verifyToken(token);
}

/** Membandingkan password dengan ADMIN_PASSWORD_HASH (bcrypt). */
export async function checkPassword(password: string): Promise<boolean> {
  // Tanda kutip di awal/akhir dibuang, untuk berjaga-jaga jika ikut tertempel di dashboard Vercel.
  const hash = process.env.ADMIN_PASSWORD_HASH?.trim().replace(/^['"]|['"]$/g, '');
  if (!hash) throw new ConfigError('ADMIN_PASSWORD_HASH belum diset');
  if (!BCRYPT_HASH.test(hash)) throw new ConfigError('ADMIN_PASSWORD_HASH bukan hash bcrypt yang valid');
  return bcrypt.compare(password, hash);
}

export function clientIp(request: Request): string {
  const fromVercel = ipAddress(request);
  if (fromVercel) return fromVercel;
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || 'unknown';
}

/**
 * Jika IP sudah gagal LOGIN_MAX_FAILURES kali dalam jendela waktu, kembalikan
 * jumlah detik sampai boleh mencoba lagi. Jika belum, kembalikan null.
 */
export async function loginRetryAfter(ip: string): Promise<number | null> {
  const [row] = await query<{ failures: number; retry_after: number | null }>(
    `SELECT count(*)::int AS failures,
            ceil(extract(epoch FROM (min(attempted_at) + make_interval(secs => $2) - now())))::int AS retry_after
       FROM login_attempts
      WHERE ip = $1 AND attempted_at > now() - make_interval(secs => $2)`,
    [ip, LOGIN_WINDOW_SECONDS],
  );
  if (!row || row.failures < LOGIN_MAX_FAILURES) return null;
  return Math.max(1, row.retry_after ?? LOGIN_WINDOW_SECONDS);
}

export async function recordLoginFailure(ip: string): Promise<void> {
  await query('INSERT INTO login_attempts (ip) VALUES ($1)', [ip]);
}

export async function clearLoginFailures(ip: string): Promise<void> {
  await query('DELETE FROM login_attempts WHERE ip = $1', [ip]);
}

export async function pruneLoginAttempts(): Promise<void> {
  await query("DELETE FROM login_attempts WHERE attempted_at < now() - interval '1 day'");
}
