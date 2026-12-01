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
animateParticles();

/* ---------- footer year ---------- */
document.getElementById('year').textContent = new Date().getFullYear();

if (window.lucide) lucide.createIcons();

/* ---------- Discord login (logic lives in auth.js) ---------- */
document.getElementById('discord-login-btn').addEventListener('click', () => Auth.startDiscordLogin());

(function handleLoginPage() {
  const ui = { info: m => showToast(m, 'info'), error: m => showToast(m, 'error'), success: m => showToast(m, 'success') };

  // Returning from Discord: verify, create the session, then go back to the page the visitor came from.
  if (Auth.hasOAuthCallback()) {
    Auth.completeDiscordLogin(ui).then(result => {
      if (result && result.ok) setTimeout(() => window.location.replace(result.next), 1500);
    });
    return;
  }
  // Already signed in: nothing to do here.
  if (Auth.isLoggedIn()) window.location.replace(Auth.nextFromContext());
})();

/* ---------- toast ---------- */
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
  setTimeout(() => {
    toast.classList.remove('show');
  }, 3500);
}
