import { route, json, readJson } from '../../lib/http.js';
import { COLUMNS, query } from '../../lib/db.js';
import { todoCreate } from '../../lib/validate.js';

export default route({
  async GET() {
    const items = await query(`SELECT ${COLUMNS.todos} FROM todos ORDER BY created_at, id`);
    return json({ items });
  },

  async POST({ request }) {
    const body = todoCreate.parse(await readJson(request));
    const [item] = await query(
      `INSERT INTO todos (title, note, priority, is_today, done)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUMNS.todos}`,
      [body.title, body.note, body.priority, body.is_today, body.done],
    );
    return json({ item }, 201);
  },
});
