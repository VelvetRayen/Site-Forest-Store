(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var strip = $('.strip'), go = $('#go'), msg = $('#msg'), prizes = [], items = [], ac;
  var field = $('.field'), loaded = false, busy = false, verified = false, timer;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function say(text, bad) { msg.textContent = text; msg.className = bad ? 'err' : ''; }
  function x(i) { return 'translateX(' + -(i * 162 + 75) + 'px)'; }
  function card(p) {
    var c = el('div', 'card');
    c.style.setProperty('--c', p.color);
    if (p.image) { var img = el('img'); img.src = p.image; img.alt = ''; c.appendChild(img); } else c.appendChild(el('b', '', p.top || '★'));
    c.appendChild(el('span', '', p.label));
    return c;
  }
  function filler() { return Array.from({ length: 56 }, function () { return prizes[Math.random() * prizes.length | 0]; }); }
  function draw() { strip.replaceChildren.apply(strip, items.map(card)); strip.style.transform = x(4); }
  function tone(f, d, delay, type) {
    if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + (delay || 0);
    o.type = type || 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d);
  }
  function party(color) {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { tone(f, 0.3, i * 0.1, 'triangle'); });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (var i = 0; i < 90; i++) {
      var e = el('div', 'confetti'); e.style.background = [color, '#fff', '#00ff52', '#facc15'][i % 4]; document.body.appendChild(e);
      e.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + (Math.random() - 0.5) * innerWidth + 'px,' + (Math.random() * 600 - 250) + 'px) rotate(720deg)', opacity: 0 }], { duration: 1600 + Math.random() * 900, easing: 'ease-out', fill: 'forwards' }).onfinish = function () { this.effect.target.remove(); };
    }
  }
  function update() { go.disabled = !loaded || busy || !verified; }
  // Visual 4s check once a full key is typed; the server still validates the key on spin.
  function check() {
    clearTimeout(timer); verified = false; field.className = 'field'; say(''); update();
    if (!/^FS-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test($('#key').value.trim().toUpperCase())) return;
    void field.offsetWidth; // restart the CSS animation
    field.className = 'field checking'; say('Checking your code…');
    timer = setTimeout(function () { verified = true; field.className = 'field ready'; say('Ready! Press SPIN NOW.'); update(); }, 4000);
  }
  function load() {
    return Auth.request('/api/spin').then(function (r) {
      if (!r.ok) throw new Error(r.data.error || 'Could not load the spin');
      prizes = r.data.prizes;
      // Winnable rewards only (no "try again"), never the odds.
      $('#prizes').replaceChildren.apply($('#prizes'), prizes.filter(function (p) { return p.kind !== 'none'; }).map(function (p) {
        var chip = el('span', '', p.kind === 'spin' ? 'Extra spin' : p.label === 'OFF' && p.top ? p.top + ' OFF' : p.label);
        chip.style.setProperty('--c', p.color);
        return chip;
      }));
      var wins = r.data.wins.map(function (w) { return el('span', '', w.coupon ? w.prize + ' · ' + w.coupon : w.prize); });
      $('#wins').replaceChildren.apply($('#wins'), wins.length ? wins : [el('p', 'muted', 'No rewards yet. Your wins will appear here.')]);
    });
  }
  function spin() {
    var code = $('#key').value.trim().toUpperCase();
    if (!code) return say('Enter your spin key first.', true);
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) { ac = ac || new Ctx(); ac.resume(); }
    busy = true; update(); say('');
    Auth.request('/api/spin', { method: 'POST', body: { code: code } }).then(function (r) {
      if (!r.ok) throw new Error(r.data.error || 'Spin failed');
      var d = r.data;
      items = filler(); items[50] = d.prize; draw();
      var an = strip.animate([{ transform: x(4) }, { transform: x(50) }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 5500, easing: 'cubic-bezier(.1,.75,.1,1)', fill: 'forwards' });
      var last = 4;
      (function tick() {
        var i = Math.round((-new DOMMatrix(getComputedStyle(strip).transform).m41 - 75) / 162);
        if (i !== last) { last = i; tone(900, 0.04); }
        if (an.playState === 'running') requestAnimationFrame(tick);
      })();
      return an.finished.then(function () {
        strip.style.transform = x(50); an.cancel(); strip.children[50].classList.add('win');
        if (d.prize.kind === 'none') tone(180, 0.5, 0, 'sawtooth'); else party(d.prize.color);
        say((d.prize.kind === 'none' ? 'No luck this time.' : d.prize.kind === 'spin' ? 'You won one more spin!' : 'You won ' + d.name + '!') + ' Spins left: ' + d.left + (d.coupon ? ' · Your coupon: ' + d.coupon : ''));
        return load().catch(function () {}); // the result stays on screen
      });
    }).catch(function (e) { say(e.message || 'Network error', true); }).then(function () { busy = false; update(); });
  }
  go.addEventListener('click', spin);
  $('#key').addEventListener('input', check);
  $('#key').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !go.disabled) spin(); });
  if (!Auth.isLoggedIn()) { location.replace(Auth.loginUrl()); return; }
  say('Loading…');
  load().then(function () {
    if (!prizes.length) return say('Spinning is closed right now.', true);
    items = filler(); draw(); loaded = true; check();
  }).catch(function (e) { say(e.message || 'Server is waking up, refresh the page.', true); });
})();
