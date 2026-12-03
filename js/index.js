/* ---------- background particles ---------- */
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

/* ---------- site details ---------- */
const SITE_CONFIG = {
  serverName: "Forest Store",
  discordUrl: "https://discord.gg/akJzbRqeK"
};

document.querySelectorAll('.server-name, .server-name-inline').forEach(el => {
  el.textContent = SITE_CONFIG.serverName;
});
document.querySelectorAll('.discord-link').forEach(el => {
  el.href = SITE_CONFIG.discordUrl;
});
document.getElementById('year').textContent = new Date().getFullYear();

/* ---------- startup ---------- */
setLanguage(currentLang);
Auth.render();

/* ---------- navbar and mobile menu ---------- */
const navbar = document.getElementById('navbar');
window.addEventListener('scroll', () => {
  if (window.scrollY > 50) navbar.classList.add('scrolled');
  else navbar.classList.remove('scrolled');
});

const menuBtn = document.getElementById('menu-btn');
const mobileMenu = document.getElementById('mobile-menu');
let menuOpen = false;
function setMenuOpen(open){
  menuOpen = open;
  mobileMenu.classList.toggle('open', menuOpen);
  menuBtn.innerHTML = menuOpen
    ? '<i data-lucide="x" style="width:26px;height:26px;"></i>'
    : '<i data-lucide="menu" style="width:26px;height:26px;"></i>';
  if (window.lucide) lucide.createIcons();
}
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

/* ---------- quick-access menu ---------- */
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

/* ---------- responsive grids ---------- */
function applyResponsive() {
  const wide = window.innerWidth >= 900;
  const featuresGrid = document.getElementById('features-grid');
  const servicesGrid = document.getElementById('services-grid');
  const stepsGrid = document.getElementById('steps-grid');
  const aboutGrid = document.getElementById('about-grid');

  if(featuresGrid) featuresGrid.style.gridTemplateColumns = wide ? 'repeat(3,1fr)' : (window.innerWidth >= 600 ? 'repeat(2,1fr)' : '1fr');
  if(servicesGrid) servicesGrid.style.gridTemplateColumns = wide ? 'repeat(3,1fr)' : (window.innerWidth >= 600 ? 'repeat(2,1fr)' : '1fr');
  if(stepsGrid) stepsGrid.style.gridTemplateColumns = wide ? 'repeat(3,1fr)' : (window.innerWidth >= 600 ? 'repeat(2,1fr)' : '1fr');
  if(aboutGrid) aboutGrid.style.gridTemplateColumns = wide ? 'repeat(2,1fr)' : '1fr';
}
applyResponsive();
window.addEventListener('resize', applyResponsive);

/* ---------- typing effect ---------- */
let wordIndex = 0, charIndex = 0, isDeleting = false;
const targetElement = document.getElementById("typed-text");

function typeEffect() {
  if(!targetElement) return;
  const wordsList = translations[currentLang].words;
  const currentWord = wordsList[wordIndex % wordsList.length];
  if (isDeleting) {
    targetElement.textContent = currentWord.substring(0, charIndex - 1);
    charIndex--;
  } else {
    targetElement.textContent = currentWord.substring(0, charIndex + 1);
    charIndex++;
  }

  let speed = isDeleting ? 60 : 120;
  if (!isDeleting && charIndex === currentWord.length) {
    speed = 2000;
    isDeleting = true;
  } else if (isDeleting && charIndex === 0) {
    isDeleting = false;
    wordIndex = (wordIndex + 1) % wordsList.length;
    speed = 500;
  }
  setTimeout(typeEffect, speed);
}
document.addEventListener("DOMContentLoaded", typeEffect);

document.addEventListener("DOMContentLoaded", () => {
  const statsSection = document.getElementById("stats-counter-section");
  const statNumbers = document.querySelectorAll(".stat-number");
  let animated = false;

  const animateNumbers = () => {
    const duration = 2000;
    const frameRate = 1000 / 60;
    const totalFrames = Math.round(duration / frameRate);

    statNumbers.forEach(num => {
      const target = parseInt(num.getAttribute("data-target"), 10);
      const format = num.getAttribute("data-format");
      let frame = 0;

      const counter = setInterval(() => {
        frame++;
        const progress = frame / totalFrames;
        const easeOutQuad = 1 - Math.pow(1 - progress, 3);
        const currentValue = Math.floor(target * easeOutQuad);

        if (format === "k") {
          num.textContent = currentValue >= 1000 ? (currentValue / 1000).toFixed(1) + "k" : currentValue;
        } else {
          num.textContent = currentValue;
        }

        if (frame === totalFrames) {
          clearInterval(counter);
          num.textContent = format === "k" ? (target / 1000) + "k" : target;
        }
      }, frameRate);
    });
  };

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting && !animated) {
        animated = true;
        animateNumbers();
      }
    });
  }, { threshold: 0.3 });

  if (statsSection) observer.observe(statsSection);
});

/* ---------- Alt + D shortcut ---------- */
document.addEventListener('keydown', e => {
  if (!e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code !== 'KeyD' && (e.key || '').toLowerCase() !== 'd') return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  e.preventDefault();
  window.location.assign('/admin');
});

/* ---------- hot offers ---------- */
const HOT_BASE = ((window.FOREST_CONFIG && FOREST_CONFIG.apiBaseUrl) || '').replace(/\/+$/, '');
let hotData = null;

function hotRow(o) {
  const row = document.createElement('a');
  row.className = 'hot-row';
  row.href = '/store';
  const img = new Image();
  img.className = 'hot-thumb';
  img.alt = '';
  img.loading = 'lazy';
  img.src = o.image || 'assets/img/logo.png';
  img.onerror = () => { img.onerror = null; img.src = 'assets/img/logo.png'; };
  const body = document.createElement('div');
  body.className = 'hot-body';
  const name = document.createElement('strong');
  name.textContent = o.title;
  const tag = document.createElement('span');
  tag.className = 'hot-tag';
  tag.textContent = o.label;
  body.append(name, tag);
  const price = document.createElement('div');
  price.className = 'hot-price';
  const from = document.createElement('small');
  from.setAttribute('data-i18n', 'hotFrom');
  from.textContent = translations[currentLang].hotFrom;
  const amount = document.createElement('b');
  amount.textContent = String(o.price).replace(/^from\s+/i, '');
  price.append(from, amount);
  const flame = document.createElement('i');
  flame.className = 'hot-flame';
  flame.setAttribute('data-lucide', 'flame');
  row.append(img, body, price, flame);
  return row;
}

function renderHotOffers() {
  const items = hotData ? hotData.items : [];
  document.getElementById('hot-offers').hidden = !items.length;
  document.getElementById('hero-grid').classList.toggle('has-offers', items.length > 0);
  document.getElementById('hot-list').replaceChildren(...items.map(hotRow));
  const live = document.getElementById('discord-offers-container');
  if (live) live.replaceChildren(...items.map(hotRow));
  if (hotData) {
    const cta = document.getElementById('hot-cta');
    const label = cta.querySelector('span');
    cta.href = hotData.ctaUrl || '/store';
    if (hotData.ctaLabel) {
      label.removeAttribute('data-i18n');
      label.textContent = hotData.ctaLabel;
    } else {
      label.setAttribute('data-i18n', 'hotViewAll');
      label.textContent = translations[currentLang].hotViewAll;
    }
  }
  if (window.lucide) lucide.createIcons();
}

async function loadHotOffers() {
  try {
    const res = await fetch(HOT_BASE + '/api/hot-offers', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (JSON.stringify(data) === JSON.stringify(hotData)) return;
    hotData = data;
    renderHotOffers();
  } catch (e) {}
}

loadHotOffers();
setInterval(loadHotOffers, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadHotOffers(); });
if ('BroadcastChannel' in window) new BroadcastChannel('forest-hot-offers').onmessage = loadHotOffers;
