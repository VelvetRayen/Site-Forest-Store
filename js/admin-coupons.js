(function () {
  var A = window.ForestAdmin, h = A.h;
  var filter = 'all', form = { code: '', percent: 10, maxUses: 100, days: 0 };
  var list = function () { return A.state.data.coupons; };

  function field(label, key, type) {
    var input = h('input', { type: type, value: String(form[key]), oninput: function (e) { form[key] = e.target.value; } });
    return h('label', { class: 'sp-field' }, [label, input]);
  }
  function btn(text, onclick, kind) { return h('button', { type: 'button', class: 'btn ' + (kind || ''), text: text, onclick: onclick }); }
  var path = function (c) { return '/api/admin/coupons/' + encodeURIComponent(c.code); };

  function create() {
    A.api('/api/admin/coupons', 'POST', { code: form.code, percent: +form.percent, maxUses: +form.maxUses, days: +form.days }).then(function (c) {
      list().unshift(c); form.code = ''; A.toast('Coupon ' + c.code + ' created'); A.refresh();
    }).catch(A.fail);
  }
  function toggle(c) {
    A.api(path(c), 'PATCH', { active: !c.active }).then(function (r) { c.active = r.active; A.refresh(); }).catch(A.fail);
  }
  function remove(c) {
    A.confirm({ title: 'Delete this coupon?', message: c.code + ' will stop working immediately.', confirmLabel: 'Delete coupon' }).then(function (yes) {
      if (!yes) return;
      A.api(path(c), 'DELETE').then(function () {
        A.state.data.coupons = list().filter(function (x) { return x.code !== c.code; }); A.toast('Coupon deleted'); A.refresh();
      }).catch(A.fail);
    });
  }
  function status(c) {
    if (c.expiresAt && new Date(c.expiresAt) < new Date()) return ['Expired', 'neutral'];
    if (c.left < 1) return ['Used up', 'neutral'];
    return c.active ? ['Active', 'ok'] : ['Disabled', 'warn'];
  }

  A.views.coupons = function () {
    var shown = list().filter(function (c) { return (filter === 'all' || c.source === filter) && A.matches([c.code, c.owner]); });
    return h('div', {}, [
      h('div', { class: 'sp-create' }, [field('Code (ex: FOREST10)', 'code', 'text'), field('Discount %', 'percent', 'number'),
        field('Total uses', 'maxUses', 'number'), field('Valid days (0 = no limit)', 'days', 'number'), btn('Create coupon', create, 'primary')]),
      h('div', { class: 'sp-tabs' }, [['all', 'All'], ['admin', 'My coupons'], ['spin', 'Offer spin']].map(function (f) {
        return h('button', { type: 'button', class: 'btn', 'aria-pressed': String(filter === f[0]), text: f[1], onclick: function () { filter = f[0]; A.refresh(); } });
      })),
      A.table(['Code', 'Discount', 'Source', 'Uses left', 'Expires', 'Status', ''], shown.map(function (c) {
        var s = status(c);
        return h('tr', {}, [
          h('td', {}, [h('code', { text: c.code })]),
          h('td', { text: c.percent + '%' }),
          h('td', { text: c.source === 'spin' ? 'Offer spin · ' + c.owner : 'Admin' }),
          h('td', { text: c.left + ' of ' + c.maxUses }),
          h('td', { text: c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('en-GB') : '—' }),
          h('td', {}, [h('span', { class: 'badge ' + s[1], text: s[0] })]),
          h('td', {}, [h('div', { class: 'actions' }, [btn(c.active ? 'Disable' : 'Enable', function () { toggle(c); }), btn('Delete', function () { remove(c); }, 'danger')])])
        ]);
      }))
    ]);
  };
})();
