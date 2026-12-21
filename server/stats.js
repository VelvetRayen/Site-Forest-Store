const { parsePrice, formatMinor } = require('./pricing');

const DAY = 86400000;
const STATUSES = ['Pending', 'Paid', 'Completed', 'Cancelled'];

function addTotal(sums, total) {
  String(total || '').split(' + ').forEach(part => {
    const { minor, currency } = parsePrice(part);
    if (minor > 0) sums.set(currency, (sums.get(currency) || 0) + minor);
  });
}

function formatSums(sums) {
  return Array.from(sums.entries()).map(([currency, minor]) => formatMinor(minor, currency)).join(' + ') || '0';
}

function sumTotals(orders) {
  const sums = new Map();
  orders.forEach(o => addTotal(sums, o.total));
  return formatSums(sums);
}

function buildStats(orders, now = new Date()) {
  const time = o => new Date(o.createdAt).getTime();
  const active = orders.filter(o => o.status !== 'Cancelled');
  const earned = orders.filter(o => o.status === 'Paid' || o.status === 'Completed');
  const since = days => earned.filter(o => time(o) >= now.getTime() - days * DAY);

  const byStatus = {};
  STATUSES.forEach(s => { byStatus[s] = orders.filter(o => o.status === s).length; });

  const perDay = new Map();
  for (let i = 29; i >= 0; i--) perDay.set(new Date(now.getTime() - i * DAY).toISOString().slice(0, 10), 0);
  active.forEach(o => {
    const key = new Date(time(o)).toISOString().slice(0, 10);
    if (perDay.has(key)) perDay.set(key, perDay.get(key) + 1);
  });

  const products = new Map();
  const payments = new Map();
  active.forEach(o => {
    (o.items || []).forEach(i => products.set(i.title, (products.get(i.title) || 0) + (i.qty || 1)));
    if (o.payment) payments.set(o.payment, (payments.get(o.payment) || 0) + 1);
  });
  const ranked = map => Array.from(map.entries()).sort((a, b) => b[1] - a[1]);

  return {
    totalOrders: orders.length,
    byStatus,
    revenue: { day: sumTotals(since(1)), week: sumTotals(since(7)), month: sumTotals(since(30)), all: sumTotals(earned) },
    stalePending: orders.filter(o => o.status === 'Pending' && time(o) < now.getTime() - DAY).length,
    daily: Array.from(perDay.entries()).map(([date, count]) => ({ date, orders: count })),
    topProducts: ranked(products).slice(0, 5).map(([title, qty]) => ({ title, qty })),
    payments: ranked(payments).map(([method, count]) => ({ method, count }))
  };
}

module.exports = { buildStats, sumTotals };
