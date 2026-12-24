const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');

/* In-memory stand-ins for express / mongoose / jsonwebtoken so the real server.js can run without installing them. */
const routes = [];
const stores = {};

function matches(doc, filter) {
  return Object.keys(filter || {}).every(key => {
    const want = filter[key];
    if (want && typeof want === 'object' && '$ne' in want) return doc[key] !== want.$ne;
    if (want && typeof want === 'object') return true;
    return doc[key] === want;
  });
}

function makeModel(name) {
  stores[name] = stores[name] || [];
  const rows = stores[name];
  class Doc {
    constructor(data) { Object.assign(this, JSON.parse(JSON.stringify(data))); }
    set(obj) { Object.assign(this, JSON.parse(JSON.stringify(obj))); }
    async save() { return this; }
    toObject() { return Object.assign({}, this); }
  }
  const query = list => {
    const q = { sort: () => q, limit: () => q, lean: () => q, then: (ok, bad) => Promise.resolve(list).then(ok, bad) };
    return q;
  };
  return class Model extends Doc {
    static find(filter) { return query(rows.filter(r => matches(r, filter)).map(r => Object.assign({}, r))); }
    static async findOne(filter) { const row = rows.find(r => matches(r, filter)); return row ? wrapRow(row) : null; }
    static async create(data) {
      if (data.id && rows.some(r => r.id === data.id)) { const e = new Error('dup'); e.code = 11000; throw e; }
      rows.push(JSON.parse(JSON.stringify(data))); return data;
    }
    static async insertMany(list) { list.forEach(i => rows.push(JSON.parse(JSON.stringify(i)))); return list; }
    static async countDocuments() { return rows.length; }
    static async deleteOne(filter) { const i = rows.findIndex(r => matches(r, filter)); if (i > -1) rows.splice(i, 1); return { deletedCount: i > -1 ? 1 : 0 }; }
    static async deleteMany() { rows.length = 0; return {}; }
    static async findOneAndUpdate(filter, update) { const row = rows.find(r => matches(r, filter)); if (!row) return null; const { $push, ...set } = update; Object.assign(row, set);
      Object.keys($push || {}).forEach(k => { row[k] = (row[k] || []).concat($push[k]); });
      return Object.assign({}, row); }
  };
}
function wrapRow(r) {
  return {
    variants: r.variants, value: r.value, get id() { return r.id; },
    set(obj) { Object.assign(r, JSON.parse(JSON.stringify(obj))); this.variants = r.variants; },
    async save() { return this; },
    toObject() { return JSON.parse(JSON.stringify(r)); },
    get inStock() { return r.inStock; }, set inStock(v) { r.inStock = v; },
    get visible() { return r.visible; }, set visible(v) { r.visible = v; },
    get price() { return r.price; }, set price(v) { r.price = v; }
  };
}

const fakes = {
  dotenv: { config() {} },
  cors: () => (req, res, next) => next && next(),
  jsonwebtoken: { sign: () => 'tok', verify: token => { if (token === 'admin-token') return { role: 'admin' }; if (token === 'user-token') return { role: 'user', sub: 'client-1' }; throw new Error('bad'); } },
  express: Object.assign(() => {
    const app = { disable() {}, set() {}, use() {}, listen(port, cb) { if (cb) cb(); } };
    ['get', 'post', 'put', 'patch', 'delete'].forEach(m => { app[m] = (path, ...handlers) => routes.push({ method: m.toUpperCase(), path, handlers }); });
    return app;
  }, { json: () => () => {} }),
  mongoose: {
    connect: () => Promise.resolve(),
    connection: { readyState: 1 },
    isValidObjectId: () => true,
    Schema: class { constructor() {} index() {} },
    model: name => makeModel(name)
  }
};
const realLoad = Module._load;
Module._load = function (request, ...rest) { return fakes[request] || realLoad.call(this, request, ...rest); };
Object.assign(process.env, { MONGODB_URI: 'x', ADMIN_API_KEY: 'k', ADMIN_PASSWORD: 'p', JWT_SECRET: 's'.repeat(32), DISCORD_CLIENT_ID: '1', ALLOWED_ORIGINS: 'https://shop.test' });
require('./server.js');
Module._load = realLoad;

async function call(method, path, { body, token = 'admin-token', params } = {}) {
  const route = routes.find(r => r.method === method && r.path === path);
  assert.ok(route, 'route exists: ' + method + ' ' + path);
  const res = { statusCode: 200, headers: {}, body: undefined, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; this.done = true; return this; } };
  const req = { headers: token ? { authorization: 'Bearer ' + token } : {}, body, params: params || {}, ip: '1.1.1.1', get: () => '' };
  for (const handler of route.handlers) {
    if (res.done) break;
    let advanced = false;
    await handler(req, res, () => { advanced = true; });
    if (!advanced) break;
  }
  return res;
}

const valid = (extra) => Object.assign({ title: 'Spotify Premium', category: 'subs', price: '$9.99', icon: 'music', desc: 'Premium', features: ['Ad free'], image: 'https://img.test/a.png' }, extra);

test('seeded catalog is available once startup seeding has run', async () => {
  await new Promise(r => setTimeout(r, 20));
  assert.ok(stores.Product.length >= 30);
});

test('admin product routes require the admin token', async () => {
  for (const [m, p] of [['GET', '/api/admin/products'], ['POST', '/api/admin/products'], ['PUT', '/api/admin/products/:id'], ['DELETE', '/api/admin/products/:id']]) {
    assert.strictEqual((await call(m, p, { token: null, params: { id: 'x' } })).statusCode, 401, m + ' ' + p);
    assert.strictEqual((await call(m, p, { token: 'nope', params: { id: 'x' } })).statusCode, 401);
  }
});

test('create: validates, derives id and defaults, returns 201 and rejects duplicates', async () => {
  const bad = await call('POST', '/api/admin/products', { body: valid({ price: 'abc' }) });
  assert.strictEqual(bad.statusCode, 400);
  const evilImg = await call('POST', '/api/admin/products', { body: valid({ image: 'javascript:alert(1)' }) });
  assert.strictEqual(evilImg.statusCode, 400);
  const noPack = await call('POST', '/api/admin/products', { body: valid({ title: 'Quote Only', price: 'From $3.00' }) });
  assert.strictEqual(noPack.statusCode, 400);
  assert.match(noPack.body.error, /variant/);

  const ok = await call('POST', '/api/admin/products', { body: valid() });
  assert.strictEqual(ok.statusCode, 201);
  assert.strictEqual(ok.body.id, 'spotify-premium');
  assert.strictEqual(ok.body.visible, true);
  assert.strictEqual(ok.body.inStock, true);
  assert.strictEqual((await call('POST', '/api/admin/products', { body: valid() })).statusCode, 409);
});

test('create with variants derives the card price from the cheapest variant', async () => {
  const res = await call('POST', '/api/admin/products', { body: valid({ title: 'Disney Plus', price: 'ignored', variants: [{ title: '12 months', price: '90 TND' }, { title: '1 month', price: '12 TND' }] }) });
  assert.strictEqual(res.statusCode, 201);
  assert.strictEqual(res.body.price, 'From 12 TND');
});

test('PUT replaces fields, keeps the id, rejects invalid data', async () => {
  const res = await call('PUT', '/api/admin/products/:id', { params: { id: 'spotify-premium' }, body: valid({ id: 'hacked', title: 'Spotify Family', price: '$14.99' }) });
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.id, 'spotify-premium');
  assert.strictEqual(res.body.title, 'Spotify Family');
  assert.strictEqual((await call('PUT', '/api/admin/products/:id', { params: { id: 'spotify-premium' }, body: valid({ category: 'nope' }) })).statusCode, 400);
  assert.strictEqual((await call('PUT', '/api/admin/products/:id', { params: { id: 'missing' }, body: valid() })).statusCode, 404);
});

test('hidden products disappear from the public list but stay in the admin list', async () => {
  const hide = await call('PATCH', '/api/admin/products/:id', { params: { id: 'spotify-premium' }, body: { visible: false } });
  assert.strictEqual(hide.statusCode, 200);
  assert.strictEqual(hide.body.visible, false);
  const pub = await call('GET', '/api/products', { token: null });
  const admin = await call('GET', '/api/admin/products');
  assert.ok(!pub.body.some(p => p.id === 'spotify-premium'));
  assert.ok(admin.body.some(p => p.id === 'spotify-premium' && p.visible === false));
  assert.strictEqual((await call('PATCH', '/api/admin/products/:id', { params: { id: 'spotify-premium' }, body: { visible: 'yes' } })).statusCode, 400);
  await call('PATCH', '/api/admin/products/:id', { params: { id: 'spotify-premium' }, body: { visible: true } });
  assert.ok((await call('GET', '/api/products', { token: null })).body.some(p => p.id === 'spotify-premium'));
});

test('existing PATCH behaviour is unchanged (stock toggle)', async () => {
  const res = await call('PATCH', '/api/admin/products/:id', { params: { id: 'spotify-premium' }, body: { inStock: false } });
  assert.strictEqual(res.body.inStock, false);
});

test('delete removes the product and 404s afterwards', async () => {
  assert.strictEqual((await call('DELETE', '/api/admin/products/:id', { params: { id: 'spotify-premium' } })).statusCode, 200);
  assert.strictEqual((await call('DELETE', '/api/admin/products/:id', { params: { id: 'spotify-premium' } })).statusCode, 404);
  assert.ok(!(await call('GET', '/api/admin/products')).body.some(p => p.id === 'spotify-premium'));
});

const iso = days => new Date(Date.now() - days * 86400000).toISOString();

test('stats: revenue counts Paid and Completed orders per currency, plus charts and alerts', async () => {
  stores.Order.push(
    { orderId: '#1', status: 'Completed', total: '$10.00', payment: 'D17', createdAt: iso(0), items: [{ title: 'Bot', qty: 2 }] },
    { orderId: '#2', status: 'Paid', total: '15 TND + $5.00', payment: 'Binance', createdAt: iso(3), items: [{ title: 'Bot', qty: 1 }, { title: 'Nitro', qty: 1 }] },
    { orderId: '#3', status: 'Pending', total: '$99.00', payment: 'D17', createdAt: iso(2), items: [{ title: 'Nitro', qty: 1 }] },
    { orderId: '#4', status: 'Cancelled', total: '$50.00', payment: 'D17', createdAt: iso(1), items: [{ title: 'Bot', qty: 9 }] }
  );
  const res = await call('GET', '/api/admin/stats');
  const s = res.body;
  assert.strictEqual(s.totalOrders, 4);
  assert.deepStrictEqual(s.byStatus, { Pending: 1, Paid: 1, Completed: 1, Cancelled: 1 });
  assert.strictEqual(s.revenue.day, '$10.00');
  assert.strictEqual(s.revenue.week, '$15.00 + 15 TND');
  assert.strictEqual(s.stalePending, 1);
  assert.strictEqual(s.daily.length, 30);
  assert.strictEqual(s.daily.reduce((n, d) => n + d.orders, 0), 3);
  assert.deepStrictEqual(s.topProducts[0], { title: 'Bot', qty: 3 });
  assert.deepStrictEqual(s.payments[0], { method: 'D17', count: 2 });
  assert.strictEqual((await call('GET', '/api/admin/stats', { token: null })).statusCode, 401);
});

test('pulse returns the live counters', async () => {
  const res = await call('GET', '/api/admin/pulse');
  assert.deepStrictEqual(Object.keys(res.body).sort(), ['lastClientReply', 'openTickets', 'orders', 'pendingOrders', 'pendingReviews', 'tickets']);
  assert.strictEqual((await call('GET', '/api/admin/pulse', { token: null })).statusCode, 401);
});

test('reviews moderation: legacy reviews read as approved, status can be changed, invalid status refused', async () => {
  stores.Review.push({ _id: 'r1', name: 'Old', product: 'P', text: 'legacy review', rating: 5, createdAt: iso(5) },
    { _id: 'r2', name: 'New', product: 'P', text: 'fresh review', rating: 4, status: 'pending', createdAt: iso(1) });
  const list = (await call('GET', '/api/admin/reviews')).body;
  assert.strictEqual(list.find(r => r.id === 'r1').status, 'approved');
  assert.strictEqual(list.find(r => r.id === 'r2').status, 'pending');
  assert.strictEqual((await call('PATCH', '/api/admin/reviews/:id', { params: { id: 'r2' }, body: { status: 'nope' } })).statusCode, 400);
  const ok = await call('PATCH', '/api/admin/reviews/:id', { params: { id: 'r2' }, body: { status: 'approved' } });
  assert.deepStrictEqual(ok.body, { id: 'r2', status: 'approved' });
  assert.strictEqual((await call('PATCH', '/api/admin/reviews/:id', { params: { id: 'missing' }, body: { status: 'hidden' } })).statusCode, 404);
  assert.strictEqual((await call('GET', '/api/admin/reviews', { token: null })).statusCode, 401);
});

test('audit log records admin actions and is readable newest first', async () => {
  const before = stores.AuditLog.length;
  await call('PATCH', '/api/admin/reviews/:id', { params: { id: 'r2' }, body: { status: 'hidden' } });
  assert.strictEqual(stores.AuditLog.length, before + 1);
  assert.strictEqual(stores.AuditLog[before].action, 'review_hidden');
  assert.strictEqual(stores.AuditLog[before].ip, '1.1.1.1');
  const res = await call('GET', '/api/admin/audit');
  assert.ok(Array.isArray(res.body) && res.body.some(r => r.action === 'review_hidden'));
  assert.strictEqual((await call('GET', '/api/admin/audit', { token: null })).statusCode, 401);
});

test('user detail returns the profile, orders, tickets and total spent', async () => {
  stores.User.push({ discordId: 'u1', username: 'alice', globalName: 'Alice', lastLogin: iso(1), isBlocked: false });
  stores.Order.push({ orderId: '#9', userId: 'u1', status: 'Completed', total: '$7.00', createdAt: iso(1), items: [] });
  stores.Ticket.push({ ticketId: 'TCK-9', userId: 'u1', subject: 'Hi', status: 'Open', createdAt: iso(1) });
  const res = await call('GET', '/api/admin/users/:discordId', { params: { discordId: 'u1' } });
  assert.strictEqual(res.body.user.username, 'alice');
  assert.strictEqual(res.body.orders.length, 1);
  assert.strictEqual(res.body.tickets[0].ticketId, 'TCK-9');
  assert.strictEqual(res.body.spent, '$7.00');
  assert.strictEqual((await call('GET', '/api/admin/users/:discordId', { params: { discordId: 'nobody' } })).statusCode, 404);
});

test('export returns every collection and is itself audited', async () => {
  const before = stores.AuditLog.length;
  const res = await call('GET', '/api/admin/export');
  assert.deepStrictEqual(Object.keys(res.body).sort(), ['exportedAt', 'hotOffers', 'orders', 'products', 'reviews', 'tickets', 'users']);
  assert.ok(res.body.orders.length >= 5 && res.body.users.length >= 1);
  assert.strictEqual(stores.AuditLog[before].action, 'export');
  assert.strictEqual((await call('GET', '/api/admin/export', { token: null })).statusCode, 401);
});

test('an active offer price becomes the store price for products without variants', async () => {
  const variantId = stores.Product.find(p => p.variants && p.variants.length).id;
  stores.Meta.push({ key: 'hot-offers', value: JSON.stringify({ ctaUrl: '/store', items: [
    { productId: 'gta-key', price: '24 TND', active: true },
    { productId: variantId, price: '1 TND', active: true }
  ] }) });
  const list = (await call('GET', '/api/products', { token: null })).body;
  assert.strictEqual(list.find(p => p.id === 'gta-key').price, '24 TND');
  assert.notStrictEqual(list.find(p => p.id === variantId).price, '1 TND');
  stores.Meta.length = 0;
  const reset = (await call('GET', '/api/products', { token: null })).body;
  assert.strictEqual(reset.find(p => p.id === 'gta-key').price, '$14.00');
});

test('tickets: one open ticket per client, and both sides can reply', async () => {
  const token = 'user-token';
  stores.User.push({ discordId: 'client-1', username: 'client' });
  const body = { subject: 'No code', message: 'I did not receive my code' };
  const first = await call('POST', '/api/tickets', { token, body });
  assert.strictEqual(first.statusCode, 201);
  assert.strictEqual((await call('POST', '/api/tickets', { token, body })).statusCode, 409);

  const params = { ticketId: first.body.ticket.ticketId };
  const mine = await call('POST', '/api/tickets/:ticketId/replies', { token, params, body: { message: 'Any news?' } });
  assert.strictEqual(mine.statusCode, 201);
  assert.strictEqual(mine.body.replies[0].from, 'client');
  assert.strictEqual(mine.body.awaitingReply, true);

  const staff = await call('POST', '/api/admin/tickets/:ticketId/replies', { params, body: { message: 'Checking' } });
  assert.strictEqual(staff.body.replies[1].from, 'admin');
  assert.strictEqual(staff.body.awaitingReply, false);

  await call('PATCH', '/api/admin/tickets/:ticketId', { params, body: { status: 'Closed' } });
  assert.strictEqual((await call('POST', '/api/tickets/:ticketId/replies', { token, params, body: { message: 'Hello' } })).statusCode, 409);
  assert.strictEqual((await call('POST', '/api/tickets', { token, body })).statusCode, 201);
});
