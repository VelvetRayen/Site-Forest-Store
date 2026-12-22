const canvas = document.getElementById('particles-canvas');
const ctx = canvas.getContext('2d');
let particlesArray = [];

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

class Particle {
  constructor() {
    this.x = Math.random() * canvas.width;
    this.y = Math.random() * canvas.height;
    this.size = Math.random() * 2.5 + 0.5;
    this.speedX = (Math.random() - 0.5) * 0.6;
    this.speedY = (Math.random() - 0.5) * 0.6;
    this.opacity = Math.random() * 0.6 + 0.2;
  }
  update() {
    this.x += this.speedX;
    this.y += this.speedY;

    if (this.x > canvas.width) this.x = 0;
    else if (this.x < 0) this.x = canvas.width;
    if (this.y > canvas.height) this.y = 0;
    else if (this.y < 0) this.y = canvas.height;
  }
  draw() {
    ctx.fillStyle = `rgba(0, 255, 82, ${this.opacity})`;
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#00ff52';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

function initParticles() {
  particlesArray = [];
  const particleCount = Math.floor((canvas.width * canvas.height) / 18000);
  for (let i = 0; i < particleCount; i++) {
    particlesArray.push(new Particle());
  }
}
initParticles();

function animateParticles() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  particlesArray.forEach(p => {
    p.update();
    p.draw();
  });
  requestAnimationFrame(animateParticles);
}
animateParticles();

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
  const quote = needsQuote(p);
  const id = esc(p.id);
  const stockColor = p.inStock ? 'var(--green-a)' : 'var(--red-a)';
  const features = (Array.isArray(p.features) ? p.features : []).slice(0, 2).map(f =>
    `<li style="display:flex; align-items:center; gap:6px;"><i data-lucide="check" style="width:14px; height:14px; color:var(--green-a); flex-shrink:0;"></i> ${esc(f)}</li>`).join('');
  const action = quote
    ? `<a class="btn-primary" href="${esc(FOREST_CONFIG.discordInvite)}" target="_blank" rel="noopener noreferrer" style="padding:10px 18px; border-radius:10px; font-size:13px; display:flex; align-items:center; gap:6px; text-decoration:none;"><span>Contact us</span><i data-lucide="message-circle" style="width:14px; height:14px;"></i></a>`
    : `<button type="button" class="btn-primary" data-action="buy" data-id="${id}" ${!p.inStock ? 'disabled' : ''} style="padding:10px 18px; border-radius:10px; font-size:13px; display:flex; align-items:center; gap:6px;"><span>${p.inStock ? esc(label('addToCart')) : 'Sold Out'}</span><i data-lucide="${p.inStock ? 'plus' : 'slash'}" style="width:14px; height:14px;"></i></button>`;
  return `
    <div class="card-hover" data-product="${id}" style="position:relative; background:rgba(18,24,18,0.6); border:1px solid rgba(0,255,82,.15); border-radius:20px; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; backdrop-filter:blur(10px);">

      <div>
        <div style="position:relative; width:100%; height:160px; overflow:hidden;">
          <img class="product-img" src="${esc(safeUrl(p.image))}" alt="${esc(p.title)}" loading="lazy" decoding="async" />
          <div style="position:absolute; inset:0; background:linear-gradient(to bottom, rgba(10,13,10,0.2) 0%, rgba(10,13,10,0.95) 100%);"></div>

          <div style="position:absolute; top:14px; left:14px; right:14px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            ${p.badge ? `<span style="background:rgba(0,255,82,.15); border:1px solid rgba(0,255,82,.4); color:var(--green-a); font-size:10px; font-weight:800; padding:4px 10px; border-radius:9999px; text-transform:uppercase; letter-spacing:0.05em; backdrop-filter:blur(6px); box-shadow:0 0 10px rgba(0,255,82,0.3);">${esc(p.badge)}</span>` : '<span></span>'}

            <span class="badge-stock ${p.inStock ? 'badge-in-stock' : 'badge-out-stock'}" style="backdrop-filter:blur(6px);">
              <span style="width:6px; height:6px; border-radius:50%; background:${stockColor}; display:inline-block; box-shadow:0 0 6px ${stockColor}"></span>
              ${p.inStock ? 'In Stock' : 'Out of Stock'}
            </span>
          </div>

          <div style="position:absolute; bottom:12px; left:16px; width:42px; height:42px; border-radius:12px; background:rgba(0,255,82,.12); border:1px solid rgba(0,255,82,.3); display:flex; align-items:center; justify-content:center; color:var(--green-a); backdrop-filter:blur(8px); box-shadow:0 0 15px rgba(0,255,82,0.2);">
            <i data-lucide="${esc(safeIcon(p.icon))}" style="width:22px;height:22px;"></i>
          </div>
        </div>

        <div style="padding:18px 20px 0 20px;">
          <h3 style="color:#fff; font-weight:800; font-size:18px; margin:0 0 6px 0;">${esc(p.title)}</h3>
          <p style="color:#9ca3af; font-size:13px; line-height:1.5; margin:0 0 16px; height:38px; overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical;">${esc(p.desc)}</p>

          <ul style="list-style:none; padding:0; margin:0 0 10px 0; font-size:12px; color:#d1d5db; display:flex; flex-direction:column; gap:6px;">
            ${features}
          </ul>
          <button type="button" class="details-btn" data-action="details" data-id="${id}">Details</button>
        </div>
      </div>

      <div style="padding:16px 20px 20px 20px; border-top:1px solid rgba(255,255,255,.05); display:flex; align-items:center; justify-content:space-between; gap:12px;">
        <div>
          ${isStartingPrice(p) ? '<span style="font-size:10px; color:#8b93a1; display:block; text-transform:uppercase; letter-spacing:0.05em;">Starting from</span>' : ''}
          <span style="font-size:20px; font-weight:900; color:var(--green-a); font-family:monospace; text-shadow:0 0 10px rgba(0,255,82,0.3);">${esc(priceOnly(p.price))}</span>
        </div>
        ${action}
      </div>
    </div>
  `;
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

function renderProducts() {
  const container = document.getElementById('products-grid');
  if (!PRODUCTS.length) {
    container.innerHTML = '<p style="text-align:center; color:#9ca3af; padding:60px 0;">Loading products… the server may be waking up, this can take up to a minute.</p>';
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
  if (window.lucide) lucide.createIcons();
}

function showDetails(productId) {
  const p = PRODUCTS.find(item => item.id === productId);
  if (!p) return;
  const features = (Array.isArray(p.features) ? p.features : []).map(f => `<li>✓ ${esc(f)}</li>`).join('');
  const canBuy = p.inStock && !needsQuote(p);
  document.body.insertAdjacentHTML('beforeend', `
    <div class="modal-overlay active" id="details-modal" role="dialog" aria-modal="true" aria-labelledby="details-title">
      <div class="modal-card">
        <h3 id="details-title" style="color:#fff; margin:0 0 10px;">${esc(p.title)}</h3>
        <p style="color:#9ca3af; font-size:14px; line-height:1.7;">${esc(p.desc)}</p>
        <ul class="details-list">${features}</ul>
        <p style="color:var(--green-a); font-weight:900; font-size:20px;">${esc(p.price)}</p>
        <div style="display:flex; gap:10px;">
          ${canBuy ? `<button type="button" class="btn-primary details-action" data-buy>${esc(label('addToCart'))}</button>` : ''}
          ${needsQuote(p) ? `<a class="btn-primary details-action" href="${esc(FOREST_CONFIG.discordInvite)}" target="_blank" rel="noopener noreferrer">Contact us</a>` : ''}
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
  if (!product || !product.inStock || needsQuote(product)) return;
  currentSelectedProduct = product;
  checkoutMode = 'single';
  document.getElementById('cart-summary').style.display = 'none';
  document.getElementById('add-to-cart-btn').style.display = 'flex';

  document.getElementById('modal-product-title').textContent = product.title;
  document.getElementById('modal-product-price').textContent = product.price;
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
        <span style="font-size:13px; color:var(--green-a); font-weight:800;">${esc(v.price)}</span>
      </label>
    `).join('');
    document.getElementById('modal-product-price').textContent = product.variants[0].price;
  } else {
    variantsContainer.style.display = 'none';
    variantsOptions.innerHTML = '';
  }

  document.querySelector('input[name="payment"][value="D17"]').checked = true;
  updatePaymentFields();

  document.getElementById('submit-order-btn').style.display = 'flex';

  modal.classList.add('active');
  if (window.lucide) lucide.createIcons();
}

function addToCartFromModal() {
  if (!currentSelectedProduct) return;
  const checked = document.querySelector('input[name="product_variant"]:checked');
  const variant = checked ? currentSelectedProduct.variants.find(v => v.title === checked.value) : null;
  Cart.add(currentSelectedProduct, variant);
  modal.classList.remove('active');
  showToast('🛒 Added to cart', currentSelectedProduct.title + (variant ? ' (' + variant.title + ')' : ''));
}

function addToCartFromCard(productId) {
  const product = PRODUCTS.find(p => p.id === productId);
  if (!product || !product.inStock || needsQuote(product)) return;
  if (product.variants && product.variants.length > 0) {
    openOrderModal(productId, { skipAuth: true });
    return;
  }
  Cart.add(product, null);
  showToast('🛒 Added to cart', product.title);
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
    name.textContent = `${i.qty}× ${i.title}${i.variant ? ' (' + i.variant + ')' : ''}`;
    const price = document.createElement('span');
    price.style.cssText = 'color:var(--green-a); font-weight:800; white-space:nowrap;';
    price.textContent = Cart.formatAmount(i.amount * i.qty, i.currency);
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

  modal.classList.add('active');
  if (window.lucide) lucide.createIcons();
}

function updateVariantPrice(price) {
  document.getElementById('modal-product-price').textContent = price;
}

document.getElementById('variants-options').addEventListener('change', (e) => {
  const radio = e.target.closest('input[name="product_variant"]');
  if (!radio || !currentSelectedProduct || !currentSelectedProduct.variants) return;
  const variant = currentSelectedProduct.variants[Number(radio.dataset.index)];
  if (variant) updateVariantPrice(variant.price);
});

function updatePaymentFields() {
  const dynamicFields = document.getElementById('dynamic-fields');
  const user = Auth.getUser();
  const who = user ? `Ordering as <strong>${esc(user.username || user.name)}</strong>${user.discordId ? ` <span>(Discord ID ${esc(user.discordId)})</span>` : ''}` : '';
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

async function buildInvoice(order) {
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
  const idempotencyKey = checkoutKeyFor(items, payment);

  if (submitBtn) submitBtn.disabled = true;
  showToast('Processing...', 'Sending your order...');

  let res;
  try {
    res = await Auth.request('/api/orders', { method: 'POST', timeoutMs: 60000, body: { items, payment, customer, idempotencyKey } });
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
  const saved = res.data.order;
  const order = {
    orderId: saved.orderId,
    date: new Date(saved.date).toLocaleString(),
    payment: saved.payment,
    items: saved.items,
    total: saved.total,
    invoiceUsername: (saved.customer && saved.customer.discordUsername) || (user && user.username) || 'Client',
    invoiceDiscordId: (saved.customer && saved.customer.discordId) || (user && user.discordId) || '-',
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
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Facture_${String(order.orderId).replace(/[^\w-]/g, '')}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  showCompletionOptions(order, !!blob);
}

function showCompletionOptions(order, invoiceOk) {
  const storePhone = FOREST_CONFIG.whatsappNumber.replace(/\D/g, '');
  const product = order.items.map(describeItem).join(", ");
  const note = invoiceOk
    ? '(لقد قمت بتحميل الفاتورة وسأقوم بإرسالها لكم هنا لإتمام الشراء).'
    : '(لم يتم إنشاء الفاتورة تلقائياً، هذا هو معرف طلبي لإتمام الشراء).';
  const messageText = `مرحباً Forest Store، لقد قمت بطلب:\n- المنتج: ${product}\n- السعر: ${order.total}\n- الدفع: ${order.payment}\n- رقم الهاتف: ${order.customer.phone}\n- معرف الطلب: ${order.orderId}\n\n${note}`;
  const whatsappUrl = `https://wa.me/${storePhone}?text=${encodeURIComponent(messageText)}`;
  const discordUrl = FOREST_CONFIG.discordInvite;

  const heading = invoiceOk ? 'Order received, invoice generated! 🎉' : 'Order received ✅';
  const text = invoiceOk
    ? 'To complete the purchase, please send the downloaded invoice file to our WhatsApp number or join the Discord server, including your order ID:'
    : 'Your order was saved, but the PDF invoice could not be generated. To complete the purchase, please contact us on WhatsApp or Discord and give us your order ID:';

  const existing = document.getElementById('finish-modal');
  if (existing) existing.remove();
  const finishHtml = `
    <div class="modal-overlay active" id="finish-modal" role="dialog" aria-modal="true" aria-labelledby="finish-title" style="z-index: 4000;">
      <div class="modal-card" style="text-align: center;">
        <div style="width: 50px; height: 50px; background: rgba(0,255,82,0.2); border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; color: var(--green-a);">
          <i data-lucide="check" style="width: 28px; height: 28px;"></i>
        </div>
        <h3 id="finish-title" style="color: #fff; font-size: 20px; font-weight: 800; margin-bottom: 8px;">${esc(heading)}</h3>
        <p style="color: #9ca3af; font-size: 13px; line-height: 1.6; margin-bottom: 24px;">
         ${esc(text)} <strong style="color:var(--green-a);">${esc(order.orderId)}</strong>
        </p>

        <div style="display: flex; flex-direction: column; gap: 10px;">
          <a href="${esc(whatsappUrl)}" target="_blank" rel="noopener noreferrer" style="background: #25D366; color: #fff; font-weight: 800; padding: 12px; border-radius: 10px; text-decoration: none; display: flex; align-items: center; justify-content: center; gap: 8px;">
            <i data-lucide="message-circle" style="width: 18px; height: 18px;"></i>Continue Order &amp; WhatsApp
          </a>
          <a href="${esc(discordUrl)}" target="_blank" rel="noopener noreferrer" style="background: #5865F2; color: #fff; font-weight: 800; padding: 12px; border-radius: 10px; text-decoration: none; display: flex; align-items: center; justify-content: center; gap: 8px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/></svg> Continue Order &amp; Discord
          </a>
          <a href="/profile" style="background: rgba(0,255,82,0.1); border: 1px solid rgba(0,255,82,0.35); color: var(--green-a); font-weight: 800; padding: 12px; border-radius: 10px; text-decoration: none; display: flex; align-items: center; justify-content: center; gap: 8px;">
            <i data-lucide="package-search" style="width: 18px; height: 18px;"></i>Track my order
          </a>
          <button type="button" data-close-finish style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); color: #fff; padding: 10px; border-radius: 10px; cursor: pointer; font-weight: 700; margin-top: 10px;">Close</button>
        </div>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', finishHtml);
  const finish = document.getElementById('finish-modal');
  finish.addEventListener('click', (e) => { if (e.target === finish || e.target.closest('[data-close-finish]')) finish.remove(); });
  const closeBtn = finish.querySelector('[data-close-finish]');
  if (closeBtn) closeBtn.focus();
  if (window.lucide) lucide.createIcons();
}

const SITE_CONFIG = {
  serverName: "Forest Store",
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

const quickBtn = document.getElementById('quick-btn');
const quickMenu = document.getElementById('quick-menu');
if (quickBtn && quickMenu) {
  quickBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    quickMenu.classList.toggle('active');
  });
  document.addEventListener('click', (e) => {
    if (quickMenu.classList.contains('active') && !quickMenu.contains(e.target) && e.target !== quickBtn) {
      quickMenu.classList.remove('active');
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
    toast.style.transform = 'translateY(100px)';
    toast.style.opacity = '0';
  }, duration);
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) lucide.createIcons();
});

