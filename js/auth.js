(function () {
  'use strict';

  var KEY = 'forest_user';
  var TOKEN_KEY = 'forest_token';
  var OAUTH_KEY = 'forest_oauth';
  var OAUTH_TTL_MS = 10 * 60 * 1000;
  var DEFAULT_AVATAR = 'assets/img/logo.png';
  var IS_LOGIN_PAGE = document.documentElement.getAttribute('data-page') === 'login' ||
                      /(^|\/)login(\.html)?\/?$/i.test(location.pathname);
  var USER_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';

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

  var PAGES = { index: '/', store: '/store', review: '/review', faq: '/faq', terms: '/terms',
                tax: '/tax', internet: '/internet', profile: '/profile', spin: '/spin', login: '/login' };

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

  function nextFromContext() {
    var target = safeNext(new URLSearchParams(location.search).get('next'));
    if (!target) {
      try {
        var ref = new URL(document.referrer);
        if (ref.origin === location.origin) target = safeNext(ref.pathname + ref.search);
      } catch (e) { }
    }
    return target || '/';
  }

  function saveOAuth(record) {
    var raw = JSON.stringify(record);
    try { localStorage.setItem(OAUTH_KEY, raw); } catch (e) { try { sessionStorage.setItem(OAUTH_KEY, raw); } catch (e2) { } }
  }
  function readOAuth() {
    var raw = null;
    try { raw = localStorage.getItem(OAUTH_KEY) || sessionStorage.getItem(OAUTH_KEY); } catch (e) { }
    try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function clearOAuth() {
    try { localStorage.removeItem(OAUTH_KEY); } catch (e) { }
    try { sessionStorage.removeItem(OAUTH_KEY); } catch (e) { }
  }

  function randomHex(bytes) {
    var arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.prototype.map.call(arr, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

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

  function startGoogleLogin(next) {
    var cfg = window.FOREST_CONFIG || {};
    if (!cfg.googleClientId) return false;
    var state = randomHex(16), nonce = randomHex(16);
    saveOAuth({ provider: 'google', state: state, nonce: nonce, next: safeNext(next) || nextFromContext(), ts: Date.now() });
    var params = new URLSearchParams({
      client_id: cfg.googleClientId,
      response_type: 'id_token',
      redirect_uri: oauthRedirectUri(),
      scope: 'openid email profile',
      prompt: 'select_account',
      state: state,
      nonce: nonce
    });
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString();
    return true;
  }

  function parseCallback() {
    var hash = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    var query = new URLSearchParams(location.search);
    var state = hash.get('state') || query.get('state');
    if (hash.get('access_token')) return { token: hash.get('access_token'), state: state };
    if (hash.get('id_token')) return { idToken: hash.get('id_token'), state: state };
    var error = hash.get('error') || query.get('error');
    if (error && state) return { error: error, state: state };
    return null;
  }
  function hasOAuthCallback() { return !!parseCallback(); }

  function completeDiscordLogin(ui) {
    var cb = parseCallback();
    if (!cb) return Promise.resolve(null);
    var saved = readOAuth();
    clearOAuth();
    history.replaceState(null, '', location.pathname);
    var google = !!(saved && saved.provider === 'google');
    var provider = google ? 'Google' : 'Discord';

    if (cb.error) {
      ui.error(cb.error === 'access_denied' ? 'Login was cancelled.' : provider + ' login failed. Please try again.');
      return Promise.resolve({ ok: false });
    }
    var verified = saved && saved.state && cb.state === saved.state && Date.now() - saved.ts < OAUTH_TTL_MS;
    if (!verified) {
      ui.error('Login could not be verified. Please try again.');
      return Promise.resolve({ ok: false });
    }

    ui.info('Connecting with ' + provider + '...');
    var body = google ? { idToken: cb.idToken, nonce: saved.nonce } : { accessToken: cb.token };
    return request('/api/auth/' + provider.toLowerCase(), { method: 'POST', body: body, timeoutMs: 60000 })
      .then(function (res) {
        if (!res.ok || !res.data.token) {
          ui.error(res.data.error || provider + ' connection failed.');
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

  var current = getUser();
  document.documentElement.classList.add(current ? 'auth-in' : 'auth-out');

  var style = document.createElement('style');
  style.id = 'forest-auth-style';
  style.textContent =
    'html.auth-in #auth-container>a,html.auth-in #auth-container-mobile>a,' +
    'html.auth-in #discord-auth-container>a,html.auth-in #discord-auth-container-mobile>a{display:none!important}' +
    'html.auth-in .quick-access-wrapper{display:none!important}' +
    'details.user-profile-container{display:block;position:relative;padding:0;background:none;border:0;box-shadow:none}' +
    '.user-trigger{display:flex;align-items:center;gap:10px;list-style:none;cursor:pointer;background:rgba(255,255,255,.05);border:1px solid rgba(0,255,82,.3);padding:4px 12px 4px 6px;border-radius:12px;box-shadow:0 0 15px rgba(0,255,82,.15)}' +
    '.user-trigger::-webkit-details-marker{display:none}' +
    '.user-trigger::after{content:"";width:6px;height:6px;border:solid #00ff52;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg);transition:transform .2s}' +
    '[open]>.user-trigger::after{transform:translateY(2px) rotate(225deg)}' +
    '.user-avatar{width:32px;height:32px;border-radius:50%;border:2px solid var(--green-a,#00ff52);object-fit:cover}' +
    '.user-name{font-size:14px;font-weight:700;color:#fff;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.user-menu{position:absolute;top:calc(100% + 10px);inset-inline-end:0;z-index:1001;min-width:200px;display:flex;flex-direction:column;gap:4px;padding:8px;background:#0a0d0a;border:1px solid rgba(0,255,82,.3);border-radius:14px;box-shadow:0 10px 25px rgba(0,0,0,.8)}' +
    '.user-menu-item{display:flex;align-items:center;gap:10px;padding:9px 12px;border:0;border-radius:8px;background:none;color:#fff;font:700 13px Cairo,system-ui,sans-serif;text-decoration:none;cursor:pointer}' +
    '.user-menu-item:hover,.user-menu-item[aria-current]{background:rgba(0,255,82,.15);color:#00ff52}' +
    '.user-menu-item:first-child{margin-bottom:4px;border-bottom:1px solid rgba(255,255,255,.1);border-radius:8px 8px 0 0}' +
    '.user-menu-item.logout{margin-top:4px;border-top:1px solid rgba(255,255,255,.1);border-radius:0 0 8px 8px;color:#ff453a}' +
    '.user-menu-item.logout:hover{background:rgba(255,59,48,.2);color:#ff453a}' +
    '#auth-container-mobile .user-menu,#discord-auth-container-mobile .user-menu{position:static;margin-top:8px}';
  style.textContent +=
    '.user-trigger{transition:border-color .25s,box-shadow .25s,transform .25s}' +
    '.user-trigger:hover,[open]>.user-trigger{border-color:#00ff52;box-shadow:0 0 22px rgba(0,255,82,.35)}' +
    '.user-trigger:hover{transform:translateY(-1px)}' +
    '.user-menu{transform-origin:top right;background:linear-gradient(160deg,#102016,#0a0d0a 55%);animation:menu-in .28s cubic-bezier(.2,.9,.3,1.25)}' +
    '.user-menu-item{transition:background .2s,color .2s,padding .2s;animation:item-in .3s ease backwards}' +
    '.user-menu-item:hover{padding-inline:18px 6px}' +
    '.user-menu-item svg{transition:transform .25s}' +
    '.user-menu-item:hover svg{transform:scale(1.2) rotate(-8deg)}' +
    [2,3,4,5,6,7].map(function (n) { return '.user-menu-item:nth-child(' + n + '){animation-delay:' + (n - 1) * 35 + 'ms}'; }).join('') +
    '@keyframes menu-in{from{opacity:0;transform:translateY(-8px) scale(.94)}}' +
    '@keyframes item-in{from{opacity:0;transform:translateX(10px)}}' +
    '@media (prefers-reduced-motion:reduce){.user-trigger,.user-menu,.user-menu-item,.user-menu-item svg{animation:none;transition:none}}';
  document.head.appendChild(style);

  function isClosed(el) {
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.nextElementSibling) return true;
      el = el.parentElement;
    }
    return false;
  }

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

  var MENU = [
    ['profile', 'Profile', 'الملف الشخصي', '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>'],
    ['store', 'Store', 'المتجر', '<path d="M5 8h14l1 13H4zM9 8a3 3 0 0 1 6 0"/>', 'qaStore'],
    ['internet', 'ForFaits', 'العروض', '<path d="M7 4v16m-3-3 3 3 3-3M17 20V4m-3 3 3-3 3 3"/>', 'qaForfaits'],
    ['tax', 'Tax', 'الضرائب', '<path d="M5 3h14v18H5zM8 7h8M8 12h1m6 0h1m-8 4h1m6 0h1"/>', 'qaTax'],
    ['spin', 'Spin', 'العجلة', '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/>']
  ];

  function menuItem(el, en, ar, path, key) {
    el.className = 'user-menu-item';
    el.innerHTML = USER_ICON.replace(/>.*<\/svg>/, '>' + path + '</svg>') + '<span></span>';
    var span = el.lastChild;
    span.textContent = document.documentElement.lang === 'ar' ? ar : en;
    span.setAttribute('data-en', en); span.setAttribute('data-ar', ar);
    if (key) span.setAttribute('data-i18n', key);
    return el;
  }

  function buildProfile(user) {
    var wrap = document.createElement('details'); wrap.className = 'user-profile-container';
    var trigger = document.createElement('summary'); trigger.className = 'user-trigger';
    var img = document.createElement('img'); img.className = 'user-avatar'; img.alt = '';
    img.src = user.avatar || DEFAULT_AVATAR;
    img.onerror = function () { img.onerror = null; img.src = DEFAULT_AVATAR; };
    var span = document.createElement('span'); span.className = 'user-name'; span.textContent = user.name;
    var menu = document.createElement('div'); menu.className = 'user-menu';
    MENU.forEach(function (m) {
      var a = menuItem(document.createElement('a'), m[1], m[2], m[3], m[4]);
      a.href = PAGES[m[0]];
      if (pageKey(location.pathname) === m[0]) a.setAttribute('aria-current', 'page');
      menu.appendChild(a);
    });
    var btn = menuItem(document.createElement('button'), 'Logout', 'تسجيل الخروج', '<path d="M9 21H4V3h5m7 14 5-5-5-5m5 5H9"/>');
    btn.type = 'button'; btn.className += ' logout'; btn.addEventListener('click', logout);
    menu.appendChild(btn);
    trigger.appendChild(img); trigger.appendChild(span);
    wrap.appendChild(trigger); wrap.appendChild(menu);
    return wrap;
  }

  function closeMenus(e) {
    document.querySelectorAll('.user-profile-container[open]').forEach(function (d) {
      if (e.key === 'Escape' || (e.type === 'click' && !d.contains(e.target))) d.open = false;
    });
  }
  document.addEventListener('click', closeMenus);
  document.addEventListener('keydown', closeMenus);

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
    if (IS_LOGIN_PAGE || !hasOAuthCallback()) return;
    completeDiscordLogin({
      info: function (m) { miniToast(m, 'info'); },
      error: function (m) { miniToast(m, 'error'); },
      success: function (m) { miniToast(m, 'success'); }
    }).then(function (r) { if (r && r.ok) setTimeout(function () { location.replace(r.next); }, 400); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();

  window.Auth = {
    getUser: getUser, getToken: getToken, setSession: setSession, request: request,
    isLoggedIn: function () { return !!getUser(); },
    logout: logout, loginUrl: loginUrl, safeNext: safeNext, nextFromContext: nextFromContext,
    startDiscordLogin: startDiscordLogin, startGoogleLogin: startGoogleLogin, completeDiscordLogin: completeDiscordLogin,
    hasOAuthCallback: hasOAuthCallback, oauthRedirectUri: oauthRedirectUri,
    render: function () { apply(true); }
  };

  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === TOKEN_KEY) location.reload(); });
})();
