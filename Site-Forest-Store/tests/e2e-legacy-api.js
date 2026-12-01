// Older API without /api/admin/products: the admin must fall back to a read-only list. Run: NODE_PATH=<playwright> node tests/e2e-legacy-api.js (project served on :8123)
const { chromium } = require('playwright');
const assert = require('assert');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 } });
  const token = 'x.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64') + '.y';
  await ctx.addInitScript(t => sessionStorage.setItem('forest_admin_token', t), token);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const products = [
    { id: 'netflix-sub', title: 'Netflix Premium', category: 'subs', price: '$4.00', inStock: true, variants: [{ title: '1 month', price: '16 TND' }] },
    { id: 'pubg-uc', title: 'PUBG Mobile UC', category: 'gaming', price: '$5.00', inStock: false, variants: [] }
  ];
  await page.route('**/api/**', route => {
    const p = new URL(route.request().url()).pathname; const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });
    if (route.request().method() === 'OPTIONS') return json({});
    if (p === '/api/admin/verify') return json({ ok: true });
    if (p === '/api/admin/products') return route.fulfill({ status: 404, contentType: 'text/html', headers: cors, body: '<pre>Cannot GET /api/admin/products</pre>' });
    if (p === '/api/products') return json(products);
    if (p === '/api/health') return json({ ok: true, db: 'connected' });
    return json([]);
  });
  await page.goto('http://localhost:8123/admin.html#products');
  await page.waitForSelector('.ptable');
  assert.ok((await page.textContent('.pm-notice')).includes('Read-only mode'));
  assert.strictEqual(await page.locator('.ptable tbody tr').count(), 2);
  assert.ok(await page.isDisabled('.pm-add'));
  assert.ok(await page.isDisabled('tr:has-text("Netflix") button[aria-label="Delete"]'));
  assert.ok(await page.isEnabled('tr:has-text("PUBG") .chip-toggle'));
  await page.screenshot({ path: '/tmp/e2e-legacy-api.png' });
  await page.goto('http://localhost:8123/admin.html#status'); await page.waitForSelector('.rows');
  assert.ok((await page.textContent('.rows')).includes('Update needed'));
  assert.deepStrictEqual(errors, []);
  console.log('older-server fallback in real browser: OK');
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
