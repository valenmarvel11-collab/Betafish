import { route, json, readJson } from '../../lib/http.js';
import { COLUMNS, EXPENSE_ORDER, MONTH_TOTAL_SQL, TODAY_WIB, query } from '../../lib/db.js';
import { expenseCreate } from '../../lib/validate.js';

export default route({
  async GET() {
    const [items, totals] = await Promise.all([
      query(`SELECT ${COLUMNS.expenses} FROM expenses ${EXPENSE_ORDER}`),
      query<{ total: number }>(MONTH_TOTAL_SQL),
    ]);
    return json({ items, month_total: totals[0]?.total ?? 0 });
  },

  async POST({ request }) {
    const body = expenseCreate.parse(await readJson(request));
    // spent_on tidak dikirim → hari ini (WIB).
    const [item] = await query(
      `INSERT INTO expenses (item, amount, category, spent_on)
       VALUES ($1, $2, $3, coalesce($4::date, ${TODAY_WIB}))
       RETURNING ${COLUMNS.expenses}`,
      [body.item, body.amount, body.category, body.spent_on ?? null],
    );
    return json({ item }, 201);
  },
});
