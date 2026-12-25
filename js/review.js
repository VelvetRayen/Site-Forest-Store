let allReviews = [];
let reviewsError = false;

function timeAgo(value) {
  const t = new Date(value).getTime();
  if (!t) return 'Recently';
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days < 1) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return days + ' days ago';
  return new Date(t).toLocaleDateString();
}

async function loadReviews() {
  try {
    const res = await Auth.request('/api/reviews');
    if (!res.ok || !Array.isArray(res.data)) throw new Error('bad response');
    allReviews = res.data;
    pickedReviews = pickRandom(allReviews, REVIEWS_SHOWN);
    reviewsError = false;
  } catch (e) {
    reviewsError = true;
  }
  renderReviews();
}

const REVIEWS_SHOWN = 4;
let pickedReviews = [];

// Fisher-Yates shuffle: a different set on every refresh.
function pickRandom(list, count) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderReviews() {
  const reviews = allReviews;
  const container = document.getElementById('reviews-container');
  document.getElementById('review-count').textContent = reviews.length;
  if (!reviews.length) {
    container.innerHTML = '<p style="grid-column:1/-1; text-align:center; color:#9ca3af; padding:40px 0;">' +
      (reviewsError ? 'Could not load reviews. The server may be waking up, please refresh in a moment.' : 'No reviews yet. Be the first to share your experience!') + '</p>';
    return;
  }

  container.innerHTML = pickedReviews.map(r => `
    <div class="card-hover" style="background:rgba(255,255,255,.02); border:1px solid rgba(0,255,82,.2); border-radius:18px; padding:22px; display:flex; flex-direction:column; justify-content:space-between;">
      <div>
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
          <div style="display:flex; align-items:center; gap:12px;">
            <div style="width:40px; height:40px; border-radius:12px; fill:var(--green-a); background:linear-gradient(135deg, var(--green-a), var(--green-c)); display:flex; align-items:center; justify-content:center; color:#000; font-weight:900; font-size:16px;">
              ${esc(r.name.charAt(0).toUpperCase())}
            </div>
            <div>
              <h4 style="color:#fff; font-size:15px; font-weight:800; margin:0;">${esc(r.name)}</h4>
              <span style="color:var(--green-a); font-size:11px; font-weight:700;">${esc(r.role)}</span>
            </div>
          </div>
          <span style="color:#ffc107; font-size:14px; font-weight:bold;">${'★'.repeat(r.rating)}</span>
        </div>

        <div style="background:rgba(0,255,82,.05); border:1px solid rgba(0,255,82,.1); padding:6px 12px; border-radius:8px; display:inline-block; margin-bottom:12px;">
          <span style="color:#9ca3af; font-size:11px;">${r.verified ? 'Purchased' : 'Product'}: </span>
          <strong style="color:#fff; font-size:12px;">${esc(r.product)}</strong>
        </div>

        <p style="color:#d1d5db; font-size:13.5px; line-height:1.6; margin:0 0 12px;">"${esc(r.text)}"</p>
      </div>

      <div style="border-top:1px solid rgba(255,255,255,.05); padding-top:10px; display:flex; justify-content:space-between; align-items:center; font-size:11px; color:#8b93a1;">
        ${r.verified ? '<span><i data-lucide="check-circle-2" style="width:12px; height:12px; color:var(--green-a); display:inline;"></i> Verified Buyer</span>' : '<span></span>'}
        <span>${esc(timeAgo(r.date))}</span>
      </div>
    </div>
  `).join('');

  if (window.lucide) lucide.createIcons();
}

let currentSelectedStars = 5;
const starIcons = document.querySelectorAll('#star-selector i');

starIcons.forEach(star => {
  star.addEventListener('click', () => {
    currentSelectedStars = parseInt(star.getAttribute('data-star'));
    starIcons.forEach((s, idx) => {
      if (idx < currentSelectedStars) {
        s.style.color = '#ffc107';
      } else {
        s.style.color = '#4b5563';
      }
    });
  });
});

function fillReviewerName() {
  const input = document.getElementById('rev-name');
  const user = Auth.getUser();
  input.value = user ? user.name : '';
}

fillReviewerName();

async function submitNewReview(e) {
  e.preventDefault();

  const user = Auth.getUser();
  if (!user) {
    showToast('Authentication Required', 'Please log in with Discord to write a review.');
    return;
  }
  const product = document.getElementById('rev-product').value;
  const text = document.getElementById('rev-text').value.trim();
  if (!product || !text) return;

  let res;
  try {
    res = await Auth.request('/api/reviews', { method: 'POST', body: { product, text, rating: currentSelectedStars } });
  } catch (err) {
    showToast('Server unreachable', 'Your review was not sent. Please try again in a moment.');
    return;
  }
  if (!res.ok) {
    showToast('Review not sent', res.data.error || 'Please try again.');
    return;
  }

  document.getElementById('review-form').reset();
  currentSelectedStars = 5;
  starIcons.forEach(s => s.style.color = '#ffc107');
  fillReviewerName();

  await loadReviews();
  showToast("Thank you for your feedback!", "Your review was submitted and will appear once it is approved.");
}

let toastTimer = null;
function showToast(title, description) {
  let toast = document.getElementById('review-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'review-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML =
      '<div class="review-toast-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg></div>' +
      '<div><span class="review-toast-title"></span><span class="review-toast-desc"></span></div>';
    document.body.appendChild(toast);
  }
  toast.querySelector('.review-toast-title').textContent = title;
  toast.querySelector('.review-toast-desc').textContent = description;
  requestAnimationFrame(() => toast.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 5000);
}

loadReviews();
Auth.render();
if (window.lucide) lucide.createIcons();

const menuBtn = document.getElementById('menu-btn');
const mobileMenu = document.getElementById('mobile-menu');
let menuOpen = false;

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

document.getElementById('year').textContent = new Date().getFullYear();