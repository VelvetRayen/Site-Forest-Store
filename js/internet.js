function showToast(message, iconName = 'check-circle') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `<i data-lucide="${iconName}" style="width:18px;height:18px;color:var(--green-a);"></i> <span>${message}</span>`;
  container.appendChild(toast);
  if(window.lucide) lucide.createIcons();

  setTimeout(() => {
    toast.style.animation = 'slideIn 0.3s cubic-bezier(0.4, 0, 0.2, 1) reverse forwards';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

let operator = '';
const simZone = document.querySelector('.sim-zone');

document.querySelectorAll('.dock button').forEach(btn => btn.onclick = () => {
  operator = btn.dataset.op;
  simZone.style.setProperty('--c', btn.dataset.c);
  simZone.classList.add('ready');
  document.getElementById('op-name').textContent = operator;
  document.getElementById('forfait-number').disabled = false;
  document.querySelectorAll('.dock button').forEach(b => {
    b.classList.toggle('active', b === btn);
    b.setAttribute('aria-pressed', b === btn);
  });
  simZone.classList.toggle('no-price', operator !== 'Ooredoo');
  document.getElementById('forfait-number').focus({ preventScroll: true });
});

document.getElementById('forfait-number').addEventListener('input', e => {
  let digits = e.target.value.replace(/\D/g, '');
  if (digits.length > 8) digits = digits.replace(/^(00)?216/, '');
  e.target.value = digits.slice(0, 8);
});

let pendingOrder = null;
const payModal = document.getElementById('pay-modal');
const payContinue = document.getElementById('pay-continue');
const payButtons = document.querySelectorAll('[data-pay]');

function chooseForfait(name) {
  if (!operator) { showToast('Choisissez votre opérateur', 'signal'); simZone.scrollIntoView({ block: 'center' }); return; }
  const input = document.getElementById('forfait-number');
  const target = input.value.replace(/\D/g, '');
  if (target.length !== 8) { showToast('Entrez un numéro valide (8 chiffres)', 'phone'); input.focus(); return; }
  if (!Auth.isLoggedIn()) {
    showToast('Connectez-vous pour commander', 'log-in');
    setTimeout(() => { location.href = Auth.loginUrl(); }, 1200);
    return;
  }
  const [label, price] = name.split(' - ');
  pendingOrder = {
    name: label.replace(/ \d+ GB$/, ''), operator, phone: '+216' + target,
    idempotencyKey: Date.now().toString(36) + Math.random().toString(36).slice(2, 14).padEnd(12, '0')
  };
  document.getElementById('pay-forfait').textContent = `${operator} ${label}`;
  document.getElementById('pay-phone').textContent = '+216 ' + target;
  document.getElementById('pay-amount').textContent = operator === 'Ooredoo' ? price : 'Prix à confirmer';
  payButtons.forEach(b => b.setAttribute('aria-pressed', 'false'));
  payContinue.disabled = true;
  payModal.hidden = false;
}

payButtons.forEach(btn => btn.onclick = () => {
  // A different payment method is a different order.
  if (pendingOrder.payment && pendingOrder.payment !== btn.dataset.pay) pendingOrder.idempotencyKey += 'x';
  pendingOrder.payment = btn.dataset.pay;
  payButtons.forEach(b => b.setAttribute('aria-pressed', b === btn));
  payContinue.disabled = false;
});
document.getElementById('pay-back').onclick = () => { payModal.hidden = true; };

payContinue.onclick = async () => {
  payContinue.disabled = true;
  showToast('Envoi de la commande...', 'loader');
  let res;
  try {
    res = await Auth.request('/api/forfaits/orders', { method: 'POST', timeoutMs: 60000, body: pendingOrder });
  } catch (e) { res = null; }
  payContinue.disabled = false;
  if (!res || !res.ok) {
    if (res && res.status === 401) { location.href = Auth.loginUrl(); return; }
    showToast((res && res.data.error) || 'Commande non envoyée, réessayez', 'alert-triangle');
    return;
  }
  const order = res.data.order;
  const phone = order.customer.phone.replace('+216', '+216 ');
  const text = `- Forfait: ${order.items[0].title.replace(/^Forfait /, '')}\n- Amount: ${order.total}\n- Payment Method: ${order.payment}\n- Phone Number: ${phone}\n- Order ID: ${order.orderId}`;
  payModal.hidden = true;
  // Same tab: a popup opened after waiting for the server would be blocked.
  location.href = `https://wa.me/${FOREST_CONFIG.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
};

let currentLang = localStorage.getItem('forest_lang') || 'en';

function applyLanguage(lang) {
  currentLang = lang;
  localStorage.setItem('forest_lang', lang);

  const htmlRoot = document.getElementById('html-root');
  if (lang === 'ar') {
    htmlRoot.setAttribute('dir', 'rtl');
    htmlRoot.setAttribute('lang', 'ar');
  } else {
    htmlRoot.setAttribute('dir', 'ltr');
    htmlRoot.setAttribute('lang', 'en');
  }

  document.getElementById('lang-text').textContent = lang === 'en' ? 'AR' : 'EN';
  document.getElementById('lang-text-m').textContent = lang === 'en' ? 'AR' : 'EN';

  document.querySelectorAll('[data-en]').forEach(el => {
    const text = el.getAttribute(`data-${lang}`);
    if (text) el.textContent = text;
  });

  document.querySelectorAll('[data-en-placeholder]').forEach(el => {
    const placeholder = el.getAttribute(`data-${lang}-placeholder`);
    if (placeholder) el.placeholder = placeholder;
  });
}

function toggleLanguage() {
  const newLang = currentLang === 'en' ? 'ar' : 'en';
  applyLanguage(newLang);
}

applyLanguage(currentLang);


document.getElementById('year').textContent = new Date().getFullYear();

const menuBtn = document.getElementById('menu-btn');
const mobileMenu = document.getElementById('mobile-menu');
let menuOpen = false;

function setMenuOpen(open){
  menuOpen = open;
  mobileMenu.classList.toggle('open', menuOpen);
  menuBtn.innerHTML = menuOpen
    ? '<i data-lucide="x" style="width:26px;height:26px;"></i>'
    : '<i data-lucide="menu" style="width:26px;height:26px;"></i>';
  if(window.lucide) lucide.createIcons();
}
if(menuBtn) {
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

window.addEventListener('DOMContentLoaded', () => {
  if(window.lucide) lucide.createIcons();
});

async function loadForfaits() {
  let items;
  try {
    const res = await fetch(FOREST_CONFIG.apiBaseUrl.replace(/\/+$/, '') + '/api/forfaits');
    if (!res.ok) return;
    items = (await res.json()).items;
  } catch (e) { return; }
  document.querySelectorAll('.package-card').forEach(card => {
    const badge = card.querySelector('.type-badge').getAttribute('data-en');
    const item = items.find(i => i.name === badge);
    if (!item) return;
    card.querySelector('.gigabytes-title').textContent = item.gb;
    card.querySelector('.price-box').firstChild.textContent = item.price + ' ';
    card.querySelector('button').onclick = () => chooseForfait(`${item.name} ${item.gb} GB - ${item.price} TND`);
  });
}

loadForfaits();
