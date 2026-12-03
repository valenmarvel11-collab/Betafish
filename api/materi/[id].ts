import { route, json, readJson, idFrom, HttpError } from '../../lib/http.js';
import { COLUMNS, deleteById, updateById } from '../../lib/db.js';
import { materiPatch } from '../../lib/validate.js';

const EDITABLE = ['status'] as const;
const notFound = () => new HttpError(404, 'NOT_FOUND', 'Materi tidak ditemukan');

export default route({
  async PATCH({ request, url }) {
    const id = idFrom(url);
    const body = materiPatch.parse(await readJson(request));
    const item = await updateById('materi', id, body, EDITABLE, COLUMNS.materi);
    if (!item) throw notFound();
    return json({ item });
  },

  async DELETE({ url }) {
    const id = idFrom(url);
    if (!(await deleteById('materi', id))) throw notFound();
    return json({ ok: true, id });
  },
});
