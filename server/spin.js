// Spin & Win: keys, odds and draws all live on the server so the browser cannot cheat.
const crypto = require('crypto');
const { postToWebhook, escapeMarkdown, isValidWebhookUrl, createRateLimiter } = require('./webhook');

const { spinPercent } = require('./coupons');

const p = (id, top, label, color, weight, kind = 'prize') => ({ id, top, label, color, weight, kind, image: '' });
const DEFAULT_PRIZES = [p('off5', '5%', 'OFF', '#22c55e', 25), p('off10', '10%', 'OFF', '#2dd4bf', 15), p('off15', '15%', 'OFF', '#38bdf8', 8),
  p('off20', '20%', 'OFF', '#c084fc', 4), p('gift', '🎁', 'FREE GIFT', '#facc15', 2), p('again', '+1', 'SPIN', '#00ff52', 6, 'spin'), p('lose', '✕', 'TRY AGAIN', '#94a3b8', 40, 'none')];
const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const prizeName = x => (x.top && x.label === 'OFF' ? x.top + ' OFF' : x.label);

function preparePrizes(list) {
  if (!Array.isArray(list) || !list.length || list.length > 16) return { error: 'Use between 1 and 16 prizes' };
  const prizes = list.map(x => ({
    id: cut(x && x.id, 40) || crypto.randomBytes(6).toString('hex'), top: cut(x && x.top, 6), label: cut(x && x.label, 30),
    color: /^#[0-9a-f]{6}$/i.test(x && x.color) ? x.color : '#818cf8', weight: Number(x && x.weight),
    kind: ['prize', 'spin', 'none'].includes(x && x.kind) ? x.kind : 'prize',
    image: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x && x.image) && x.image.length < 40000 ? x.image : ''
  }));
  if (prizes.some(x => !x.label || !Number.isFinite(x.weight) || x.weight < 0 || x.weight > 100000)) return { error: 'Every prize needs a name and a weight of 0 or more' };
  if (prizes.some(x => { const m = /(\d+)\s*%\s*OFF/i.exec(x.top + ' ' + x.label); return x.kind === 'prize' && m && (Number(m[1]) < 1 || Number(m[1]) > 90); })) return { error: 'Discount prizes must be between 1% and 90%' };
  return { prizes };
}

// Weighted draw with two decimals of precision.
function pick(prizes, random = crypto.randomInt) {
  const w = prizes.map(x => Math.round(x.weight * 100));
  const total = w.reduce((a, b) => a + b, 0);
  if (!total) return null;
  let r = random(total);
  return prizes.find((x, i) => (r -= w[i]) < 0);
}

function buildSpinPayload(win) {
  const date = new Date(win.date).toLocaleString('en-GB', { timeZone: 'Africa/Tunis', dateStyle: 'short', timeStyle: 'short' });
  const text = content => ({ type: 10, content });
  return { flags: 32768, allowed_mentions: { parse: [] }, components: [{ type: 17, accent_color: 0x00ff52, components: [
    text('## <:gifts:1425140501027229757> New Spin Winner'), { type: 14, divider: true, spacing: 1 },
    text(['<:st:1425140543259672748> **Winner**\n' + escapeMarkdown(win.name) + (win.username ? ' (@' + escapeMarkdown(win.username) + ')' : ''),
      '<:emoji_72:1484736860797534249> **Discord ID**\n' + (win.discordId || '—'),
      '<:gifts:1425140501027229757> **Prize**\n' + escapeMarkdown(win.prize),
      ...(win.coupon ? ['🎟️ **Coupon**\n' + win.coupon] : []),
      '🔑 **Spin key**\n' + win.code.slice(0, 7) + '-••••',
      '<:refresh:1425166231765258400> **Spins left**\n' + win.left,
      '🕒 **Date**\n' + date].join('\n\n')),
    { type: 14, divider: true, spacing: 1 }, text('-# Forest Service • Spin & Win')
  ] }] };
}

function register(app, { mongoose, Meta, requireUser, requireAdminAuth, wrap, audit, webhookUrl, coupons }) {
  const Key = mongoose.model('SpinKey', new mongoose.Schema({ code: { type: String, unique: true, required: true }, uses: Number, left: Number, createdAt: { type: Date, default: Date.now } }));
  const Win = mongoose.model('SpinWin', new mongoose.Schema({ userId: { type: String, index: true }, name: String, prize: String, code: String, coupon: String, notified: { type: Boolean, default: false }, createdAt: { type: Date, default: Date.now } }));
  const readPrizes = async () => {
    const doc = await Meta.findOne({ key: 'spin-prizes' });
    try { return JSON.parse(doc.value); } catch (e) { return DEFAULT_PRIZES; }
  };
  const publicPrize = ({ weight, ...rest }) => rest;
  const win = w => ({ prize: w.prize, name: w.name, code: w.code, coupon: w.coupon || '', date: w.createdAt, notified: w.notified });

  app.get('/api/spin', requireUser, wrap(async (req, res) => {
    const wins = await Win.find({ userId: req.user.discordId }).sort({ createdAt: -1 }).limit(30).lean();
    res.json({ prizes: (await readPrizes()).filter(x => x.weight > 0).map(publicPrize), wins: wins.map(win) });
  }));

  app.post('/api/spin', createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30 }), requireUser, wrap(async (req, res) => {
    const code = cut(req.body && req.body.code, 20).toUpperCase();
    const prizes = await readPrizes();
    const prize = pick(prizes);
    if (!prize) return res.status(409).json({ error: 'Spinning is closed right now' });
    // Atomic: two clicks at once can never spend the same spin twice.
    let key = code && await Key.findOneAndUpdate({ code, left: { $gt: 0 } }, { $inc: { left: -1 } }, { new: true });
    if (!key) return res.status(400).json({ error: 'This key is wrong or has no spins left' });
    if (prize.kind === 'spin') key = await Key.findOneAndUpdate({ code }, { $inc: { left: 1 } }, { new: true });
    const u = req.user, google = String(u.discordId).startsWith('g:');
    const name = u.globalName || u.username;
    // The coupon is created before answering, so the winner sees the code right away.
    let coupon = '';
    const percent = spinPercent(prize);
    if (percent) {
      try { coupon = await coupons.issueSpin(percent, u.discordId, name); }
      catch (err) {
        console.error('Spin coupon failed:', err.message);
        await Key.findOneAndUpdate({ code }, { $inc: { left: 1 } }); // give the spin back
        return res.status(503).json({ error: 'Your reward could not be created. Your spin was not used, please try again.' });
      }
    }
    res.json({ prize: publicPrize(prize), name: prizeName(prize), left: key.left, coupon });
    if (prize.kind !== 'prize') return;
    try {
      const saved = await Win.create({ userId: u.discordId, name, prize: prizeName(prize), code, coupon });
      if (!isValidWebhookUrl(webhookUrl)) return;
      await postToWebhook(buildSpinPayload({ name, username: google ? '' : u.username, discordId: google ? '' : u.discordId, prize: prizeName(prize), code, left: key.left, coupon, date: new Date() }), webhookUrl + '?with_components=true');
      await Win.updateOne({ _id: saved._id }, { $set: { notified: true } });
    } catch (err) { console.error('Spin win follow-up failed:', err.message); }
  }));

  app.get('/api/admin/spin', requireAdminAuth, wrap(async (req, res) => {
    const [keys, wins] = await Promise.all([Key.find().sort({ createdAt: -1 }).limit(100).lean(), Win.find().sort({ createdAt: -1 }).limit(50).lean()]);
    res.json({ prizes: await readPrizes(), keys: keys.map(k => ({ code: k.code, uses: k.uses, left: k.left })), wins: wins.map(win) });
  }));

  app.put('/api/admin/spin/prizes', requireAdminAuth, wrap(async (req, res) => {
    const { prizes, error } = preparePrizes(req.body && req.body.prizes);
    if (error) return res.status(400).json({ error });
    await Meta.findOneAndUpdate({ key: 'spin-prizes' }, { value: JSON.stringify(prizes) }, { upsert: true });
    audit(req, 'spin_prizes', 'spin', prizes.length + ' prizes');
    res.json({ prizes });
  }));

  app.post('/api/admin/spin/keys', requireAdminAuth, wrap(async (req, res) => {
    const uses = Number(req.body && req.body.uses);
    if (!Number.isInteger(uses) || uses < 1 || uses > 20) return res.status(400).json({ error: 'Spins per key: 1 to 20' });
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const r = Array.from({ length: 8 }, () => A[crypto.randomInt(32)]).join('');
    const code = 'FS-' + r.slice(0, 4) + '-' + r.slice(4);
    await Key.create({ code, uses, left: uses });
    audit(req, 'spin_key_create', code.slice(0, 7), uses + ' spin(s)');
    res.status(201).json({ code, uses, left: uses });
  }));

  app.delete('/api/admin/spin/keys/:code', requireAdminAuth, wrap(async (req, res) => {
    await Key.deleteOne({ code: String(req.params.code) });
    audit(req, 'spin_key_delete', req.params.code.slice(0, 7), '');
    res.json({ ok: true });
  }));
}

module.exports = { register, preparePrizes, pick, buildSpinPayload, DEFAULT_PRIZES };
