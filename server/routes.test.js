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
  };
}
function wrapRow(r) {
  return {
    variants: r.variants, get id() { return r.id; },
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
  jsonwebtoken: { sign: () => 'tok', verify: token => { if (token === 'admin-token') return { role: 'admin' }; throw new Error('bad'); } },
  express: Object.assign(() => {
    const app = { disable() {}, set() {}, use() {}, listen(port, cb) { if (cb) cb(); } };
    ['get', 'post', 'put', 'patch', 'delete'].forEach(m => { app[m] = (path, ...handlers) => routes.push({ method: m.toUpperCase(), path, handlers }); });
    return app;
  }, { json: () => () => {} }),
  mongoose: {
    connect: () => Promise.resolve(),
    connection: { readyState: 1 },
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
