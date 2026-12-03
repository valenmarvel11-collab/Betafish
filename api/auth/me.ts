import { route, json } from '../../lib/http.js';

// route() sudah membalas 401 jika sesi tidak valid, jadi sampai di sini berarti sudah login.
export default route({
  async GET() {
    return json({ user: { name: 'owner' } });
  },
});
