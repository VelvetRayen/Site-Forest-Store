// Coupons: created by the admin, or won on Spin & Win. Discounts are always computed on the server.
const crypto = require('crypto');
const { parsePrice, formatMinor } = require('./pricing');
const { createRateLimiter } = require('./webhook');

const CODE = /^[A-Z0-9-]{3,24}$/;
const DAY = 24 * 60 * 60 * 1000;
const SPIN_DAYS = 30;
const clean = v => String(v == null ? '' : v).trim().toUpperCase().slice(0, 24);

// "$5.00 + 16 TND" minus 10% -> "$4.50 + 14.40 TND"
function applyDiscount(total, percent) {
  return String(total).split(' + ').map(part => {
    const { minor, currency } = parsePrice(part);
    return formatMinor(Math.round(minor * (100 - percent) / 100), currency);
  }).join(' + ');
}

// The percentage of a spin prize such as "5% OFF", or 0 for gifts and extra spins.
function spinPercent(prize) {
  const m = /(\d{1,2})\s*%\s*OFF/i.exec((prize.top || '') + ' ' + (prize.label || ''));
  return prize.kind === 'prize' && m ? Number(m[1]) : 0;
}

function register(app, { mongoose, requireUser, requireAdminAuth, wrap, audit, priceItems }) {
  const Coupon = mongoose.model('Coupon', new mongoose.Schema({
    code: { type: String, unique: true, required: true }, percent: Number, source: String,
    maxUses: Number, left: Number, active: Boolean, ownerId: String, ownerName: String,
    expiresAt: Date, createdAt: { type: Date, default: Date.now }
  }));

  async function usable(code, userId) {
    const c = CODE.test(code) && await Coupon.findOne({ code });
    if (!c || !c.active || (c.ownerId && c.ownerId !== userId)) return { error: 'This coupon code is not valid' };
    if (c.expiresAt && new Date(c.expiresAt) < new Date()) return { error: 'This coupon has expired' };
    if (!(c.left > 0)) return { error: 'This coupon has already been used' };
    return { coupon: c };
  }

  // Atomic: two orders at once can never spend the same use.
  async function claim(raw, userId) {
    const code = clean(raw);
    const found = await usable(code, userId);
    if (found.error) return found;
    const coupon = await Coupon.findOneAndUpdate({ code, active: true, left: { $gt: 0 } }, { $inc: { left: -1 } }, { new: true });
    return coupon ? { coupon } : { error: 'This coupon has already been used' };
  }
  const release = code => Coupon.updateOne({ code }, { $inc: { left: 1 } });

  async function issueSpin(percent, userId, ownerName) {
    const code = 'SPIN' + percent + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    await Coupon.create({ code, percent, source: 'spin', maxUses: 1, left: 1, active: true, ownerId: userId, ownerName, expiresAt: new Date(Date.now() + SPIN_DAYS * DAY) });
    return code;
  }

  const json = c => ({ code: c.code, percent: c.percent, source: c.source, maxUses: c.maxUses, left: c.left, active: c.active, owner: c.ownerName || '', expiresAt: c.expiresAt || null });

  app.post('/api/coupons/check', createRateLimiter({ windowMs: 10 * 60 * 1000, max: 40 }), requireUser, wrap(async (req, res) => {
    const { coupon, error } = await usable(clean(req.body && req.body.code), req.user.discordId);
    if (error) return res.status(400).json({ error });
    const computed = await priceItems(req.body.items, req.body.currency);
    if (computed.error) return res.status(400).json({ error: computed.error });
    res.json({ code: coupon.code, percent: coupon.percent, subtotal: computed.total, total: applyDiscount(computed.total, coupon.percent) });
  }));

  app.get('/api/admin/coupons', requireAdminAuth, wrap(async (req, res) => {
    res.json((await Coupon.find().sort({ createdAt: -1 }).limit(300).lean()).map(json));
  }));

  app.post('/api/admin/coupons', requireAdminAuth, wrap(async (req, res) => {
    const body = req.body || {};
    const code = clean(body.code), percent = Number(body.percent), maxUses = Number(body.maxUses), days = Number(body.days || 0);
    if (!CODE.test(code)) return res.status(400).json({ error: 'Code: 3 to 24 letters, numbers or dashes' });
    if (!Number.isInteger(percent) || percent < 1 || percent > 90) return res.status(400).json({ error: 'Discount: 1 to 90%' });
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100000) return res.status(400).json({ error: 'Uses: 1 to 100000' });
    if (!Number.isInteger(days) || days < 0 || days > 365) return res.status(400).json({ error: 'Days: 0 (no expiry) to 365' });
    if (await Coupon.findOne({ code })) return res.status(409).json({ error: 'This code already exists' });
    const c = await Coupon.create({ code, percent, source: 'admin', maxUses, left: maxUses, active: true, expiresAt: days ? new Date(Date.now() + days * DAY) : null });
    audit(req, 'coupon_create', code, percent + '% x' + maxUses);
    res.status(201).json(json(c));
  }));

  app.patch('/api/admin/coupons/:code', requireAdminAuth, wrap(async (req, res) => {
    const c = await Coupon.findOneAndUpdate({ code: clean(req.params.code) }, { $set: { active: !!(req.body && req.body.active) } }, { new: true });
    if (!c) return res.status(404).json({ error: 'Coupon not found' });
    audit(req, 'coupon_update', c.code, c.active ? 'enabled' : 'disabled');
    res.json(json(c));
  }));

  app.delete('/api/admin/coupons/:code', requireAdminAuth, wrap(async (req, res) => {
    const code = clean(req.params.code);
    await Coupon.deleteOne({ code });
    audit(req, 'coupon_delete', code, '');
    res.json({ ok: true });
  }));

  return { claim, release, issueSpin };
}

module.exports = { register, applyDiscount, spinPercent };
