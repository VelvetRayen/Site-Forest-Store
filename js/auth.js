(function () {
  'use strict';

  /* ============================================================
     Forest Store auth: session, routes, Discord OAuth, header UI.
     Loaded on every page (before page scripts).
     ============================================================ */

  /* ---------- constants ---------- */
  var KEY = 'forest_user';
  var TOKEN_KEY = 'forest_token';
  var OAUTH_KEY = 'forest_oauth';              // { state, next, ts } while a Discord login is in flight
  var OAUTH_TTL_MS = 10 * 60 * 1000;
  var DEFAULT_AVATAR = 'assets/img/logo.png';
  var IS_LOGIN_PAGE = document.documentElement.getAttribute('data-page') === 'login' ||
                      /(^|\/)login(\.html)?\/?$/i.test(location.pathname);
  var USER_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';

  /* ---------- session ---------- */
  function normalize(u) {
    if (!u || typeof u !== 'object') return null;
    var id = u.discordId || u.id || '';
    var avatar = u.avatar || u.avatarUrl || u.profilePic || null;
    if (avatar && !/^https?:\/\//i.test(avatar) && id) {
      avatar = 'https://cdn.discordapp.com/avatars/' + id + '/' + avatar + '.png';
    }
    var name = u.name || u.global_name || u.globalName || u.username;
    if (!name) return null;
    return { name: String(name), username: u.username ? String(u.username) : String(name),
             email: u.email || '', discordId: id, avatar: avatar };
  }

  function getToken() {
    try {
      var token = localStorage.getItem(TOKEN_KEY);
      if (!token) return null;
      var payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.exp && payload.exp * 1000 < Date.now()) { clearSession(); return null; }
      return token;
    } catch (e) { return null; }
  }

  function clearSession() {
    localStorage.removeItem(KEY);
    localStorage.removeItem(TOKEN_KEY);
  }

  function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(KEY, JSON.stringify(normalize(user)));
  }

  function apiBase() {
    return ((window.FOREST_CONFIG && window.FOREST_CONFIG.apiBaseUrl) || '').replace(/\/+$/, '');
  }

  // Authenticated API call. Resolves { ok, status, data }; rejects on network failure or timeout.
  // options: { method, body, timeoutMs } (default timeout 30s; Render cold starts can be slow).
  function request(path, options) {
    options = options || {};
    var headers = {};
    if (options.body) headers['Content-Type'] = 'application/json';
    var token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, options.timeoutMs || 30000) : null;
    return fetch(apiBase() + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401 && token) { clearSession(); }
        return { ok: res.ok, status: res.status, data: data };
      });
    }).finally(function () { if (timer) clearTimeout(timer); });
  }

  function getUser() {
    if (!getToken()) return null;
    try {
      var raw = localStorage.getItem(KEY);
      return raw ? normalize(JSON.parse(raw)) : null;
    } catch (e) { return null; }
  }

  function logout() {
    clearSession();
    location.reload();
  }

  /* ---------- routes ---------- */
  // Public pages and their clean (extensionless) URLs. Only these can be a post-login target.
  var PAGES = { index: '/', store: '/store', review: '/review', faq: '/faq', terms: '/terms',
                tax: '/tax', internet: '/internet', profile: '/profile', login: '/login' };

  // '/store', '/store.html', 'store' and '/' all resolve to a page key ('store' / 'index').
  function pageKey(pathname) {
    var seg = (pathname || '').split('/').filter(Boolean).pop() || 'index';
    seg = seg.replace(/\.html$/i, '').toLowerCase();
    return Object.prototype.hasOwnProperty.call(PAGES, seg) ? seg : null;
  }

  function routeOf(href) {
    try {
      var u = new URL(href, location.origin);
      return u.origin === location.origin ? pageKey(u.pathname) : null;
    } catch (e) { return null; }
  }

  // Returns a clean same-site route ('/store?x=1') or null. Rejects external, protocol-relative and unknown targets.
  function safeNext(value) {
    if (typeof value !== 'string') return null;
    var m = value.match(/^\/?([A-Za-z0-9_-]*)(?:\.html)?(\?[^#\s]*)?(#[^\s]*)?$/);
    if (!m) return null;
    var key = (m[1] || 'index').toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(PAGES, key) || key === 'login') return null;
    return PAGES[key] + (m[2] || '') + (m[3] || '');
  }

  function currentRoute() { return (PAGES[pageKey(location.pathname)] || '/') + location.search; }
  function loginUrl() { return '/login?next=' + encodeURIComponent(currentRoute()); }

  // Where to go after login: ?next= wins, then the same-site page the visitor came from, then home.
  function nextFromContext() {
    var target = safeNext(new URLSearchParams(location.search).get('next'));
    if (!target) {
      try {
        var ref = new URL(document.referrer);
        if (ref.origin === location.origin) target = safeNext(ref.pathname + ref.search);
      } catch (e) { /* no referrer */ }
    }
    return target || '/';
  }

  /* ---------- Discord OAuth (implicit grant) ---------- */
  // The in-flight record lives in localStorage (not sessionStorage) so a callback that opens in a
  // new tab or in the in-app browser (common on mobile) can still be verified.
  function saveOAuth(record) {
    var raw = JSON.stringify(record);
    try { localStorage.setItem(OAUTH_KEY, raw); } catch (e) { try { sessionStorage.setItem(OAUTH_KEY, raw); } catch (e2) { /* storage blocked */ } }
  }
  function readOAuth() {
    var raw = null;
    try { raw = localStorage.getItem(OAUTH_KEY) || sessionStorage.getItem(OAUTH_KEY); } catch (e) { /* storage blocked */ }
    try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function clearOAuth() {
    try { localStorage.removeItem(OAUTH_KEY); } catch (e) { /* storage blocked */ }
    try { sessionStorage.removeItem(OAUTH_KEY); } catch (e) { /* storage blocked */ }
  }

  function randomHex(bytes) {
    var arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.prototype.map.call(arr, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  // One redirect URI for every page, so the Discord portal needs a single entry (plus '/login.html' as a fallback).
  // Override with FOREST_CONFIG.oauthRedirectUri. Local dev servers often lack clean URLs, so they use the current path.
  function oauthRedirectUri() {
    var cfg = window.FOREST_CONFIG || {};
    if (cfg.oauthRedirectUri) return cfg.oauthRedirectUri;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return location.origin + location.pathname.replace(/\/+$/, '');
    return location.origin + '/login';
  }

  function startDiscordLogin(next) {
    var cfg = window.FOREST_CONFIG || {};
    var state = randomHex(16);
    saveOAuth({ state: state, next: safeNext(next) || nextFromContext(), ts: Date.now() });
    var params = new URLSearchParams({
      client_id: cfg.discordClientId,
      response_type: 'token',
      redirect_uri: oauthRedirectUri(),
      scope: 'identify email',
      state: state
    });
    location.href = 'https://discord.com/oauth2/authorize?' + params.toString();
  }

  // Reads a Discord callback from the URL: a token (success) or an error, always with our state.
  function parseCallback() {
    var hash = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    var query = new URLSearchParams(location.search);
    var state = hash.get('state') || query.get('state');
    if (hash.get('access_token')) return { token: hash.get('access_token'), state: state };
    var error = hash.get('error') || query.get('error');
    if (error && state) return { error: error, state: state };
    return null;
  }
  function hasOAuthCallback() { return !!parseCallback(); }

  // Finishes a login started by startDiscordLogin. ui = { info, error, success } (message callbacks).
  // Resolves null (nothing to do) or { ok, next }.
  function completeDiscordLogin(ui) {
    var cb = parseCallback();
    if (!cb) return Promise.resolve(null);
    var saved = readOAuth();
    clearOAuth();
    history.replaceState(null, '', location.pathname); // never leave the token in the address bar

    if (cb.error) {
      ui.error(cb.error === 'access_denied' ? 'Login was cancelled.' : 'Discord login failed. Please try again.');
      return Promise.resolve({ ok: false });
    }
    var verified = saved && saved.state && cb.state === saved.state && Date.now() - saved.ts < OAUTH_TTL_MS;
    if (!verified) {
      ui.error('Login could not be verified. Please try again.');
      return Promise.resolve({ ok: false });
    }

    ui.info('Connecting with Discord...');
    return request('/api/auth/discord', { method: 'POST', body: { accessToken: cb.token }, timeoutMs: 60000 })
      .then(function (res) {
        if (!res.ok || !res.data.token) {
          ui.error(res.data.error || 'Discord connection failed.');
          return { ok: false };
        }
        setSession(res.data.token, res.data.user);
        ui.success('Welcome back, ' + res.data.user.name + '!');
        return { ok: true, next: safeNext(saved.next) || '/' };
      })
      .catch(function () {
        ui.error('Server unreachable. It may be waking up, try again in a moment.');
        return { ok: false };
      });
  }

  // Minimal toast for pages without their own (a callback can land on any page).
  function miniToast(message, type) {
    var el = document.getElementById('forest-auth-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'forest-auth-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;' +
        'max-width:min(420px,calc(100vw - 32px));padding:12px 18px;border-radius:12px;background:#0d120d;color:#fff;' +
        'font:600 14px/1.4 Cairo,system-ui,sans-serif;border:1px solid;text-align:center';
      document.body.appendChild(el);
    }
    el.style.borderColor = type === 'error' ? '#ef4444' : type === 'info' ? '#3b82f6' : '#00ff52';
    el.textContent = message;
  }

  /* ---------- header UI ---------- */
  var current = getUser();
  document.documentElement.classList.add(current ? 'auth-in' : 'auth-out');

  var style = document.createElement('style');
  style.id = 'forest-auth-style';
  style.textContent =
    'html.auth-out a[href="/profile"]{display:none!important}' +
    'html.auth-in #auth-container>a,html.auth-in #auth-container-mobile>a,' +
    'html.auth-in #discord-auth-container>a,html.auth-in #discord-auth-container-mobile>a{display:none!important}' +
    '.user-profile-container{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.05);border:1px solid rgba(0,255,82,.3);padding:4px 12px 4px 6px;border-radius:12px;box-shadow:0 0 15px rgba(0,255,82,.15)}' +
    '.user-avatar{width:32px;height:32px;border-radius:50%;border:2px solid var(--green-a,#00ff52);object-fit:cover}' +
    '.user-name{font-size:14px;font-weight:700;color:#fff;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.btn-logout{background:rgba(255,59,48,.2);border:1px solid rgba(255,59,48,.4);color:#ff453a;padding:4px 8px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:700;transition:all .2s ease}' +
    '.btn-logout:hover{background:rgba(255,59,48,.4);color:#fff}';
  document.head.appendChild(style);

  function isClosed(el) {
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.nextElementSibling) return true;
      el = el.parentElement;
    }
    return false;
  }

  function hasRoute(box, key) {
    var links = box.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) if (routeOf(links[i].getAttribute('href')) === key) return true;
    return false;
  }

  function addProfileLink(box, itemSel, build, final) {
    if (!box || hasRoute(box, 'profile') || !(final || isClosed(box))) return;
    var items = box.querySelectorAll(itemSel), last = items[items.length - 1];
    if (!last) return;
    last.parentNode.insertBefore(build(last), last.nextSibling);
  }

  // The Profile link exists only here (never hard-coded in the pages), so a menu can't end up with two.
  function injectProfileLinks(final) {
    var active = pageKey(location.pathname) === 'profile';
    function navLink(model) {
      var a = model.cloneNode(false);
      ['id', 'data-i18n', 'data-key', 'data-en', 'data-ar'].forEach(function (n) { a.removeAttribute(n); });
      a.classList.remove('active');
      if (active) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); }
      a.setAttribute('href', '/profile');
      a.setAttribute('data-en', 'Profile'); a.setAttribute('data-ar', 'الملف الشخصي');
      a.textContent = 'Profile';
      return a;
    }
    addProfileLink(document.querySelector('nav.nav-links-wrapper'), 'a.nav-link', navLink, final);
    addProfileLink(document.getElementById('mobile-menu'), 'a.nav-link', navLink, final);
    addProfileLink(document.getElementById('quick-menu'), 'a.quick-access-item', function (model) {
      var a = model.cloneNode(false);
      a.setAttribute('href', '/profile');
      a.innerHTML = USER_ICON + ' <span>Profile</span>';
      return a;
    }, final);
  }

  // Safety net: drops any second link to the same page (and anchor) inside one menu.
  function dedupeMenuLinks() {
    [['nav.nav-links-wrapper', 'a.nav-link'], ['#mobile-menu', 'a.nav-link'], ['#quick-menu', 'a.quick-access-item']].forEach(function (pair) {
      var box = document.querySelector(pair[0]);
      if (!box) return;
      var seen = {};
      Array.prototype.forEach.call(box.querySelectorAll(pair[1]), function (a) {
        var key = routeOf(a.getAttribute('href'));
        if (!key) return;
        key += a.hash || '';
        if (seen[key]) a.remove(); else seen[key] = true;
      });
    });
  }

  function buildProfile(user) {
    var wrap = document.createElement('div'); wrap.className = 'user-profile-container';
    var img = document.createElement('img'); img.className = 'user-avatar'; img.alt = user.name;
    img.src = user.avatar || DEFAULT_AVATAR;
    img.onerror = function () { img.onerror = null; img.src = DEFAULT_AVATAR; };
    var span = document.createElement('span'); span.className = 'user-name'; span.textContent = user.name;
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn-logout';
    btn.textContent = 'Logout'; btn.addEventListener('click', logout);
    wrap.appendChild(img); wrap.appendChild(span); wrap.appendChild(btn);
    return wrap;
  }

  function buildLoginButton(kind) {
    var a = document.createElement('a'); a.href = loginUrl(); a.className = 'btn-primary';
    a.style.cssText = kind === 'mobile'
      ? 'width:100%;justify-content:center;height:46px;border-radius:12px;display:flex;align-items:center;gap:8px'
      : 'display:flex;align-items:center;gap:8px';
    a.innerHTML = '<span>Login</span><i data-lucide="log-in" style="width:16px;height:16px;"></i>';
    return a;
  }

  var SLOT_IDS = { desktop: ['discord-auth-container', 'auth-container'],
                   mobile:  ['discord-auth-container-mobile', 'auth-container-mobile'] };

  function renderSlots(user, final) {
    ['desktop', 'mobile'].forEach(function (kind) {
      var slot = document.getElementById(SLOT_IDS[kind][0]) || document.getElementById(SLOT_IDS[kind][1]);
      if (!slot) {
        var host = kind === 'mobile' ? document.getElementById('mobile-menu') : document.querySelector('header div.desktop-only');
        if (!host || !(final || isClosed(host))) return;
        slot = document.createElement('div'); slot.id = SLOT_IDS[kind][0]; slot.setAttribute('data-auth-slot', kind);
        if (kind === 'mobile') slot.style.marginTop = '16px';
        host.appendChild(slot);
        if (!user) slot.appendChild(buildLoginButton(kind));
      }
      if (user && (final || isClosed(slot)) && !slot.querySelector('.user-profile-container')) {
        slot.innerHTML = ''; slot.appendChild(buildProfile(user));
      }
    });
  }

  function apply(final) {
    if (IS_LOGIN_PAGE) return;
    if (current) injectProfileLinks(final);
    renderSlots(current, final);
    if (final) {
      dedupeMenuLinks();
      var links = document.querySelectorAll('a[href="/login"]');
      for (var i = 0; i < links.length; i++) links[i].setAttribute('href', loginUrl());
      if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
    }
  }

  var observer = null;
  if (!IS_LOGIN_PAGE) {
    observer = new MutationObserver(function () { apply(false); });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
  function ready() {
    if (observer) observer.disconnect();
    apply(true);
    if (IS_LOGIN_PAGE || !hasOAuthCallback()) return; // /login handles its own callback (login.js)
    completeDiscordLogin({
      info: function (m) { miniToast(m, 'info'); },
      error: function (m) { miniToast(m, 'error'); },
      success: function (m) { miniToast(m, 'success'); }
    }).then(function (r) { if (r && r.ok) setTimeout(function () { location.replace(r.next); }, 1200); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();

  window.Auth = {
    getUser: getUser, getToken: getToken, setSession: setSession, request: request,
    isLoggedIn: function () { return !!getUser(); },
    logout: logout, loginUrl: loginUrl, safeNext: safeNext, nextFromContext: nextFromContext,
    startDiscordLogin: startDiscordLogin, completeDiscordLogin: completeDiscordLogin,
    hasOAuthCallback: hasOAuthCallback, oauthRedirectUri: oauthRedirectUri,
    render: function () { apply(true); }
  };

  // Another tab logged in or out: reload so this one reflects it.
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === TOKEN_KEY) location.reload(); });
})();
