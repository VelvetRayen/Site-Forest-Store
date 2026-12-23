// Real-browser check of the admin product flows. Run: node tests/e2e-products.js (needs Playwright + a static server on :8123)
const { chromium } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE || 'http://localhost:8123';
const products = [
  { id: 'netflix-sub', title: 'Netflix Premium', category: 'subs', subCategory: '', badge: 'HOT', desc: 'Streaming', icon: 'tv', image: '', features: ['4K'], price: 'From 16 TND', inStock: true, visible: true, variants: [{ title: '1 month', price: '16 TND' }, { title: '3 months', price: '40 TND' }] },
  { id: 'pubg-uc', title: 'PUBG Mobile UC', category: 'gaming', subCategory: '', badge: '', desc: '', icon: 'gamepad-2', image: '', features: [], price: '$5.00', inStock: false, visible: true, variants: [] }
];
const requests = [];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const token = 'x.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64') + '.y';
  await ctx.addInitScript(t => sessionStorage.setItem('forest_admin_token', t), token);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { requests.push({ dialog: d.message() }); d.accept(); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route('**/api/**', route => {
    const req = route.request(); const p = new URL(req.url()).pathname; const m = req.method();
    const body = req.postData() ? JSON.parse(req.postData()) : undefined;
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(b) });
    if (m === 'OPTIONS') return json({});
    if (!p.startsWith('/api/admin/products')) { requests.push({ m, p }); return json(p.includes('verify') ? { ok: true } : p.includes('health') ? { ok: true, db: 'connected' } : []); }
    requests.push({ m, p, body });
    const id = decodeURIComponent(p.split('/')[4] || '');
    if (m === 'GET') return json(products);
    if (m === 'POST') { const created = Object.assign({ features: [], variants: [] }, body, { price: body.variants ? 'From ' + body.variants[0].price : body.price }); products.push(created); return json(created, 201); }
    const i = products.findIndex(x => x.id === id);
    if (m === 'PUT') { products[i] = Object.assign({ id }, body, { price: body.variants ? 'From ' + body.variants[0].price : body.price }); return json(products[i]); }
    if (m === 'PATCH') { Object.assign(products[i], body); return json(products[i]); }
    if (m === 'DELETE') { products.splice(i, 1); return json({ ok: true }); }
  });

  await page.goto(BASE + '/admin.html#products');
  await page.waitForSelector('.ptable');
  const rowCount = () => page.locator('.ptable tbody tr').count();
  assert.strictEqual(await rowCount(), 2);

  // empty submit: every required field complains, banner shows, nothing is sent
  await page.click('.pm-add'); await page.waitForSelector('.pm-drawer.open');
  const sent = requests.length;
  await page.click('.pm-foot .btn.primary');
  await page.waitForSelector('.form-banner:not(:empty)');
  const msgs = await page.locator('.pm-drawer .field-error:not(:empty)').allTextContents();
  assert.ok(msgs.length >= 4, 'required fields flagged: ' + msgs.join(' | '));
  assert.strictEqual(requests.length, sent, 'nothing sent while invalid');
  assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'pm-title', 'focus goes to the first invalid field');

  // fill in (id follows the name, errors clear live) and create
  await page.fill('#pm-title', 'Spotify Premium');
  assert.strictEqual(await page.inputValue('#pm-id'), 'spotify-premium');
  await page.selectOption('#pm-category', 'subs');
  await page.fill('#pm-price', '12 dollars');
  assert.ok((await page.locator('#pm-err-price').textContent()).includes('Use a format'), 'instant price validation');
  await page.fill('#pm-price', '12 TND');
  assert.strictEqual((await page.locator('#pm-err-price').textContent()), '');
  await page.fill('#pm-features', 'Ad free\nOffline mode');
  await page.fill('#pm-image', 'https://example.com/none.png');
  await page.click('.pm-foot .btn.primary');
  await page.waitForSelector('.pm-drawer', { state: 'detached' });
  const post = requests.filter(r => r.m === 'POST').pop();
  assert.deepStrictEqual(post.body, { title: 'Spotify Premium', category: 'subs', subCategory: '', badge: '', desc: '', icon: 'box', image: 'https://example.com/none.png', features: ['Ad free', 'Offline mode'], inStock: true, visible: true, id: 'spotify-premium', price: '12 TND' });
  assert.strictEqual(await rowCount(), 3);
  assert.ok((await page.locator('.ptable').textContent()).includes('Spotify Premium'));

  // filters through real <select>s + live search
  await page.selectOption('#pm-filter-category', 'gaming'); assert.strictEqual(await rowCount(), 1);
  await page.selectOption('#pm-filter-category', 'all'); await page.selectOption('#pm-filter-status', 'out'); assert.strictEqual(await rowCount(), 1);
  await page.selectOption('#pm-filter-status', 'all'); await page.fill('#search', 'spot'); assert.strictEqual(await rowCount(), 1); await page.fill('#search', '');
  assert.strictEqual(await rowCount(), 3);

  // hide / show / stock toggles
  await page.locator('tr', { hasText: 'Spotify Premium' }).locator('button[aria-label="Hide from store"]').click();
  await page.waitForSelector('tr:has-text("Spotify Premium") >> text=Hidden');
  assert.deepStrictEqual(requests.filter(r => r.m === 'PATCH').pop().body, { visible: false });
  await page.locator('tr', { hasText: 'PUBG' }).locator('.chip-toggle').click();
  await page.waitForSelector('tr:has-text("PUBG") .chip-toggle.ok');

  // edit: prefilled, id locked, PUT without id
  await page.locator('tr', { hasText: 'PUBG' }).locator('button[aria-label="Edit"]').click();
  await page.waitForSelector('.pm-drawer.open');
  assert.strictEqual(await page.inputValue('#pm-title'), 'PUBG Mobile UC');
  assert.ok(await page.locator('#pm-id').getAttribute('readonly') !== null);
  await page.fill('#pm-price', '$6.50'); await page.click('.pm-foot .btn.primary');
  await page.waitForSelector('.pm-drawer', { state: 'detached' });
  assert.ok(!('id' in requests.filter(r => r.m === 'PUT').pop().body));
  assert.ok((await page.locator('tr', { hasText: 'PUBG' }).textContent()).includes('$6.50'));

  // duplicate opens the hidden copy; closing a clean drawer asks nothing
  await page.locator('tr', { hasText: 'Netflix' }).locator('button[aria-label="Duplicate"]').click();
  await page.waitForSelector('.pm-drawer.open');
  assert.strictEqual(await page.inputValue('#pm-title'), 'Netflix Premium (copy)');
  assert.strictEqual(await page.isChecked('#pm-visible'), false);
  const dialogsBefore = requests.filter(r => r.dialog).length;
  await page.keyboard.press('Escape'); await page.waitForSelector('.pm-drawer', { state: 'detached' });
  assert.strictEqual(requests.filter(r => r.dialog).length, dialogsBefore);

  // delete asks first (dialog auto-accepted by the harness)
  await page.locator('tr', { hasText: 'Netflix Premium (copy)' }).locator('button[aria-label="Delete"]').click();
  await page.getByText('Delete "Netflix Premium (copy)" permanently?').waitFor();
  await page.getByRole('button', { name: 'Delete product' }).click();
  await page.waitForSelector('tr:has-text("Netflix Premium (copy)")', { state: 'detached' });
  assert.strictEqual(requests.filter(r => r.m === 'DELETE').pop().p, '/api/admin/products/netflix-sub-copy');

  assert.deepStrictEqual(errors, [], 'no page errors');
  console.log('real-browser product flows: all OK');
  await browser.close();
})().catch(e => { console.error('E2E FAIL:', e.message); process.exit(1); });
