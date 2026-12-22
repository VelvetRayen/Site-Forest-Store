const test = require('node:test');
const assert = require('node:assert');
const { computeOrder, isValidPriceLabel, parsePrice, startingPrice, withStartingPrice, needsPackSelection, validateProduct, normalizeProduct, prepareProduct, slugify } = require('./pricing');

const catalog = [
  { id: 'a', title: 'Bot', price: '$15.00', inStock: true },
  { id: 'b', title: 'Nitro', price: 'From $3.00', inStock: true, variants: [{ title: '1 Month', price: '$3.00' }, { title: '1 Year', price: '$25.00' }] },
  { id: 'c', title: 'Gone', price: '$5.00', inStock: false },
  { id: 'd', title: 'Tnd', price: '16 TND', inStock: true }
];

test('server computes totals from catalog, ignoring client prices', () => {
  const r = computeOrder([{ id: 'a', qty: 2, price: '$0.01' }, { id: 'b', variant: '1 Year', qty: 1 }], catalog);
  assert.equal(r.total, '$55.00');
  assert.equal(r.items[0].lineTotal, '$30.00');
  assert.equal(r.items[1].variant, '1 Year');
});

test('mixed currencies are summed separately', () => {
  assert.equal(computeOrder([{ id: 'a', qty: 1 }, { id: 'd', qty: 2 }], catalog).total, '$15.00 + 32 TND');
});

test('rejects unknown, out-of-stock, bad variant and bad quantity', () => {
  assert.ok(computeOrder([{ id: 'zzz', qty: 1 }], catalog).error);
  assert.match(computeOrder([{ id: 'c', qty: 1 }], catalog).error, /out of stock/);
  assert.ok(computeOrder([{ id: 'b', qty: 1 }], catalog).error);
  assert.ok(computeOrder([{ id: 'b', variant: 'nope', qty: 1 }], catalog).error);
  assert.ok(computeOrder([{ id: 'a', qty: 0 }], catalog).error);
  assert.ok(computeOrder([{ id: 'a', qty: 1.5 }], catalog).error);
  assert.ok(computeOrder([], catalog).error);
});

test('price label validation', () => {
  assert.ok(isValidPriceLabel('$15.00'));
  assert.ok(isValidPriceLabel('16 TND'));
  assert.ok(isValidPriceLabel('From $3.00'));
  assert.ok(!isValidPriceLabel('free'));
  assert.ok(!isValidPriceLabel('$0'));
  assert.ok(!isValidPriceLabel('<b>5</b> TND'));
  assert.equal(parsePrice('39 TND').currency, 'TND');
});

test('integer math: no floating point drift', () => {
  const cat = [{ id: 'x', title: 'X', price: '$0.10', inStock: true }, { id: 'y', title: 'Y', price: '12,5 TND', inStock: true }];
  assert.equal(computeOrder([{ id: 'x', qty: 3 }], cat).total, '$0.30');
  assert.equal(computeOrder([{ id: 'y', qty: 3 }], cat).total, '37.50 TND');
});

test('starting price comes from the cheapest variant', () => {
  assert.equal(startingPrice([{ price: '32 TND' }, { price: '16 TND' }]), 'From 16 TND');
  assert.equal(withStartingPrice({ price: '$4.00', variants: [{ title: 'a', price: '16 TND' }, { title: 'b', price: '32 TND' }] }).price, 'From 16 TND');
  assert.equal(withStartingPrice({ price: '$4.00' }).price, '$4.00');
});

test('"From" products without variants are ordered at that price and marked to be confirmed', () => {
  assert.ok(needsPackSelection({ price: 'From $3.00' }));
  assert.ok(!needsPackSelection({ price: 'From $3.00', variants: [{ title: 'a', price: '$3.00' }] }));
  const order = computeOrder([{ id: 'p', qty: 1 }], [{ id: 'p', title: 'PUBG', price: 'From $3.00', inStock: true }]);
  assert.strictEqual(order.total, '$3.00');
  assert.match(order.items[0].variant, /to be confirmed/);
});

test('every product in catalog.json passes validation', () => {
  for (const p of require('./catalog.json')) assert.equal(validateProduct(p), null, p.id);
  assert.ok(validateProduct({ id: 'a', title: 'A', category: 'nope', price: '$1.00', inStock: true }));
  assert.ok(validateProduct({ id: 'a', title: 'A', category: 'app', price: '$1.00', inStock: true, image: 'javascript:alert(1)' }));
});

test('slugify builds safe ids', () => {
  assert.equal(slugify('Spotify Premium (1 Year)!'), 'spotify-premium-1-year');
  assert.equal(slugify('Café  Crème'), 'cafe-creme');
  assert.equal(slugify('مرحبا'), '');
});

test('normalizeProduct trims, applies defaults and derives the variant price', () => {
  const p = normalizeProduct({ title: '  Disney   Plus ', category: 'subs', price: 'x', variants: [{ title: ' 1 month ', price: ' 12 TND ' }, { title: '1 year', price: '90 TND' }], features: [' a ', '', 'b'] });
  assert.equal(p.id, 'disney-plus');
  assert.equal(p.title, 'Disney Plus');
  assert.equal(p.price, 'From 12 TND');
  assert.deepEqual(p.features, ['a', 'b']);
  assert.equal(p.inStock, true);
  assert.equal(p.visible, true);
  assert.equal(p.icon, 'box');
});

test('prepareProduct rejects bad input with a readable error', () => {
  const base = { title: 'X', category: 'app', price: '$5.00' };
  assert.equal(prepareProduct(base).error, null);
  assert.match(prepareProduct(Object.assign({}, base, { price: 'five' })).error, /price/);
  assert.match(prepareProduct(Object.assign({}, base, { price: 'From $5.00' })).error, /variant/);
  assert.match(prepareProduct(Object.assign({}, base, { variants: [{ title: 'a', price: 'bad' }] })).error, /variant/);
  assert.match(prepareProduct(Object.assign({}, base, { variants: [{ title: 'a', price: '$1.00' }, { title: 'a', price: '$2.00' }] })).error, /duplicate/);
  assert.match(prepareProduct(Object.assign({}, base, { title: '!!!' })).error, /id/i);
  assert.match(prepareProduct(Object.assign({}, base, { features: new Array(9).fill('f') })).error, /features/);
  assert.match(prepareProduct(Object.assign({}, base, { visible: 'yes' })).error, /visible/);
});
