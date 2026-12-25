require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { sendOrderNotification, sendTicketNotification, sendOfferNotification, isValidWebhookUrl, createRateLimiter } = require('./webhook');
const { applyDiscount } = require('./coupons');
const { buildStats, sumTotals } = require('./stats');
const { computeOrder, isValidPriceLabel, startingPrice, startingUsd, withStartingPrice, validateProduct, prepareProduct } = require('./pricing');
const CATALOG = require('./catalog.json');
const DEFAULT_REVIEWS = require('./default-reviews.json');

const app = express();
app.disable('x-powered-by');
// Prize logos make this one body larger than the rest.
const smallJson = express.json({ limit: '20kb' }), prizeJson = express.json({ limit: '700kb' });
app.use((req, res, next) => (req.path === '/api/admin/spin/prizes' ? prizeJson : smallJson)(req, res, next));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.headers.authorization) res.setHeader('Cache-Control', 'no-store');
  next();
});
// Browsers send the Origin without a trailing slash, so strip it from the configured values.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(o => o.trim().replace(/\/+$/, '')).filter(Boolean);
// Behind Render's proxy every request would otherwise share one IP and one rate-limit bucket.
if (/^\d+$/.test(process.env.TRUST_PROXY || '')) app.set('trust proxy', Number(process.env.TRUST_PROXY));
else if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
else if (process.env.RENDER) app.set('trust proxy', 1);
// Fail closed: with no ALLOWED_ORIGINS in production, cross-origin browser requests are refused.
const IS_PROD = process.env.NODE_ENV === 'production' || !!process.env.RENDER;
let corsOptions;
if (ALLOWED_ORIGINS.length) corsOptions = { origin: ALLOWED_ORIGINS };
else if (IS_PROD) {
  console.error('ALLOWED_ORIGINS is empty in production: every cross-origin request will be blocked. Set it to your site URL.');
  corsOptions = { origin: false };
} else corsOptions = undefined; // local development: allow any origin
app.use(cors(corsOptions));

const { MONGODB_URI, ADMIN_API_KEY, ADMIN_PASSWORD, JWT_SECRET, DISCORD_CLIENT_ID, DISCORD_WEBHOOK_URL, DISCORD_OFFERS_WEBHOOK_URL, GOOGLE_CLIENT_ID } = process.env;
const PORT = process.env.PORT || 5000;
// Where the "Order now" button of the Discord offer message leads.
const SITE_URL = process.env.SITE_URL || 'https://foreststore.netlify.app/';
['MONGODB_URI', 'ADMIN_API_KEY', 'ADMIN_PASSWORD', 'JWT_SECRET', 'DISCORD_CLIENT_ID'].forEach(name => {
  if (!process.env[name]) {
    console.error('Missing ' + name + ' in your .env file. Copy .env.example to .env and fill it in.');
    process.exit(1);
  }
});

const PAYMENTS = ['D17', 'Binance', 'Discord Credit', 'Ooredoo'];
const ORDER_STATUSES = ['Pending', 'Paid', 'Completed', 'Cancelled'];
const REVIEW_STATUSES = ['pending', 'approved', 'hidden'];
const MAX_NOTIFY_ATTEMPTS = 10;

mongoose.connect(MONGODB_URI).then(seedIfEmpty).catch(err => console.error('MongoDB error:', err.message));

// Google accounts share the `discordId` key (as "g:<Google sub>") so orders, tickets,
// reviews and blocking work for them without migrating the database.
const isGoogleId = id => String(id).startsWith('g:');
const discordOnly = (id, value) => isGoogleId(id) ? '' : value;

/* ---------- models ---------- */
const Product = mongoose.model('Product', new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  title: String, category: String, subCategory: String, price: String, badge: String,
  priceUsd: String, inStock: Boolean, visible: { type: Boolean, default: true }, image: String, icon: String, desc: String, features: [String],
  variants: [{ title: String, price: String, priceUsd: String, originalPrice: String }]
}));

const User = mongoose.model('User', new mongoose.Schema({
  discordId: { type: String, unique: true, required: true },
  username: String, globalName: String, avatar: String, email: String,
  lastLogin: { type: Date, default: Date.now },
  isBlocked: { type: Boolean, default: false }
}));

const orderSchema = new mongoose.Schema({
  orderId: { type: String, unique: true, required: true },
  idempotencyKey: String,
  userId: { type: String, index: true, required: true },
  customerName: String, discordUsername: String, discordId: String, email: String, phone: String,
  items: [{ productId: String, title: String, variant: String, qty: Number, price: String, lineTotal: String }],
  total: String,
  subtotal: String,
  coupon: String,
  payment: String,
  status: { type: String, enum: ORDER_STATUSES, default: 'Pending' },
  notified: { type: Boolean, default: false },
  notifying: { type: Boolean, default: false },
  notifyingAt: Date,
  notifyAttempts: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, index: true }
});
orderSchema.index({ notified: 1, notifyAttempts: 1 });
// A retried checkout (same key) can never create a second order for the same customer.
orderSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
const Order = mongoose.model('Order', orderSchema);

const Ticket = mongoose.model('Ticket', new mongoose.Schema({
  ticketId: { type: String, unique: true, required: true },
  userId: { type: String, index: true, required: true },
  username: String, discordId: String, email: String,
  subject: String, message: String,
  replies: [{ text: String, from: { type: String, enum: ['admin', 'client'], default: 'admin' }, date: { type: Date, default: Date.now } }],
  awaitingReply: { type: Boolean, default: false },
  clientReplyAt: Date,
  status: { type: String, enum: ['Open', 'Closed'], default: 'Open' },
  notified: { type: Boolean, default: false },
  notifying: { type: Boolean, default: false },
  notifyingAt: Date,
  notifyAttempts: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, index: true }
}));

const reviewSchema = new mongoose.Schema({
  userId: String, name: String, role: { type: String, default: 'Client' }, product: String, productId: String,
  text: String, rating: Number, dateLabel: String, createdAt: { type: Date, default: Date.now },
  status: { type: String, enum: REVIEW_STATUSES }
});
// One review per customer per product (imported default reviews have no userId and are exempt).
reviewSchema.index({ userId: 1, product: 1 }, { unique: true, partialFilterExpression: { userId: { $type: 'string' } } });
const Review = mongoose.model('Review', reviewSchema);

const AuditLog = mongoose.model('AuditLog', new mongoose.Schema({
  action: String, target: String, detail: String, ip: String, createdAt: { type: Date, default: Date.now, index: true }
}));

const Meta = mongoose.model('Meta', new mongoose.Schema({ key: { type: String, unique: true }, value: String }));

async function seedIfEmpty() {
  if (!(await Product.countDocuments())) {
    const problem = CATALOG.map(validateProduct).find(Boolean);
    if (problem) { console.error('catalog.json is invalid, not seeding: ' + problem); return; }
    await Product.insertMany(CATALOG);
    console.log('Catalog seeded (' + CATALOG.length + ' products).');
  }
  if (!(await Meta.findOne({ key: 'reviews-seeded' }))) {
    if (!(await Review.countDocuments())) {
      await Review.insertMany(DEFAULT_REVIEWS.map((r, i) => ({
        name: r.name, role: r.role, product: r.product, text: r.text, rating: r.rating, status: 'approved',
        dateLabel: r.date, createdAt: new Date(Date.now() - i * 86400000)
      })));
    }
    await Meta.create({ key: 'reviews-seeded', value: '1' });
  }
}

/* ---------- helpers ---------- */
const wrap = fn => (req, res) => fn(req, res).catch(err => {
  console.error(req.method + ' ' + req.path + ' failed:', err.message);
  if (!res.headersSent) res.status(500).json({ error: 'Server error' });
});

function clean(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Like clean() but keeps paragraph breaks (used for ticket messages).
function cleanMultiline(value, max) {
  return String(value == null ? '' : value)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function audit(req, action, target, detail) {
  AuditLog.create({ action, target: clean(target, 80), detail: clean(detail, 200), ip: req.ip, createdAt: new Date() })
    .catch(err => console.error('audit failed:', err.message));
}

const norm = v => String(v == null ? '' : v).trim().toLowerCase();

function safeCompare(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function requireApiKey(req, res, next) {
  const key = req.headers['x-api-key'];
  if (!key || !safeCompare(key, ADMIN_API_KEY)) {
    return res.status(401).json({ error: 'Unauthorized: missing or invalid x-api-key header' });
  }
  next();
}

function bearer(req) {
  const header = req.headers['authorization'] || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

function requireAdminAuth(req, res, next) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: 'Unauthorized: missing admin session token' });
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (payload.role !== 'admin') throw new Error('not admin');
    req.admin = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Session expired or invalid, please log in again' });
  }
}

async function requireUser(req, res, next) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: 'Please log in first' });
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (payload.role !== 'user' || !payload.sub) throw new Error('not user');
  } catch (err) {
    return res.status(401).json({ error: 'Session expired or invalid, please log in again' });
  }
  try {
    const user = await User.findOne({ discordId: payload.sub });
    if (!user) return res.status(401).json({ error: 'Session invalid, please log in again' });
    if (user.isBlocked) return res.status(403).json({ error: 'This account is blocked' });
    req.user = user;
    next();
  } catch (err) {
    console.error('requireUser failed:', err.message);
    return res.status(503).json({ error: 'Server temporarily unavailable, please try again' });
  }
}

async function discordGet(path, accessToken) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch('https://discord.com/api' + path, {
      headers: { Authorization: 'Bearer ' + accessToken }, signal: controller.signal
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function orderForWebhook(o) {
  return {
    orderId: o.orderId, items: o.items, total: o.coupon ? o.total + ' (coupon ' + o.coupon + ', before: ' + o.subtotal + ')' : o.total, payment: o.payment,
    date: o.createdAt.toISOString(),
    customer: { name: o.customerName, discordUsername: o.discordUsername, discordId: o.discordId, email: o.email, phone: o.phone }
  };
}

// Atomically "claims" a document before sending, so the retry job, the checkout and the admin
// Resend button can never ping Discord twice for the same order/ticket. A stale claim (crashed
// sender) expires after NOTIFY_LOCK_MS.
const NOTIFY_LOCK_MS = 60 * 1000;
async function claimAndSend(Model, doc, send) {
  if (!isValidWebhookUrl(DISCORD_WEBHOOK_URL)) return false;
  const now = new Date();
  const claimed = await Model.findOneAndUpdate(
    {
      _id: doc._id, notified: false,
      $or: [{ notifying: false }, { notifying: { $exists: false } }, { notifyingAt: { $lt: new Date(now.getTime() - NOTIFY_LOCK_MS) } }]
    },
    { $set: { notifying: true, notifyingAt: now }, $inc: { notifyAttempts: 1 } },
    { new: true }
  );
  if (!claimed) return false;
  try {
    await send(claimed);
    await Model.updateOne({ _id: claimed._id }, { $set: { notified: true, notifying: false } });
    return true;
  } catch (err) {
    console.error('Discord notification failed for ' + (claimed.orderId || claimed.ticketId) + ':', err.message);
    await Model.updateOne({ _id: claimed._id }, { $set: { notifying: false } });
    return false;
  }
}

const notifyOrder = order => claimAndSend(Order, order, o => sendOrderNotification(orderForWebhook(o), DISCORD_WEBHOOK_URL));
const notifyTicket = ticket => claimAndSend(Ticket, ticket, t => sendTicketNotification({
  ticketId: t.ticketId, username: t.username, discordId: t.discordId, email: t.email, subject: t.subject, message: t.message
}, DISCORD_WEBHOOK_URL));

function publicOrder(o) {
  return {
    orderId: o.orderId, items: o.items, total: o.total, subtotal: o.subtotal || '', coupon: o.coupon || '', payment: o.payment, status: o.status,
    date: o.createdAt, notified: o.notified,
    customer: { name: o.customerName, discordUsername: o.discordUsername, discordId: o.discordId, email: o.email, phone: o.phone }
  };
}

const ticketJson = t => ({
  ticketId: t.ticketId, username: t.username, discordId: t.discordId, email: t.email, subject: t.subject,
  message: t.message, status: t.status, date: t.createdAt, notified: t.notified, awaitingReply: !!t.awaitingReply,
  replies: (t.replies || []).map(r => ({ text: r.text, from: r.from || 'admin', date: r.date }))
});

const reviewJson = r => ({
  id: String(r._id), name: r.name, role: r.role, product: r.product, text: r.text, rating: r.rating,
  date: r.createdAt, status: r.status || 'approved'
});

/* ---------- auth ---------- */
const authLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30 });

// The browser sends the Discord access token; we verify it with Discord ourselves.
app.post('/api/auth/discord', authLimiter, wrap(async (req, res) => {
  const accessToken = req.body && req.body.accessToken;
  if (typeof accessToken !== 'string' || accessToken.length < 10 || accessToken.length > 200) {
    return res.status(400).json({ error: 'accessToken is required' });
  }
  const [info, me] = await Promise.all([discordGet('/oauth2/@me', accessToken), discordGet('/users/@me', accessToken)]);
  if (!info || !me || !me.id) {
    console.warn('[auth] Discord rejected the token (expired, revoked or Discord unreachable)');
    return res.status(401).json({ error: 'Discord login could not be verified' });
  }
  if (!info.application || info.application.id !== DISCORD_CLIENT_ID) {
    console.warn('[auth] token belongs to app ' + (info.application && info.application.id) + ' but DISCORD_CLIENT_ID is ' + DISCORD_CLIENT_ID);
    return res.status(401).json({ error: 'Token was not issued for this site' });
  }
  const user = await User.findOneAndUpdate(
    { discordId: String(me.id) },
    Object.assign({ username: me.username, globalName: me.global_name || '', avatar: me.avatar || '', lastLogin: new Date() }, me.email ? { email: me.email } : {}),
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  if (user.isBlocked) {
    console.warn('[auth] blocked user tried to log in: ' + user.discordId);
    return res.status(403).json({ error: 'This account is blocked' });
  }
  const token = jwt.sign({ role: 'user', sub: user.discordId }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '7d' });
  res.json({
    token,
    user: {
      discordId: user.discordId,
      username: user.username,
      name: user.globalName || user.username,
      email: me.email || '',
      avatar: user.avatar ? 'https://cdn.discordapp.com/avatars/' + user.discordId + '/' + user.avatar + '.png' : null
    }
  });
}));

let googleKeys = { keys: [], fetchedAt: 0 };
async function googleKey(kid) {
  let jwk = googleKeys.keys.find(k => k.kid === kid);
  // Google rotates its keys, so refetch hourly or when an unknown key id shows up (at most once a minute).
  const age = Date.now() - googleKeys.fetchedAt;
  if (age > 60 * 60 * 1000 || (!jwk && age > 60 * 1000)) {
    const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Google keys unavailable');
    googleKeys = { keys: (await response.json()).keys || [], fetchedAt: Date.now() };
    jwk = googleKeys.keys.find(k => k.kid === kid);
  }
  return jwk ? crypto.createPublicKey({ key: jwk, format: 'jwk' }) : null;
}

// Returns the token's claims only if Google signed it, for this site, for this login attempt.
async function verifyGoogleToken(idToken, nonce) {
  try {
    const decoded = jwt.decode(idToken, { complete: true });
    const key = decoded && await googleKey(decoded.header.kid);
    if (!key) return null;
    const claims = jwt.verify(idToken, key, {
      algorithms: ['RS256'], audience: GOOGLE_CLIENT_ID,
      issuer: ['https://accounts.google.com', 'accounts.google.com']
    });
    return claims.nonce === nonce && claims.sub && claims.email && claims.email_verified === true ? claims : null;
  } catch (err) {
    console.warn('[auth] Google token rejected: ' + err.message);
    return null;
  }
}

app.post('/api/auth/google', authLimiter, wrap(async (req, res) => {
  if (!GOOGLE_CLIENT_ID) return res.status(503).json({ error: 'Google login is not configured yet' });
  const { idToken, nonce } = req.body || {};
  if (typeof idToken !== 'string' || idToken.length > 4000 || typeof nonce !== 'string' || nonce.length < 16) {
    return res.status(400).json({ error: 'idToken and nonce are required' });
  }
  const claims = await verifyGoogleToken(idToken, nonce);
  if (!claims) return res.status(401).json({ error: 'Google login could not be verified' });
  const name = clean(claims.name, 80) || claims.email.split('@')[0];
  const user = await User.findOneAndUpdate(
    { discordId: 'g:' + claims.sub },
    { username: name, globalName: name, avatar: claims.picture || '', email: claims.email, lastLogin: new Date() },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  if (user.isBlocked) return res.status(403).json({ error: 'This account is blocked' });
  const token = jwt.sign({ role: 'user', sub: user.discordId }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '7d' });
  res.json({ token, user: { discordId: user.discordId, username: name, name, email: user.email, avatar: user.avatar || null } });
}));

const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
setInterval(() => {
  const cutoff = Date.now() - LOGIN_WINDOW_MS;
  for (const [ip, entry] of loginAttempts) if (entry.firstAttempt < cutoff) loginAttempts.delete(ip);
}, LOGIN_WINDOW_MS).unref();

app.post('/api/admin/login', (req, res) => {
  const ip = req.ip;
  const now = Date.now();
  const entry = loginAttempts.get(ip) || { count: 0, firstAttempt: now };
  if (now - entry.firstAttempt > LOGIN_WINDOW_MS) { entry.count = 0; entry.firstAttempt = now; }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) return res.status(429).json({ error: 'Too many login attempts. Try again later.' });

  const { password } = req.body || {};
  const ok = typeof password === 'string' && safeCompare(password, ADMIN_PASSWORD);
  entry.count += 1;
  loginAttempts.set(ip, entry);
  audit(req, ok ? 'login' : 'login_failed', 'admin', '');
  if (!ok) return res.status(401).json({ error: 'Incorrect password' });

  loginAttempts.delete(ip);
  res.json({ token: jwt.sign({ role: 'admin' }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '12h' }), expiresIn: '12h' });
});

app.get('/api/admin/verify', requireAdminAuth, (req, res) => res.json({ ok: true }));
app.get('/api/health', (req, res) => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const db = states[(mongoose.connection && mongoose.connection.readyState) || 0] || 'unknown';
  res.status(db === 'connected' ? 200 : 503).json({ ok: db === 'connected', db });
});

/* ---------- catalog ---------- */
app.get('/api/products', wrap(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await withOfferPrices((await Product.find({ visible: { $ne: false } }, { _id: 0, __v: 0 }).lean()).map(withStartingPrice)));
}));

// Resets the catalog to server/catalog.json (this overwrites price/stock edits made in the dashboard).
app.post('/api/products/seed', requireApiKey, wrap(async (req, res) => {
  const list = Array.isArray(req.body) && req.body.length ? req.body : CATALOG;
  const problem = list.map(validateProduct).find(Boolean);
  if (problem) return res.status(400).json({ error: 'Catalog not changed. ' + problem });
  if (new Set(list.map(p => p.id)).size !== list.length) return res.status(400).json({ error: 'Catalog not changed. Duplicate product id' });
  await Product.deleteMany({});
  const products = await Product.insertMany(list);
  res.json({ message: 'Products Added Successfully!', count: products.length });
}));

const productJson = doc => {
  const plain = doc.toObject ? doc.toObject({ versionKey: false }) : Object.assign({}, doc);
  delete plain._id;
  return withStartingPrice(Object.assign({ visible: true }, plain));
};

// Every product, hidden ones included (the public list only returns visible products).
app.get('/api/admin/products', requireAdminAuth, wrap(async (req, res) => {
  const products = await Product.find({}, { _id: 0, __v: 0 }).sort({ _id: 1 }).lean();
  res.json(products.map(productJson));
}));

app.post('/api/admin/products', requireAdminAuth, wrap(async (req, res) => {
  const { product, error } = prepareProduct(req.body);
  if (error) return res.status(400).json({ error });
  try {
    await Product.create(product);
  } catch (err) {
    if (err && err.code === 11000) return res.status(409).json({ error: 'A product with this id already exists' });
    throw err;
  }
  audit(req, 'product_create', product.id, product.title);
  res.status(201).json(productJson(product));
}));

// Full replace of the editable fields (the id never changes).
app.put('/api/admin/products/:id', requireAdminAuth, wrap(async (req, res) => {
  const existing = await Product.findOne({ id: req.params.id });
  if (!existing) return res.status(404).json({ error: 'Product not found' });
  const { product, error } = prepareProduct(req.body, req.params.id);
  if (error) return res.status(400).json({ error });
  existing.set(Object.assign({ priceUsd: '' }, product));
  await existing.save();
  audit(req, 'product_update', existing.id, existing.title);
  res.json(productJson(existing));
}));

app.delete('/api/admin/products/:id', requireAdminAuth, wrap(async (req, res) => {
  const result = await Product.deleteOne({ id: req.params.id });
  if (!result.deletedCount) return res.status(404).json({ error: 'Product not found' });
  audit(req, 'product_delete', req.params.id, '');
  res.json({ ok: true });
}));

app.patch('/api/admin/products/:id', requireAdminAuth, wrap(async (req, res) => {
  const product = await Product.findOne({ id: req.params.id });
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const body = req.body || {};

  const hasVariants = product.variants && product.variants.length > 0;
  if (body.price !== undefined && hasVariants) {
    return res.status(400).json({ error: 'This product\'s price is derived from its variants. Edit the variant prices instead.' });
  }
  if (body.price !== undefined) {
    if (!isValidPriceLabel(body.price)) return res.status(400).json({ error: 'Invalid price. Use formats like $15.00 or 16 TND' });
    product.price = body.price.trim();
    product.priceUsd = '';
  }
  if (body.inStock !== undefined) {
    if (typeof body.inStock !== 'boolean') return res.status(400).json({ error: 'inStock must be true or false' });
    product.inStock = body.inStock;
  }
  if (body.visible !== undefined) {
    if (typeof body.visible !== 'boolean') return res.status(400).json({ error: 'visible must be true or false' });
    product.visible = body.visible;
  }
  if (body.variants !== undefined) {
    if (!Array.isArray(body.variants)) return res.status(400).json({ error: 'variants must be an array' });
    for (const edit of body.variants) {
      const v = product.variants.find(x => x.title === (edit && edit.title));
      if (!v) return res.status(400).json({ error: 'Unknown variant: ' + clean(edit && edit.title, 60) });
      if (!isValidPriceLabel(edit.price)) return res.status(400).json({ error: 'Invalid price for variant ' + v.title });
      if (v.price !== edit.price.trim()) v.priceUsd = '';
      v.price = edit.price.trim();
      if (edit.originalPrice !== undefined) {
        if (edit.originalPrice && !isValidPriceLabel(edit.originalPrice)) return res.status(400).json({ error: 'Invalid original price for variant ' + v.title });
        v.originalPrice = edit.originalPrice ? edit.originalPrice.trim() : '';
      }
    }
  }
  if (hasVariants) {
    product.price = startingPrice(product.variants.map(v => ({ price: v.price }))) || product.price;
    product.priceUsd = startingUsd(product.variants);
  }
  await product.save();
  audit(req, 'product_edit', product.id, JSON.stringify(body));
  res.json(productJson(product));
}));

const HOT_KEY = 'hot-offers';
const HOT_MAX = 6;
const HOT_DEFAULT = { items: [] };

async function readHot() {
  const doc = await Meta.findOne({ key: HOT_KEY });
  try { return Object.assign({}, HOT_DEFAULT, JSON.parse(doc.value)); } catch (e) { return Object.assign({}, HOT_DEFAULT); }
}

function prepareHot(body) {
  const b = body || {};
  if (!Array.isArray(b.items) || b.items.length > HOT_MAX) return { error: 'You can feature up to ' + HOT_MAX + ' products' };
  const seen = new Set();
  const items = [];
  for (const raw of b.items) {
    const productId = clean(raw && raw.productId, 60);
    const price = String((raw && raw.price) || '').trim();
    if (!productId || seen.has(productId)) return { error: 'Each offer needs a different product' };
    if (price && !isValidPriceLabel(price)) return { error: 'Invalid offer price for ' + productId + '. Use formats like $15.00 or 16 TND' };
    seen.add(productId);
    items.push({ productId, label: clean(raw.label, 30), price, active: raw.active !== false });
  }
  return { config: { items } };
}

async function withOfferPrices(products) {
  const offers = new Map((await readHot()).items.filter(i => i.active && i.price).map(i => [i.productId, i.price]));
  return products.map(p => offers.has(p.id) && !(p.variants && p.variants.length) ? Object.assign({}, p, { price: offers.get(p.id), priceUsd: '' }) : p);
}

app.get('/api/hot-offers', wrap(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ items: await publicOffers((await readHot()).items) });
}));

async function publicOffers(items) {
  const active = items.filter(i => i.active);
  const products = await Product.find({ id: { $in: active.map(i => i.productId) }, visible: { $ne: false } }, { _id: 0, __v: 0 }).lean();
  const byId = new Map(products.map(p => [p.id, withStartingPrice(p)]));
  return active.filter(i => byId.has(i.productId)).map(i => {
    const p = byId.get(i.productId);
    return { productId: p.id, title: p.title, image: p.image || '', label: i.label || p.badge || 'HOT', price: i.price || p.price, priceUsd: i.price ? '' : p.priceUsd || '' };
  });
}

async function announceOffers(items) {
  if (!items.length || !isValidWebhookUrl(DISCORD_OFFERS_WEBHOOK_URL)) return;
  const site = ALLOWED_ORIGINS[0] || '';
  for (const offer of await publicOffers(items)) {
    let image = '';
    try { if (offer.image) image = new URL(offer.image, (site || SITE_URL).replace(/\/*$/, '/')).href; } catch (e) { /* send without picture */ }
    await sendOfferNotification(Object.assign({}, offer, { image, url: SITE_URL }), DISCORD_OFFERS_WEBHOOK_URL)
      .catch(err => console.error('Offer notification failed:', err.message));
  }
}

app.get('/api/admin/hot-offers', requireAdminAuth, wrap(async (req, res) => res.json(await readHot())));

app.put('/api/admin/hot-offers', requireAdminAuth, wrap(async (req, res) => {
  const { config, error } = prepareHot(req.body);
  if (error) return res.status(400).json({ error });
  const ids = config.items.map(i => i.productId);
  if (ids.length && await Product.countDocuments({ id: { $in: ids } }) !== ids.length) return res.status(400).json({ error: 'One of the selected products no longer exists' });
  const known = new Set((await readHot()).items.filter(i => i.active).map(i => i.productId));
  await Meta.findOneAndUpdate({ key: HOT_KEY }, { value: JSON.stringify(config) }, { upsert: true });
  audit(req, 'hot_offers_update', 'hot-offers', config.items.length + ' offer(s)');
  announceOffers(config.items.filter(i => i.active && !known.has(i.productId))).catch(err => console.error('Offer notification failed:', err.message));
  res.json(config);
}));

/* ---------- orders ---------- */
const orderLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20 });

const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 .-]{6,18}$/;

app.post('/api/orders', orderLimiter, requireUser, wrap(async (req, res) => {
  const body = req.body || {};

  // Retried/duplicated submissions (e.g. after a Render cold start) return the original order.
  const key = body.idempotencyKey;
  if (key !== undefined && (typeof key !== 'string' || !IDEMPOTENCY_PATTERN.test(key))) {
    return res.status(400).json({ error: 'Invalid idempotencyKey' });
  }
  if (key) {
    const existing = await Order.findOne({ userId: req.user.discordId, idempotencyKey: key });
    if (existing) return res.status(200).json({ ok: true, duplicate: true, order: publicOrder(existing) });
  }

  if (!PAYMENTS.includes(body.payment)) return res.status(400).json({ error: 'Invalid payment method' });

  const catalog = await withOfferPrices(await Product.find({ visible: { $ne: false } }).lean());
  const computed = computeOrder(Array.isArray(body.items) ? body.items.map(i => ({ id: i && i.id, variant: i && i.variant, qty: i && i.qty })) : null, catalog, body.currency);
  if (computed.error) return res.status(400).json({ error: computed.error });

  const c = body.customer && typeof body.customer === 'object' ? body.customer : {};
  const email = clean(c.email, 120);
  const phone = clean(c.phone, 40);
  if (!EMAIL_PATTERN.test(email)) return res.status(400).json({ error: 'Please enter a valid email address' });
  if (!PHONE_PATTERN.test(phone)) return res.status(400).json({ error: 'Please enter a valid phone number' });

  // Identity comes from the verified session, never from the request body.
  const fields = {
    userId: req.user.discordId,
    customerName: req.user.globalName || req.user.username,
    discordUsername: discordOnly(req.user.discordId, req.user.username),
    discordId: discordOnly(req.user.discordId, req.user.discordId),
    email,
    phone,
    items: computed.items,
    total: computed.total,
    payment: body.payment
  };
  if (key) fields.idempotencyKey = key;

  // Coupon last, once everything else is valid, so a refused order never burns a use.
  if (body.coupon) {
    const { coupon, error } = await coupons.claim(body.coupon, req.user.discordId);
    if (error) return res.status(400).json({ error });
    fields.coupon = coupon.code;
    fields.subtotal = fields.total;
    fields.total = applyDiscount(fields.total, coupon.percent);
  }
  const giveBack = () => (fields.coupon ? coupons.release(fields.coupon) : null);

  let order = null;
  for (let attempt = 0; attempt < 5 && !order; attempt++) {
    try {
      order = await Order.create(Object.assign({ orderId: '#ORD-' + crypto.randomInt(100000, 1000000) }, fields));
    } catch (err) {
      if (!(err && err.code === 11000)) { await giveBack(); throw err; }
      if (key) { // lost a race with an identical request: return the winner
        const winner = await Order.findOne({ userId: req.user.discordId, idempotencyKey: key });
        if (winner) await giveBack();
        if (winner) return res.status(200).json({ ok: true, duplicate: true, order: publicOrder(winner) });
      }
    }
  }
  if (!order) await giveBack();
  if (!order) return res.status(500).json({ error: 'Could not generate an order id, please try again' });

  // Answer the customer first; Discord is notified in the background (and retried if it fails).
  res.status(201).json({ ok: true, order: publicOrder(order) });
  notifyOrder(order).catch(err => console.error('notify error:', err.message));
}));

app.get('/api/orders/mine', requireUser, wrap(async (req, res) => {
  const orders = await Order.find({ userId: req.user.discordId }).sort({ createdAt: -1 }).limit(100);
  res.json(orders.map(publicOrder));
}));

// Re-send Discord notifications that failed (every 2 minutes, up to 10 attempts each).
setInterval(async () => {
  try {
    for (const [Model, send] of [[Order, notifyOrder], [Ticket, notifyTicket]]) {
      const pending = await Model.find({ notified: false, notifyAttempts: { $lt: MAX_NOTIFY_ATTEMPTS } }).limit(20);
      for (const doc of pending) await send(doc);
    }
  } catch (err) { /* DB not ready yet */ }
}, 2 * 60 * 1000).unref();

app.get('/api/admin/orders', requireAdminAuth, wrap(async (req, res) => {
  const orders = await Order.find().sort({ createdAt: -1 }).limit(200);
  res.json(orders.map(o => Object.assign(publicOrder(o), { notifyAttempts: o.notifyAttempts })));
}));

app.patch('/api/admin/orders/:orderId', requireAdminAuth, wrap(async (req, res) => {
  const status = req.body && req.body.status;
  if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const order = await Order.findOneAndUpdate({ orderId: req.params.orderId }, { status }, { new: true });
  if (!order) return res.status(404).json({ error: 'Order not found' });
  audit(req, 'order_status', order.orderId, status);
  res.json(publicOrder(order));
}));

app.post('/api/admin/orders/:orderId/resend', requireAdminAuth, wrap(async (req, res) => {
  const order = await Order.findOne({ orderId: req.params.orderId });
  if (!order) return res.status(404).json({ error: 'Order not found' });
  const ok = await notifyOrder(order);
  const fresh = await Order.findById(order._id).lean();
  audit(req, 'order_resend', order.orderId, ok ? 'sent' : 'failed');
  res.json({ ok, notified: !!(fresh && fresh.notified) });
}));

/* ---------- reviews ---------- */
// Latest messages of the Discord reviews channel, cached so visitors never hit Discord's rate limit.
let discordCache = { at: 0, data: [] };
app.get('/api/discord-reviews', wrap(async (req, res) => {
  const { DISCORD_BOT_TOKEN, DISCORD_REVIEWS_CHANNEL_ID } = process.env;
  if (!DISCORD_BOT_TOKEN || !DISCORD_REVIEWS_CHANNEL_ID) return res.json([]);
  if (Date.now() - discordCache.at >= 30000) {
    discordCache.at = Date.now();
    try {
      const r = await fetch('https://discord.com/api/v10/channels/' + encodeURIComponent(DISCORD_REVIEWS_CHANNEL_ID) + '/messages?limit=30', {
        headers: { Authorization: 'Bot ' + DISCORD_BOT_TOKEN }, signal: AbortSignal.timeout(8000)
      });
      if (!r.ok) throw new Error('Discord HTTP ' + r.status);
      discordCache.data = (await r.json()).map(discordReview).filter(m => m.title || m.text || m.images.length);
    } catch (err) {
      console.error('Discord reviews failed:', err.message);
    }
  }
  res.json(discordCache.data);
}));

function discordReview(m) {
  const names = new Map((m.mentions || []).map(u => [u.id, u.global_name || u.username]));
  const tidy = s => String(s || '')
    .replace(/<@!?(\d+)>/g, (_, id) => '@' + (names.get(id) || 'member'))
    .replace(/<a?:\w+:\d+>|<[#@]&?\d+>/g, '')
    .replace(/\*\*|__/g, '').trim();
  const embeds = m.embeds || [];
  const text = [m.content].concat(embeds.flatMap(e => [e.description, ...(e.fields || []).map(f => f.name + ': ' + f.value)]));
  const images = (m.attachments || []).filter(a => String(a.content_type).startsWith('image/')).map(a => a.url)
    .concat(embeds.map(e => e.image && e.image.url).filter(u => /^https:/.test(u || '')));
  return {
    id: m.id,
    author: m.author.global_name || m.author.username,
    title: tidy((embeds.find(e => e.title) || {}).title),
    text: text.map(tidy).filter(Boolean).join('\n'),
    images,
    date: m.timestamp
  };
}

app.get('/api/reviews', wrap(async (req, res) => {
  const reviews = await Review.find({ status: { $nin: ['pending', 'hidden'] } }).sort({ createdAt: -1 }).limit(200).lean();
  // "Verified Buyer" only when the author has a Completed order containing that product.
  const userIds = [...new Set(reviews.map(r => r.userId).filter(Boolean))];
  const done = userIds.length
    ? await Order.find({ userId: { $in: userIds }, status: 'Completed' }, { userId: 1, 'items.productId': 1, 'items.title': 1 }).lean()
    : [];
  const bought = new Map();
  done.forEach(o => {
    const set = bought.get(o.userId) || new Set();
    o.items.forEach(i => { set.add('id:' + i.productId); set.add('title:' + norm(i.title)); });
    bought.set(o.userId, set);
  });
  res.json(reviews.map(r => {
    const set = r.userId && bought.get(r.userId);
    const verified = !!(set && ((r.productId && set.has('id:' + r.productId)) || set.has('title:' + norm(r.product))));
    return { id: String(r._id), name: r.name, role: r.role, product: r.product, text: r.text, rating: r.rating, date: r.createdAt, verified };
  }));
}));

app.post('/api/reviews', createRateLimiter({ windowMs: 10 * 60 * 1000, max: 10 }), requireUser, wrap(async (req, res) => {
  const body = req.body || {};
  const requested = clean(body.product, 100);
  const text = clean(body.text, 500);
  const rating = Number(body.rating);
  if (!requested || text.length < 5 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Please choose a product, a rating and write a short review' });
  }
  // Only real catalog products can be reviewed (this also stops "unlimited reviews" via made-up names).
  const catalog = await Product.find({}, { id: 1, title: 1 }).lean();
  const match = catalog.find(p => norm(p.title) === norm(requested));
  if (!match) return res.status(400).json({ error: 'Please choose a product from the list' });
  try {
    const review = await Review.create({
      userId: req.user.discordId, name: req.user.globalName || req.user.username, role: 'Client',
      product: match.title, productId: match.id, text, rating, status: 'pending'
    });
    res.status(201).json({ ok: true, id: String(review._id) });
  } catch (err) {
    if (err && err.code === 11000) return res.status(409).json({ error: 'You already reviewed this product' });
    throw err;
  }
}));

app.get('/api/admin/reviews', requireAdminAuth, wrap(async (req, res) => {
  const reviews = await Review.find().sort({ createdAt: -1 }).limit(500).lean();
  res.json(reviews.map(reviewJson));
}));

app.patch('/api/admin/reviews/:id', requireAdminAuth, wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
  const status = req.body && req.body.status;
  if (!REVIEW_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const review = await Review.findOneAndUpdate({ _id: req.params.id }, { status }, { new: true });
  if (!review) return res.status(404).json({ error: 'Review not found' });
  audit(req, 'review_' + status, review.name, review.product);
  res.json({ id: String(review._id), status });
}));

app.delete('/api/admin/reviews/:id', requireAdminAuth, wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
  await Review.deleteOne({ _id: req.params.id });
  audit(req, 'review_delete', req.params.id, '');
  res.json({ ok: true });
}));

/* ---------- spin & win ---------- */
const coupons = require('./coupons').register(app, {
  mongoose, requireUser, requireAdminAuth, wrap, audit,
  priceItems: async (items, currency) => computeOrder(Array.isArray(items) ? items.map(i => ({ id: i && i.id, variant: i && i.variant, qty: i && i.qty })) : null,
    await withOfferPrices(await Product.find({ visible: { $ne: false } }).lean()), currency)
});
require('./forfaits').register(app, { Meta, requireAdminAuth, wrap, audit, Order, requireUser, orderLimiter, publicOrder, notifyOrder });
require('./reset').register(app, { Order, Ticket, requireAdminAuth, wrap, audit, code: process.env.RESET_CODE, webhookUrl: process.env.DISCORD_RESET_WEBHOOK_URL || DISCORD_WEBHOOK_URL });
require('./spin').register(app, { coupons, mongoose, Meta, requireUser, requireAdminAuth, wrap, audit, webhookUrl: process.env.DISCORD_SPIN_WEBHOOK_URL || DISCORD_WEBHOOK_URL });

/* ---------- support tickets ---------- */
const ticketLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 5 });

const replyLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20 });
const creatingTicket = new Set(); // stops two parallel requests from opening two tickets
const MAX_REPLIES = 100;

app.post('/api/tickets', ticketLimiter, requireUser, wrap(async (req, res) => {
  const body = req.body || {};
  const subject = clean(body.subject, 100);
  const message = cleanMultiline(body.message, 1000);
  const email = clean(body.email, 120);
  if (subject.length < 3 || message.length < 10) {
    return res.status(400).json({ error: 'Please add a subject (3+ characters) and a message (10+ characters)' });
  }
  if (email && !EMAIL_PATTERN.test(email)) return res.status(400).json({ error: 'Please enter a valid email address' });

  const userId = req.user.discordId;
  const alreadyOpen = { error: 'You already have an open ticket. Please reply to it instead.' };
  if (creatingTicket.has(userId)) return res.status(409).json(alreadyOpen);
  creatingTicket.add(userId);
  let ticket = null;
  try {
  if (await Ticket.findOne({ userId, status: 'Open' })) return res.status(409).json(alreadyOpen);
  for (let attempt = 0; attempt < 5 && !ticket; attempt++) {
    try {
      ticket = await Ticket.create({
        ticketId: 'TCK-' + crypto.randomInt(100000, 1000000), userId: req.user.discordId,
        username: req.user.username, discordId: discordOnly(req.user.discordId, req.user.discordId), email, subject, message, status: 'Open'
      });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err;
    }
  }
  } finally {
    creatingTicket.delete(userId);
  }
  if (!ticket) return res.status(500).json({ error: 'Could not create the ticket, please try again' });
  res.status(201).json({ ok: true, ticket: { ticketId: ticket.ticketId, status: ticket.status, date: ticket.createdAt } });
  notifyTicket(ticket).catch(err => console.error('notify error:', err.message));
}));

app.get('/api/tickets/mine', requireUser, wrap(async (req, res) => {
  const tickets = await Ticket.find({ userId: req.user.discordId }).sort({ createdAt: -1 }).limit(20).lean();
  res.json(tickets.map(ticketJson));
}));

app.post('/api/tickets/:ticketId/replies', replyLimiter, requireUser, wrap(async (req, res) => {
  const text = cleanMultiline(req.body && req.body.message, 1000);
  if (!text) return res.status(400).json({ error: 'Please write a reply' });
  const ticket = await Ticket.findOneAndUpdate(
    { ticketId: req.params.ticketId, userId: req.user.discordId, status: 'Open', ['replies.' + (MAX_REPLIES - 1)]: { $exists: false } },
    { $push: { replies: { text, from: 'client' } }, awaitingReply: true, clientReplyAt: new Date() },
    { new: true });
  if (!ticket) return res.status(409).json({ error: 'This ticket is closed or cannot receive more replies' });
  res.status(201).json(ticketJson(ticket));
}));

app.post('/api/admin/tickets/:ticketId/replies', requireAdminAuth, wrap(async (req, res) => {
  const text = cleanMultiline(req.body && req.body.message, 1000);
  if (!text) return res.status(400).json({ error: 'Please write a reply' });
  const ticket = await Ticket.findOneAndUpdate({ ticketId: req.params.ticketId }, { $push: { replies: { text, from: 'admin' } }, awaitingReply: false }, { new: true });
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  audit(req, 'ticket_reply', ticket.ticketId, '');
  res.status(201).json(ticketJson(ticket));
}));

app.get('/api/admin/tickets', requireAdminAuth, wrap(async (req, res) => {
  const tickets = await Ticket.find().sort({ createdAt: -1 }).limit(200).lean();
  res.json(tickets.map(ticketJson));
}));

app.patch('/api/admin/tickets/:ticketId', requireAdminAuth, wrap(async (req, res) => {
  const status = req.body && req.body.status;
  if (!['Open', 'Closed'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const ticket = await Ticket.findOneAndUpdate({ ticketId: req.params.ticketId }, { status }, { new: true });
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  audit(req, 'ticket_status', ticket.ticketId, status);
  res.json({ ticketId: ticket.ticketId, status: ticket.status });
}));

/* ---------- users ---------- */
app.get('/api/admin/users', requireAdminAuth, wrap(async (req, res) => {
  res.json(await User.find().sort({ lastLogin: -1 }).limit(500));
}));

app.post('/api/admin/users/block', requireAdminAuth, wrap(async (req, res) => {
  const { discordId, isBlocked } = req.body || {};
  if (typeof discordId !== 'string' || typeof isBlocked !== 'boolean') return res.status(400).json({ error: 'discordId and isBlocked are required' });
  await User.findOneAndUpdate({ discordId }, { isBlocked });
  audit(req, isBlocked ? 'user_block' : 'user_unblock', discordId, '');
  res.json({ success: true });
}));

app.get('/api/admin/users/:discordId', requireAdminAuth, wrap(async (req, res) => {
  const found = await User.findOne({ discordId: req.params.discordId });
  if (!found) return res.status(404).json({ error: 'User not found' });
  const user = found.toObject();
  const [orders, tickets, reviews] = await Promise.all([
    Order.find({ userId: user.discordId }).sort({ createdAt: -1 }),
    Ticket.find({ userId: user.discordId }).sort({ createdAt: -1 }).limit(50).lean(),
    Review.countDocuments({ userId: user.discordId })
  ]);
  res.json({
    user: { discordId: user.discordId, email: user.email || '', username: user.username, globalName: user.globalName, avatar: user.avatar, lastLogin: user.lastLogin, isBlocked: !!user.isBlocked },
    orders: orders.slice(0, 50).map(publicOrder),
    tickets: tickets.map(ticketJson),
    reviews,
    spent: sumTotals(orders.filter(o => o.status === 'Paid' || o.status === 'Completed'))
  });
}));

/* ---------- dashboard: stats, activity, live counters, backup ---------- */
app.get('/api/admin/stats', requireAdminAuth, wrap(async (req, res) => {
  const orders = await Order.find({}, { total: 1, status: 1, createdAt: 1, items: 1, payment: 1 }).limit(5000).lean();
  res.json(buildStats(orders));
}));

app.get('/api/admin/pulse', requireAdminAuth, wrap(async (req, res) => {
  const [orders, pendingOrders, tickets, openTickets, pendingReviews] = await Promise.all([
    Order.countDocuments(), Order.countDocuments({ status: 'Pending' }),
    Ticket.countDocuments(), Ticket.countDocuments({ status: 'Open' }),
    Review.countDocuments({ status: 'pending' })
  ]);
  const [latest] = await Ticket.find({ clientReplyAt: { $exists: true } }).sort({ clientReplyAt: -1 }).limit(1).lean();
  const lastClientReply = latest && latest.clientReplyAt ? new Date(latest.clientReplyAt).getTime() : 0;
  res.json({ orders, pendingOrders, tickets, openTickets, pendingReviews, lastClientReply });
}));

app.get('/api/admin/audit', requireAdminAuth, wrap(async (req, res) => {
  const rows = await AuditLog.find().sort({ createdAt: -1 }).limit(200).lean();
  res.json(rows.map(r => ({ action: r.action, target: r.target, detail: r.detail, ip: r.ip, date: r.createdAt })));
}));

app.get('/api/admin/export', requireAdminAuth, wrap(async (req, res) => {
  const [products, orders, tickets, users, reviews, hotOffers] = await Promise.all([
    Product.find({}, { _id: 0, __v: 0 }).lean(),
    Order.find().sort({ createdAt: -1 }).lean(),
    Ticket.find().sort({ createdAt: -1 }).lean(),
    User.find().lean(),
    Review.find().sort({ createdAt: -1 }).lean(),
    readHot()
  ]);
  audit(req, 'export', 'backup', '');
  res.json({
    exportedAt: new Date().toISOString(),
    products, hotOffers,
    orders: orders.map(publicOrder),
    tickets: tickets.map(ticketJson),
    users: users.map(u => ({ discordId: u.discordId, email: u.email || '', username: u.username, globalName: u.globalName, lastLogin: u.lastLogin, isBlocked: !!u.isBlocked })),
    reviews: reviews.map(reviewJson)
  });
}));

console.log('[config] allowed origins: ' + (ALLOWED_ORIGINS.length ? ALLOWED_ORIGINS.join(', ') : (IS_PROD ? 'NONE (blocked: ALLOWED_ORIGINS is empty)' : 'ANY (dev, ALLOWED_ORIGINS is empty)')) +
  ' | discord client id ends with ...' + DISCORD_CLIENT_ID.slice(-4) +
  ' | webhook ' + (isValidWebhookUrl(DISCORD_WEBHOOK_URL) ? 'set' : 'NOT set') +
  ' | trust proxy ' + app.get('trust proxy'));

if (!isValidWebhookUrl(DISCORD_WEBHOOK_URL)) {
  console.warn('DISCORD_WEBHOOK_URL is missing or invalid: orders are saved but Discord notifications are skipped.');
}

// Unknown routes and unexpected errors always answer with JSON (never an HTML page or a stack trace).
app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
  console.error(req.method + ' ' + req.path + ' failed:', err && err.message);
  res.status(500).json({ error: 'Server error' });
});

app.listen(PORT, () => console.log('Server running on port ' + PORT));
