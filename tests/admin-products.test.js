const assert = require('assert');
const { El, loadAdmin } = require('./fakedom');

let t;
const server = (path, method, body) => {
  const m = path.match(/^\/api\/admin\/products\/([^/]+)$/);
  if (method === 'POST' && path === '/api/admin/products') {
    if (body.id === 'taken') return { status: 409, body: { error: 'A product with this id already exists' } };
    const price = body.variants ? 'From ' + body.variants[0].price : body.price;
    return { status: 201, body: Object.assign({ features: [], variants: [], inStock: true, visible: true }, body, { price }) };
  }
  if (m && method === 'PUT') return { status: 200, body: Object.assign({ id: decodeURIComponent(m[1]) }, body) };
  if (m && method === 'PATCH') { const cur = t.data['/api/admin/products'].find(p => p.id === decodeURIComponent(m[1])); return { status: 200, body: Object.assign({}, cur, body) }; }
  if (m && method === 'DELETE') return { status: 200, body: { ok: true } };
  return null;
};

const type = (el, value, ev = 'input') => { el.value = value; el.fire(ev); };
const last = () => t.calls[t.calls.length - 1];
const rows = () => t.ids.content.all(n => n.tag === 'tr' && n.parent && n.parent.tag === 'tbody');
const rowFor = title => rows().find(r => r.textContent.includes(title));
const button = (root, label) => root.all(n => (n.tag === 'button') && (n.attrs['aria-label'] === label || n.textContent === label))[0];
const drawerEl = id => t.drawer().byId(id);
const submit = async () => { t.drawer().all(n => n.tag === 'form')[0].fire('submit'); await t.tick(); };
const errorsShown = () => t.drawer().all(n => n.cls.has('field-error') && n.textContent).map(n => n.textContent);
const closeDrawer = async () => { t.doc.fire('keydown', { key: 'Escape' }); await t.tick(260); };

(async () => {
  t = loadAdmin({ handler: server });
  await t.tick();
  await t.go('#products');

  /* ---- list ---- */
  assert.strictEqual(t.ids['page-title'].textContent, 'Manage Products');
  assert.deepStrictEqual(t.calls.filter(c => c.path.includes('products')).map(c => c.path).filter((v, i, a) => a.indexOf(v) === i), ['/api/admin/products'], 'admin list endpoint (includes hidden products)');
  assert.strictEqual(rows().length, 3);
  const chips = t.ids.content.all(n => n.cls.has('pm-chip')).map(n => n.textContent);
  assert.deepStrictEqual(chips, ['3Products', '2In stock', '1Out of stock', '1Hidden']);
  const net = rowFor('Netflix');
  assert.ok(net.textContent.includes('From 16 TND') && net.textContent.includes('2 variants') && net.textContent.includes('Subscriptions'));
  assert.strictEqual(net.all(n => n.tag === 'img')[0].attrs.src, 'https://img.test/n.png');
  assert.strictEqual(rowFor('PUBG').all(n => n.tag === 'img')[0].attrs.src, 'assets/img/logo.png', 'default logo when no image');
  assert.ok(rowFor('Secret Bot').textContent.includes('Hidden') && rowFor('Secret Bot').cls.has('is-hidden'));
  ['Edit', 'Duplicate', 'Show in store', 'Delete'].forEach(l => assert.ok(button(rowFor('Secret Bot'), l), 'action ' + l));
  assert.ok(button(net, 'Hide from store'));
  console.log('  ok   list: thumbnails, categories, prices, badges, actions, counters');

  /* ---- filters + search ---- */
  const cat = t.ids.content.byId('pm-filter-category'), status = t.ids.content.byId('pm-filter-status');
  type(cat, 'subs', 'change'); assert.deepStrictEqual(rows().map(r => r.textContent.slice(0, 7)), ['Netflix']);
  type(cat, 'all', 'change'); type(status, 'out', 'change'); assert.ok(rows().length === 1 && rows()[0].textContent.includes('PUBG'));
  type(t.ids.content.byId('pm-filter-status'), 'hidden', 'change'); assert.ok(rows().length === 1 && rows()[0].textContent.includes('Secret Bot'));
  type(t.ids.content.byId('pm-filter-status'), 'all', 'change');
  t.ids.search.value = 'bot'; t.ids.search.fire('input'); assert.ok(rows().length === 1 && rows()[0].textContent.includes('Secret Bot'));
  assert.ok(t.text().includes('Showing 1 of 3'));
  t.ids.search.value = 'zzz'; t.ids.search.fire('input'); assert.ok(t.text().includes('No products match'));
  button(t.ids.content, 'Clear filters').click(); await t.tick(); assert.strictEqual(rows().length, 3); assert.strictEqual(t.ids.search.value, '');
  console.log('  ok   category/status filters + live search + clear');

  /* ---- quick actions ---- */
  button(rowFor('Netflix'), 'Hide from store').click(); await t.tick();
  assert.deepStrictEqual(last(), { path: '/api/admin/products/netflix', method: 'PATCH', body: { visible: false } });
  assert.ok(rowFor('Netflix').textContent.includes('Hidden'));
  button(rowFor('Netflix'), 'Show in store').click(); await t.tick(); assert.deepStrictEqual(last().body, { visible: true });
  rowFor('PUBG').all(n => n.cls.has('chip-toggle'))[0].click(); await t.tick();
  assert.deepStrictEqual(last(), { path: '/api/admin/products/pubg', method: 'PATCH', body: { inStock: true } });
  console.log('  ok   hide/show + stock toggle send PATCH');

  const before = t.calls.length;
  button(rowFor('Secret Bot'), 'Delete').click(); await t.tick();
  assert.match(t.dialog().textContent, /Delete "Secret Bot" permanently/);
  await t.answer('Cancel');
  assert.strictEqual(t.calls.length, before, 'cancelled delete sends nothing'); assert.strictEqual(t.dialog(), null);
  button(rowFor('Secret Bot'), 'Delete').click(); await t.tick(); await t.answer('Delete product');
  assert.deepStrictEqual(last(), { path: '/api/admin/products/secret', method: 'DELETE', body: undefined }); assert.strictEqual(rows().length, 2);
  console.log('  ok   delete asks for confirmation');

  /* ---- duplicate -> opens editor on a hidden copy ---- */
  button(rowFor('Netflix'), 'Duplicate').click(); await t.tick();
  const dup = last();
  assert.strictEqual(dup.method, 'POST'); assert.strictEqual(dup.body.id, 'netflix-copy'); assert.strictEqual(dup.body.title, 'Netflix (copy)');
  assert.strictEqual(dup.body.visible, false); assert.deepStrictEqual(dup.body.variants.map(v => v.title), ['1 month', '3 months']); assert.ok(!('price' in dup.body));
  assert.ok(t.drawer() && drawerEl('pm-heading').textContent === 'Edit product'); assert.strictEqual(drawerEl('pm-title').value, 'Netflix (copy)');
  assert.ok(drawerEl('pm-id').attrs.readonly !== undefined, 'id is read-only when editing');
  assert.strictEqual(drawerEl('pm-visible').checked, false);
  await closeDrawer(); assert.strictEqual(t.drawer(), null);
  console.log('  ok   duplicate creates a hidden copy and opens it');

  /* ---- add: validation, auto id, preview ---- */
  button(t.ids.content, 'Add product').click(); await t.tick(90);
  assert.ok(t.drawer()); assert.strictEqual(drawerEl('pm-heading').textContent, 'Add product'); assert.ok(El.active === drawerEl('pm-title'), 'focus target');
  const formEl = t.drawer().all(n => n.tag === 'form')[0];
  assert.strictEqual(button(t.drawer(), 'Create product').attrs.form, formEl.id, 'footer submit button is tied to the form (it sits outside the <form> element)');
  const callsBefore = t.calls.length;
  await submit();
  assert.strictEqual(t.calls.length, callsBefore, 'invalid form is not sent');
  const errs = errorsShown();
  assert.ok(errs.includes('Enter a name for the product.') && errs.includes('Enter a product ID.') && errs.includes('Choose a category.') && errs.includes('Enter a price.'), errs.join(' | '));
  assert.ok(t.drawer().all(n => n.cls.has('form-banner'))[0].textContent.includes('fix the highlighted'));
  assert.ok(El.active === drawerEl('pm-title'), 'focus moves to first invalid field');
  assert.strictEqual(drawerEl('pm-title').attrs['aria-invalid'], 'true');

  type(drawerEl('pm-title'), 'Spotify Premium (1 Year)!'); assert.strictEqual(drawerEl('pm-id').value, 'spotify-premium-1-year', 'id follows the name');
  assert.ok(!errorsShown().includes('Enter a name for the product.'), 'error clears instantly');
  type(drawerEl('pm-id'), 'spotify'); type(drawerEl('pm-title'), 'Spotify Premium'); assert.strictEqual(drawerEl('pm-id').value, 'spotify', 'manual id is kept');
  type(drawerEl('pm-category'), 'subs', 'change');
  assert.strictEqual(drawerEl('pm-subCategory').parent.hidden, true, 'sub-category only for Discord');
  type(drawerEl('pm-category'), 'discord', 'change'); assert.strictEqual(drawerEl('pm-subCategory').parent.hidden, false);
  type(drawerEl('pm-category'), 'subs', 'change');
  type(drawerEl('pm-price'), '15 dollars'); assert.ok(errorsShown().includes('Use a format like $15.00 or 16 TND.'));
  type(drawerEl('pm-price'), '$0.00'); assert.ok(errorsShown().includes('The price must be greater than zero.'));
  type(drawerEl('pm-price'), '$9.99'); assert.ok(!errorsShown().some(e => /price|format/i.test(e)));
  type(drawerEl('pm-image'), 'javascript:alert(1)'); assert.ok(errorsShown().some(e => /https/.test(e)));
  type(drawerEl('pm-image'), 'https://img.test/s.png'); assert.ok(!errorsShown().some(e => /https/.test(e)));
  const img = t.drawer().all(n => n.tag === 'img')[0];
  await t.tick(350); assert.strictEqual(img.attrs.src, 'https://img.test/s.png', 'preview loads the entered image');
  img.fire('error'); assert.ok(t.drawer().textContent.includes('could not be loaded'));
  img.fire('load'); assert.strictEqual(img.hidden, false);
  type(drawerEl('pm-desc'), 'x'.repeat(401)); assert.ok(errorsShown().some(e => /under 400/.test(e))); type(drawerEl('pm-desc'), 'Music streaming');
  type(drawerEl('pm-features'), 'Ad free\n\n  Offline   mode \n'); 
  type(drawerEl('pm-features'), new Array(9).fill('f').join('\n')); assert.ok(errorsShown().some(e => /at most 8/.test(e))); type(drawerEl('pm-features'), 'Ad free\n  Offline   mode');
  type(drawerEl('pm-icon'), 'Bad Icon'); assert.ok(errorsShown().some(e => /icon name/.test(e))); type(drawerEl('pm-icon'), 'music');
  type(drawerEl('pm-badge'), 'x'.repeat(31)); assert.ok(errorsShown().some(e => /badge/i.test(e))); type(drawerEl('pm-badge'), 'NEW');
  drawerEl('pm-stock').checked = true; drawerEl('pm-visible').checked = false;
  await submit(); await t.tick(260);
  assert.deepStrictEqual(last(), { path: '/api/admin/products', method: 'POST', body: {
    title: 'Spotify Premium', category: 'subs', subCategory: '', badge: 'NEW', desc: 'Music streaming', icon: 'music', image: 'https://img.test/s.png',
    features: ['Ad free', 'Offline mode'], inStock: true, visible: false, id: 'spotify', price: '$9.99' } });
  assert.strictEqual(t.drawer(), null, 'drawer closes after saving'); assert.ok(rowFor('Spotify Premium') && rowFor('Spotify Premium').textContent.includes('Hidden'));
  console.log('  ok   add: instant validation, auto id, preview, exact POST payload');

  /* ---- add with variants ---- */
  button(t.ids.content, 'Add product').click(); await t.tick();
  type(drawerEl('pm-title'), 'Disney Plus'); type(drawerEl('pm-category'), 'subs', 'change');
  drawerEl('pm-mode-variants').checked = true; drawerEl('pm-mode-single').checked = false; drawerEl('pm-mode-variants').fire('change');
  assert.strictEqual(drawerEl('pm-price').parent.parent.hidden, true, 'single price hidden'); assert.strictEqual(t.drawer().all(n => n.cls.has('variant-row')).length, 1, 'one empty row to start');
  button(t.drawer(), 'Add variant').click(); await t.tick();
  const vrows = () => t.drawer().all(n => n.cls.has('variant-row'));
  const vin = i => vrows()[i].all(n => n.tag === 'input');
  type(vin(0)[0], '1 month'); type(vin(0)[1], '12 TND'); type(vin(1)[0], '1 month'); type(vin(1)[1], '$9.00');
  const e1 = t.drawer().all(n => n.cls.has('field-error') && n.textContent).map(n => n.textContent);
  assert.ok(e1.some(e => /share the name/.test(e)) && e1.some(e => /one currency/.test(e)), e1.join(' | '));
  type(vin(1)[0], '1 year'); type(vin(1)[1], '90 TND'); type(vin(1)[2], '120 TND');
  assert.ok(t.drawer().textContent.includes('The store card will show: From 12 TND'));
  const removers = t.drawer().all(n => n.attrs['aria-label'] === 'Remove variant'); removers[removers.length - 1].click();
  assert.strictEqual(vrows().length, 1); assert.ok(!t.drawer().all(n => n.cls.has('field-error') && n.textContent).length, 'errors gone once the duplicate row is removed');
  button(t.drawer(), 'Add variant').click(); await t.tick(); type(vin(1)[0], '1 year'); type(vin(1)[1], '90 TND'); type(vin(1)[2], '120 TND');
  await submit(); await t.tick(260);
  const body = last().body;
  assert.deepStrictEqual(body.variants, [{ title: '1 month', price: '12 TND' }, { title: '1 year', price: '90 TND', originalPrice: '120 TND' }]);
  assert.ok(!('price' in body), 'variants replace the single price'); assert.strictEqual(body.id, 'disney-plus');
  assert.ok(rowFor('Disney Plus').textContent.includes('From 12 TND') && rowFor('Disney Plus').textContent.includes('2 variants'));
  console.log('  ok   variants: add/remove, duplicate + currency rules, From price summary, payload');

  /* ---- edit ---- */
  button(rowFor('PUBG'), 'Edit').click(); await t.tick();
  assert.strictEqual(drawerEl('pm-title').value, 'PUBG UC'); assert.strictEqual(drawerEl('pm-category').value, 'gaming'); assert.strictEqual(drawerEl('pm-price').value, '$5.00');
  assert.strictEqual(drawerEl('pm-mode-single').checked, true); assert.strictEqual(drawerEl('pm-stock').checked, true);
  type(drawerEl('pm-price'), '$6.50'); type(drawerEl('pm-title'), 'PUBG UC 660'); await submit(); await t.tick(260);
  assert.strictEqual(last().method, 'PUT'); assert.strictEqual(last().path, '/api/admin/products/pubg'); assert.ok(!('id' in last().body) && last().body.price === '$6.50');
  assert.ok(rowFor('PUBG UC 660') && rowFor('PUBG UC 660').textContent.includes('$6.50'));
  button(rowFor('Netflix'), 'Edit').click(); await t.tick();
  assert.strictEqual(drawerEl('pm-mode-variants').checked, true); assert.strictEqual(t.drawer().all(n => n.cls.has('variant-row')).length, 2);
  await closeDrawer();
  console.log('  ok   edit: values prefilled, PUT without id, list updates');

  /* ---- server errors, dirty-close guard ---- */
  button(t.ids.content, 'Add product').click(); await t.tick();
  type(drawerEl('pm-title'), 'Taken'); type(drawerEl('pm-id'), 'taken'); type(drawerEl('pm-category'), 'app', 'change'); type(drawerEl('pm-price'), '$1.00');
  await submit(); assert.ok(errorsShown().includes('This ID is already used by another product.')); assert.ok(El.active === drawerEl('pm-id'), 'focus target');
  assert.strictEqual(button(t.drawer(), 'Create product').disabled, false, 'save button usable again');
  type(drawerEl('pm-id'), 'pubg'); assert.ok(errorsShown().includes('This ID is already used by another product.'), 'duplicate id caught before sending');
  t.doc.fire('keydown', { key: 'Escape' }); await t.tick(260);
  assert.ok(t.drawer(), 'unsaved changes keep the drawer open'); assert.match(t.dialog().textContent, /Discard/);
  await t.answer('Keep editing'); assert.ok(t.drawer());
  t.doc.fire('keydown', { key: 'Escape' }); await t.tick(); await t.answer('Discard changes'); await t.tick(260); assert.strictEqual(t.drawer(), null);
  console.log('  ok   duplicate ID handling + discard-changes guard');

  /* ---- keyboard focus trap ---- */
  button(t.ids.content, 'Add product').click(); await t.tick();
  const focusables = t.drawer().all(n => ['button', 'input', 'select', 'textarea'].includes(n.tag) && !n.disabled && !n.hidden && !n.closest('[hidden]'));
  focusables[focusables.length - 1].focus(); t.doc.fire('keydown', { key: 'Tab' }); assert.ok(El.active === focusables[0], 'Tab wraps to first');
  focusables[0].focus(); t.doc.fire('keydown', { key: 'Tab', shiftKey: true }); assert.ok(El.active === focusables[focusables.length - 1], 'Shift+Tab wraps to last');
  await closeDrawer(); assert.strictEqual(t.drawer(), null);
  console.log('  ok   focus trap + Escape');

  /* ---- overview quick action ---- */
  await t.go('#overview');
  const qa = t.ids.content.all(n => n.cls.has('qa')).find(n => n.textContent.includes('Add product')); qa.click(); await t.tick(40);
  assert.deepStrictEqual(t.current(), ['products']); assert.ok(t.drawer() && drawerEl('pm-heading').textContent === 'Add product');
  await closeDrawer();
  console.log('  ok   overview "Add product" opens the editor');

  /* ---- API without the product routes (older server): read-only fallback ---- */
  t = loadAdmin({
    data: { '/api/products': [
      { id: 'a', title: 'Alpha', category: 'app', price: '$1.00', inStock: true, variants: [] },
      { id: 'b', title: 'Beta', category: 'app', price: '$2.00', inStock: false, variants: [] }
    ] },
    handler: (path, method) => (path === '/api/admin/products' && method === 'GET' ? { status: 404, body: {} } : (path === '/api/admin/orders' ? { status: 500, body: {} } : null))
  });
  await t.tick(); await t.go('#products');
  assert.strictEqual(rows().length, 2, 'public catalog is used instead of an error page');
  assert.ok(t.text().includes('Read-only mode') && t.text().includes('Deploy the latest server/'));
  assert.strictEqual(button(t.ids.content, 'Add product').disabled, true);
  ['Edit', 'Duplicate', 'Hide from store', 'Delete'].forEach(l => assert.strictEqual(button(rowFor('Alpha'), l).disabled, true, l + ' disabled'));
  const before2 = t.calls.length; button(rowFor('Alpha'), 'Edit').click(); await t.tick(); assert.strictEqual(t.drawer(), null); assert.strictEqual(t.calls.length, before2);
  rowFor('Beta').all(n => n.cls.has('chip-toggle'))[0].click(); await t.tick();
  assert.strictEqual(t.calls.pop().path, '/api/admin/products/b', 'stock toggle still works on older servers');
  await t.go('#status'); assert.ok(t.text().includes('Product management API') && t.text().includes('Update needed'));
  await t.go('#orders'); assert.match(t.ids.toast.textContent, /Request failed \(HTTP 500\)/, 'errors now include the HTTP status');
  console.log('  ok   older server: read-only fallback, clear notice, status row, HTTP status in errors\n\nall product management checks passed');
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
