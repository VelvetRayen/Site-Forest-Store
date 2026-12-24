'use strict';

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

function register(app, { Meta, requireAdminAuth, wrap, audit }) {
  const read = async () => {
    const doc = await Meta.findOne({ key: KEY });
    try { return doc ? JSON.parse(doc.value) : DEFAULTS; } catch (e) { return DEFAULTS; }
  };
  const send = wrap(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items: await read() });
  });

  app.get('/api/forfaits', send);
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
