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
    this.size = Math.random() * 2.2 + 0.4;
    this.speedX = (Math.random() - 0.5) * 0.5;
    this.speedY = (Math.random() - 0.5) * 0.5;
    this.opacity = Math.random() * 0.5 + 0.15;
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
    ctx.shadowBlur = 8;
    ctx.shadowColor = '#00ff52';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

function initParticles() {
  particlesArray = [];
  const particleCount = Math.floor((canvas.width * canvas.height) / 20000);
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
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) animateParticles();

document.getElementById('year').textContent = new Date().getFullYear();

if (window.lucide) lucide.createIcons();

const loginBtn = document.getElementById('discord-login-btn');
const googleBtn = document.getElementById('google-login-btn');

// `active` is the button that shows the spinner; both are disabled while connecting.
function setLoading(loading, active) {
  [[loginBtn, 'Continue with Discord'], [googleBtn, 'Continue with Google']].forEach(([btn, text]) => {
    const busy = loading && btn === active;
    btn.disabled = loading;
    btn.classList.toggle('is-loading', busy);
    btn.querySelector('.btn-label').textContent = busy ? 'Connecting...' : text;
  });
}

loginBtn.addEventListener('click', () => {
  setLoading(true, loginBtn);
  Auth.startDiscordLogin();
});

googleBtn.addEventListener('click', () => {
  setLoading(true, googleBtn);
  if (!Auth.startGoogleLogin()) {
    setLoading(false);
    showToast('Google login is not configured yet.', 'error');
  }
});

// Restores the button when the visitor comes back from Discord with "Back".
window.addEventListener('pageshow', () => setLoading(false));

// Member card follows the pointer.
(function tiltPass() {
  const wrap = document.querySelector('.pass-wrap');
  if (!wrap || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const pass = wrap.querySelector('.pass');

  wrap.addEventListener('pointermove', e => {
    const box = wrap.getBoundingClientRect();
    const x = Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1);
    const y = Math.min(Math.max((e.clientY - box.top) / box.height, 0), 1);
    pass.classList.add('is-active');
    pass.style.setProperty('--rx', `${(0.5 - y) * 22}deg`);
    pass.style.setProperty('--ry', `${(x - 0.5) * 26}deg`);
    pass.style.setProperty('--gx', `${x * 100}%`);
    pass.style.setProperty('--gy', `${y * 100}%`);
  });

  const reset = () => {
    pass.classList.remove('is-active');
    pass.style.removeProperty('--rx');
    pass.style.removeProperty('--ry');
  };
  ['pointerleave', 'pointerup', 'pointercancel'].forEach(type => wrap.addEventListener(type, reset));
})();

(function handleLoginPage() {
  const ui = { info: m => showToast(m, 'info'), error: m => showToast(m, 'error'), success: m => showToast(m, 'success') };

  if (Auth.hasOAuthCallback()) {
    setTimeout(() => setLoading(true));
    Auth.completeDiscordLogin(ui).then(result => {
      if (!result || !result.ok) return setLoading(false);
      setTimeout(() => window.location.replace(result.next), 1500);
    });
    return;
  }
  if (Auth.isLoggedIn()) window.location.replace(Auth.nextFromContext());
})();

function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  const toastTitle = document.getElementById('toast-title');
  const toastDesc = document.getElementById('toast-desc');
  const toastIcon = document.getElementById('toast-icon');

  if (type === 'error') {
    toast.style.borderColor = '#ef4444';
    toastIcon.style.color = '#ef4444';
    toastIcon.setAttribute('data-lucide', 'alert-circle');
    toastTitle.textContent = 'Error';
  } else if (type === 'info') {
    toast.style.borderColor = '#3b82f6';
    toastIcon.style.color = '#3b82f6';
    toastIcon.setAttribute('data-lucide', 'info');
    toastTitle.textContent = 'Notice';
  } else {
    toast.style.borderColor = 'var(--green-a)';
    toastIcon.style.color = 'var(--green-a)';
    toastIcon.setAttribute('data-lucide', 'check-circle-2');
    toastTitle.textContent = 'Success';
  }

  toastDesc.textContent = message;
  if (window.lucide) lucide.createIcons();

  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    toast.classList.remove('show');
  }, 3500);
}
