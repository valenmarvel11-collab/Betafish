import { ZodError } from 'zod';
import { ConfigError } from './db.js';
import { hasValidSession } from './auth.js';
import { fieldErrors, uuid } from './validate.js';

export type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
export interface Ctx {
  request: Request;
  url: URL;
}
export type Handler = (ctx: Ctx) => Promise<Response>;

export const MAX_BODY_BYTES = 64 * 1024;

/** Error yang sengaja dilempar handler dan diubah menjadi respons JSON. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
    public readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function fail(
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
  headers?: Record<string, string>,
): Response {
  return json({ error: fields ? { code, message, fields } : { code, message } }, status, headers);
}

/** Membaca body JSON. Menolak non-JSON (415), body > 64 KB (413), dan JSON rusak (400). */
export async function readJson(request: Request): Promise<unknown> {
  const type = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!/^application\/json\s*(;|$)/.test(type.trim())) {
    throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Request harus berformat JSON (Content-Type: application/json)');
  }
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) throw tooLarge();
  const body = await request.text();
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) throw tooLarge();
  if (body.trim() === '') throw new HttpError(400, 'INVALID_JSON', 'Body JSON kosong');
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Format JSON tidak valid');
  }
}

function tooLarge(): HttpError {
  return new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Data terlalu besar (maksimal 64 KB)');
}

/**
 * Mengambil id dari path /api/<resource>/<id>. Query ?id= dipakai sebagai cadangan,
 * karena dokumentasi Vercel tidak menjelaskan apakah segmen [id] ikut dikirim sebagai query.
 */
export function idFrom(url: URL): string {
  const segment = url.pathname.split('/').filter(Boolean).pop() ?? '';
  const candidates = [safeDecode(segment), url.searchParams.get('id') ?? ''];
  for (const candidate of candidates) {
    const parsed = uuid.safeParse(candidate);
    if (parsed.success) return parsed.data.toLowerCase();
  }
  throw new HttpError(400, 'INVALID_ID', 'ID tidak valid');
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Kode error Postgres yang berarti data dari klien tidak memenuhi aturan tabel. */
const PG_CLIENT_ERRORS = new Set(['23514', '23502', '22P02', '22007', '22008', '22003', '22001']);

function toResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return fail(error.status, error.code, error.message, error.fields, error.headers);
  }
  if (error instanceof ZodError) {
    return fail(400, 'VALIDATION_ERROR', 'Data yang dikirim tidak valid', fieldErrors(error));
  }
  if (error instanceof ConfigError) {
    console.error('[config]', error.message);
    return fail(500, 'CONFIG_ERROR', 'Server belum dikonfigurasi dengan benar. Periksa environment variables.');
  }
  const pgCode = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  if (typeof pgCode === 'string' && PG_CLIENT_ERRORS.has(pgCode)) {
    return fail(400, 'INVALID_DATA', 'Data tidak memenuhi aturan database');
  }
  if (pgCode === '42P01') {
    console.error('[db] tabel belum ada. Jalankan npm run db:migrate.');
    return fail(500, 'DB_NOT_MIGRATED', 'Tabel database belum dibuat. Jalankan migrasi terlebih dahulu.');
  }
  console.error('[api] error tak terduga:', error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  return fail(500, 'INTERNAL_ERROR', 'Terjadi kesalahan di server. Coba lagi nanti.');
}

/**
 * Membungkus handler per method menjadi Vercel Function (Web Standard `fetch`).
 * Urutan: cek sesi (kecuali public) → cek method → jalankan handler → ubah error ke JSON.
 * Sesi dicek sebelum method agar request tanpa login selalu mendapat 401.
 */
export function route(
  handlers: Partial<Record<Method, Handler>>,
  options: { public?: boolean } = {},
): { fetch(request: Request): Promise<Response> } {
  const allow = Object.keys(handlers).join(', ');
  return {
    async fetch(request: Request): Promise<Response> {
      try {
        if (!options.public && !(await hasValidSession(request))) {
          throw new HttpError(401, 'UNAUTHORIZED', 'Silakan login terlebih dahulu');
        }
        const handler = handlers[request.method.toUpperCase() as Method];
        if (!handler) {
          throw new HttpError(405, 'METHOD_NOT_ALLOWED', `Method ${request.method} tidak didukung`, undefined, {
            Allow: allow,
          });
        }
        return await handler({ request, url: new URL(request.url) });
      } catch (error) {
        return toResponse(error);
      }
    },
  };
}
