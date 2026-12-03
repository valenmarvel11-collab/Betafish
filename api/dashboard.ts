import { route, json } from '../lib/http.js';
import { COLUMNS, EXPENSE_ORDER, MONTH_TOTAL_SQL, query } from '../lib/db.js';

interface Stats {
  today: string;
  today_done: number;
  today_total: number;
  projects_running: number;
  materi_unfinished: number;
}

export default route({
  async GET() {
    const [statsRows, monthRows, agenda, materiWaiting, projectsUpcoming, expensesRecent] = await Promise.all([
      query<Stats>(`
        SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date::text                    AS today,
               (SELECT count(*)::int FROM todos WHERE is_today AND done)           AS today_done,
               (SELECT count(*)::int FROM todos WHERE is_today)                    AS today_total,
               (SELECT count(*)::int FROM projects WHERE progress < 100)           AS projects_running,
               (SELECT count(*)::int FROM materi WHERE status < 2)                 AS materi_unfinished`),
      query<{ total: number }>(MONTH_TOTAL_SQL),
      query(`SELECT ${COLUMNS.todos} FROM todos WHERE is_today ORDER BY created_at, id`),
      query(`SELECT ${COLUMNS.materi} FROM materi WHERE status < 2
              ORDER BY due_date ASC NULLS LAST, created_at, id LIMIT 5`),
      query(`SELECT ${COLUMNS.projects} FROM projects WHERE progress < 100
              ORDER BY deadline, created_at, id LIMIT 3`),
      query(`SELECT ${COLUMNS.expenses} FROM expenses ${EXPENSE_ORDER} LIMIT 3`),
    ]);

    const stats = statsRows[0];
    if (!stats) throw new Error('Query statistik tidak mengembalikan baris');
    const { today, ...counts } = stats;

    return json({
      today,
      stats: { ...counts, month_expense_total: monthRows[0]?.total ?? 0 },
      agenda,
      materi_waiting: materiWaiting,
      projects_upcoming: projectsUpcoming,
      expenses_recent: expensesRecent,
    });
  },
});
