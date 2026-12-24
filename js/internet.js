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

function chooseForfait(name) {
  const input = document.getElementById('forfait-number');
  const target = input.value.replace(/\D/g, '');
  if (target.length < 8) { showToast('Entrez un numéro valide (8 chiffres)', 'phone'); input.focus(); return; }
  const number = FOREST_CONFIG.whatsappNumber.replace(/\D/g, '');
  const text = `slm, Rayen blhy hachti bell forfait edha "${name}" ll numero edha : ${target}`;
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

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
