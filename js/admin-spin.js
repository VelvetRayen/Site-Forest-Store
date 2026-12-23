(function () {
  'use strict';
  var A = window.ForestAdmin, h = A.h, state = A.state;
  function input(type, value, label, onchange) {
    var i = h('input', { type: type, 'aria-label': label, placeholder: label });
    i.value = value;
    i.addEventListener('input', function () { onchange(i.value); });
    return i;
  }
  function call(path, method, body, done) {
    A.api(path, method, body).then(function (d) { done(d); A.refresh(); }).catch(A.fail);
  }
  function shrink(file, done) {
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas'), s = Math.min(1, 96 / Math.max(img.width, img.height));
      c.width = img.width * s; c.height = img.height * s;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src); done(c.toDataURL('image/png'));
    };
    img.src = URL.createObjectURL(file);
  }
  function row(children) { return h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0' }, children); }
  function btn(text, onclick) { return h('button', { type: 'button', class: 'btn', text: text, onclick: onclick }); }
  function panel(title, body) { return h('section', { class: 'card-panel' }, [h('div', { class: 'card-head' }, [h('h2', { text: title })])].concat(body)); }

  A.views.spin = function () {
    var d = state.data.spin, uses = 1;
    var total = function () { return d.prizes.reduce(function (s, p) { return s + (+p.weight || 0); }, 0); };
    var outputs = [];
    var paint = function () { outputs.forEach(function (o, i) { o.textContent = (total() ? d.prizes[i].weight / total() * 100 : 0).toFixed(1) + '%'; }); };
    var rows = d.prizes.map(function (p, i) {
      var out = h('strong', {}); outputs.push(out);
      var file = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Logo' });
      file.addEventListener('change', function () { if (file.files[0]) shrink(file.files[0], function (url) { p.image = url; A.toast('Logo ready, press Save'); }); });
      return row([input('text', p.top, 'Short', function (v) { p.top = v; }), input('text', p.label, 'Name', function (v) { p.label = v; }),
        input('number', p.weight, 'Weight', function (v) { p.weight = +v; paint(); }), out, file,
        btn('Remove', function () { d.prizes.splice(i, 1); A.refresh(); })]);
    });
    paint();
    return h('div', {}, [
      panel('Prizes and probability', rows.concat([row([
        btn('Add prize', function () { d.prizes.push({ top: '', label: 'New prize', color: '#818cf8', weight: 1, kind: 'prize', image: '' }); A.refresh(); }),
        btn('Save', function () { call('/api/admin/spin/prizes', 'PUT', { prizes: d.prizes }, function (r) { d.prizes = r.prizes; A.toast('Saved'); }); })])])),
      panel('Spin keys', [row([input('number', uses, 'Spins per key', function (v) { uses = +v; }),
        btn('Generate key', function () { call('/api/admin/spin/keys', 'POST', { uses: uses }, function (k) { d.keys.unshift(k); }); })])].concat(d.keys.map(function (k) {
        return row([h('code', { text: k.code }), h('span', { text: k.left + '/' + k.uses + ' left' }),
          btn('Copy', function () { navigator.clipboard.writeText(k.code).then(function () { A.toast('Copied'); }); }),
          btn('Delete', function () { call('/api/admin/spin/keys/' + encodeURIComponent(k.code), 'DELETE', null, function () { d.keys.splice(d.keys.indexOf(k), 1); }); })]);
      }))),
      panel('Latest winners', d.wins.map(function (w) { return row([h('span', { text: w.name + ' • ' + w.prize + ' • ' + w.code + ' • Discord ' + (w.notified ? '✓' : '✗') })]); }))
    ]);
  };
})();
