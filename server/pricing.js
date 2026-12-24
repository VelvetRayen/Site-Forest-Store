// Server-side price logic: the browser only sends product ids, variants and quantities.
// All money is handled as integer "minor units" (1/100 of a currency unit) to avoid floating-point drift.
const MAX_ITEMS = 25;
const MAX_QTY = 99;
const USD_TO_TND = 2.9;
const CATEGORIES = ['discord', 'gaming', 'media', 'subs', 'app'];
const PRICE_PATTERN = /^(?:From\s+)?(?:\$\s?\d+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?\s?TND)$/i;
const FROM_PATTERN = /^\s*from\s/i;

// "$15.00" -> 1500, "16 TND" -> 1600, "12,5 TND" -> 1250 (string parsing, no float math).
function toMinor(text) {
  const match = String(text == null ? '' : text).match(/(\d+)(?:[.,](\d+))?/);
  if (!match) return 0;
  const cents = ((match[2] || '') + '00').slice(0, 2);
  return parseInt(match[1], 10) * 100 + parseInt(cents, 10);
}

function parsePrice(label) {
  const text = String(label == null ? '' : label);
  const minor = toMinor(text);
  const currency = /TND/i.test(text) ? 'TND' : (text.indexOf('$') > -1 ? '$' : '');
  return { amount: minor / 100, minor, currency };
}

function formatMinor(minor, currency) {
  const whole = Math.floor(minor / 100);
  const cents = minor % 100;
  if (currency === '$') return '$' + whole + '.' + String(cents).padStart(2, '0');
  const text = cents === 0 ? String(whole) : whole + '.' + String(cents).padStart(2, '0');
  return currency ? text + ' ' + currency : text;
}

function convertMinor(minor, from, to) {
  if (!from || (to !== '$' && to !== 'TND') || from === to) return { minor, currency: from };
  return { minor: to === 'TND' ? Math.round(minor * USD_TO_TND / 50) * 50 : Math.round(minor / USD_TO_TND), currency: to };
}

function formatAmount(amount, currency) {
  return formatMinor(Math.round(amount * 100), currency);
}

function isValidPriceLabel(label) {
  return typeof label === 'string' && PRICE_PATTERN.test(label.trim()) && parsePrice(label).minor > 0;
}

// A product with variants shows the cheapest variant as its "starting" price, never a stale hand-typed label.
function startingPrice(variants) {
  if (!Array.isArray(variants) || !variants.length) return null;
  const parsed = variants.map(v => parsePrice(v.price)).filter(p => p.minor > 0);
  if (!parsed.length) return null;
  const currency = parsed[0].currency;
  const same = parsed.filter(p => p.currency === currency);
  const min = Math.min.apply(null, same.map(p => p.minor));
  const max = Math.max.apply(null, same.map(p => p.minor));
  const label = formatMinor(min, currency);
  return min === max && parsed.length === 1 ? label : 'From ' + label;
}

function startingUsd(variants) {
  if (!Array.isArray(variants) || !variants.some(v => v.priceUsd)) return '';
  return startingPrice(variants.map(v => {
    if (v.priceUsd) return { price: v.priceUsd };
    const parsed = parsePrice(v.price);
    const usd = convertMinor(parsed.minor, parsed.currency, '$');
    return { price: formatMinor(usd.minor, usd.currency) };
  })) || '';
}

function validUsd(usd, price) {
  return !usd || (isValidPriceLabel(usd) && parsePrice(usd).currency === '$' && parsePrice(price).currency === 'TND');
}

function withStartingPrice(product) {
  if (!product) return product;
  const derived = startingPrice(product.variants);
  return derived ? Object.assign({}, product, { price: derived, priceUsd: startingUsd(product.variants) }) : product;
}

// "From $3.00" with no variants: the listed price is only the minimum.
function needsPackSelection(product) {
  const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
  return !hasVariants && FROM_PATTERN.test(String(product.price || ''));
}

// requested: [{ id, variant, qty }], catalog: array of products (plain objects)
function computeOrder(requested, catalog, target) {
  if (!Array.isArray(requested) || requested.length < 1 || requested.length > MAX_ITEMS) {
    return { error: 'items must contain between 1 and ' + MAX_ITEMS + ' entries' };
  }
  const byId = new Map(catalog.map(p => [p.id, p]));
  const items = [];
  const sums = new Map(); // currency -> integer minor units (insertion order = display order)
  for (const raw of requested) {
    if (!raw || typeof raw !== 'object') return { error: 'Invalid item' };
    const qty = Number(raw.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { error: 'Invalid quantity' };
    const product = byId.get(String(raw.id));
    if (!product) return { error: 'Unknown product: ' + String(raw.id).slice(0, 40) };
    if (!product.inStock) return { error: product.title + ' is out of stock' };

    let label = product.price;
    let usdLabel = product.priceUsd;
    // "From" price without packs: order it at that price, and say so on the order.
    let variantTitle = needsPackSelection(product) ? 'Starting price, to be confirmed' : '';
    const variants = product.variants || [];
    if (variants.length) {
      const v = variants.find(x => x.title === raw.variant);
      if (!v) return { error: 'Please choose a valid option for ' + product.title };
      label = v.price;
      usdLabel = v.priceUsd;
      variantTitle = v.title;
    }
    const parsed = parsePrice(target === '$' && usdLabel ? usdLabel : label);
    const { minor, currency } = convertMinor(parsed.minor, parsed.currency, target);
    if (!(minor > 0)) return { error: 'Price unavailable for ' + product.title };

    items.push({
      productId: product.id,
      title: product.title,
      variant: variantTitle,
      qty,
      price: formatMinor(minor, currency),
      lineTotal: formatMinor(minor * qty, currency)
    });
    sums.set(currency, (sums.get(currency) || 0) + minor * qty);
  }
  const total = Array.from(sums.entries()).map(([c, m]) => formatMinor(m, c)).join(' + ');
  return { items, total };
}

// Returns an error string, or null when the product document is safe to store and render.
function validateProduct(p) {
  if (!p || typeof p !== 'object') return 'Invalid product';
  const label = p.id || 'product';
  const str = (v, max) => typeof v === 'string' && v.length <= max;
  if (typeof p.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(p.id)) return 'Invalid id: ' + label;
  if (!str(p.title, 100) || !p.title.trim()) return label + ': invalid title';
  if (!CATEGORIES.includes(p.category)) return label + ': invalid category';
  if (p.subCategory != null && !str(p.subCategory, 30)) return label + ': invalid subCategory';
  if (typeof p.inStock !== 'boolean') return label + ': inStock must be a boolean';
  if (p.visible != null && typeof p.visible !== 'boolean') return label + ': visible must be a boolean';
  if (p.badge != null && !str(p.badge, 30)) return label + ': invalid badge';
  if (p.desc != null && !str(p.desc, 400)) return label + ': invalid desc';
  if (p.icon != null && !(typeof p.icon === 'string' && /^[a-z0-9-]{1,40}$/.test(p.icon))) return label + ': invalid icon';
  if (p.image != null && p.image !== '' && !(typeof p.image === 'string' && p.image.length <= 600 && /^(https?:\/\/[^\s"'<>]+|assets\/[\w./-]+)$/.test(p.image))) return label + ': invalid image URL';
  if (p.features != null && !(Array.isArray(p.features) && p.features.length <= 8 && p.features.every(f => str(f, 120)))) return label + ': invalid features';
  if (p.variants != null) {
    if (!Array.isArray(p.variants) || p.variants.length > 12) return label + ': invalid variants';
    const seen = new Set();
    for (const v of p.variants) {
      if (!v || !str(v.title, 100) || !v.title.trim() || seen.has(v.title)) return label + ': invalid or duplicate variant title';
      seen.add(v.title);
      if (!isValidPriceLabel(v.price)) return label + ': invalid price for variant ' + v.title;
      if (!validUsd(v.priceUsd, v.price)) return label + ': invalid $ price for variant ' + v.title;
      if (v.originalPrice && !isValidPriceLabel(v.originalPrice)) return label + ': invalid original price for variant ' + v.title;
    }
  }
  if (!isValidPriceLabel(p.price)) return label + ': invalid price';
  if (!validUsd(p.priceUsd, p.price)) return label + ': invalid $ price';
  return null;
}

function slugify(text) {
  return String(text == null ? '' : text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

// Turns an admin form payload into a clean product document (trimmed text, derived price, defaults).
function normalizeProduct(input, id) {
  const src = input && typeof input === 'object' ? input : {};
  const text = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v);
  const variants = Array.isArray(src.variants) ? src.variants.map(v => {
    const out = { title: text(v && v.title), price: text(v && v.price) };
    if (v && v.originalPrice) out.originalPrice = text(v.originalPrice);
    if (v && v.priceUsd) out.priceUsd = text(v.priceUsd);
    return out;
  }) : [];
  const priceUsd = variants.length ? startingUsd(variants) : text(src.priceUsd);
  return Object.assign(priceUsd ? { priceUsd } : {}, {
    id: id || (typeof src.id === 'string' && src.id.trim() ? src.id.trim().toLowerCase() : slugify(src.title)),
    title: text(src.title),
    category: text(src.category),
    subCategory: text(src.subCategory || ''),
    price: variants.length ? (startingPrice(variants) || '') : text(src.price),
    badge: text(src.badge || ''),
    desc: text(src.desc || ''),
    icon: text(src.icon || 'box'),
    image: text(src.image || ''),
    features: Array.isArray(src.features) ? src.features.map(text).filter(Boolean) : [],
    inStock: src.inStock === undefined ? true : src.inStock,
    visible: src.visible === undefined ? true : src.visible,
    variants
  });
}

// normalize + validate; a "From" price with no variants is rejected because it could not be ordered.
function prepareProduct(input, id) {
  const product = normalizeProduct(input, id);
  const error = validateProduct(product) ||
    (needsPackSelection(product) ? product.id + ': add at least one variant, or use a fixed price instead of "From ..."' : null);
  return { product, error };
}

module.exports = {
  parsePrice, formatAmount, formatMinor, isValidPriceLabel, startingPrice, withStartingPrice,
  needsPackSelection, computeOrder, startingUsd, validateProduct, slugify, normalizeProduct, prepareProduct, CATEGORIES, MAX_ITEMS, MAX_QTY
};
