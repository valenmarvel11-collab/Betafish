import { route, json, readJson, HttpError } from '../../lib/http.js';
import {
  checkPassword,
  clearLoginFailures,
  clientIp,
  createToken,
  loginRetryAfter,
  pruneLoginAttempts,
  recordLoginFailure,
  sessionCookie,
} from '../../lib/auth.js';
import { loginBody } from '../../lib/validate.js';

const FAILURE_DELAY_MS = 300;

export default route(
  {
    async POST({ request }) {
      const ip = clientIp(request);
      await pruneLoginAttempts();

      const retryAfter = await loginRetryAfter(ip);
      if (retryAfter !== null) {
        const minutes = Math.ceil(retryAfter / 60);
        throw new HttpError(
          429,
          'RATE_LIMITED',
          `Terlalu banyak percobaan login. Coba lagi dalam ${minutes} menit.`,
          undefined,
          { 'Retry-After': String(retryAfter) },
        );
      }

      const parsed = loginBody.safeParse(await readJson(request));
      const ok = parsed.success && (await checkPassword(parsed.data.password));
      if (!ok) {
        await recordLoginFailure(ip);
        await new Promise((resolve) => setTimeout(resolve, FAILURE_DELAY_MS));
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Password salah');
      }

      await clearLoginFailures(ip);
      const token = await createToken();
      return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token) });
    },
  },
  { public: true },
);
