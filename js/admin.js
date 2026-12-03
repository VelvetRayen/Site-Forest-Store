(function () {
  'use strict';

  /* ============================================================
     Forest Admin
     Sidebar sections -> data loading -> renderers.
     Sections are routed by URL hash (#orders), so reload and back/forward work.
     ============================================================ */

  /* ---------- config ---------- */
  var TOKEN_KEY = 'forest_admin_token';
  var STATUSES = ['Pending', 'Paid', 'Completed', 'Cancelled'];

  // Shown at the top of the sidebar. The admin login is password-only, so the identity is set here.
  var PROFILE = { name: 'Med Rayen', role: 'Administrator', avatar: '' };

  var SECTIONS = {
    overview: { title: 'Overview',        sub: 'Store activity at a glance',                tools: false },
    products: { title: 'Manage Products', sub: 'Catalog, prices, stock and visibility',     tools: true },
    hotoffers: { title: 'Hot Offers',     sub: 'Featured offers shown on the home page',     tools: false },
    orders:   { title: 'Orders',          sub: 'Customer orders and Discord notifications', tools: true },
    tickets:  { title: 'Support Tickets', sub: 'Customer support requests',                 tools: true },
    reviews:  { title: 'Reviews',         sub: 'Moderate customer reviews',                 tools: true },
    users:    { title: 'Users',           sub: 'Customer accounts and access',              tools: true },
    status:   { title: 'System Status',   sub: 'API, database and notifications',           tools: false }
  };
  var ENDPOINTS = { products: '/api/admin/products', orders: '/api/admin/orders', reviews: '/api/reviews', tickets: '/api/admin/tickets', users: '/api/admin/users', hotoffers: '/api/admin/hot-offers' };

  var state = {
    tab: 'overview',
    data: { products: [], orders: [], reviews: [], tickets: [], users: [], hotoffers: { ctaLabel: '', ctaUrl: '/store', items: [] } },
    loaded: {},      // which datasets were fetched successfully (overview shows "-" for the rest)
    legacyProducts: false, // true when the API has no /api/admin/products yet (read-only fallback)
    health: null     // last /api/health result (System Status)
  };

  /* ---------- helpers ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var content = $('content');

  // Tiny DOM builder: h('div', { class: 'x', text: 'hi', onclick: fn }, [children]). Text is never parsed as HTML.
  function h(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k];
      else if (k.indexOf('on') === 0) node.addEventListener(k.slice(2), attrs[k]);
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  }

  function icon(name, className) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    var use = document.createElementNS(ns, 'use');
    svg.setAttribute('class', className || 'ico-s');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  }

  var toastTimer;
  function toast(message, isError) {
    var el = $('toast');
    el.textContent = message;
    el.className = 'show' + (isError ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = ''; }, 3500);
  }

  function base() { return ((window.FOREST_CONFIG && window.FOREST_CONFIG.apiBaseUrl) || '').replace(/\/+$/, ''); }
  function token() { return sessionStorage.getItem(TOKEN_KEY); }

  function tokenExpiry() {
    try {
      var payload = JSON.parse(atob(token().split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return payload.exp ? new Date(payload.exp * 1000) : null;
    } catch (e) { return null; }
  }

  // Authenticated API call. Resolves with the JSON body; a 401 sends the admin back to the login screen.
  function api(path, method, body) {
    return fetch(base() + path, {
      method: method || 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401) { showLogin('Session expired, please log in again.'); throw new Error('unauthorized'); }
        if (!res.ok) {
          var failure = new Error(data.error || 'Request failed (HTTP ' + res.status + ')');
          failure.status = res.status;
          throw failure;
        }
        return data;
      });
    });
  }

  function fail(err) { if (err.message !== 'unauthorized') toast(err.message || 'Network error', true); }

  /* ---------- login / session ---------- */
  function showLogin(message) {
    sessionStorage.removeItem(TOKEN_KEY);
    closeDrawer();
    $('app-view').hidden = true;
    $('login-view').hidden = false;
    $('login-error').textContent = message || '';
  }

  function showApp() {
    $('login-view').hidden = true;
    $('app-view').hidden = false;
    paintProfile();
    var tab = tabFromHash() || 'overview';
    go(tab);
    if (tab !== 'overview' && tab !== 'status') fetchAll().then(paintCounts).catch(function () {}); // sidebar counters
  }

  function paintProfile() {
    $('admin-name').textContent = PROFILE.name;
    $('admin-role').textContent = PROFILE.role;
    var img = $('admin-avatar'), initials = $('admin-initials');
    initials.textContent = PROFILE.name.split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase();
    img.hidden = !PROFILE.avatar;
    initials.hidden = !!PROFILE.avatar;
    if (PROFILE.avatar) img.src = PROFILE.avatar;
    var exp = tokenExpiry();
    $('session-badge').title = exp ? 'Session expires ' + exp.toLocaleString() : 'Signed in';
  }

  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    $('login-error').textContent = '';
    fetch(base() + '/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: $('login-password').value })
    }).then(function (res) {
      return res.json().then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (r) {
      if (!r.ok) { $('login-error').textContent = r.data.error || 'Login failed'; return; }
      sessionStorage.setItem(TOKEN_KEY, r.data.token);
      $('login-password').value = '';
      showApp();
    }).catch(function () { $('login-error').textContent = 'Server unreachable. It may be waking up, try again.'; });
  });

  $('logout').addEventListener('click', function () { showLogin(''); });

  /* ---------- sidebar drawer (small screens) ---------- */
  var sidebar = $('sidebar'), scrim = $('scrim'), menuToggle = $('menu-toggle');
  var narrow = window.matchMedia('(max-width: 900px)');

  function openDrawer() {
    sidebar.classList.add('open');
    scrim.hidden = false;
    menuToggle.setAttribute('aria-expanded', 'true');
    var first = sidebar.querySelector('.item');
    if (first) first.focus();
  }
  function closeDrawer(returnFocus) {
    if (!sidebar.classList.contains('open')) return;
    sidebar.classList.remove('open');
    scrim.hidden = true;
    menuToggle.setAttribute('aria-expanded', 'false');
    if (returnFocus) menuToggle.focus();
  }

  menuToggle.addEventListener('click', function () { if (sidebar.classList.contains('open')) closeDrawer(true); else openDrawer(); });
  scrim.addEventListener('click', function () { closeDrawer(true); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(true); });
  narrow.addEventListener('change', function (e) { if (!e.matches) closeDrawer(); });
  $('menu').addEventListener('click', function (e) { if (e.target.closest('a.item')) closeDrawer(); });

  /* ---------- navigation ---------- */
  function tabFromHash() {
    var name = location.hash.replace(/^#/, '');
    return Object.prototype.hasOwnProperty.call(SECTIONS, name) ? name : null;
  }

  function go(tab) {
    var section = SECTIONS[tab];
    state.tab = tab;
    $('page-title').textContent = section.title;
    $('page-sub').textContent = section.sub;
    document.title = section.title + ' | Forest Admin';
    $('search').parentNode.hidden = !section.tools;
    $('search').value = '';
    $('search').placeholder = 'Search ' + section.title.replace('Manage ', '').toLowerCase() + '…';
    Array.prototype.forEach.call($('menu').querySelectorAll('a.item'), function (a) {
      if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    closeDrawer();
    load(tab);
  }

  window.addEventListener('hashchange', function () {
    if (!$('app-view').hidden) go(tabFromHash() || 'overview');
  });
  $('refresh').addEventListener('click', function () { load(state.tab); });
  $('search').addEventListener('input', function () { render(); });

  /* ---------- data loading ---------- */
  // An API deployed before product management existed answers 404 here. Fall back to the public
  // catalog so the list still works, in read-only mode (the products view explains why).
  function loadProducts() {
    return api(ENDPOINTS.products).then(function (list) {
      state.legacyProducts = false;
      return list;
    }, function (err) {
      if (err.status !== 404) throw err;
      return fetch(base() + '/api/products')
        .then(function (res) { if (!res.ok) throw err; return res.json(); })
        .then(function (list) { state.legacyProducts = true; return list; });
    });
  }

  // Overview and System Status need several datasets; a failed one is skipped, not fatal.
  function fetchAll() {
    return Promise.all(['orders', 'tickets', 'products', 'users'].map(function (key) {
      return (key === 'products' ? loadProducts() : api(ENDPOINTS[key])).then(function (data) {
        state.data[key] = data;
        state.loaded[key] = true;
      }).catch(function (err) {
        state.loaded[key] = false;
        if (err.message === 'unauthorized') throw err;
      });
    }));
  }

  function checkHealth() {
    var started = performance.now();
    return fetch(base() + '/api/health').then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        state.health = { reachable: true, ok: res.ok, db: data.db || 'unknown', ms: Math.round(performance.now() - started) };
      });
    }).catch(function () { state.health = { reachable: false, ok: false, db: 'unknown', ms: null }; });
  }

  function load(tab) {
    content.replaceChildren(h('p', { class: 'empty', text: 'Loading…' }));
    var job = tab === 'overview' ? fetchAll()
            : tab === 'status' ? Promise.all([checkHealth(), fetchAll()])
            : tab === 'hotoffers' ? Promise.all([api(ENDPOINTS.hotoffers), loadProducts()]).then(function (r) { state.data.hotoffers = r[0]; state.data.products = r[1]; state.loaded.hotoffers = true; state.loaded.products = true; })
            : (tab === 'products' ? loadProducts() : api(ENDPOINTS[tab])).then(function (data) { state.data[tab] = data; state.loaded[tab] = true; });
    job.then(function () { if (state.tab === tab) render(); paintCounts(); }).catch(function (err) {
      if (state.tab === tab) content.replaceChildren(h('p', { class: 'empty', text: 'Could not load data. The server may be waking up, try Refresh.' }));
      fail(err);
    });
  }

  // Sidebar counters: orders waiting for action, tickets still open.
  function paintCounts() {
    var pending = state.loaded.orders ? state.data.orders.filter(function (o) { return o.status === 'Pending'; }).length : 0;
    var open = state.loaded.tickets ? state.data.tickets.filter(function (t) { return t.status === 'Open'; }).length : 0;
    $('count-orders').textContent = pending || '';
    $('count-tickets').textContent = open || '';
  }

  function matches(values) {
    var q = $('search').value.trim().toLowerCase();
    return !q || values.join(' ').toLowerCase().indexOf(q) > -1;
  }

  function table(headers, rows, className) {
    if (!rows.length) return h('p', { class: 'empty', text: 'Nothing to show.' });
    return h('div', { class: 'table-wrap' }, [h('table', className ? { class: className } : {}, [
      h('thead', {}, [h('tr', {}, headers.map(function (t) { return h('th', { text: t }); }))]),
      h('tbody', {}, rows)
    ])]);
  }

  var views = {};

  function render() {
    var view = views[state.tab];
    if (!view) return;
    content.replaceChildren(view());
    paintCounts();
  }

  function statusBadge(status) {
    var tone = status === 'Completed' || status === 'Paid' || status === 'Closed' ? 'ok' : status === 'Cancelled' ? 'bad' : 'warn';
    return h('span', { class: 'badge ' + tone, text: status });
  }

  /* ---------- overview ---------- */
  views.overview = function () { return renderOverview(); };
  views.status = function () { return renderStatus(); };
  function statCard(label, value, hint, tab, tone, iconName) {
    return h('a', { class: 'stat' + (tone ? ' ' + tone : ''), href: '#' + tab }, [
      h('span', { class: 'stat-ico' }, [icon(iconName)]),
      h('div', { class: 'k', text: label }), h('div', { class: 'v', text: value }), h('div', { class: 'h', text: hint })
    ]);
  }

  function panelCard(title, tab, body) {
    return h('section', { class: 'card-panel' }, [
      h('div', { class: 'card-head' }, [h('h2', { text: title }), h('a', { href: '#' + tab, text: 'View all' })]),
      body
    ]);
  }

  function quickAction(label, iconName, onClick) {
    return h('button', { type: 'button', class: 'qa', onclick: onClick }, [h('span', { class: 'qa-ico' }, [icon(iconName)]), h('span', { text: label })]);
  }

  function renderOverview() {
    var d = state.data, ok = state.loaded;
    var pending = d.orders.filter(function (o) { return o.status === 'Pending'; }).length;
    var unsent = d.orders.filter(function (o) { return !o.notified; }).length;
    var openTickets = d.tickets.filter(function (t) { return t.status === 'Open'; });
    var soldOut = d.products.filter(function (p) { return !p.inStock; }).length;
    var hidden = d.products.filter(function (p) { return p.visible === false; }).length;
    var blocked = d.users.filter(function (u) { return u.isBlocked; }).length;
    var dash = function (key, value) { return ok[key] ? String(value) : '-'; };
    var firstName = PROFILE.name.split(' ')[0];

    var summary = ok.orders && ok.tickets
      ? (pending || openTickets.length ? 'You have ' + pending + ' pending order(s) and ' + openTickets.length + ' open ticket(s).' : 'Everything is up to date.')
      : 'Some data could not be loaded, try Refresh.';
    var hero = h('section', { class: 'hero' }, [
      h('div', {}, [h('h2', { text: 'Welcome back, ' + firstName }), h('p', { class: 'muted', text: summary })]),
      h('div', { class: 'qa-row' }, [
        quickAction('Add product', 'plus', function () { navigate('products', 'new-product'); }),
        quickAction('Pending orders', 'cart', function () { navigate('orders'); }),
        quickAction('Open tickets', 'ticket', function () { navigate('tickets'); })
      ])
    ]);

    var cards = h('div', { class: 'stats' }, [
      statCard('Orders', dash('orders', d.orders.length), ok.orders ? pending + ' pending' : 'Could not load', 'orders', pending ? 'warn' : '', 'cart'),
      statCard('Open tickets', dash('tickets', openTickets.length), ok.tickets ? d.tickets.length + ' total' : 'Could not load', 'tickets', openTickets.length ? 'warn' : '', 'ticket'),
      statCard('Products', dash('products', d.products.length), ok.products ? soldOut + ' out of stock, ' + hidden + ' hidden' : 'Could not load', 'products', soldOut ? 'warn' : '', 'package'),
      statCard('Discord alerts', dash('orders', unsent), 'orders not sent to Discord', 'orders', unsent ? 'bad' : '', 'send'),
      statCard('Users', dash('users', d.users.length), ok.users ? blocked + ' blocked' : 'Could not load', 'users', '', 'users')
    ]);

    var recent = ok.orders
      ? table(['Order', 'Customer', 'Total', 'Status'], d.orders.slice(0, 5).map(function (o) {
          var c = o.customer || {};
          return h('tr', {}, [
            h('td', {}, [h('strong', { text: o.orderId }), h('div', { class: 'muted', text: new Date(o.date).toLocaleDateString() })]),
            h('td', { text: c.name || '-' }), h('td', { class: 'nowrap', text: o.total }), h('td', {}, [statusBadge(o.status)])
          ]);
        }))
      : h('p', { class: 'empty', text: 'Orders could not be loaded.' });

    var tickets = ok.tickets
      ? table(['Ticket', 'Customer', 'Subject'], openTickets.slice(0, 5).map(function (t) {
          return h('tr', {}, [h('td', {}, [h('strong', { text: t.ticketId })]), h('td', { text: t.username || '-' }), h('td', { text: t.subject })]);
        }))
      : h('p', { class: 'empty', text: 'Tickets could not be loaded.' });

    return h('div', {}, [hero, cards, h('div', { class: 'two-col' }, [panelCard('Recent orders', 'orders', recent), panelCard('Open tickets', 'tickets', tickets)])]);
  }

  /* ---------- system status ---------- */
  function statusRow(name, note, badge) {
    return h('div', { class: 'row' }, [h('div', {}, [h('div', { class: 'name', text: name }), h('div', { class: 'note', text: note })]), badge]);
  }

  function renderStatus() {
    var hl = state.health || { reachable: false, ok: false, db: 'unknown', ms: null };
    var unsentOrders = state.data.orders.filter(function (o) { return !o.notified; }).length;
    var unsentTickets = state.data.tickets.filter(function (t) { return !t.notified; }).length;
    var waiting = unsentOrders + unsentTickets;
    var exp = tokenExpiry();
    var badge = function (tone, text) { return h('span', { class: 'badge ' + tone, text: text }); };

    return h('div', { class: 'rows' }, [
      statusRow('API', base() || 'Same origin', hl.reachable ? badge('ok', 'Online' + (hl.ms != null ? ' · ' + hl.ms + ' ms' : '')) : badge('bad', 'Unreachable')),
      statusRow('Database', 'MongoDB connection reported by the API', badge(hl.ok ? 'ok' : 'bad', hl.db)),
      statusRow('Discord notifications', waiting ? unsentOrders + ' order(s) and ' + unsentTickets + ' ticket(s) waiting, retried every 2 minutes' : 'Every order and ticket was delivered',
                badge(waiting ? 'warn' : 'ok', waiting ? waiting + ' waiting' : 'All sent')),
      statusRow('Product management API', state.legacyProducts ? 'The server is missing /api/admin/products. Deploy the latest server/ folder.' : 'Add, edit, hide and delete products',
                state.loaded.products ? badge(state.legacyProducts ? 'warn' : 'ok', state.legacyProducts ? 'Update needed' : 'Available') : badge('neutral', 'Unknown')),
      statusRow('Admin session', exp ? 'Expires ' + exp.toLocaleString() : 'Signed in', badge('ok', 'Secure session'))
    ]);
  }

  /* ---------- orders ---------- */
  views.orders = function () { return renderOrders(); };
  function renderOrders() {
    var rows = state.data.orders.filter(function (o) {
      var cu = o.customer || {};
      return matches([o.orderId, cu.name || '', cu.discordUsername || '', cu.phone || '', cu.email || '', o.status]);
    }).map(function (o) {
      var select = h('select', { 'aria-label': 'Status of ' + o.orderId }, STATUSES.map(function (s) {
        return h('option', { value: s, text: s });
      }));
      select.value = o.status;
      select.addEventListener('change', function () {
        api('/api/admin/orders/' + encodeURIComponent(o.orderId), 'PATCH', { status: select.value })
          .then(function (u) { o.status = u.status; toast(o.orderId + ' → ' + u.status); })
          .catch(function (err) { select.value = o.status; fail(err); });
      });

      var notify = h('span', { class: 'badge ' + (o.notified ? 'ok' : 'bad'), text: o.notified ? 'Discord ✓' : 'Not sent (' + (o.notifyAttempts || 0) + ')' });
      var resend = h('button', { class: 'btn', type: 'button', text: 'Resend' });
      resend.addEventListener('click', function () {
        resend.disabled = true;
        api('/api/admin/orders/' + encodeURIComponent(o.orderId) + '/resend', 'POST')
          .then(function (r) { o.notified = r.notified; toast(r.ok ? 'Notification sent' : 'Discord still unreachable', !r.ok); render(); })
          .catch(fail)
          .then(function () { resend.disabled = false; });
      });

      var c = o.customer || {};
      return h('tr', {}, [
        h('td', {}, [h('strong', { text: o.orderId }), h('div', { class: 'muted', text: new Date(o.date).toLocaleString() })]),
        h('td', {}, [h('div', { text: c.name || '-' }), h('div', { class: 'muted', text: [c.discordUsername, c.phone].filter(Boolean).join(' · ') })]),
        h('td', {}, o.items.map(function (i) { return h('div', { text: (i.qty > 1 ? i.qty + 'x ' : '') + i.title + (i.variant ? ' (' + i.variant + ')' : '') }); })),
        h('td', {}, [h('strong', { text: o.total }), h('div', { class: 'muted', text: o.payment })]),
        h('td', {}, [select]),
        h('td', {}, o.notified ? [notify] : [notify, ' ', resend])
      ]);
    });
    return table(['Order', 'Customer', 'Items', 'Total', 'Status', 'Discord'], rows);
  }

  /* ---------- reviews ---------- */
  views.reviews = function () { return renderReviews(); };
  function renderReviews() {
    var rows = state.data.reviews.filter(function (r) { return matches([r.name, r.product, r.text]); }).map(function (r) {
      var del = h('button', { class: 'btn danger', type: 'button', text: 'Delete' });
      del.addEventListener('click', function () {
        if (!confirm('Delete the review by ' + r.name + '?')) return;
        api('/api/admin/reviews/' + encodeURIComponent(r.id), 'DELETE')
          .then(function () { state.data.reviews = state.data.reviews.filter(function (x) { return x.id !== r.id; }); render(); toast('Review deleted'); })
          .catch(fail);
      });
      return h('tr', {}, [
        h('td', { text: r.name }), h('td', { text: r.product }),
        h('td', { text: '★'.repeat(r.rating) }), h('td', { text: r.text }), h('td', {}, [del])
      ]);
    });
    return table(['Customer', 'Product', 'Rating', 'Review', ''], rows);
  }

  /* ---------- support tickets ---------- */
  views.tickets = function () { return renderTickets(); };
  function renderTickets() {
    var rows = state.data.tickets.filter(function (t) { return matches([t.ticketId, t.username || '', t.subject || '', t.message || '', t.status]); }).map(function (t) {
      var select = h('select', { 'aria-label': 'Status of ' + t.ticketId }, ['Open', 'Closed'].map(function (s) { return h('option', { value: s, text: s }); }));
      select.value = t.status;
      select.addEventListener('change', function () {
        api('/api/admin/tickets/' + encodeURIComponent(t.ticketId), 'PATCH', { status: select.value })
          .then(function (u) { t.status = u.status; toast(t.ticketId + ' → ' + u.status); })
          .catch(function (err) { select.value = t.status; fail(err); });
      });
      return h('tr', {}, [
        h('td', {}, [h('strong', { text: t.ticketId }), h('div', { class: 'muted', text: new Date(t.date).toLocaleString() })]),
        h('td', {}, [h('div', { text: t.username || '-' }), h('div', { class: 'muted', text: [t.discordId, t.email].filter(Boolean).join(' · ') })]),
        h('td', {}, [h('strong', { text: t.subject }), h('div', { class: 'muted', style: 'white-space:pre-wrap', text: t.message })]),
        h('td', {}, [select])
      ]);
    });
    return table(['Ticket', 'Customer', 'Subject / message', 'Status'], rows);
  }

  /* ---------- users ---------- */
  views.users = function () { return renderUsers(); };
  function renderUsers() {
    var rows = state.data.users.filter(function (u) { return matches([u.username || '', u.globalName || '', u.discordId]); }).map(function (u) {
      var btn = h('button', { class: 'btn' + (u.isBlocked ? '' : ' danger'), type: 'button', text: u.isBlocked ? 'Unblock' : 'Block' });
      btn.addEventListener('click', function () {
        api('/api/admin/users/block', 'POST', { discordId: u.discordId, isBlocked: !u.isBlocked })
          .then(function () { u.isBlocked = !u.isBlocked; render(); toast((u.username || u.discordId) + (u.isBlocked ? ' blocked' : ' unblocked')); })
          .catch(fail);
      });
      return h('tr', {}, [
        h('td', { text: u.globalName || u.username || '-' }), h('td', { text: u.discordId }),
        h('td', { text: u.lastLogin ? new Date(u.lastLogin).toLocaleString() : '-' }),
        h('td', {}, [h('span', { class: 'badge ' + (u.isBlocked ? 'bad' : 'ok'), text: u.isBlocked ? 'Blocked' : 'Active' })]),
        h('td', {}, [btn])
      ]);
    });
    return table(['User', 'Discord ID', 'Last login', 'Status', ''], rows);
  }

  /* ---------- module API (admin-products.js plugs in here) ---------- */
  var pendingAction = null;

  // Go to a section, optionally asking it to run an action once it has rendered.
  function navigate(tab, action) {
    pendingAction = action || null;
    if (location.hash === '#' + tab) go(tab); else location.hash = '#' + tab;
  }

  window.ForestAdmin = {
    h: h, icon: icon, api: api, toast: toast, fail: fail, state: state, views: views,
    table: table, matches: matches, statusBadge: statusBadge, navigate: navigate,
    refresh: render, repaint: paintCounts,
    takeAction: function () { var a = pendingAction; pendingAction = null; return a; }
  };

  /* ---------- boot ---------- */
  if (token()) {
    api('/api/admin/verify').then(showApp).catch(function () {});
  }
})();
