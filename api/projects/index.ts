import { route, json, readJson } from '../../lib/http.js';
import { COLUMNS, query } from '../../lib/db.js';
import { projectCreate } from '../../lib/validate.js';

export default route({
  async GET() {
    const items = await query(`SELECT ${COLUMNS.projects} FROM projects ORDER BY deadline, created_at, id`);
    return json({ items });
  },

  async POST({ request }) {
    const body = projectCreate.parse(await readJson(request));
    const [item] = await query(
      `INSERT INTO projects (name, description, start_date, deadline, progress)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUMNS.projects}`,
      [body.name, body.description, body.start_date, body.deadline, body.progress],
    );
    return json({ item }, 201);
  },
});
