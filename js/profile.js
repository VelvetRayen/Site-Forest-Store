const user = Auth.getUser();

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = id => document.getElementById(id);
let orders = [];

function icons() { if (window.lucide) lucide.createIcons(); }

function toast(msg) {
  const t = $('toast-notification'); $('toast-msg').textContent = msg;
  t.classList.add('show'); clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 3500);
}

function statusClass(st) {
  st = String(st).toLowerCase();
  if (/(complet|paid|deliver|success)/.test(st)) return 'ok';
  if (/(cancel|refus|fail|reject)/.test(st)) return 'bad';
  return 'warn';
}
const TRACK_STEPS = ['Pending', 'Paid', 'Completed'];
function tracker(status) {
  if (status === 'Cancelled') return '<div class="trk"><span class="trk-step bad">Cancelled</span></div>';
  const at = Math.max(0, TRACK_STEPS.indexOf(status));
  return '<div class="trk">' + TRACK_STEPS.map((s, i) => `<span class="trk-step${i <= at ? ' on' : ''}">${s}</span>`).join('') + '</div>';
}
function localInvoices() {
  try { return JSON.parse(localStorage.getItem('forest_invoices')) || {}; } catch (e) { return {}; }
}

async function loadOrders() {
  let res;
  try { res = await Auth.request('/api/orders/mine'); } catch (e) { return null; }
  if (!res.ok || !Array.isArray(res.data)) return null;
  const invoices = localInvoices();
  return res.data.map(o => ({
    id: o.orderId,
    title: o.items.map(i => `${i.qty > 1 ? i.qty + 'x ' : ''}${i.title}${i.variant ? ' (' + i.variant + ')' : ''}`).join(', '),
    price: o.total,
    status: o.status || 'Pending',
    date: o.date ? new Date(o.date).toLocaleString() : '',
    payment: o.payment || '-',
    email: (o.customer && o.customer.email) || user.email,
    items: o.items,
    pdf: (invoices[o.orderId] && invoices[o.orderId].pdf) || ''
  }));
}
function renderOrders() {
  const body = $('user-orders-body');
  if (!orders.length) {
    body.innerHTML = '<tr class="empty-row"><td colspan="5">No orders yet. <a href="/store">Visit the store</a></td></tr>';
    return;
  }
  body.innerHTML = orders.map((o, i) => `<tr>
    <td data-label="Order">${esc(o.id)}</td><td data-label="Product">${esc(o.title)}</td><td data-label="Price">${esc(o.price)}</td>
    <td data-label="Status"><span class="badge ${statusClass(o.status)}">${esc(o.status)}</span></td>
    <td data-label="Invoice"><button type="button" class="btn-invoice" data-i="${i}"><i data-lucide="file-text" style="width:14px;height:14px;"></i> Invoice</button></td></tr>`).join('');
  icons();
}

const modal = $('invoice-modal');
function openInvoice(o) {
  $('invoice-body').innerHTML = `
    <div class="inv-head">
      <div class="inv-brand"><img src="assets/img/logo.png" alt="" loading="lazy" onerror="this.style.display='none'">Forest Service</div>
      <div class="inv-meta"><h3>INVOICE</h3><span>${esc(o.id)}</span><span>${esc(o.date)}</span></div>
    </div>
    ${tracker(o.status)}
    <div class="inv-grid">
      <div><small>BILLED TO</small><b>${esc(user.name)}</b><span>${esc(o.email)}</span>${String(user.discordId).startsWith('g:') ? '' : `<span>Discord ID: ${esc(user.discordId)}</span>`}</div>
      <div><small>PAYMENT</small><b>${esc(o.payment)}</b><span><span class="badge ${statusClass(o.status)}">${esc(o.status)}</span></span></div>
    </div>
    <table class="inv-table">
      <thead><tr><th>Item</th><th>Amount</th></tr></thead>
      <tbody>${o.items.map(i => `<tr><td>${esc((i.qty > 1 ? i.qty + 'x ' : '') + i.title + (i.variant ? ' (' + i.variant + ')' : ''))}</td><td>${esc(i.lineTotal)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td>${esc(o.price)}</td></tr></tfoot>
    </table>
    <p class="inv-foot">Thank you for shopping at Forest Service &middot; ${esc(FOREST_CONFIG.discordInvite.replace(/^https?:\/\//, ''))}</p>`;
  const dl = $('inv-download');
  dl.classList.toggle('hidden', !o.pdf);
  if (o.pdf) { dl.href = o.pdf; dl.download = 'Invoice_' + String(o.id).replace(/[^\w-]/g, '') + '.pdf'; }
  modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}
function closeInvoice() {
  modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

let ticketsShown = '';
async function loadTickets() {
  let res;
  try { res = await Auth.request('/api/tickets/mine'); } catch (e) { return; }
  if (!res.ok || !Array.isArray(res.data)) return;
  const html = res.data.map(t => `<div class="tck">
    <div class="tck-head"><b>${esc(t.subject)}</b><span class="badge ${t.status === 'Open' ? 'warn' : 'ok'}">${esc(t.status)}</span></div>
    <small>${esc(t.ticketId)}</small>
    <p>${esc(t.message)}</p>
    ${(t.replies || []).map(r => `<div class="tck-reply${r.from === 'client' ? ' mine' : ''}"><small>${r.from === 'client' ? 'You' : 'Staff Team'} · ${esc(new Date(r.date).toLocaleString())}</small><p>${esc(r.text)}</p></div>`).join('')}
    ${t.status === 'Open' ? `<form class="tck-form" data-id="${esc(t.ticketId)}">
      <textarea class="form-control" rows="2" maxlength="1000" placeholder="Write your reply…" aria-label="Your reply" required></textarea>
      <button type="submit" class="btn-primary">Reply</button>
    </form>` : ''}
  </div>`).join('');
  const hasOpen = res.data.some(t => t.status === 'Open');
  $('support-ticket-form').hidden = hasOpen;
  $('ticket-open-note').hidden = !hasOpen;
  if (html === ticketsShown) return;
  ticketsShown = html;
  // Keep what the client is typing when the list is redrawn.
  const box = $('user-tickets');
  const drafts = [...box.querySelectorAll('.tck-form textarea')].map(a => ({ id: a.form.dataset.id, value: a.value, focused: a === document.activeElement, start: a.selectionStart, end: a.selectionEnd }));
  box.innerHTML = html;
  box.querySelectorAll('.tck-form').forEach(f => {
    const d = drafts.find(x => x.id === f.dataset.id);
    if (!d) return;
    const area = f.querySelector('textarea');
    area.value = d.value;
    if (d.focused) { area.focus(); area.setSelectionRange(d.start, d.end); }
  });
}

async function submitReply(e) {
  e.preventDefault();
  const form = e.target, area = form.querySelector('textarea'), btn = form.querySelector('button');
  const message = area.value.trim();
  if (!message || btn.disabled) return;
  btn.disabled = true;
  try {
    const res = await Auth.request('/api/tickets/' + encodeURIComponent(form.dataset.id) + '/replies', { method: 'POST', timeoutMs: 45000, body: { message } });
    if (!res.ok) { toast(res.data.error || 'Your reply could not be sent. Please try again.'); return; }
    // The list may have been redrawn while sending, so clear the box that is on screen now.
    document.querySelectorAll('.tck-form').forEach(f => { if (f.dataset.id === form.dataset.id) f.querySelector('textarea').value = ''; });
    await loadTickets();
  } catch (err) {
    toast('Server unreachable. Your reply was not sent, please try again in a moment.');
  } finally {
    btn.disabled = false;
  }
}

async function submitTicket(e) {
  e.preventDefault();
  const subject = $('ticket-subject').value.trim(), message = $('ticket-message').value.trim();
  if (subject.length < 3 || message.length < 10) { toast('Please add a subject (3+ characters) and a message (10+ characters).'); return; }
  const btn = $('ticket-submit');
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    const res = await Auth.request('/api/tickets', { method: 'POST', timeoutMs: 45000, body: { subject, message, email: user.email || '' } });
    if (!res.ok) { toast(res.data.error || 'Your ticket could not be sent. Please try again.'); loadTickets(); return; }
    toast(`Ticket ${res.data.ticket.ticketId} submitted successfully! We will contact you soon.`);
    $('support-ticket-form').reset();
    loadTickets();
  } catch (err) {
    toast('Server unreachable. Your ticket was not sent, please try again in a moment.');
  } finally {
    btn.disabled = false;
  }
}

function init() {
  $('user-profile-name').textContent = user.name;
  $('user-email').textContent = user.email || '';
  const isGoogle = String(user.discordId).startsWith('g:');
  $('user-discord-id').textContent = isGoogle ? 'Google account' : 'Discord ID: ' + (user.discordId || '-');
  $('copy-id').hidden = isGoogle;
  const img = $('user-avatar-img');
  img.src = user.avatar || 'assets/img/logo.png';
  img.onerror = () => { img.onerror = null; img.src = 'assets/img/logo.png'; };
  document.title = user.name + ' - Forest Service';
  $('year').textContent = new Date().getFullYear();

  $('user-orders-body').innerHTML = '<tr class="empty-row"><td colspan="5">Loading your orders…</td></tr>';
  loadOrders().then(list => {
    if (list === null) {
      $('user-orders-body').innerHTML = '<tr class="empty-row"><td colspan="5">Could not load your orders. The server may be waking up, please refresh in a moment.</td></tr>';
      return;
    }
    orders = list; renderOrders();
  });
  loadTickets();
  setInterval(async () => {
    if (document.hidden) return;
    loadTickets();
    const list = await loadOrders();
    if (list) { orders = list; renderOrders(); }
  }, 30000);
  $('user-orders-body').addEventListener('click', e => {
    const b = e.target.closest('.btn-invoice'); if (b) openInvoice(orders[+b.dataset.i]);
  });
  $('copy-id').addEventListener('click', () => {
    navigator.clipboard.writeText(user.discordId || '').then(() => toast('Discord ID copied.'), () => toast('Could not copy the ID.'));
  });
  tiltPass();
  $('support-ticket-form').addEventListener('submit', submitTicket);
  $('user-tickets').addEventListener('submit', submitReply);
  $('inv-close').addEventListener('click', closeInvoice);
  $('inv-print').addEventListener('click', () => window.print());
  modal.addEventListener('click', e => { if (e.target === modal) closeInvoice(); });

  const btn = $('menu-btn'), menu = $('mobile-menu');
  const setMenu = open => { menu.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); };
  btn.addEventListener('click', e => { e.stopPropagation(); setMenu(!menu.classList.contains('open')); });
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('click', e => { if (!menu.contains(e.target)) setMenu(false); });
  window.addEventListener('resize', () => { if (innerWidth >= 992) setMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeInvoice(); setMenu(false); } });
  icons();
}

// Member card follows the pointer.
function tiltPass() {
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
}

if (user) init();
