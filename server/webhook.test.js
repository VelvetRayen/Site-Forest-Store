const test = require('node:test');
const assert = require('node:assert');
const { isValidWebhookUrl, buildPayload, sendOrderNotification, createRateLimiter } = require('./webhook');

const VALID_URL = 'https://discord.com/api/webhooks/123456789012345678/abc_DEF-123';

function sampleOrder(overrides) {
  return Object.assign({
    orderId: '#ORD-482913',
    date: '11/1/2026, 7:15:00 PM',
    payment: 'D17',
    total: '$20.00 + 55 TND',
    items: [
      { title: 'Full Server Setup & Design', variant: '', qty: 1, price: '$20.00', lineTotal: '$20.00' },
      { title: 'Netflix', variant: '6 Mois Privé', qty: 1, price: '55 TND', lineTotal: '55 TND' }
    ],
    customer: { name: 'Rayen', discordUsername: 'rayen', discordId: '123456789012345678', email: 'a@b.co', phone: '27966681' }
  }, overrides);
}

function fakeRes() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json() { return this; }
  };
}

test('webhook URL validation', () => {
  assert.equal(isValidWebhookUrl(VALID_URL), true);
  assert.equal(isValidWebhookUrl('https://evil.example/api/webhooks/1/x'), false);
  assert.equal(isValidWebhookUrl('http://discord.com/api/webhooks/1/x'), false);
  assert.equal(isValidWebhookUrl(undefined), false);
});

test('buildPayload formats the embed and disables mentions', () => {
  const order = sampleOrder({ customer: { name: '@everyone' } });
  const payload = buildPayload(order, () => new Date('2026-11-01T18:00:00Z'));
  const embed = payload.embeds[0];
  assert.deepEqual(payload.allowed_mentions, { parse: [] });
  assert.equal(embed.title, '📦 New Order #ORD-482913');
  assert.equal(embed.timestamp, '2026-11-01T18:00:00.000Z');
  const byName = Object.fromEntries(embed.fields.map((f) => [f.name, f.value]));
  assert.match(byName['🛒 Items'], /• 1× Full Server Setup & Design — \$20\.00/);
  assert.match(byName['🛒 Items'], /• 1× Netflix \(6 Mois Privé\) — 55 TND/);
  assert.equal(byName['💰 Total'], '$20.00 + 55 TND');
  embed.fields.forEach((f) => assert.ok(f.value.length <= 1024));
});

test('order notification is posted as JSON and HTTP failures throw', async () => {
  const sent = [];
  await sendOrderNotification(sampleOrder(), VALID_URL, { fetch: async (url, init) => { sent.push(init); return { ok: true }; } });
  assert.equal(sent[0].method, 'POST');
  assert.equal(JSON.parse(sent[0].body).embeds[0].title, '📦 New Order #ORD-482913');
  await assert.rejects(sendOrderNotification(sampleOrder(), VALID_URL, { fetch: async () => ({ ok: false, status: 404 }) }), /404/);
});

test('rate limiter blocks after the limit', () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 2 });
  const results = [];
  for (let n = 0; n < 3; n++) {
    const res = fakeRes();
    let passed = false;
    limiter({ ip: '1.2.3.4' }, res, () => { passed = true; });
    results.push(passed ? 'ok' : res.statusCode);
  }
  assert.deepEqual(results, ['ok', 'ok', 429]);
});

test('markdown and links in user fields are neutralised', () => {
  const { escapeMarkdown, buildPayload } = require('./webhook');
  assert.equal(escapeMarkdown('[click](http://evil.test)'), '\\[click\\]\\(http:\u200b//evil.test\\)');
  const p = buildPayload({ orderId: '#ORD-123456', items: [{ title: 'A', qty: 1, price: '$1.00', lineTotal: '$1.00' }], total: '$1.00', payment: 'D17', date: 'x', customer: { name: '**admin**', discordUsername: '', discordId: '', email: '', phone: '' } }, () => new Date(0));
  assert.ok(p.embeds[0].fields[0].value.includes('\\*\\*admin\\*\\*'));
});

test('offer payload uses Components V2 with separators and the product image', () => {
  const body = require('./webhook').buildOfferPayload({ title: 'Nitro', price: '16 TND', label: 'HOT', image: 'https://img.test/a.png', url: 'https://shop.test/store' });
  const types = body.components[0].components.map(c => c.type);
  require('node:assert').strictEqual(body.flags, 32768);
  require('node:assert').deepStrictEqual(types, [10, 14, 10, 12, 14, 1, 10]);
});
