const assert = require('assert');
const fs = require('fs');
const { loadAdmin, ROOT } = require('./fakedom');

const orders = [
  { orderId: '#ORD-1', date: '2026-11-01', customer: { name: 'A', discordUsername: 'a' }, items: [{ qty: 1, title: 'Bot' }], total: '$5.00', payment: 'D17', status: 'Pending', notified: false },
  { orderId: '#ORD-2', date: '2026-11-02', customer: { name: 'B' }, items: [{ qty: 2, title: 'X', variant: 'v' }], total: '20 TND', payment: 'D17', status: 'Completed', notified: true }
];
const tickets = [
  { ticketId: 'TCK-1', username: 'u', subject: 'Help', message: 'm', status: 'Open', date: '2026-11-01', notified: true },
  { ticketId: 'TCK-2', username: 'v', subject: 'S', message: 'm', status: 'Closed', date: '2026-11-01', notified: false }
];
const users = [{ discordId: '1', username: 'u', isBlocked: true }, { discordId: '2', username: 'w', isBlocked: false }];
const reviews = [{ id: 'r', name: 'n', product: 'p', rating: 4, text: 't' }, { id: 'r2', name: 'Newbie', product: 'p', rating: 5, text: 'fresh', status: 'pending' }];
const statsData = {
  totalOrders: 2, byStatus: { Pending: 1, Paid: 0, Completed: 1, Cancelled: 0 },
  revenue: { day: '$5.00', week: '$5.00 + 20 TND', month: '$5.00 + 20 TND', all: '$5.00 + 20 TND' }, stalePending: 2,
  daily: Array.from({ length: 30 }, (_, i) => ({ date: '2026-11-' + String(i + 1).padStart(2, '0'), orders: i === 29 ? 2 : 0 })),
  topProducts: [{ title: 'Bot', qty: 3 }], payments: [{ method: 'D17', count: 2 }]
};
const audit = [{ action: 'order_status', target: '#ORD-1', detail: 'Completed', ip: '1.2.3.4', date: '2026-11-03T10:00:00Z' }, { action: 'login_failed', target: 'admin', detail: '', ip: '9.9.9.9', date: '2026-11-03T09:00:00Z' }];

(async () => {
  const t = loadAdmin({ data: { '/api/admin/orders': orders, '/api/admin/tickets': tickets, '/api/admin/users': users, '/api/admin/reviews': reviews, '/api/admin/stats': statsData, '/api/admin/audit': audit } });
  const { ids, items, tick, go, text, current } = t;
  const html = fs.readFileSync(ROOT + 'admin.html', 'utf8');
  const src = fs.readFileSync(ROOT + 'js/admin.js', 'utf8') + fs.readFileSync(ROOT + 'js/admin-products.js', 'utf8');

  const used = [...new Set([...src.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]))];
  assert.deepStrictEqual(used.filter(i => !(i in ids)), [], 'ids used by the scripts exist in admin.html');
  assert.deepStrictEqual(items.map(i => i.attrs['data-tab']).sort(), ['activity', 'coupons', 'hotoffers', 'orders', 'overview', 'products', 'reviews', 'spin', 'status', 'tickets', 'users']);
  assert.ok(html.includes('js/admin-products.js') && html.includes('css/admin-products.css') && html.includes('css/brand.css'));
  assert.ok((html.match(/class="server-logo-slot"><img src="assets\/img\/logo.png"/g) || []).length === 2, 'logo in login card and sidebar');

  await tick();
  assert.strictEqual(ids['app-view'].hidden, false); assert.strictEqual(ids['login-view'].hidden, true);
  assert.strictEqual(ids['admin-name'].textContent, 'Med Rayen'); assert.strictEqual(ids['admin-initials'].textContent, 'MR');
  assert.strictEqual(ids['admin-initials'].hidden, false); assert.strictEqual(ids['admin-avatar'].hidden, true);
  assert.match(ids['session-badge'].title, /expires/i);
  assert.deepStrictEqual(current(), ['overview']); assert.strictEqual(ids['page-title'].textContent, 'Overview');
  assert.strictEqual(ids.search.parentNode.hidden, true, 'search hidden on overview');
  assert.ok(text().includes('Welcome back, Med') && text().includes('1 pending order(s) and 1 open ticket(s)'));
  const stats = ids.content.all(c => c.cls.has('stat')).map(c => c.textContent);
  assert.ok(stats.some(s => s.includes('Orders') && s.includes('1 pending')));
  assert.ok(stats.some(s => s.includes('Products') && s.includes('3') && s.includes('1 out of stock, 1 hidden')));
  assert.ok(stats.some(s => s.includes('Discord alerts') && s.includes('1')));
  assert.ok(stats.some(s => s.includes('Users') && s.includes('1 blocked')));
  assert.ok(text().includes('Recent orders') && text().includes('#ORD-1') && text().includes('Open tickets') && text().includes('TCK-1'));
  assert.strictEqual(ids['count-orders'].textContent, '1'); assert.strictEqual(ids['count-tickets'].textContent, '1');
  assert.ok(text().includes('Last 24 hours') && text().includes('$5.00 + 20 TND') && text().includes('Top products') && text().includes('Payment methods'));
  assert.ok(text().includes('2 pending orders waiting for more than 24 hours'));
  assert.strictEqual(ids.content.all(c => c.cls.has('chart-col')).length, 30);
  assert.strictEqual(ids['count-reviews'].textContent, '1');
  console.log('  ok   boot, branding, overview, insights, counters');

  await go('#orders'); assert.deepStrictEqual(current(), ['orders']); assert.ok(text().includes('#ORD-2') && text().includes('Resend'));
  assert.strictEqual(ids.search.parentNode.hidden, false); assert.strictEqual(ids.search.placeholder, 'Search orders…');
  await go('#tickets'); assert.ok(text().includes('TCK-1') && text().includes('Help'));
  await go('#reviews'); assert.ok(text().includes('★★★★') && text().includes('2 reviews'));
  assert.ok(text().indexOf('Newbie') < text().indexOf('★★★★ '.trim()) || text().indexOf('Newbie') > -1);
  await go('#users'); assert.ok(text().includes('Blocked') && text().includes('Unblock'));
  await go('#activity'); assert.ok(text().includes('Order status changed') && text().includes('Failed login') && text().includes('9.9.9.9'));
  await go('#status'); assert.ok(text().includes('Online') && text().includes('connected') && text().includes('Secure session'));
  console.log('  ok   orders, tickets, reviews, users, status');

  const btn = (root, label) => root.all(n => n.tag === 'button' && n.textContent === label)[0];
  const rowOf = name => ids.content.all(n => n.tag === 'tr' && n.textContent.includes(name) && n.all(x => x.tag === 'button' || x.tag === 'select').length)[0];

  await go('#reviews');
  assert.ok(rowOf('Newbie').textContent.includes('Pending'));
  btn(rowOf('Newbie'), 'Approve').click(); await tick();
  assert.deepStrictEqual(t.calls.filter(c => c.method === 'PATCH').pop(), { path: '/api/admin/reviews/r2', method: 'PATCH', body: { status: 'approved' } });
  assert.ok(rowOf('Newbie').textContent.includes('Approved') && !btn(rowOf('Newbie'), 'Approve'));
  btn(rowOf('Newbie'), 'Hide').click(); await tick();
  assert.ok(rowOf('Newbie').textContent.includes('Hidden') && btn(rowOf('Newbie'), 'Show'));
  assert.strictEqual(ids['count-reviews'].textContent, '');
  btn(rowOf('Newbie'), 'Delete').click(); await tick(); assert.match(t.dialog().textContent, /Delete this review/);
  await t.answer('Cancel'); assert.ok(rowOf('Newbie'));
  btn(rowOf('Newbie'), 'Delete').click(); await tick(); await t.answer('Delete review');
  assert.deepStrictEqual(t.calls.filter(c => c.method === 'DELETE').pop().path, '/api/admin/reviews/r2'); assert.strictEqual(rowOf('Newbie'), undefined);
  console.log('  ok   review moderation: approve, hide, show, delete with confirmation');

  await go('#users');
  const before = t.calls.length;
  btn(rowOf('w'), 'Block').click(); await tick(); assert.match(t.dialog().textContent, /Block this user/);
  await t.answer('Cancel'); assert.strictEqual(t.calls.length, before, 'cancelled block sends nothing');
  btn(rowOf('w'), 'Block').click(); await tick(); await t.answer('Block user');
  assert.deepStrictEqual(t.calls.pop(), { path: '/api/admin/users/block', method: 'POST', body: { discordId: '2', isBlocked: true } });
  btn(rowOf('u'), 'Unblock').click(); await tick(); assert.strictEqual(t.dialog(), null, 'unblocking needs no confirmation');
  console.log('  ok   blocking asks for confirmation');

  t.data['/api/admin/users/2'] = { user: { discordId: '2', username: 'w', isBlocked: true, lastLogin: '2026-11-01' }, orders: [orders[1]], tickets: [tickets[0]], reviews: 1, spent: '20 TND' };
  btn(rowOf('w'), 'Details').click(); await tick();
  assert.ok(t.dialog().textContent.includes('Total spent') && t.dialog().textContent.includes('20 TND') && t.dialog().textContent.includes('#ORD-2') && t.dialog().textContent.includes('TCK-1'));
  await t.answer('Close'); assert.strictEqual(t.dialog(), null);
  console.log('  ok   user detail panel');

  await go('#orders');
  const select = rowOf('#ORD-1').all(n => n.tag === 'select')[0];
  select.value = 'Cancelled'; select.fire('change'); await tick(); assert.match(t.dialog().textContent, /Cancel this order/);
  await t.answer('Keep order'); assert.strictEqual(select.value, 'Pending');
  select.value = 'Paid'; select.fire('change'); await tick(); assert.strictEqual(t.dialog(), null);
  assert.deepStrictEqual(t.calls.filter(c => c.method === 'PATCH').pop().body, { status: 'Paid' });
  assert.ok(text().includes('2 orders') && text().includes('Export CSV'));
  console.log('  ok   cancelling an order asks for confirmation');

  await go('#orders'); ids.search.value = 'ORD-2'; ids.search.fire('input');
  assert.ok(text().includes('#ORD-2') && !text().includes('#ORD-1')); console.log('  ok   search filter');
  await go('#nonsense'); assert.deepStrictEqual(current(), ['overview']);

  const sb = ids.sidebar;
  ids['menu-toggle'].fire('click'); assert.ok(sb.cls.has('open') && ids['menu-toggle'].attrs['aria-expanded'] === 'true' && ids.scrim.hidden === false);
  t.doc.fire('keydown', { key: 'Escape' }); assert.ok(!sb.cls.has('open') && ids.scrim.hidden === true);
  ids['menu-toggle'].fire('click'); ids.menu.fire('click', { target: items[2] }); assert.ok(!sb.cls.has('open'));
  ids['menu-toggle'].fire('click'); ids.scrim.fire('click'); assert.ok(!sb.cls.has('open'));
  console.log('  ok   responsive drawer');

  ids.logout.fire('click'); assert.strictEqual(ids['app-view'].hidden, true); assert.strictEqual(ids['login-view'].hidden, false); assert.strictEqual(t.store.has('forest_admin_token'), false);
  console.log('  ok   logout\n\nall admin dashboard checks passed');
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
