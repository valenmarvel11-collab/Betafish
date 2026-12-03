import { route, json, readJson, idFrom, HttpError } from '../../lib/http.js';
import { COLUMNS, deleteById, updateById } from '../../lib/db.js';
import { todoPatch } from '../../lib/validate.js';

const EDITABLE = ['title', 'note', 'priority', 'is_today', 'done'] as const;
const notFound = () => new HttpError(404, 'NOT_FOUND', 'Tugas tidak ditemukan');

export default route({
  async PATCH({ request, url }) {
    const id = idFrom(url);
    const body = todoPatch.parse(await readJson(request));
    const item = await updateById('todos', id, body, EDITABLE, COLUMNS.todos);
    if (!item) throw notFound();
    return json({ item });
  },

  async DELETE({ url }) {
    const id = idFrom(url);
    if (!(await deleteById('todos', id))) throw notFound();
    return json({ ok: true, id });
  },
});
