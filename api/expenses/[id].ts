import { route, json, readJson, idFrom, HttpError } from '../../lib/http.js';
import { COLUMNS, deleteById, updateById } from '../../lib/db.js';
import { expensePatch } from '../../lib/validate.js';

const EDITABLE = ['item', 'amount', 'category', 'spent_on'] as const;
const notFound = () => new HttpError(404, 'NOT_FOUND', 'Pengeluaran tidak ditemukan');

export default route({
  async PATCH({ request, url }) {
    const id = idFrom(url);
    const body = expensePatch.parse(await readJson(request));
    const item = await updateById('expenses', id, body, EDITABLE, COLUMNS.expenses);
    if (!item) throw notFound();
    return json({ item });
  },

  async DELETE({ url }) {
    const id = idFrom(url);
    if (!(await deleteById('expenses', id))) throw notFound();
    return json({ ok: true, id });
  },
});
