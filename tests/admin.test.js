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
const reviews = [{ id: 'r', name: 'n', product: 'p', rating: 4, text: 't' }];

(async () => {
  const t = loadAdmin({ data: { '/api/admin/orders': orders, '/api/admin/tickets': tickets, '/api/admin/users': users, '/api/reviews': reviews } });
  const { ids, items, tick, go, text, current } = t;
  const html = fs.readFileSync(ROOT + 'admin.html', 'utf8');
  const src = fs.readFileSync(ROOT + 'js/admin.js', 'utf8') + fs.readFileSync(ROOT + 'js/admin-products.js', 'utf8');

  const used = [...new Set([...src.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]))];
  assert.deepStrictEqual(used.filter(i => !(i in ids)), [], 'ids used by the scripts exist in admin.html');
  assert.deepStrictEqual(items.map(i => i.attrs['data-tab']).sort(), ['hotoffers', 'orders', 'overview', 'products', 'reviews', 'status', 'tickets', 'users']);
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
  console.log('  ok   boot, branding, overview, counters');

  await go('#orders'); assert.deepStrictEqual(current(), ['orders']); assert.ok(text().includes('#ORD-2') && text().includes('Resend'));
  assert.strictEqual(ids.search.parentNode.hidden, false); assert.strictEqual(ids.search.placeholder, 'Search orders…');
  await go('#tickets'); assert.ok(text().includes('TCK-1') && text().includes('Help'));
  await go('#reviews'); assert.ok(text().includes('★★★★'));
  await go('#users'); assert.ok(text().includes('Blocked') && text().includes('Unblock'));
  await go('#status'); assert.ok(text().includes('Online') && text().includes('connected') && text().includes('Secure session'));
  console.log('  ok   orders, tickets, reviews, users, status');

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
