import { route, json, readJson } from '../../lib/http.js';
import { clearSessionCookie } from '../../lib/auth.js';

export default route({
  async POST({ request }) {
    // Body tidak dipakai, tetapi tetap wajib JSON agar form lintas situs tidak bisa memicu logout.
    await readJson(request);
    return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
  },
});
