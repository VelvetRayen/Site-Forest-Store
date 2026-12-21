const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..') + '/';

function parseSelector(part) {
  const m = part.trim().match(/^([a-z0-9]+)?((?:\.[\w-]+)*)(?:\[([\w-]+)(?:="([^"]*)")?\])?$/i);
  return m ? { tag: m[1] || null, classes: m[2].split('.').filter(Boolean), attr: m[3] || null, attrValue: m[4] } : null;
}

class El {
  constructor(tag, id) {
    this.tag = (tag || 'div').toLowerCase(); this.id = id || ''; this.attrs = {}; this.cls = new Set(); this.children = [];
    this.handlers = {}; this._text = ''; this.hidden = false; this.value = ''; this.checked = false; this.disabled = false;
    this.title = ''; this.style = {}; this.parent = null; this.placeholder = '';
    const self = this;
    this.classList = {
      add: c => self.cls.add(c), remove: c => self.cls.delete(c), contains: c => self.cls.has(c),
      toggle: (c, force) => { const on = force === undefined ? !self.cls.has(c) : force; if (on) self.cls.add(c); else self.cls.delete(c); return on; }
    };
  }
  get parentNode() { return this.parent; }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this.cls].join(' '); }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map(c => (typeof c === 'string' ? c : c.textContent)).join(''); }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'class') this.className = v;
    if (k === 'hidden') this.hidden = true;
    if (k === 'value') this.value = String(v);
    if (k === 'id') this.id = String(v);
  }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; if (k === 'hidden') this.hidden = false; }
  appendChild(c) { if (typeof c !== 'string') { if (c.parent) c.remove(); c.parent = this; } this.children.push(c); return c; }
  replaceChildren(...c) { this.children.forEach(x => { if (typeof x !== 'string') x.parent = null; }); this.children = []; this._text = ''; c.forEach(x => x && this.appendChild(x)); }
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter(x => x !== this); this.parent = null; } }
  addEventListener(t, f) { (this.handlers[t] = this.handlers[t] || []).push(f); }
  fire(t, extra) { (this.handlers[t] || []).slice().forEach(f => f(Object.assign({ target: this, key: undefined, shiftKey: false, preventDefault() {} }, extra))); }
  click() { if (!this.disabled) this.fire('click'); }
  focus() { El.active = this; }
  matches(sel) {
    return sel.split(',').some(part => {
      const s = parseSelector(part); if (!s) return false;
      if (s.tag && s.tag !== this.tag) return false;
      if (!s.classes.every(c => this.cls.has(c))) return false;
      if (s.attr) {
        if (s.attr === 'hidden') { if (!this.hidden) return false; }
        else if (!(s.attr in this.attrs)) return false;
        else if (s.attrValue !== undefined && this.attrs[s.attr] !== s.attrValue) return false;
      }
      return true;
    });
  }
  closest(sel) { let n = this; while (n) { if (n.matches(sel)) return n; n = n.parent; } return null; }
  all(pred, out = []) { this.children.forEach(c => { if (typeof c !== 'string') { if (pred(c)) out.push(c); c.all(pred, out); } }); return out; }
  querySelectorAll(sel) { return this.all(n => n.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  byId(id) { return this.all(n => n.id === id)[0] || null; }
}

// Loads the real admin.html ids + admin.js (+ admin-products.js) into a sandbox with a stubbed API.
function loadAdmin(options = {}) {
  const html = fs.readFileSync(ROOT + 'admin.html', 'utf8');
  const ids = {}; const items = [];
  for (const m of html.matchAll(/id="([^"]+)"/g)) ids[m[1]] = new El('div', m[1]);
  const tagFor = { search: 'input', refresh: 'button', logout: 'button', 'menu-toggle': 'button' };
  Object.keys(tagFor).forEach(k => { ids[k].tag = tagFor[k]; });
  const searchWrap = new El('label'); searchWrap.appendChild(ids.search);
  for (const m of html.matchAll(/<a href="#(\w+)" data-tab="(\w+)" class="item">/g)) { const a = new El('a'); a.cls.add('item'); a.attrs['data-tab'] = m[2]; a.attrs.href = '#' + m[1]; items.push(a); }
  ids.menu.querySelectorAll = sel => (sel === 'a.item' ? items : []);
  ids.sidebar.querySelector = sel => (sel === '.item' ? items[0] : null);
  ids['app-view'].hidden = true; ids.scrim.hidden = true; ids['admin-avatar'].hidden = true;

  const data = Object.assign({
    '/api/admin/verify': { ok: true },
    '/api/admin/orders': [], '/api/admin/tickets': [], '/api/admin/users': [], '/api/admin/reviews': [],
    '/api/health': { ok: true, db: 'connected' },
    '/api/admin/products': [
      { id: 'netflix', title: 'Netflix', category: 'subs', subCategory: '', badge: 'HOT', desc: 'Streaming', icon: 'tv', image: 'https://img.test/n.png', features: ['4K'], price: 'From 16 TND', inStock: true, visible: true, variants: [{ title: '1 month', price: '16 TND' }, { title: '3 months', price: '40 TND' }] },
      { id: 'pubg', title: 'PUBG UC', category: 'gaming', subCategory: '', badge: '', desc: 'Top up', icon: 'gamepad-2', image: '', features: [], price: '$5.00', inStock: false, visible: true, variants: [] },
      { id: 'secret', title: 'Secret Bot', category: 'discord', subCategory: 'server', badge: '', desc: '', icon: 'bot', image: '', features: [], price: '$9.00', inStock: true, visible: false, variants: [] }
    ]
  }, options.data || {});
  const calls = [];
  const store = new Map([['forest_admin_token', 'x.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64') + '.y']]);
  const docHandlers = {};
  const doc = {
    body: new El('body'), title: '',
    getElementById: i => ids[i] || (ids['app-view'].byId(i)) || null,
    createElement: t => new El(t), createElementNS: (ns, t) => new El(t), createTextNode: t => String(t),
    addEventListener(t, f) { (docHandlers[t] = docHandlers[t] || []).push(f); },
    removeEventListener(t, f) { docHandlers[t] = (docHandlers[t] || []).filter(x => x !== f); },
    fire(t, e) { (docHandlers[t] || []).slice().forEach(f => f(Object.assign({ preventDefault() {}, shiftKey: false }, e))); },
    get activeElement() { return El.active || null; }
  };
  const winHandlers = {};
  const win = {
    FOREST_CONFIG: { apiBaseUrl: 'https://api.test' },
    addEventListener(t, f) { winHandlers[t] = f; },
    matchMedia: () => ({ matches: false, addEventListener() {} })
  };
  const loc = {
    _hash: '',
    get hash() { return this._hash; },
    set hash(v) { this._hash = v; setTimeout(() => winHandlers.hashchange && winHandlers.hashchange(), 0); }
  };
  const handler = options.handler || (() => null);
  const ctx = {
    window: win, document: doc, location: loc,
    sessionStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    fetch: (url, opt) => {
      const p = url.replace('https://api.test', ''); const method = (opt && opt.method) || 'GET';
      const body = opt && opt.body ? JSON.parse(opt.body) : undefined;
      calls.push({ path: p, method, body });
      const custom = handler(p, method, body);
      const out = custom || { status: 200, body: data[p] !== undefined ? data[p] : {} };
      return Promise.resolve({ status: out.status, ok: out.status >= 200 && out.status < 300, json: () => Promise.resolve(out.body) });
    },
    setTimeout, clearTimeout, clearInterval, setInterval: (f, ms) => { const timer = setInterval(f, ms); timer.unref(); return timer; }, requestAnimationFrame: f => f(), performance, atob: s => Buffer.from(s, 'base64').toString(),
    console, Date, JSON, Math, Promise, Object, Array, String, encodeURIComponent, URLSearchParams
  };
  vm.createContext(ctx);
  El.active = null;
  vm.runInContext(fs.readFileSync(ROOT + 'js/admin.js', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(ROOT + 'js/admin-products.js', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(ROOT + 'js/admin-hot-offers.js', 'utf8'), ctx);
  const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
  return {
    ids, items, doc, win, loc, calls, data, store, ctx, tick,
    text: () => ids.content.textContent,
    go: async hash => { loc._hash = hash; winHandlers.hashchange(); await tick(); },
    current: () => items.filter(i => i.attrs['aria-current'] === 'page').map(i => i.attrs['data-tab']),
    dialog: () => doc.body.all(n => n.cls.has('dlg'))[0] || null,
    answer: async label => { const d = doc.body.all(n => n.cls.has('dlg'))[0]; d.all(n => n.tag === 'button' && n.textContent === label)[0].click(); await tick(); },
    drawer: () => ids['app-view'].all(n => n.cls.has('pm-drawer'))[0] || null,
    winHandlers
  };
}

module.exports = { El, loadAdmin, ROOT };
