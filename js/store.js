const CATALOG_CACHE_KEY = 'forest_catalog_cache';

const STORE_LABELS = {
  addToCart: { en: 'Add to cart', fr: 'Ajouter au panier', ar: 'أضف إلى السلة' }
};
function label(key) {
  const saved = localStorage.getItem('forest_lang');
  const lang = ['en', 'fr', 'ar'].includes(saved) ? saved : 'en';
  return STORE_LABELS[key][lang];
}
const FALLBACK_IMG = 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=600&q=80';
let PRODUCTS = cachedCatalog();

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function safeUrl(url) {
  const value = String(url || '').trim();
  return /^(https?:\/\/|assets\/)/i.test(value) ? value : FALLBACK_IMG;
}
function safeIcon(name) {
  return /^[a-z0-9-]{1,40}$/.test(String(name || '')) ? name : 'box';
}
// No packs to choose from and a "From" price: the final amount is confirmed by the seller.
function needsQuote(product) {
  return !(product.variants && product.variants.length) && /^\s*from\s/i.test(String(product.price || ''));
}
function priceOnly(label) {
  return String(label || '').replace(/^\s*from\s+/i, '');
}

// Show "Starting from" only when the price really varies.
function isStartingPrice(p) {
  if (/^\s*from\s/i.test(String(p.price || ''))) return true;
  return new Set((p.variants || []).map(v => v.price)).size > 1;
}

function cachedCatalog() {
  try {
    const cached = JSON.parse(localStorage.getItem(CATALOG_CACHE_KEY));
    return Array.isArray(cached) ? cached : [];
  } catch (e) { return []; }
}

function applyCatalog(list) {
  PRODUCTS = list;
  try { localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(list)); } catch (e) {}
  Cart.sync(PRODUCTS);
}

async function fetchCatalog() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const base = ((window.FOREST_CONFIG && window.FOREST_CONFIG.apiBaseUrl) || '').replace(/\/+$/, '');
    const res = await fetch(base + '/api/products', { signal: controller.signal });
    const data = await res.json();
    if (!res.ok || !Array.isArray(data) || !data.length) return null;
    return data;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let catalogRetryTimer = null;
let catalogGaveUp = false;

function skeletonHtml() {
  const card = '<div class="sk-card"><div class="sk sk-media"></div><div class="sk sk-line"></div><div class="sk sk-line short"></div><div class="sk sk-btn"></div></div>';
  return '<p class="sk-note" role="status">Loading products… this can take up to a minute.</p><div class="sk-grid" aria-hidden="true">' + card.repeat(8) + '</div>';
}

// The product picture flies to the cart icon, then the counter jumps
function flyToCart(productId) {
  const card = Array.from(document.querySelectorAll('[data-product]')).find(c => c.dataset.product === productId);
  const img = card && card.querySelector('.product-img');
  const target = Array.from(document.querySelectorAll('.cart-nav-btn')).find(b => b.getClientRects().length);
  if (!img || !img.src || !target || !img.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = img.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const ghost = img.cloneNode();
  ghost.removeAttribute('class');
  ghost.alt = '';
  ghost.className = 'fly-ghost';
  Object.assign(ghost.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
  document.body.appendChild(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  ghost.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 80}px) scale(.4)`, opacity: .9 },
    { transform: `translate(${dx}px, ${dy}px) scale(.06)`, opacity: .4 }
  ], { duration: 750, easing: 'ease-in-out' }).onfinish = () => {
    ghost.remove();
    target.classList.remove('cart-bump');
    void target.offsetWidth;
    target.classList.add('cart-bump');
  };
}
async function loadCatalog() {
  const fresh = await fetchCatalog();
  if (fresh) { applyCatalog(fresh); return; }
  PRODUCTS = PRODUCTS.length ? PRODUCTS : cachedCatalog();
  if (catalogRetryTimer) return;
  let tries = 0;
  catalogRetryTimer = setInterval(async () => {
    tries += 1;
    const data = await fetchCatalog();
    if (data) {
      clearInterval(catalogRetryTimer); catalogRetryTimer = null;
      applyCatalog(data);
      renderProducts();
    } else if (tries >= 20) {
      clearInterval(catalogRetryTimer); catalogRetryTimer = null;
      catalogGaveUp = true;
      renderProducts();
    }
  }, 8000);
}

let currentPage = 1;
let currentCategory = 'all';
let currentSubCategory = 'all';
let searchQuery = '';
const PRODUCTS_PER_PAGE = 8;
const MAX_PAGES = 10;

function normalizeText(text) {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function getFilteredProducts() {
  const query = normalizeText(searchQuery);
  return PRODUCTS.filter(p => {
    const matchesCategory = currentCategory === 'all' || p.category === currentCategory;
    const matchesSubCategory = (currentCategory !== 'discord') || (currentSubCategory === 'all') || (p.subCategory === currentSubCategory);
    const matchesSearch = query === '' ||
                          normalizeText(p.title).includes(query) ||
                          normalizeText(p.desc).includes(query);
    return matchesCategory && matchesSubCategory && matchesSearch;
  });
}

function productCard(p) {
  const id = esc(p.id);
  const features = (Array.isArray(p.features) ? p.features : []).slice(0, 2).map(f =>
    `<li><i data-lucide="check"></i><span>${esc(f)}</span></li>`).join('');
  const action = `<button type="button" class="btn-primary p-buy" data-action="buy" data-id="${id}" ${!p.inStock ? 'disabled' : ''}><span>${p.inStock ? esc(label('addToCart')) : 'Sold Out'}</span><i data-lucide="${p.inStock ? 'plus' : 'slash'}"></i></button>`;
  return `
    <article class="card-hover p-card${p.inStock ? '' : ' is-sold-out'}" data-product="${id}">
      <div class="p-media">
        <img class="product-img" data-src="${esc(safeUrl(p.image))}" alt="${esc(p.title)}" decoding="async" />
        <div class="p-tags">
          ${p.badge ? `<span class="p-badge">${esc(p.badge)}</span>` : '<span></span>'}
          <span class="p-stock">${p.inStock ? 'In Stock' : 'Out of Stock'}</span>
        </div>
        <span class="p-icon"><i data-lucide="${esc(safeIcon(p.icon))}"></i></span>
      </div>
      <div class="p-body">
        <h3 class="p-title">${esc(p.title)}</h3>
        <p class="p-desc">${esc(p.desc)}</p>
        <ul class="p-features">${features}</ul>
        <button type="button" class="details-btn" data-action="details" data-id="${id}">Details</button>
      </div>
      <div class="p-footer">
        <div class="p-price">
          <span class="p-from">${isStartingPrice(p) ? 'Starting from' : 'Price'}</span>
          <span class="p-amount">${esc(shownPrice(priceOnly(p.price), priceOnly(p.priceUsd)))}</span>
        </div>
        ${action}
      </div>
    </article>
  `;
}

function shownPrice(text, usdText) {
  return typeof Currency === 'undefined' ? text : Currency.label(text, usdText);
}

const SECTIONS = [['discord', 'Discord'], ['gaming', 'Gaming & Top-Ups'], ['subs', 'Subscriptions'], ['media', 'Social Media'], ['app', 'Recharge App']];
const PER_SECTION = 4;
const BADGE_RANK = ['BEST SELLER', 'HOT', 'POPULAR', 'TRENDING'];
// Used only to compare $ and TND prices when sorting. Never shown to customers.
const SORT_USD_TO_TND = 2.9;
let sortMode = 'popular';
let inStockOnly = false;

function sortValue(p) {
  const prices = (p.variants && p.variants.length) ? p.variants.map(v => v.price) : [p.price];
  return Math.min(...prices.map(text => {
    const amount = parseFloat((String(text || '').match(/\d+(?:[.,]\d+)?/) || ['0'])[0].replace(',', '.'));
    return /TND/i.test(text) ? amount : amount * SORT_USD_TO_TND;
  }));
}
function popularRank(p) {
  const i = BADGE_RANK.indexOf(String(p.badge || '').toUpperCase());
  return i < 0 ? BADGE_RANK.length : i;
}
function arrange(list) {
  const compare = sortMode === 'price-asc' ? (a, b) => sortValue(a) - sortValue(b)
    : sortMode === 'price-desc' ? (a, b) => sortValue(b) - sortValue(a)
    : (a, b) => popularRank(a) - popularRank(b);
  return list.filter(p => !inStockOnly || p.inStock)
    .sort((a, b) => (Number(!a.inStock) - Number(!b.inStock)) || compare(a, b));
}

function updateCounts() {
  if (!PRODUCTS.length) return;
  const pool = PRODUCTS.filter(p => !inStockOnly || p.inStock);
  document.querySelectorAll('.filter-btn[data-category], .sub-filter-btn').forEach(btn => {
    const { category, sub } = btn.dataset;
    const count = pool.filter(p => category
      ? (category === 'all' || p.category === category)
      : (p.category === 'discord' && (sub === 'all' || p.subCategory === sub))).length;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent.trim();
    btn.textContent = `${btn.dataset.label} (${count})`;
  });
}

function sectionsHtml(list) {
  const known = SECTIONS.map(s => s[0]);
  const groups = SECTIONS.map(([key, title]) => ({ key, title, items: list.filter(p => p.category === key) }));
  groups.push({ key: '', title: 'Other', items: list.filter(p => !known.includes(p.category)) });
  return groups.filter(g => g.items.length).map(g => `
    <section class="store-section" aria-label="${esc(g.title)}">
      <div class="section-head">
        <h2>${esc(g.title)} <span>(${g.items.length})</span></h2>
        ${g.key && g.items.length > PER_SECTION ? `<button type="button" class="view-all-btn" data-action="view-all" data-category="${g.key}">View all &rarr;</button>` : ''}
      </div>
      <div class="products-row">${(g.key ? g.items.slice(0, PER_SECTION) : g.items).map(productCard).join('')}</div>
    </section>`).join('');
}

// Download a product image only when its card is about to appear on screen.
const imageObserver = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) showImage(e.target); }), { rootMargin: '150px 0px' })
  : null;

function showImage(img) {
  if (imageObserver) imageObserver.unobserve(img);
  img.src = img.getAttribute('data-src');
  img.removeAttribute('data-src');
}

function lazyLoadImages(container) {
  if (imageObserver) imageObserver.disconnect();
  container.querySelectorAll('img[data-src]').forEach(img => imageObserver ? imageObserver.observe(img) : showImage(img));
}

function renderProducts() {
  const container = document.getElementById('products-grid');
  if (!PRODUCTS.length) {
    container.innerHTML = catalogGaveUp
      ? '<p class="sk-note" role="alert">Products could not be loaded. Please refresh the page.</p>'
      : skeletonHtml();
    return;
  }
  updateCounts();
  const noProds = document.getElementById('no-products');
  const filtered = arrange(getFilteredProducts());

  if (filtered.length === 0) {
    container.style.display = 'none';
    noProds.style.display = 'block';
    renderPagination(0);
    return;
  }

  container.style.display = 'block';
  noProds.style.display = 'none';

  if (currentCategory === 'all' && !searchQuery.trim()) {
    container.innerHTML = sectionsHtml(filtered);
    renderPagination(0);
  } else {
    const totalPages = Math.max(1, Math.min(Math.ceil(filtered.length / PRODUCTS_PER_PAGE), MAX_PAGES));
    if (currentPage > totalPages) currentPage = totalPages;
    const startIndex = (currentPage - 1) * PRODUCTS_PER_PAGE;
    container.innerHTML = `<div class="products-row">${filtered.slice(startIndex, startIndex + PRODUCTS_PER_PAGE).map(productCard).join('')}</div>`;
    renderPagination(totalPages);
  }
  lazyLoadImages(container);
  if (window.lucide) lucide.createIcons();
}

function showDetails(productId) {
  const p = PRODUCTS.find(item => item.id === productId);
  if (!p) return;
  const features = (Array.isArray(p.features) ? p.features : []).map(f => `<li>✓ ${esc(f)}</li>`).join('');
  const canBuy = p.inStock;
  document.body.insertAdjacentHTML('beforeend', `
    <div class="modal-overlay active" id="details-modal" role="dialog" aria-modal="true" aria-labelledby="details-title">
      <div class="modal-card">
        <h3 id="details-title" style="color:#fff; margin:0 0 10px;">${esc(p.title)}</h3>
        <p style="color:#9ca3af; font-size:14px; line-height:1.7;">${esc(p.desc)}</p>
        <ul class="details-list">${features}</ul>
        <p style="color:var(--green-a); font-weight:900; font-size:20px;">${esc(shownPrice(p.price, p.priceUsd))}</p>
        <div style="display:flex; gap:10px;">
          ${canBuy ? `<button type="button" class="btn-primary details-action" data-buy>${esc(label('addToCart'))}</button>` : ''}
          <button type="button" class="details-action details-close" data-close>Close</button>
        </div>
      </div>
    </div>`);
  const box = document.getElementById('details-modal');
  const opener = document.activeElement;
  const onKey = e => { if (e.key === 'Escape') close(); };
  function close() {
    box.remove();
    document.removeEventListener('keydown', onKey);
    if (opener && opener.focus) opener.focus();
  }
  document.addEventListener('keydown', onKey);
  box.addEventListener('click', e => {
    if (e.target.closest('[data-buy]')) { close(); addToCartFromCard(productId); }
    else if (e.target === box || e.target.closest('[data-close]')) close();
  });
  box.querySelector('[data-close]').focus();
}

window.addEventListener('storage', (e) => { if (e.key === 'forest_lang') renderProducts(); });
if (window.Currency) Currency.subscribe(renderProducts);

document.getElementById('products-grid').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  if (btn.dataset.action === 'buy') addToCartFromCard(btn.dataset.id);
  if (btn.dataset.action === 'details') showDetails(btn.dataset.id);
  if (btn.dataset.action === 'view-all') {
    document.querySelector(`.filter-btn[data-category="${btn.dataset.category}"]`).click();
    document.getElementById('products-grid').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});
document.getElementById('products-grid').addEventListener('error', (e) => {
  const img = e.target;
  if (img && img.tagName === 'IMG' && !img.dataset.fallback) { img.dataset.fallback = '1'; img.src = FALLBACK_IMG; }
}, true);

const PAGE_BTN = 'border:1px solid rgba(0,255,82,0.2); padding:8px 16px; border-radius:10px; font-weight:700; transition:all 0.3s;';
function renderPagination(totalPages) {
  let navContainer = document.getElementById('pagination-nav');
  if (!navContainer) {
    navContainer = document.createElement('nav');
    navContainer.id = 'pagination-nav';
    navContainer.setAttribute('aria-label', 'Products pages');
    navContainer.style.cssText = "display:flex; justify-content:center; align-items:center; gap:10px; margin-top:40px;";
    navContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-page]');
      if (btn && !btn.disabled) changePage(parseInt(btn.dataset.page, 10));
    });
    document.getElementById('products-grid').parentNode.appendChild(navContainer);
  }

  if (totalPages <= 1) {
    navContainer.innerHTML = '';
    return;
  }

  const atStart = currentPage === 1;
  const atEnd = currentPage === totalPages;
  let html = `<button type="button" data-page="${currentPage - 1}" ${atStart ? 'disabled' : ''} style="background:rgba(255,255,255,0.03); color:#fff; ${PAGE_BTN} opacity:${atStart ? 0.4 : 1}; cursor:${atStart ? 'not-allowed' : 'pointer'};">&laquo; Prev</button>`;
  for (let i = 1; i <= totalPages; i++) {
    const active = i === currentPage;
    html += `<button type="button" data-page="${i}" ${active ? 'aria-current="page"' : ''} style="background:${active ? 'var(--green-a)' : 'rgba(255,255,255,0.03)'}; color:${active ? '#000' : '#fff'}; border:1px solid ${active ? 'var(--green-a)' : 'rgba(0,255,82,0.2)'}; font-weight:800; padding:8px 14px; border-radius:10px; cursor:pointer; transition:all 0.3s; box-shadow:${active ? '0 0 15px rgba(0,255,82,0.4)' : 'none'};">${i}</button>`;
  }
  html += `<button type="button" data-page="${currentPage + 1}" ${atEnd ? 'disabled' : ''} style="background:rgba(255,255,255,0.03); color:#fff; ${PAGE_BTN} opacity:${atEnd ? 0.4 : 1}; cursor:${atEnd ? 'not-allowed' : 'pointer'};">Next &raquo;</button>`;
  navContainer.innerHTML = html;
}

function changePage(page) {
  currentPage = page;
  renderProducts();
  document.getElementById('products-grid').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

document.querySelectorAll('.filter-btn[data-category]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');

    currentCategory = e.currentTarget.getAttribute('data-category');
    currentSubCategory = 'all';

    const subFilterContainer = document.getElementById('subfilter-container');
    if (subFilterContainer) {
      if (currentCategory === 'discord') {
        subFilterContainer.style.display = 'flex';
      } else {
        subFilterContainer.style.display = 'none';
      }
    }

    document.querySelectorAll('.sub-filter-btn').forEach(b => b.classList.remove('active'));
    document.querySelector('.sub-filter-btn[data-sub="all"]')?.classList.add('active');

    currentPage = 1;
    renderProducts();
  });
});

document.querySelectorAll('.sub-filter-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.sub-filter-btn').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');

    currentSubCategory = e.currentTarget.getAttribute('data-sub');
    currentPage = 1;
    renderProducts();
  });
});

document.getElementById('store-sort').addEventListener('change', (e) => {
  sortMode = e.target.value;
  currentPage = 1;
  renderProducts();
});
document.getElementById('store-instock').addEventListener('change', (e) => {
  inStockOnly = e.target.checked;
  currentPage = 1;
  renderProducts();
});

// Keeps the sticky toolbar right under the fixed navbar.
function measureToolbar() {
  const nav = document.querySelector('#navbar .nav-container').offsetHeight + 29;
  const bar = document.getElementById('store-toolbar').offsetHeight;
  document.documentElement.style.setProperty('--nav-h', nav + 'px');
  document.documentElement.style.setProperty('--sticky-h', (nav + bar + 12) + 'px');
}
window.addEventListener('resize', measureToolbar);
window.addEventListener('load', measureToolbar);
measureToolbar();

const searchInput = document.getElementById('store-search-input');
let searchTimer = null;
if (searchInput) {
  searchInput.addEventListener('input', (e) => {
    const value = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = value;
      currentPage = 1;

      const subFilterContainer = document.getElementById('subfilter-container');
      if (currentCategory === 'discord') {
        if (subFilterContainer) subFilterContainer.style.display = 'flex';
      } else {
        if (subFilterContainer) subFilterContainer.style.display = 'none';
        currentSubCategory = 'all';
      }

      renderProducts();
    }, 200);
  });
}

const modal = document.getElementById('order-modal');
const closeModalBtn = document.getElementById('close-modal');
let currentSelectedProduct = null;

let checkoutMode = 'single';

function requireLogin() {
  if (Auth.isLoggedIn()) return true;
  showToast('🔒 Authentication Required', 'Please log in to your account before placing an order.');
  return false;
}

function openOrderModal(productId, options) {
  if (!(options && options.skipAuth) && !requireLogin()) return;

  const product = PRODUCTS.find(p => p.id === productId);
  if (!product || !product.inStock) return;
  currentSelectedProduct = product;
  checkoutMode = 'single';
  document.getElementById('cart-summary').style.display = 'none';
  document.getElementById('add-to-cart-btn').style.display = 'flex';

  document.getElementById('modal-product-title').textContent = product.title;
  document.getElementById('modal-product-price').textContent = shownPrice(product.price, product.priceUsd);
  document.getElementById('modal-product-img').src = safeUrl(product.image);

  const variantsContainer = document.getElementById('variants-container');
  const variantsOptions = document.getElementById('variants-options');

  if (product.variants && product.variants.length > 0) {
    variantsContainer.style.display = 'block';
    variantsOptions.innerHTML = product.variants.map((v, index) => `
      <label style="display:flex; align-items:center; justify-content:space-between; padding:10px 12px; background:rgba(255,255,255,.03); border:1px solid rgba(0,255,82,.2); border-radius:10px; cursor:pointer;">
        <div style="display:flex; align-items:center; gap:8px;">
          <input type="radio" name="product_variant" value="${esc(v.title)}" data-index="${index}" ${index === 0 ? 'checked' : ''} style="accent-color:var(--green-a);" />
          <span style="font-size:13px; color:#fff; font-weight:700;">${esc(v.title)}</span>
        </div>
        <span style="font-size:13px; color:var(--green-a); font-weight:800;">${esc(shownPrice(v.price, v.priceUsd))}</span>
      </label>
    `).join('');
    document.getElementById('modal-product-price').textContent = shownPrice(product.variants[0].price, product.variants[0].priceUsd);
  } else {
    variantsContainer.style.display = 'none';
    variantsOptions.innerHTML = '';
  }

  document.querySelector('input[name="payment"][value="D17"]').checked = true;
  updatePaymentFields();
  resetCoupon();

  document.getElementById('submit-order-btn').style.display = 'flex';

  modal.classList.add('active');
  if (window.lucide) lucide.createIcons();
}

function addToCartFromModal() {
  if (!currentSelectedProduct) return;
  const checked = document.querySelector('input[name="product_variant"]:checked');
  const variant = checked ? currentSelectedProduct.variants.find(v => v.title === checked.value) : null;
  Cart.add(currentSelectedProduct, variant);
  flyToCart(currentSelectedProduct.id);
  modal.classList.remove('active');
  showToast('🛒 Added to cart', currentSelectedProduct.title + (variant ? ' (' + variant.title + ')' : ''));
}

function addToCartFromCard(productId) {
  const product = PRODUCTS.find(p => p.id === productId);
  if (!product || !product.inStock) return;
  if (product.variants && product.variants.length > 0) {
    openOrderModal(productId, { skipAuth: true });
    return;
  }
  Cart.add(product, null);
  flyToCart(product.id);
  showToast('🛒 Added to cart', product.title + (needsQuote(product) ? ' - starting price, final amount to be confirmed' : ''));
}

function openCartCheckout() {
  if (!Cart.count() || !requireLogin()) return;
  const items = Cart.getItems();
  checkoutMode = 'cart';
  currentSelectedProduct = null;

  document.getElementById('modal-product-title').textContent = `Cart (${Cart.count()} items)`;
  document.getElementById('modal-product-price').textContent = Cart.totalLabel();
  document.getElementById('modal-product-img').src = safeUrl(items[0].image || 'assets/img/logo.png');

  const summary = document.getElementById('cart-summary');
  summary.innerHTML = '';
  items.forEach(i => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex; justify-content:space-between; gap:12px;';
    const name = document.createElement('span');
    const listed = PRODUCTS.find(p => p.id === i.id);
    const note = listed && needsQuote(listed) ? ' - starting price, to be confirmed' : '';
    name.textContent = `${i.qty}× ${i.title}${i.variant ? ' (' + i.variant + ')' : ''}${note}`;
    const price = document.createElement('span');
    price.style.cssText = 'color:var(--green-a); font-weight:800; white-space:nowrap;';
    price.textContent = Cart.shown(i.amount, i.currency, i.qty, i.usd);
    row.appendChild(name);
    row.appendChild(price);
    summary.appendChild(row);
  });
  summary.style.display = 'flex';

  document.getElementById('variants-container').style.display = 'none';
  document.getElementById('variants-options').innerHTML = '';
  document.getElementById('add-to-cart-btn').style.display = 'none';
  document.getElementById('submit-order-btn').style.display = 'flex';

  document.querySelector('input[name="payment"][value="D17"]').checked = true;
  updatePaymentFields();
  resetCoupon();

  modal.classList.add('active');
  if (window.lucide) lucide.createIcons();
}

// The server computes the discount; this only previews it.
let appliedCoupon = '';
function resetCoupon(message, isError) {
  appliedCoupon = '';
  const msg = document.getElementById('coupon-msg');
  msg.textContent = message || '';
  msg.className = isError ? 'error' : '';
  document.getElementById('coupon-total').hidden = true;
}
async function applyCoupon() {
  const code = document.getElementById('coupon-code').value.trim().toUpperCase();
  resetCoupon();
  if (!code || !requireLogin()) return;
  let res;
  try {
    res = await Auth.request('/api/coupons/check', { method: 'POST', timeoutMs: 60000, body: { code, items: selectedItems(), currency: orderCurrency() } });
  } catch (err) {
    return resetCoupon('No response from the server, try again.', true);
  }
  if (!res.ok) return resetCoupon(res.data.error || 'Coupon not accepted', true);
  appliedCoupon = res.data.code;
  document.getElementById('coupon-msg').textContent = `✓ ${res.data.code} applied: -${res.data.percent}%`;
  const box = document.getElementById('coupon-total');
  box.querySelector('s').textContent = res.data.subtotal;
  box.querySelector('b').textContent = res.data.total;
  box.hidden = false;
}
document.getElementById('coupon-apply').addEventListener('click', applyCoupon);
document.getElementById('coupon-code').addEventListener('input', () => resetCoupon());
document.getElementById('coupon-code').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); }
});

function updateVariantPrice(price, priceUsd) {
  document.getElementById('modal-product-price').textContent = shownPrice(price, priceUsd);
}

document.getElementById('variants-options').addEventListener('change', (e) => {
  const radio = e.target.closest('input[name="product_variant"]');
  if (!radio || !currentSelectedProduct || !currentSelectedProduct.variants) return;
  const variant = currentSelectedProduct.variants[Number(radio.dataset.index)];
  if (variant) updateVariantPrice(variant.price, variant.priceUsd);
  if (appliedCoupon) applyCoupon();
});

function updatePaymentFields() {
  const dynamicFields = document.getElementById('dynamic-fields');
  const user = Auth.getUser();
  const who = user ? `Ordering as <strong>${esc(user.username || user.name)}</strong>${user.discordId && !user.discordId.startsWith('g:') ? ` <span>(Discord ID ${esc(user.discordId)})</span>` : ''}` : '';
  if (!document.getElementById('customer-numero')) {
    dynamicFields.innerHTML = `
      <p id="order-as" class="order-as"></p>
      <div class="field-group">
        <label class="field-label" for="customer-numero">Numéro de téléphone (Obligatoire)</label>
        <input class="field-input" type="tel" id="customer-numero" name="phone" required autocomplete="tel" inputmode="tel" placeholder="e.g. 27966681" />
      </div>
      <div class="field-group">
        <label class="field-label" for="user-email">Email Address (Obligatoire)</label>
        <input class="field-input" type="email" id="user-email" name="email" required autocomplete="email" placeholder="name@example.com" />
      </div>
    `;
  }
  document.getElementById('order-as').innerHTML = who;
}

document.getElementById('order-form').addEventListener('submit', handleOrderSubmit);
document.getElementById('add-to-cart-btn').addEventListener('click', addToCartFromModal);
document.querySelectorAll('input[name="payment"]').forEach(radio => radio.addEventListener('change', updatePaymentFields));

closeModalBtn.addEventListener('click', () => {
  modal.classList.remove('active');
});

modal.addEventListener('click', (e) => {
  if (e.target === modal) modal.classList.remove('active');
});

const INVOICES_KEY = 'forest_invoices';
const INVOICE_LINES_Y = [384, 353, 322];

function orderCurrency() {
  return window.Currency ? Currency.code() : '';
}

function selectedItems() {
  if (checkoutMode === 'cart') {
    return Cart.getItems().map(i => ({ id: i.id, variant: i.variant, qty: i.qty }));
  }
  const checked = document.querySelector('input[name="product_variant"]:checked');
  const variant = checked ? currentSelectedProduct.variants.find(v => v.title === checked.value) : null;
  return [{ id: currentSelectedProduct.id, variant: variant ? variant.title : '', qty: 1 }];
}

function describeItem(i) {
  return `${i.qty > 1 ? i.qty + 'x ' : ''}${i.title}${i.variant ? ' (' + i.variant + ')' : ''}`;
}

function pdfSafe(font, text) {
  return Array.from(String(text)).map(ch => {
    try {
      font.widthOfTextAtSize(ch, 1);
      return ch;
    } catch (err) {
      return '?';
    }
  }).join('');
}

function fitSize(font, text, maxSize, maxWidth) {
  let size = maxSize;
  while (size > 8 && font.widthOfTextAtSize(text, size) > maxWidth) size -= 1;
  return size;
}

// pdf-lib is large, so it is only downloaded once an order has been placed.
function loadPdfLib() {
  if (window.PDFLib) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/pdf-lib@1.4.0/dist/pdf-lib.min.js';
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(new Error('PDF library unavailable')); };
    document.head.appendChild(script);
  });
}

async function buildInvoice(order) {
  await loadPdfLib();
  const response = await fetch('assets/docs/facture.pdf');
  if (!response.ok) {
    throw new Error('facture.pdf introuvable sur le serveur (vérifiez que le fichier "facture.pdf" est bien uploadé à la racine du site).');
  }
  const { PDFDocument, rgb, StandardFonts } = PDFLib;
  const pdfDoc = await PDFDocument.load(await response.arrayBuffer());
  const page = pdfDoc.getPages()[0];
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const color = rgb(0.1, 0.1, 0.1);
  const draw = (text, x, y, size) => {
    const safe = pdfSafe(font, text);
    page.drawText(safe, { x, y, size: size || fitSize(font, safe, 11, 380), font, color });
  };

  draw(order.customer.phone, 180, 593, 11);
  draw(order.customer.email, 180, 567, 11);
  draw(order.invoiceDiscordId, 180, 541, 11);
  draw(order.invoiceUsername, 180, 515, 11);

  const single = order.items.length === 1;
  const rows = order.items.length > INVOICE_LINES_Y.length
    ? order.items.slice(0, INVOICE_LINES_Y.length - 1).concat([{ more: order.items.length - (INVOICE_LINES_Y.length - 1) }])
    : order.items;
  rows.forEach((row, n) => {
    const y = INVOICE_LINES_Y[n];
    if (row.more) {
      draw(`+ ${row.more} more items`, 62, y, 13);
      return;
    }
    const name = pdfSafe(font, describeItem(row));
    draw(name, 62, y, fitSize(font, name, single ? 24 : 13, 400));
    draw(row.lineTotal, 482, single ? y - 9 : y, single ? 20 : 13);
  });

  const total = pdfSafe(font, order.total);
  draw(total, 452, 188, fitSize(font, total, 16, 130));
  draw(order.payment, 60, 69, 20);

  return new Blob([await pdfDoc.save()], { type: 'application/pdf' });
}

function blobToDataUrl(blob) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}

function cacheInvoice(order, factureData) {
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(INVOICES_KEY)) || {}; } catch (err) {}
  cache[order.orderId] = { pdf: factureData, invoiceUsername: order.invoiceUsername, invoiceDiscordId: order.invoiceDiscordId };
  const ids = Object.keys(cache);
  ids.slice(0, Math.max(0, ids.length - 10)).forEach(id => delete cache[id]);
  try { localStorage.setItem(INVOICES_KEY, JSON.stringify(cache)); } catch (err) {}
}

let pendingCheckout = null;
function newIdempotencyKey() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
function checkoutKeyFor(items, payment) {
  const fingerprint = JSON.stringify([items, payment]);
  if (!pendingCheckout || pendingCheckout.fingerprint !== fingerprint) {
    pendingCheckout = { fingerprint, key: newIdempotencyKey() };
  }
  return pendingCheckout.key;
}

async function handleOrderSubmit(e) {
  e.preventDefault();
  if (!requireLogin()) return;
  if (checkoutMode === 'cart' ? !Cart.count() : !currentSelectedProduct) return;

  const submitBtn = document.getElementById('submit-order-btn');
  if (submitBtn && submitBtn.disabled) return;
  const user = Auth.getUser();
  const payment = document.querySelector('input[name="payment"]:checked').value;
  const customer = {
    email: document.getElementById('user-email').value.trim(),
    phone: document.getElementById('customer-numero').value.trim()
  };
  const items = selectedItems();
  const coupon = document.getElementById('coupon-code').value.trim().toUpperCase();
  const idempotencyKey = checkoutKeyFor(items, payment + '|' + coupon + '|' + orderCurrency());

  if (submitBtn) submitBtn.disabled = true;
  showToast('Processing...', 'Sending your order...');

  let res;
  try {
    res = await Auth.request('/api/orders', { method: 'POST', timeoutMs: 60000, body: { items, payment, customer, coupon, idempotencyKey, currency: orderCurrency() } });
  } catch (err) {
    if (submitBtn) submitBtn.disabled = false;
    showToast('No response from the server', 'Your order may already have been received. Press "Continue order" again: it will not create a duplicate.');
    return;
  }
  if (submitBtn) submitBtn.disabled = false;

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      showToast('🔒 Session problem', res.data.error || 'Please log in again.');
      setTimeout(() => { location.href = Auth.loginUrl(); }, 1800);
    } else {
      showToast('Order not sent', res.data.error || 'Please check your order and try again.');
      if (res.status === 400) loadCatalog().then(renderProducts);
    }
    return;
  }

  pendingCheckout = null;
  document.getElementById('coupon-code').value = '';
  resetCoupon();
  const saved = res.data.order;
  const order = {
    orderId: saved.orderId,
    date: new Date(saved.date).toLocaleString(),
    payment: saved.payment,
    items: saved.items,
    total: saved.total,
    invoiceUsername: (saved.customer && saved.customer.discordUsername) || (user && user.username) || 'Client',
    invoiceDiscordId: (saved.customer && saved.customer.discordId) || (user && !String(user.discordId).startsWith('g:') && user.discordId) || '-',
    customer
  };

  if (checkoutMode === 'cart') Cart.clear();
  modal.classList.remove('active');
  if (res.data.duplicate) showToast('Order already received', `Order ${order.orderId} was already saved, no duplicate was created.`);

  let blob = null;
  try {
    blob = await buildInvoice(order);
  } catch (error) {
    blob = null;
  }
  if (blob) {
    try { cacheInvoice(order, await blobToDataUrl(blob)); } catch (err) {}
  }
  showCompletionOptions(order, !!blob);
}

function showCompletionOptions(order, invoiceOk) {
  const storePhone = FOREST_CONFIG.whatsappNumber.replace(/\D/g, '');
  const product = order.items.map(describeItem).join(", ");
  const note = invoiceOk
    ? 'My invoice is in my profile, I will send it to you here to complete the purchase.'
    : 'The invoice could not be generated, here is my order ID to complete the purchase.';
  const messageText = `Hello Forest Service, I have placed an order:\n- Product: ${product}\n- Price: ${order.total}\n- Payment: ${order.payment}\n- Phone number: ${order.customer.phone}\n- Order ID: ${order.orderId}\n\n${note}`;
  const whatsappUrl = `https://wa.me/${storePhone}?text=${encodeURIComponent(messageText)}`;
  const instagramUrl = FOREST_CONFIG.instagramUrl;

  const copy = {
    en: {
      toggle: 'AR', dir: 'ltr',
      heading: invoiceOk ? 'Order received, invoice generated! 🎉' : 'Order received ✅',
      text: invoiceOk
        ? 'Your invoice is saved in your profile. Download it and send it to us on WhatsApp or Instagram, including your order ID:'
        : 'Your order was saved, but the PDF invoice could not be generated. To complete the purchase, please contact us on WhatsApp or Instagram and give us your order ID:',
      whatsapp: 'Continue Order & WhatsApp', instagram: 'Continue Order & Instagram', track: 'Track my order', close: 'Close'
    },
    ar: {
      toggle: 'EN', dir: 'rtl',
      heading: invoiceOk ? 'تم استلام طلبك وإنشاء الفاتورة! 🎉' : 'تم استلام طلبك ✅',
      text: invoiceOk
        ? 'الفاتورة محفوظة في حسابك. حمّلها وأرسلها لنا عبر واتساب أو إنستغرام مع رقم الطلب:'
        : 'تم حفظ طلبك، لكن تعذّر إنشاء الفاتورة. لإتمام الشراء تواصل معنا عبر واتساب أو إنستغرام وأرسل لنا رقم الطلب:',
      whatsapp: 'متابعة الطلب عبر واتساب', instagram: 'متابعة الطلب عبر إنستغرام', track: 'تتبع طلبي', close: 'إغلاق'
    }
  };

  const existing = document.getElementById('finish-modal');
  if (existing) existing.remove();
  const finishHtml = `
    <div class="modal-overlay active" id="finish-modal" role="dialog" aria-modal="true" aria-labelledby="finish-title" style="z-index: 4000;">
      <div class="modal-card" style="text-align: center; position: relative;">
        <button type="button" data-finish-lang style="position: absolute; top: 14px; right: 14px; background: rgba(0,255,82,0.1); border: 1px solid rgba(0,255,82,0.35); color: var(--green-a); font-weight: 800; font-size: 12px; padding: 6px 12px; border-radius: 8px; cursor: pointer;">${copy.en.toggle}</button>
        <div style="width: 50px; height: 50px; background: rgba(0,255,82,0.2); border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; color: var(--green-a);">
          <i data-lucide="check" style="width: 28px; height: 28px;"></i>
        </div>
        <h3 id="finish-title" style="color: #fff; font-size: 20px; font-weight: 800; margin-bottom: 8px;" data-t="heading">${esc(copy.en.heading)}</h3>
        <p style="color: #9ca3af; font-size: 13px; line-height: 1.6; margin-bottom: 24px;">
         <span data-t="text">${esc(copy.en.text)}</span> <strong dir="ltr" style="color:var(--green-a);">${esc(order.orderId)}</strong>
        </p>

        <div style="display: flex; flex-direction: column; gap: 10px;">
          <a href="${esc(whatsappUrl)}" target="_blank" rel="noopener noreferrer" style="background: #25D366; color: #fff; font-weight: 800; padding: 12px; border-radius: 10px; text-decoration: none; display: flex; align-items: center; justify-content: center; gap: 8px;">
            <i data-lucide="message-circle" style="width: 18px; height: 18px;"></i><span data-t="whatsapp">${esc(copy.en.whatsapp)}</span>
          </a>
          <a href="${esc(instagramUrl)}" target="_blank" rel="noopener noreferrer" style="background: linear-gradient(90deg, #833ab4, #e1306c, #f77737); color: #fff; font-weight: 800; padding: 12px; border-radius: 10px; text-decoration: none; display: flex; align-items: center; justify-content: center; gap: 8px;">
            <i data-lucide="instagram" style="width: 18px; height: 18px;"></i><span data-t="instagram">${esc(copy.en.instagram)}</span>
          </a>
          <a href="/profile" style="background: rgba(0,255,82,0.1); border: 1px solid rgba(0,255,82,0.35); color: var(--green-a); font-weight: 800; padding: 12px; border-radius: 10px; text-decoration: none; display: flex; align-items: center; justify-content: center; gap: 8px;">
            <i data-lucide="package-search" style="width: 18px; height: 18px;"></i><span data-t="track">${esc(copy.en.track)}</span>
          </a>
          <button type="button" data-close-finish style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); color: #fff; padding: 10px; border-radius: 10px; cursor: pointer; font-weight: 700; margin-top: 10px;" data-t="close">${esc(copy.en.close)}</button>
        </div>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', finishHtml);
  const finish = document.getElementById('finish-modal');
  finish.addEventListener('click', (e) => { if (e.target === finish || e.target.closest('[data-close-finish]')) finish.remove(); });
  let lang = 'en';
  const langBtn = finish.querySelector('[data-finish-lang]');
  langBtn.addEventListener('click', () => {
    lang = lang === 'en' ? 'ar' : 'en';
    finish.querySelector('.modal-card').dir = copy[lang].dir;
    finish.querySelectorAll('[data-t]').forEach(node => { node.textContent = copy[lang][node.dataset.t]; });
    langBtn.textContent = copy[lang].toggle;
  });
  const closeBtn = finish.querySelector('[data-close-finish]');
  if (closeBtn) closeBtn.focus();
  if (window.lucide) lucide.createIcons();
}

const SITE_CONFIG = {
  serverName: "Forest Service",
  discordUrl: FOREST_CONFIG.discordInvite
};

document.querySelectorAll('.server-name, .server-name-inline').forEach(el => el.textContent = SITE_CONFIG.serverName);
document.querySelectorAll('.discord-link').forEach(el => el.href = SITE_CONFIG.discordUrl);

document.getElementById('year').textContent = new Date().getFullYear();

const pendingCheckoutFromCart = new URLSearchParams(location.search).get('checkout') === '1';
if (pendingCheckoutFromCart) history.replaceState(null, '', location.pathname);
Cart.onCheckout = openCartCheckout;

const catalogReady = loadCatalog();

renderProducts();
const focusProductId = new URLSearchParams(location.search).get('product');
if (focusProductId) history.replaceState(null, '', location.pathname);

function focusProduct(id) {
  const product = PRODUCTS.find(p => p.id === id);
  if (!product) return;
  const tab = document.querySelector(`.filter-btn[data-category="${product.category}"]`);
  if (tab) tab.click();
  const index = arrange(getFilteredProducts()).findIndex(p => p.id === id);
  if (index < 0) return;
  currentPage = Math.floor(index / PRODUCTS_PER_PAGE) + 1;
  renderProducts();
  const card = Array.from(document.querySelectorAll('[data-product]')).find(el => el.dataset.product === id);
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.add('offer-focus');
}

catalogReady.then(() => {
  renderProducts();
  if (focusProductId) focusProduct(focusProductId);
  if (pendingCheckoutFromCart) openCartCheckout();
});
if (window.lucide) lucide.createIcons();

const menuBtn = document.getElementById('menu-btn');
const mobileMenu = document.getElementById('mobile-menu');
let menuOpen = false;

function setMenuOpen(open){
  menuOpen = open;
  mobileMenu.style.display = menuOpen ? 'flex' : 'none';
  if (menuBtn) {
    menuBtn.innerHTML = menuOpen
      ? '<i data-lucide="x" style="width:26px;height:26px;"></i>'
      : '<i data-lucide="menu" style="width:26px;height:26px;"></i>';
    if (window.lucide) lucide.createIcons();
  }
}
if (menuBtn) {
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenuOpen(!menuOpen);
  });
  mobileMenu.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => setMenuOpen(false));
  });
  document.addEventListener('click', (e) => {
    if (menuOpen && !mobileMenu.contains(e.target) && e.target !== menuBtn) {
      setMenuOpen(false);
    }
  });
}

let toastTimer = null;

function showToast(title, description, duration = 6000) {
  const toast = document.getElementById('toast-notification');
  const descEl = document.getElementById('toast-desc-text');

  if (title) toast.querySelector('.toast-title').textContent = title;
  if (description) descEl.textContent = description;

  toast.style.transform = 'translateY(0)';
  toast.style.opacity = '1';

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.style.transform = 'translateY(-160px)';
    toast.style.opacity = '0';
  }, duration);
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) lucide.createIcons();
});


const sortSelect = document.getElementById('store-sort');
const sortChip = sortSelect.closest('label');
const sortDd = document.createElement('details');
sortDd.className = 'sort-dd';
sortDd.innerHTML = '<summary class="tool-chip">' + sortChip.querySelector('svg').outerHTML + '<span class="tool-label">Sort by</span><b></b></summary><div>' +
  Array.from(sortSelect.options, o => `<button type="button" value="${o.value}">${o.text}</button>`).join('') + '</div>';
sortChip.replaceWith(sortDd);
sortDd.append(sortSelect);
sortSelect.hidden = true;
const syncSort = () => {
  sortDd.querySelector('b').textContent = sortSelect.selectedOptions[0].text;
  sortDd.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.value === sortSelect.value));
};
sortDd.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  sortSelect.value = b.value;
  sortSelect.dispatchEvent(new Event('change'));
  sortDd.open = false;
  syncSort();
});
document.addEventListener('click', e => { if (!sortDd.contains(e.target)) sortDd.open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') sortDd.open = false; });
syncSort();
