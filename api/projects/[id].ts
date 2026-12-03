import { route, json, readJson, idFrom, HttpError } from '../../lib/http.js';
import { COLUMNS, deleteById, updateById } from '../../lib/db.js';
import { projectPatch } from '../../lib/validate.js';

const EDITABLE = ['progress'] as const;
const notFound = () => new HttpError(404, 'NOT_FOUND', 'Project tidak ditemukan');

export default route({
  async PATCH({ request, url }) {
    const id = idFrom(url);
    const body = projectPatch.parse(await readJson(request));
    const item = await updateById('projects', id, body, EDITABLE, COLUMNS.projects);
    if (!item) throw notFound();
    return json({ item });
  },

  async DELETE({ url }) {
    const id = idFrom(url);
    if (!(await deleteById('projects', id))) throw notFound();
    return json({ ok: true, id });
  },
});
