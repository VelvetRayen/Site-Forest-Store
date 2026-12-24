'use strict';

const crypto = require('crypto');

const PAYMENTS = ['D17', 'Binance'];
const OPERATORS = ['Ooredoo', 'Orange', 'Tunisie Telecom'];

const KEY = 'forfaits';
const DEFAULTS = [
  { id: 'starter', name: 'STARTER', gb: '4', price: '8.000' },
  { id: 'standard', name: 'STANDARD', gb: '25', price: '24.000' },
  { id: 'popular', name: 'POPULAR', gb: '42', price: '50.000' },
  { id: 'turbo', name: 'TURBO', gb: '75', price: '54.000' },
  { id: 'max', name: 'MAX POWER', gb: '100', price: '58.010' }
];

function prepare(body) {
  const list = body && Array.isArray(body.items) ? body.items : [];
  const items = [];
  for (const base of DEFAULTS) {
    const sent = list.find(i => i && i.id === base.id) || {};
    const gb = String(sent.gb == null ? '' : sent.gb).trim();
    const price = String(sent.price == null ? '' : sent.price).trim().replace(',', '.');
    if (!/^[1-9]\d{0,3}$/.test(gb)) return { error: base.name + ': GB must be a whole number' };
    if (!/^\d{1,4}(\.\d{1,3})?$/.test(price) || !(Number(price) > 0)) return { error: base.name + ': invalid price' };
    items.push({ id: base.id, name: base.name, gb, price: Number(price).toFixed(3) });
  }
  return { items };
}

function register(app, { Meta, requireAdminAuth, wrap, audit, Order, requireUser, orderLimiter, publicOrder, notifyOrder }) {
  const read = async () => {
    const doc = await Meta.findOne({ key: KEY });
    try { return doc ? JSON.parse(doc.value) : DEFAULTS; } catch (e) { return DEFAULTS; }
  };
  const send = wrap(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items: await read() });
  });

  app.get('/api/forfaits', send);

  app.post('/api/forfaits/orders', orderLimiter, requireUser, wrap(async (req, res) => {
    const body = req.body || {};
    const key = body.idempotencyKey;
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(key)) return res.status(400).json({ error: 'Invalid idempotencyKey' });
    const userId = req.user.discordId;
    const existing = await Order.findOne({ userId, idempotencyKey: key });
    if (existing) return res.status(200).json({ ok: true, order: publicOrder(existing) });

    if (!PAYMENTS.includes(body.payment)) return res.status(400).json({ error: 'Invalid payment method' });
    if (!OPERATORS.includes(body.operator)) return res.status(400).json({ error: 'Invalid operator' });
    const phone = String(body.phone || '');
    if (!/^\+216\d{8}$/.test(phone)) return res.status(400).json({ error: 'Invalid phone number' });
    const forfait = (await read()).find(i => i.name === body.name);
    if (!forfait) return res.status(400).json({ error: 'Unknown forfait' });

    // The price comes from the server. Only Ooredoo prices are known.
    const total = body.operator === 'Ooredoo' ? forfait.price + ' TND' : 'Prix à confirmer';
    const discord = String(userId).startsWith('g:') ? '' : userId;
    const fields = {
      userId, idempotencyKey: key, phone, total, payment: body.payment,
      customerName: req.user.globalName || req.user.username,
      discordUsername: discord ? req.user.username : '', discordId: discord,
      email: req.user.email || '',
      items: [{ productId: 'forfait-' + forfait.id, title: 'Forfait ' + body.operator + ' ' + forfait.name + ' ' + forfait.gb + ' GB', variant: '', qty: 1, price: total, lineTotal: total }]
    };
    let order = null;
    for (let attempt = 0; attempt < 5 && !order; attempt++) {
      try {
        order = await Order.create(Object.assign({ orderId: '#ORD-' + crypto.randomInt(100000, 1000000) }, fields));
      } catch (err) {
        if (!(err && err.code === 11000)) throw err;
        const winner = await Order.findOne({ userId, idempotencyKey: key });
        if (winner) return res.status(200).json({ ok: true, order: publicOrder(winner) });
      }
    }
    if (!order) return res.status(500).json({ error: 'Could not generate an order id, please try again' });
    res.status(201).json({ ok: true, order: publicOrder(order) });
    notifyOrder(order).catch(err => console.error('notify error:', err.message));
  }));
  app.get('/api/admin/forfaits', requireAdminAuth, send);
  app.put('/api/admin/forfaits', requireAdminAuth, wrap(async (req, res) => {
    const { items, error } = prepare(req.body);
    if (error) return res.status(400).json({ error });
    await Meta.findOneAndUpdate({ key: KEY }, { value: JSON.stringify(items) }, { upsert: true });
    audit(req, 'forfaits_update', KEY, '');
    res.json({ items });
  }));
}

module.exports = { register };
