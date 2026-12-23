(function () {
  'use strict';
  var A = window.ForestAdmin, h = A.h;
  var KINDS = [['prize', 'Reward'], ['spin', 'Extra spin'], ['none', 'No win']];
  var view = 'prizes', draft = null, filter = 'all', fresh = [], uses = 1, qty = 1, busy = false;

  var clone = function (v) { return JSON.parse(JSON.stringify(v)); };
  var data = function () { return A.state.data.spin; };
  var dirty = function () { return !!draft && JSON.stringify(draft) !== JSON.stringify(data().prizes); };
  var sum = function (list) { return list.reduce(function (s, p) { return s + Math.max(0, +p.weight || 0); }, 0); };
  var pct = function (w, total) { return total ? Math.max(0, +w || 0) / total * 100 : 0; };
  var title = function (p) { return p.label === 'OFF' && p.top ? p.top + ' OFF' : p.label || 'Unnamed'; };
  function btn(text, onclick, cls) { return h('button', { type: 'button', class: 'btn ' + (cls || ''), text: text, onclick: onclick }); }
  function field(label, control) { return h('label', { class: 'sp-field' }, [h('span', { text: label }), control]); }
  function input(type, value, attrs, oninput) {
    var a = { type: type };
    Object.keys(attrs).forEach(function (k) { a[k] = attrs[k]; });
    var i = h('input', a);
    i.value = value;
    i.addEventListener('input', function () { oninput(i.value); });
    return i;
  }
  function copy(text) {
    navigator.clipboard.writeText(text).then(function () { A.toast('Copied'); }, function () { A.toast('Could not copy', true); });
  }

  // Shrinks a logo until it fits the server limit (40 000 characters).
  function shrink(file, done) {
    var img = new Image();
    img.onload = function () {
      var url = '', size = 128;
      do {
        var c = document.createElement('canvas'), s = Math.min(1, size / Math.max(img.width, img.height));
        c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        url = c.toDataURL('image/png'); size -= 24;
      } while (url.length >= 40000 && size >= 32);
      URL.revokeObjectURL(img.src);
      if (url.length >= 40000) return A.toast('This image is too detailed, choose a simpler one', true);
      done(url);
    };
    img.onerror = function () { URL.revokeObjectURL(img.src); A.toast('This file is not a readable image', true); };
    img.src = URL.createObjectURL(file);
  }

  function prizesView() {
    if (!draft || !dirty()) draft = clone(data().prizes);
    var bar = h('div', { class: 'sp-bar', 'aria-hidden': 'true' });
    var note = h('p', { class: 'muted', role: 'status' }), problem = h('p', { class: 'error' });
    var save = btn('Save changes', doSave, 'primary');
    var discard = btn('Discard', function () { draft = null; A.refresh(); });
    var paints = [];

    function paint() {
      var total = sum(draft);
      bar.replaceChildren.apply(bar, draft.map(function (p) {
        return h('i', { style: 'width:' + pct(p.weight, total) + '%;background:' + p.color, title: title(p) + ' ' + pct(p.weight, total).toFixed(1) + '%' });
      }));
      paints.forEach(function (f) { f(total); });
      var error = !draft.length ? 'Add at least one prize.'
        : draft.some(function (p) { return !String(p.label).trim(); }) ? 'Every prize needs a name.'
        : draft.some(function (p) { return !(+p.weight >= 0 && +p.weight <= 100000); }) ? 'Weights must be between 0 and 100000.'
        : '';
      problem.textContent = error || (total ? '' : 'All weights are 0: players cannot spin.');
      note.textContent = dirty() ? 'You have unsaved changes.' : 'All changes saved.';
      save.disabled = busy || !dirty() || !!error;
      discard.disabled = busy || !dirty();
    }

    function doSave() {
      busy = true; paint();
      A.api('/api/admin/spin/prizes', 'PUT', { prizes: draft }).then(function (r) {
        data().prizes = r.prizes; draft = null; busy = false; A.toast('Prizes saved'); A.refresh();
      }).catch(function (e) { busy = false; paint(); A.fail(e); });
    }

    var rows = draft.map(function (p, i) {
      var chance = h('strong', { class: 'sp-chance' });
      var face = h('div', { class: 'sp-face' }), name = h('span', {});
      var art = p.image ? h('img', { src: p.image, alt: '' }) : h('b', {});
      var card = h('article', { class: 'sp-prize' }, [face]);
      function look() {
        card.setAttribute('style', '--c:' + p.color);
        if (!p.image) art.textContent = p.top || '★';
        name.textContent = p.label || 'Unnamed';
      }
      function set(key) { return function (v) { p[key] = v; look(); paint(); }; }
      face.append(art, name);
      var kind = h('select', { 'aria-label': 'Type' }, KINDS.map(function (k) { return h('option', { value: k[0], text: k[1] }); }));
      kind.value = p.kind;
      kind.addEventListener('change', function () { set('kind')(kind.value); });
      var file = h('input', { type: 'file', accept: 'image/*', class: 'sp-file' });
      file.addEventListener('change', function () {
        if (file.files[0]) shrink(file.files[0], function (url) { p.image = url; A.refresh(); });
      });
      card.append(
        h('div', { class: 'sp-fields' }, [
          field('Name', input('text', p.label, { maxlength: 30 }, set('label'))),
          field('Short text', input('text', p.top, { maxlength: 6, placeholder: '10%' }, set('top'))),
          field('Type', kind),
          field('Weight', input('number', p.weight, { min: 0, max: 100000, step: 'any' }, set('weight'))),
          field('Color', input('color', p.color, {}, set('color')))
        ]),
        h('div', { class: 'sp-side' }, [
          h('div', {}, [chance, h('small', { class: 'muted', text: 'chance' })]),
          h('div', { class: 'actions' }, [
            h('label', { class: 'btn' }, [p.image ? 'Change logo' : 'Add logo', file]),
            p.image ? btn('Remove logo', function () { p.image = ''; A.refresh(); }) : null,
            btn('Delete', function () { draft.splice(i, 1); A.refresh(); }, 'danger')
          ])
        ])
      );
      look();
      paints.push(function (total) { chance.textContent = pct(p.weight, total).toFixed(1) + '%'; });
      return card;
    });

    var add = btn('Add prize', function () {
      draft.push({ top: '', label: 'New prize', color: '#818cf8', weight: 1, kind: 'prize', image: '' });
      A.refresh();
    });
    add.disabled = draft.length >= 16;
    paint();
    return h('div', {}, [bar, h('div', { class: 'sp-list' }, rows), add,
      h('div', { class: 'sp-save' }, [h('div', {}, [note, problem]), h('div', { class: 'actions' }, [discard, save])])]);
  }

  function generate() {
    if (!(uses >= 1 && uses <= 20 && uses % 1 === 0)) return A.toast('Spins per key: 1 to 20', true);
    if (!(qty >= 1 && qty <= 20 && qty % 1 === 0)) return A.toast('Number of keys: 1 to 20', true);
    var left = qty;
    busy = true; fresh = []; A.refresh();
    (function next() {
      A.api('/api/admin/spin/keys', 'POST', { uses: uses }).then(function (k) {
        data().keys.unshift(k); fresh.push(k.code);
        if (--left) return next();
        busy = false; A.toast(fresh.length + (fresh.length > 1 ? ' keys created' : ' key created')); A.refresh();
      }).catch(function (e) { busy = false; A.refresh(); A.fail(e); });
    })();
  }

  function removeKey(k) {
    A.confirm({ title: 'Delete this key?', message: k.code + ' will stop working immediately.', confirmLabel: 'Delete key' }).then(function (yes) {
      if (!yes) return;
      A.api('/api/admin/spin/keys/' + encodeURIComponent(k.code), 'DELETE').then(function () {
        data().keys = data().keys.filter(function (x) { return x.code !== k.code; });
        fresh = fresh.filter(function (c) { return c !== k.code; });
        A.toast('Key deleted'); A.refresh();
      }).catch(A.fail);
    });
  }

  function keysView() {
    var create = btn(busy ? 'Creating…' : 'Create keys', generate, 'primary');
    create.disabled = busy;
    var shown = data().keys.filter(function (k) {
      return (filter === 'all' || (filter === 'active') === k.left > 0) && A.matches([k.code]);
    });
    return h('div', {}, [
      h('div', { class: 'sp-create' }, [
        field('Spins per key', input('number', uses, { min: 1, max: 20 }, function (v) { uses = +v; })),
        field('Number of keys', input('number', qty, { min: 1, max: 20 }, function (v) { qty = +v; })),
        create
      ]),
      fresh.length ? h('div', { class: 'sp-fresh' }, [h('code', { text: fresh.join('\n') }), btn('Copy new keys', function () { copy(fresh.join('\n')); })]) : null,
      h('div', { class: 'sp-tabs' }, [['all', 'All'], ['active', 'Active'], ['used', 'Used up']].map(function (f) {
        return h('button', { type: 'button', class: 'btn', 'aria-pressed': String(filter === f[0]), text: f[1], onclick: function () { filter = f[0]; A.refresh(); } });
      })),
      A.table(['Key', 'Spins left', 'Status', ''], shown.map(function (k) {
        return h('tr', {}, [
          h('td', {}, [h('code', { text: k.code })]),
          h('td', { text: k.left + ' of ' + k.uses }),
          h('td', {}, [h('span', { class: 'badge ' + (k.left > 0 ? 'ok' : 'neutral'), text: k.left > 0 ? 'Active' : 'Used up' })]),
          h('td', {}, [h('div', { class: 'actions' }, [btn('Copy', function () { copy(k.code); }), btn('Delete', function () { removeKey(k); }, 'danger')])])
        ]);
      }))
    ]);
  }

  function winnersView() {
    return A.table(['Winner', 'Prize', 'Key', 'Date', 'Discord'], data().wins.filter(function (w) { return A.matches([w.name, w.prize, w.code]); }).map(function (w) {
      return h('tr', {}, [
        h('td', { text: w.name }), h('td', { text: w.prize }), h('td', {}, [h('code', { text: w.code })]),
        h('td', { text: new Date(w.date).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) }),
        h('td', {}, [h('span', { class: 'badge ' + (w.notified ? 'ok' : 'warn'), text: w.notified ? 'Sent' : 'Not sent' })])
      ]);
    }));
  }

  window.addEventListener('beforeunload', function (e) {
    if (data() && data().prizes && dirty()) { e.preventDefault(); e.returnValue = ''; }
  });

  A.views.spin = function () {
    var d = data(), total = sum(d.prizes);
    var active = d.keys.filter(function (k) { return k.left > 0; });
    var winChance = d.prizes.reduce(function (s, p) { return s + (p.kind === 'prize' ? pct(p.weight, total) : 0); }, 0);
    var stats = [['Chance to win a reward', winChance.toFixed(1) + '%'], ['Active keys', active.length],
      ['Spins waiting', active.reduce(function (s, k) { return s + k.left; }, 0)], ['Recent winners', d.wins.length]];
    return h('div', { class: 'sp' }, [
      h('div', { class: 'sp-stats' }, stats.map(function (s) { return h('div', {}, [h('strong', { text: String(s[1]) }), h('span', { class: 'muted', text: s[0] })]); })),
      h('div', { class: 'sp-tabs' }, [['prizes', 'Prizes'], ['keys', 'Keys'], ['winners', 'Winners']].map(function (t) {
        return h('button', { type: 'button', class: 'btn', 'aria-pressed': String(view === t[0]), text: t[1], onclick: function () { view = t[0]; A.refresh(); } });
      })),
      view === 'keys' ? keysView() : view === 'winners' ? winnersView() : prizesView()
    ]);
  };
})();
