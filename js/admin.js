(function () {
  'use strict';

  var TOKEN_KEY = 'forest_admin_token';
  var STATUSES = ['Pending', 'Paid', 'Completed', 'Cancelled'];

  var PROFILE = { name: 'Med Rayen', role: 'Administrator', avatar: '' };

  var SECTIONS = {
    overview: { title: 'Overview',        sub: 'Store activity at a glance',                tools: false },
    products: { title: 'Manage Products', sub: 'Catalog, prices, stock and visibility',     tools: true },
    hotoffers: { title: 'Hot Offers',     sub: 'Featured offers shown on the home page',     tools: false },
    orders:   { title: 'Orders',          sub: 'Customer orders and Discord notifications', tools: true },
    tickets:  { title: 'Support Tickets', sub: 'Customer support requests',                 tools: true },
    reviews:  { title: 'Reviews',         sub: 'Moderate customer reviews',                 tools: true },
    users:    { title: 'Users',           sub: 'Customer accounts and access',              tools: true },
    spin:     { title: 'Spin & Win',      sub: 'Prizes, probability and spin keys',          tools: true  },
    coupons:  { title: 'Coupons',         sub: 'Discount codes and spin rewards',           tools: true },
    activity: { title: 'Activity Log',    sub: 'Everything done from this admin panel',     tools: true },
    status:   { title: 'System Status',   sub: 'API, database and notifications',           tools: false }
  };
  var ENDPOINTS = { coupons: '/api/admin/coupons', spin: '/api/admin/spin', products: '/api/admin/products', orders: '/api/admin/orders', reviews: '/api/admin/reviews', tickets: '/api/admin/tickets', users: '/api/admin/users', hotoffers: '/api/admin/hot-offers', activity: '/api/admin/audit', stats: '/api/admin/stats', pulse: '/api/admin/pulse', export: '/api/admin/export' };

  var state = {
    tab: 'overview',
    data: { products: [], orders: [], reviews: [], tickets: [], users: [], activity: [], hotoffers: { items: [] }, coupons: [] },
    stats: null,
    pulse: null,
    loaded: {},
    legacyProducts: false,
    health: null
  };

  var $ = function (id) { return document.getElementById(id); };
  var content = $('content');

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

  function showLogin(message) {
    sessionStorage.removeItem(TOKEN_KEY);
    stopPulse();
    closeDrawer();
    $('app-view').hidden = true;
    $('login-view').hidden = false;
    $('login-error').textContent = message || '';
  }

  function showApp() {
    $('login-view').hidden = true;
    $('app-view').hidden = false;
    paintProfile();
    paintSoundToggle();
    startPulse();
    var tab = tabFromHash() || 'overview';
    go(tab);
    if (tab !== 'overview' && tab !== 'status') fetchAll().then(paintCounts).catch(function () {});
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

  function fetchAll() {
    return Promise.all(['orders', 'tickets', 'products', 'users', 'reviews'].map(function (key) {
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
    var job = tab === 'overview' ? Promise.all([fetchAll(), loadStats()])
            : tab === 'status' ? Promise.all([checkHealth(), fetchAll()])
            : tab === 'hotoffers' ? Promise.all([api(ENDPOINTS.hotoffers), loadProducts()]).then(function (r) { state.data.hotoffers = r[0]; state.data.products = r[1]; state.loaded.hotoffers = true; state.loaded.products = true; })
            : (tab === 'products' ? loadProducts() : api(ENDPOINTS[tab])).then(function (data) { state.data[tab] = data; state.loaded[tab] = true; });
    job.then(function () { if (state.tab === tab) render(); paintCounts(); }).catch(function (err) {
      if (state.tab === tab) content.replaceChildren(h('p', { class: 'empty', text: 'Could not load data. The server may be waking up, try Refresh.' }));
      fail(err);
    });
  }

  function loadStats() {
    return api(ENDPOINTS.stats).then(function (data) { state.stats = data && data.revenue ? data : null; }, function (err) {
      if (err.message === 'unauthorized') throw err;
      state.stats = null;
    });
  }

  function paintCounts() {
    var live = state.pulse || {};
    var pending = state.loaded.orders ? state.data.orders.filter(function (o) { return o.status === 'Pending'; }).length : (live.pendingOrders || 0);
    var open = state.loaded.tickets ? state.data.tickets.filter(function (t) { return t.status === 'Open'; }).length : (live.openTickets || 0);
    var review = state.loaded.reviews ? state.data.reviews.filter(function (r) { return r.status === 'pending'; }).length : (live.pendingReviews || 0);
    $('count-orders').textContent = pending || '';
    $('count-tickets').textContent = open || '';
    $('count-reviews').textContent = review || '';
  }

  var pulseTimer = null;
  var PULSE_MS = 20000;

  function soundOn() {
    try { return localStorage.getItem('forest_admin_sound') !== 'off'; } catch (e) { return true; }
  }

  function paintSoundToggle() {
    var on = soundOn(), btn = $('sound-toggle');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? 'Sound alerts on' : 'Sound alerts off';
    btn.replaceChildren(icon(on ? 'bell' : 'bell-off', 'btn-ico'));
  }

  $('sound-toggle').addEventListener('click', function () {
    try { localStorage.setItem('forest_admin_sound', soundOn() ? 'off' : 'on'); } catch (e) {}
    paintSoundToggle();
    if (soundOn()) beep();
  });

  function beep() {
    if (!soundOn()) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var audio = new Ctx(), osc = audio.createOscillator(), gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.2, audio.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + 0.4);
      osc.onended = function () { audio.close(); };
    } catch (e) {}
  }

  function checkPulse() {
    if (document.hidden || !token()) return;
    api(ENDPOINTS.pulse).then(function (p) {
      if (typeof p.orders !== 'number') return;
      var prev = state.pulse;
      state.pulse = p;
      if (!prev) { paintCounts(); return; }
      var parts = [];
      if (p.orders > prev.orders) parts.push((p.orders - prev.orders) + ' new order(s)');
      if (p.tickets > prev.tickets) parts.push((p.tickets - prev.tickets) + ' new ticket(s)');
      if ((p.lastClientReply || 0) > (prev.lastClientReply || 0)) parts.push('a customer replied to a ticket');
      if ((p.pendingReviews || 0) > (prev.pendingReviews || 0)) parts.push('a review waiting for approval');
      if (!parts.length) { paintCounts(); return; }
      toast(parts.join(', '));
      beep();
      if (state.tab === 'status' || state.tab === 'products' || state.tab === 'hotoffers' || state.tab === 'spin' || state.tab === 'coupons' || state.tab === 'activity') fetchAll().then(paintCounts).catch(function () {});
      else load(state.tab);
    }).catch(function () {});
  }

  function startPulse() {
    stopPulse();
    pulseTimer = setInterval(checkPulse, PULSE_MS);
    checkPulse();
  }

  function stopPulse() {
    clearInterval(pulseTimer);
    pulseTimer = null;
    state.pulse = null;
  }

  function confirmDialog(options) {
    return new Promise(function (resolve) {
      var previous = document.activeElement;
      var cancel = h('button', { type: 'button', class: 'btn', text: options.cancelLabel || 'Cancel' });
      var ok = h('button', { type: 'button', class: 'btn ' + (options.danger === false ? 'primary' : 'danger solid'), text: options.confirmLabel || 'Confirm' });
      var box = h('div', { class: 'dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-title', 'aria-describedby': 'dlg-message' }, [
        h('h2', { id: 'dlg-title', text: options.title }),
        h('p', { id: 'dlg-message', class: 'muted', text: options.message || '' }),
        h('div', { class: 'dlg-actions' }, [cancel, ok])
      ]);
      var overlay = h('div', { class: 'dlg-overlay' }, [box]);
      function finish(answer) {
        document.removeEventListener('keydown', onKey, true);
        overlay.remove();
        if (previous && previous.focus) previous.focus();
        resolve(answer);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); finish(false); }
        else if (e.key === 'Tab') {
          e.preventDefault();
          if (document.activeElement === cancel) ok.focus(); else cancel.focus();
        }
      }
      cancel.addEventListener('click', function () { finish(false); });
      ok.addEventListener('click', function () { finish(true); });
      overlay.addEventListener('click', function (e) { if (e.target === overlay) finish(false); });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(overlay);
      cancel.focus();
    });
  }

  function downloadFile(name, type, text) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var link = h('a', { href: url, download: name });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function stamp() { return new Date().toISOString().slice(0, 10); }

  function csvCell(value) {
    var text = String(value == null ? '' : value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function exportOrdersCsv() {
    var head = ['Order', 'Date', 'Customer', 'Discord', 'Phone', 'Email', 'Items', 'Total', 'Payment', 'Status'];
    var lines = [head].concat(state.data.orders.map(function (o) {
      var c = o.customer || {};
      return [o.orderId, o.date, c.name, c.discordUsername, c.phone, c.email,
        o.items.map(function (i) { return (i.qty > 1 ? i.qty + 'x ' : '') + i.title + (i.variant ? ' (' + i.variant + ')' : ''); }).join('; '),
        o.total, o.payment, o.status];
    })).map(function (row) { return row.map(csvCell).join(','); });
    downloadFile('forest-orders-' + stamp() + '.csv', 'text/csv;charset=utf-8', '\ufeff' + lines.join('\r\n'));
  }

  function exportBackup(button) {
    button.disabled = true;
    api(ENDPOINTS.export).then(function (data) {
      downloadFile('forest-backup-' + stamp() + '.json', 'application/json', JSON.stringify(data, null, 2));
      toast('Backup downloaded');
    }).catch(fail).then(function () { button.disabled = false; });
  }

  function toolbar(count, actions) {
    return h('div', { class: 'toolbar' }, [h('span', { class: 'toolbar-count', text: count }), h('div', { class: 'toolbar-actions' }, actions || [])]);
  }

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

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

  function barList(items, labelOf, valueOf, tone) {
    var max = Math.max.apply(null, items.map(valueOf).concat([1]));
    if (!items.length) return h('p', { class: 'empty', text: 'No data yet.' });
    return h('div', { class: 'bars' }, items.map(function (item) {
      return h('div', { class: 'bar-row' }, [
        h('span', { class: 'bar-label', text: labelOf(item) }),
        h('span', { class: 'bar-track' }, [h('span', { class: 'bar-fill ' + (tone ? tone(item) : ''), style: 'width:' + Math.max(3, Math.round(valueOf(item) / max * 100)) + '%' })]),
        h('span', { class: 'bar-value', text: String(valueOf(item)) })
      ]);
    }));
  }

  function renderInsights() {
    var s = state.stats;
    if (!s) return h('div', {});
    var periods = [['Last 24 hours', 'day'], ['Last 7 days', 'week'], ['Last 30 days', 'month'], ['All time', 'all']];
    var kpis = h('div', { class: 'kpis' }, periods.map(function (p) {
      return h('div', { class: 'kpi' }, [h('div', { class: 'k', text: p[0] }), h('div', { class: 'v', text: s.revenue[p[1]] }), h('div', { class: 'h', text: 'Paid and completed orders' })]);
    }));
    var parts = [];
    if (s.stalePending) {
      parts.push(h('a', { class: 'alert', href: '#orders' }, [icon('ticket'), h('span', { text: plural(s.stalePending, 'pending order') + ' waiting for more than 24 hours' })]));
    }
    var peak = Math.max.apply(null, s.daily.map(function (d) { return d.orders; }).concat([1]));
    var chart = h('div', {}, [
      h('div', { class: 'chart', role: 'img', 'aria-label': 'Orders per day, last 30 days' }, s.daily.map(function (d) {
        return h('span', { class: 'chart-col', title: d.date + ': ' + plural(d.orders, 'order') }, [h('span', { class: 'chart-bar', style: 'height:' + (d.orders ? Math.max(6, Math.round(d.orders / peak * 100)) : 2) + '%' })]);
      })),
      h('div', { class: 'chart-axis' }, [h('span', { text: s.daily[0].date }), h('span', { text: s.daily[s.daily.length - 1].date })])
    ]);
    var tone = function (item) { return item[0] === 'Cancelled' ? 'bad' : item[0] === 'Pending' ? 'warn' : ''; };
    var statuses = barList(Object.keys(s.byStatus).map(function (k) { return [k, s.byStatus[k]]; }), function (i) { return i[0]; }, function (i) { return i[1]; }, tone);
    var panel = function (title, body) { return h('section', { class: 'card-panel' }, [h('div', { class: 'card-head' }, [h('h2', { text: title })]), body]); };
    parts.push(kpis);
    parts.push(h('div', { class: 'two-col' }, [panel('Orders, last 30 days', chart), panel('Orders by status', statuses)]));
    parts.push(h('div', { class: 'two-col' }, [
      panel('Top products', barList(s.topProducts, function (i) { return i.title; }, function (i) { return i.qty; })),
      panel('Payment methods', barList(s.payments, function (i) { return i.method; }, function (i) { return i.count; }))
    ]));
    return h('div', { class: 'insights' }, parts);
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

    return h('div', {}, [hero, renderInsights(), cards, h('div', { class: 'two-col' }, [panelCard('Recent orders', 'orders', recent), panelCard('Open tickets', 'tickets', tickets)])]);
  }

  function statusRow(name, note, badge) {
    return h('div', { class: 'row' }, [h('div', {}, [h('div', { class: 'name', text: name }), h('div', { class: 'note', text: note })]), badge]);
  }

  function backupButton() {
    var btn = h('button', { class: 'btn', type: 'button' }, [icon('download', 'btn-ico'), h('span', { text: 'Download backup' })]);
    btn.addEventListener('click', function () { exportBackup(btn); });
    return btn;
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
      statusRow('Data backup', 'Download products, orders, tickets, users and reviews as one JSON file', backupButton()),
      statusRow('Admin session', exp ? 'Expires ' + exp.toLocaleString() : 'Signed in', badge('ok', 'Secure session'))
    ]);
  }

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
      function applyStatus(next) {
        api('/api/admin/orders/' + encodeURIComponent(o.orderId), 'PATCH', { status: next })
          .then(function (u) { o.status = u.status; toast(o.orderId + ' → ' + u.status); paintCounts(); })
          .catch(function (err) { select.value = o.status; fail(err); });
      }
      select.addEventListener('change', function () {
        var next = select.value;
        if (next !== 'Cancelled') { applyStatus(next); return; }
        confirmDialog({ title: 'Cancel this order?', message: o.orderId + ' will be marked as Cancelled.', confirmLabel: 'Cancel order', cancelLabel: 'Keep order' }).then(function (yes) {
          if (yes) applyStatus(next); else select.value = o.status;
        });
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
    var exportBtn = h('button', { class: 'btn', type: 'button', onclick: exportOrdersCsv }, [icon('download', 'btn-ico'), h('span', { text: 'Export CSV' })]);
    return h('div', {}, [toolbar(plural(rows.length, 'order'), [exportBtn]), table(['Order', 'Customer', 'Items', 'Total', 'Status', 'Discord'], rows)]);
  }

  views.reviews = function () { return renderReviews(); };
  var REVIEW_ORDER = { pending: 0, approved: 1, hidden: 2 };
  var REVIEW_TONE = { pending: 'warn', approved: 'ok', hidden: 'neutral' };
  function reviewStatus(r) { return r.status || 'approved'; }

  function renderReviews() {
    var shown = state.data.reviews.filter(function (r) { return matches([r.name, r.product, r.text, reviewStatus(r)]); }).sort(function (a, b) {
      return REVIEW_ORDER[reviewStatus(a)] - REVIEW_ORDER[reviewStatus(b)];
    });
    var rows = shown.map(function (r) {
      var status = reviewStatus(r);
      function setStatus(next, message) {
        api('/api/admin/reviews/' + encodeURIComponent(r.id), 'PATCH', { status: next })
          .then(function () { r.status = next; render(); toast(message); })
          .catch(fail);
      }
      var actions = [];
      if (status !== 'approved') actions.push(h('button', { class: 'btn' + (status === 'pending' ? ' primary' : ''), type: 'button', text: status === 'pending' ? 'Approve' : 'Show', onclick: function () { setStatus('approved', 'Review published'); } }));
      if (status !== 'hidden') actions.push(h('button', { class: 'btn', type: 'button', text: 'Hide', onclick: function () { setStatus('hidden', 'Review hidden'); } }));
      actions.push(h('button', { class: 'btn danger', type: 'button', text: 'Delete', onclick: function () {
        confirmDialog({ title: 'Delete this review?', message: 'The review by ' + r.name + ' will be removed permanently. Hide it instead if you may want it back.', confirmLabel: 'Delete review' }).then(function (yes) {
          if (!yes) return;
          api('/api/admin/reviews/' + encodeURIComponent(r.id), 'DELETE')
            .then(function () { state.data.reviews = state.data.reviews.filter(function (x) { return x.id !== r.id; }); render(); toast('Review deleted'); })
            .catch(fail);
        });
      } }));
      return h('tr', {}, [
        h('td', { text: r.name }), h('td', { text: r.product }),
        h('td', { text: '★'.repeat(r.rating) }), h('td', { text: r.text }),
        h('td', {}, [h('span', { class: 'badge ' + REVIEW_TONE[status], text: status.charAt(0).toUpperCase() + status.slice(1) })]),
        h('td', {}, [h('div', { class: 'actions' }, actions)])
      ]);
    });
    return h('div', {}, [toolbar(plural(rows.length, 'review'), []), table(['Customer', 'Product', 'Rating', 'Review', 'Status', ''], rows)]);
  }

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
        h('td', {}, [select, t.awaitingReply && t.status === 'Open' ? h('div', { class: 'muted', text: '● Waiting reply' }) : h('span')]),
        h('td', {}, [h('button', { type: 'button', class: 'btn', text: 'Open', onclick: function () { openTicket(t); } })])
      ]);
    });
    return h('div', {}, [toolbar(plural(rows.length, 'ticket'), []), table(['Ticket', 'Customer', 'Subject / message', 'Status', ''], rows)]);
  }

  function openTicket(t) {
    var thread = h('div', { class: 'thread' });
    var input = h('textarea', { rows: '4', maxlength: '1000', placeholder: 'Write your reply…', 'aria-label': 'Reply' });
    var send = h('button', { type: 'button', class: 'btn primary', text: 'Send reply' });
    var close = h('button', { type: 'button', class: 'btn', text: 'Close' });
    var box = h('div', { class: 'dlg wide', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-title' }, [
      h('h2', { id: 'dlg-title', text: t.ticketId + ' · ' + t.subject }),
      h('div', { class: 'dlg-body' }, [h('p', { class: 'muted', text: [t.username, t.email].filter(Boolean).join(' · ') }), thread, input]),
      h('div', { class: 'dlg-actions' }, [close, send])
    ]);
    var overlay = h('div', { class: 'dlg-overlay' }, [box]);
    var previous = document.activeElement;
    function message(who, text, date, mine) {
      return h('div', { class: 'msg' + (mine ? ' mine' : '') }, [h('span', { class: 'muted', text: who + ' · ' + new Date(date).toLocaleString() }), h('p', { text: text })]);
    }
    function paint() {
      thread.replaceChildren.apply(thread, [message(t.username || 'Customer', t.message, t.date)].concat((t.replies || []).map(function (r) { return r.from === 'client' ? message(t.username || 'Customer', r.text, r.date) : message('Staff Team', r.text, r.date, true); })));
    }
    function dismiss() {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      if (previous && previous.focus) previous.focus();
    }
    function onKey(e) { if (e.key === 'Escape') dismiss(); }
    send.addEventListener('click', function () {
      var text = input.value.trim();
      if (!text) return input.focus();
      send.disabled = true;
      api('/api/admin/tickets/' + encodeURIComponent(t.ticketId) + '/replies', 'POST', { message: text })
        .then(function (updated) { t.replies = updated.replies; t.awaitingReply = updated.awaitingReply; render(); input.value = ''; paint(); toast('Reply sent'); })
        .catch(fail)
        .then(function () { send.disabled = false; });
    });
    close.addEventListener('click', dismiss);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) dismiss(); });
    document.addEventListener('keydown', onKey);
    paint();
    document.body.appendChild(overlay);
    input.focus();
  }

  views.users = function () { return renderUsers(); };

  function setBlocked(u, blocked, done) {
    return api('/api/admin/users/block', 'POST', { discordId: u.discordId, isBlocked: blocked })
      .then(function () { u.isBlocked = blocked; toast((u.username || u.discordId) + (blocked ? ' blocked' : ' unblocked')); if (done) done(); })
      .catch(fail);
  }

  function toggleBlock(u, done) {
    if (u.isBlocked) return setBlocked(u, false, done);
    return confirmDialog({ title: 'Block this user?', message: (u.globalName || u.username || u.discordId) + ' will no longer be able to log in or place orders.', confirmLabel: 'Block user' }).then(function (yes) {
      if (yes) return setBlocked(u, true, done);
    });
  }

  function renderUsers() {
    var rows = state.data.users.filter(function (u) { return matches([u.username || '', u.globalName || '', u.email || '', u.discordId]); }).map(function (u) {
      var btn = h('button', { class: 'btn' + (u.isBlocked ? '' : ' danger'), type: 'button', text: u.isBlocked ? 'Unblock' : 'Block' });
      btn.addEventListener('click', function () { toggleBlock(u, render); });
      var details = h('button', { class: 'btn', type: 'button', text: 'Details' });
      details.addEventListener('click', function () { openUserDetail(u); });
      return h('tr', {}, [
        h('td', { text: u.globalName || u.username || '-' }), h('td', { text: u.email || '-' }),
        h('td', { text: String(u.discordId).indexOf('g:') === 0 ? 'Google' : 'Discord' }),
        h('td', { text: u.lastLogin ? new Date(u.lastLogin).toLocaleString() : '-' }),
        h('td', {}, [h('span', { class: 'badge ' + (u.isBlocked ? 'bad' : 'ok'), text: u.isBlocked ? 'Blocked' : 'Active' })]),
        h('td', {}, [h('div', { class: 'actions' }, [details, btn])])
      ]);
    });
    return h('div', {}, [toolbar(plural(rows.length, 'user'), []), table(['User', 'Email', 'Login', 'Last login', 'Status', ''], rows)]);
  }

  function openUserDetail(u) {
    var body = h('div', { class: 'dlg-body' }, [h('p', { class: 'empty', text: 'Loading…' })]);
    var close = h('button', { type: 'button', class: 'btn', text: 'Close' });
    var actions = h('div', { class: 'dlg-actions' }, [close]);
    var box = h('div', { class: 'dlg wide', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-title' }, [
      h('h2', { id: 'dlg-title', text: u.globalName || u.username || u.discordId }), body, actions
    ]);
    var overlay = h('div', { class: 'dlg-overlay' }, [box]);
    var previous = document.activeElement;
    function dismiss() {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      if (previous && previous.focus) previous.focus();
    }
    function onKey(e) { if (e.key === 'Escape') dismiss(); }
    close.addEventListener('click', dismiss);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) dismiss(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    close.focus();

    api('/api/admin/users/' + encodeURIComponent(u.discordId)).then(function (d) {
      var blockBtn = h('button', { type: 'button', class: 'btn' + (d.user.isBlocked ? '' : ' danger'), text: d.user.isBlocked ? 'Unblock' : 'Block' });
      blockBtn.addEventListener('click', function () {
        toggleBlock(u, function () { d.user.isBlocked = u.isBlocked; dismiss(); render(); });
      });
      actions.replaceChildren(blockBtn, close);
      var google = String(d.user.discordId).indexOf('g:') === 0;
      // Older Discord accounts have no stored email until they log in again: show the last order's.
      var email = d.user.email || (d.orders[0] && d.orders[0].customer.email) || '-';
      var facts = [['Login with', google ? 'Google' : 'Discord'], ['Email', email], ['Name', d.user.globalName || d.user.username || '-'], [google ? 'Google ID' : 'Discord ID', google ? d.user.discordId.slice(2) : d.user.discordId], ['Username', d.user.username || '-'], ['Last login', d.user.lastLogin ? new Date(d.user.lastLogin).toLocaleString() : '-']];
      var kpis = [['Orders', String(d.orders.length)], ['Total spent', d.spent], ['Tickets', String(d.tickets.length)], ['Reviews', String(d.reviews)]];
      var orderRows = d.orders.slice(0, 10).map(function (o) {
        return h('tr', {}, [h('td', {}, [h('strong', { text: o.orderId }), h('div', { class: 'muted', text: new Date(o.date).toLocaleDateString() })]), h('td', { class: 'nowrap', text: o.total }), h('td', {}, [statusBadge(o.status)])]);
      });
      var ticketRows = d.tickets.slice(0, 10).map(function (t) {
        return h('tr', {}, [h('td', {}, [h('strong', { text: t.ticketId })]), h('td', { text: t.subject }), h('td', {}, [statusBadge(t.status)])]);
      });
      body.replaceChildren(
        h('div', { class: 'facts' }, facts.map(function (f) { return h('div', {}, [h('span', { class: 'muted', text: f[0] }), h('strong', { text: f[1] })]); }).concat([h('div', {}, [h('span', { class: 'muted', text: 'Status' }), h('span', { class: 'badge ' + (d.user.isBlocked ? 'bad' : 'ok'), text: d.user.isBlocked ? 'Blocked' : 'Active' })])])),
        h('div', { class: 'kpis' }, kpis.map(function (k) { return h('div', { class: 'kpi' }, [h('div', { class: 'k', text: k[0] }), h('div', { class: 'v', text: k[1] })]); })),
        h('h3', { text: 'Recent orders' }), table(['Order', 'Total', 'Status'], orderRows),
        h('h3', { text: 'Support tickets' }), table(['Ticket', 'Subject', 'Status'], ticketRows)
      );
    }).catch(function (err) {
      body.replaceChildren(h('p', { class: 'empty', text: 'Could not load this user.' }));
      fail(err);
    });
  }

  views.activity = function () { return renderActivity(); };
  var ACTION_LABELS = {
    login: ['Admin login', 'ok'], login_failed: ['Failed login', 'bad'], export: ['Backup exported', 'neutral'],
    product_create: ['Product created', 'ok'], product_update: ['Product updated', 'neutral'], product_edit: ['Product edited', 'neutral'], product_delete: ['Product deleted', 'bad'],
    hot_offers_update: ['Hot offers updated', 'neutral'], order_status: ['Order status changed', 'warn'], order_resend: ['Order notification resent', 'neutral'],
    review_approved: ['Review approved', 'ok'], review_hidden: ['Review hidden', 'warn'], review_pending: ['Review set to pending', 'warn'], review_delete: ['Review deleted', 'bad'],
    ticket_status: ['Ticket status changed', 'neutral'], ticket_reply: ['Ticket reply sent', 'ok'], forfaits_update: ['Forfaits updated', 'neutral'], data_reset: ['Data reset', 'bad'], data_reset_denied: ['Wrong reset code', 'bad'], user_block: ['User blocked', 'bad'], user_unblock: ['User unblocked', 'ok']
  };

  function renderActivity() {
    var rows = state.data.activity.filter(function (a) { return matches([a.action, (ACTION_LABELS[a.action] || [''])[0], a.target || '', a.detail || '', a.ip || '']); }).map(function (a) {
      var label = ACTION_LABELS[a.action] || [a.action, 'neutral'];
      return h('tr', {}, [
        h('td', { class: 'nowrap', text: new Date(a.date).toLocaleString() }),
        h('td', {}, [h('span', { class: 'badge ' + label[1], text: label[0] })]),
        h('td', { text: a.target || '-' }), h('td', { class: 'wrap', text: a.detail || '-' }), h('td', { class: 'nowrap', text: a.ip || '-' })
      ]);
    });
    return h('div', {}, [toolbar('Last ' + plural(rows.length, 'action'), []), table(['Time', 'Action', 'Target', 'Detail', 'IP'], rows)]);
  }

  var pendingAction = null;

  function navigate(tab, action) {
    pendingAction = action || null;
    if (location.hash === '#' + tab) go(tab); else location.hash = '#' + tab;
  }

  window.ForestAdmin = {
    h: h, icon: icon, api: api, toast: toast, fail: fail, state: state, views: views,
    table: table, matches: matches, statusBadge: statusBadge, navigate: navigate, confirm: confirmDialog,
    refresh: render, repaint: paintCounts,
    takeAction: function () { var a = pendingAction; pendingAction = null; return a; }
  };

  if (token()) {
    api('/api/admin/verify').then(showApp).catch(function () {});
  }
})();
