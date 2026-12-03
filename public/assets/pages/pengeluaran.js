import {
  api,
  bindForm,
  createView,
  emptyState,
  expenseRow,
  formNumber,
  formText,
  formatRupiah,
  notify,
  requireAuth,
} from '../app.js';

await requireAuth();

const total = document.getElementById('month-total');
const form = document.getElementById('expense-form');

const view = createView(document.getElementById('list'), () => api('/api/expenses'), ({ items, month_total }) => {
  total.textContent = formatRupiah(month_total);
  return items.length ? items.map((e) => expenseRow(e, { onDelete: remove })) : emptyState('Belum ada pengeluaran');
});
view.load();

bindForm(
  form,
  async () => {
    await api('/api/expenses', {
      method: 'POST',
      body: {
        item: formText(form, 'item'),
        amount: formNumber(form, 'amount'),
        category: formText(form, 'category'),
      },
    });
    form.reset();
    form.elements.namedItem('item').focus();
    notify('Pengeluaran ditambahkan', 'ok');
    await view.refresh();
  },
  { busyLabel: 'Menyimpan...' },
);

async function remove(expense) {
  await api(`/api/expenses/${encodeURIComponent(expense.id)}`, { method: 'DELETE' });
  notify('Pengeluaran dihapus', 'ok');
  await view.refresh();
}
