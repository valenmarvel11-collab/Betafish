import { route, json, readJson } from '../../lib/http.js';
import { COLUMNS, query } from '../../lib/db.js';
import { materiCreate } from '../../lib/validate.js';

export default route({
  async GET() {
    // Urut waktu dibuat, supaya posisi baris tidak berubah saat status diganti.
    const items = await query(`SELECT ${COLUMNS.materi} FROM materi ORDER BY created_at, id`);
    return json({ items });
  },

  async POST({ request }) {
    const body = materiCreate.parse(await readJson(request));
    const [item] = await query(
      `INSERT INTO materi (course, topic, status, due_date, note)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUMNS.materi}`,
      [body.course, body.topic, body.status, body.due_date, body.note],
    );
    return json({ item }, 201);
  },
});
