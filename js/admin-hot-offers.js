(function () {
  'use strict';

  var A = window.ForestAdmin;
  var h = A.h, icon = A.icon, state = A.state;
  var MAX = 6;
  var FALLBACK_IMG = 'assets/img/logo.png';
  var source = null, draft = null, saving = false;

  function clone(config) {
    return {
      ctaLabel: config.ctaLabel || '',
      ctaUrl: config.ctaUrl || '/store',
      items: config.items.map(function (i) { return { productId: i.productId, label: i.label || '', price: i.price || '', active: i.active !== false }; })
    };
  }

  function productOf(id) {
    return state.data.products.filter(function (p) { return p.id === id; })[0];
  }

  function field(label, input, hint) {
    return h('label', { class: 'ho-field' }, [h('span', { text: label }), input, hint ? h('small', { class: 'muted', text: hint }) : null]);
  }

  function bind(input, item, key) {
    input.addEventListener('input', function () { item[key] = input.value; });
    return input;
  }

  function iconBtn(name, title, onclick, disabled, danger) {
    var attrs = { type: 'button', class: 'icon-action' + (danger ? ' danger' : ''), title: title, 'aria-label': title, onclick: onclick };
    if (disabled) attrs.disabled = '';
    return h('button', attrs, [icon(name)]);
  }

  function move(i, step) {
    var j = i + step;
    var t = draft.items[i];
    draft.items[i] = draft.items[j];
    draft.items[j] = t;
    A.refresh();
  }

  function row(item, i) {
    var p = productOf(item.productId);
    var img = h('img', { class: 'thumb', alt: '', src: (p && p.image) || FALLBACK_IMG });
    img.onerror = function () { img.onerror = null; img.src = FALLBACK_IMG; };
    var toggle = h('button', {
      type: 'button', class: 'chip-toggle ' + (item.active ? 'ok' : 'bad'), title: 'Click to switch',
      onclick: function () { item.active = !item.active; A.refresh(); }
    }, [h('i', { class: 'dot' }), item.active ? 'Active' : 'Inactive']);
    return h('div', { class: 'ho-row' + (item.active ? '' : ' is-off') }, [
      h('div', { class: 'pcell' }, [img, h('div', { class: 'pinfo' }, [
        h('span', { class: 'pname-text', text: p ? p.title : item.productId }),
        h('span', { class: 'pid muted', text: p ? (p.visible === false ? item.productId + ' · hidden in store' : item.productId + ' · ' + p.price) : 'Product not found' })
      ])]),
      field('Offer label', bind(h('input', { type: 'text', maxlength: '30', placeholder: (p && p.badge) || 'HOT', value: item.label }), item, 'label')),
      field('Starting price', bind(h('input', { type: 'text', maxlength: '20', placeholder: p ? p.price : '$15.00', value: item.price }), item, 'price')),
      h('div', { class: 'actions' }, [
        toggle,
        iconBtn('up', 'Move up', function () { move(i, -1); }, i === 0),
        iconBtn('down', 'Move down', function () { move(i, 1); }, i === draft.items.length - 1),
        iconBtn('trash', 'Remove', function () { draft.items.splice(i, 1); A.refresh(); }, false, true)
      ])
    ]);
  }

  function save() {
    if (saving) return;
    saving = true;
    A.refresh();
    A.api('/api/admin/hot-offers', 'PUT', draft).then(function (saved) {
      state.data.hotoffers = saved;
      if ('BroadcastChannel' in window) { var ch = new BroadcastChannel('forest-hot-offers'); ch.postMessage('update'); ch.close(); }
      A.toast('Hot offers saved. The home page is updated.');
    }).catch(A.fail).then(function () { saving = false; A.refresh(); });
  }

  function hotOffersView() {
    if (source !== state.data.hotoffers) { source = state.data.hotoffers; draft = clone(source); }
    var taken = draft.items.map(function (i) { return i.productId; });
    var free = state.data.products.filter(function (p) { return taken.indexOf(p.id) < 0; });
    var select = h('select', { 'aria-label': 'Product to feature' }, free.map(function (p) {
      return h('option', { value: p.id, text: p.title + (p.visible === false ? ' (hidden)' : '') });
    }));
    var addAttrs = { type: 'button', class: 'btn', onclick: function () {
      if (!select.value) return;
      draft.items.push({ productId: select.value, label: '', price: '', active: true });
      A.refresh();
    } };
    if (!free.length || draft.items.length >= MAX) addAttrs.disabled = '';
    var saveAttrs = { type: 'button', class: 'btn primary', onclick: save };
    if (saving) saveAttrs.disabled = '';
    return h('div', { class: 'ho' }, [
      h('div', { class: 'pm-notice' }, [
        h('strong', { text: 'Display only' }),
        h('p', { text: 'The starting price shown here is a promotional label. Customers still pay the product price set in Manage Products.' })
      ]),
      h('div', { class: 'ho-list' }, draft.items.length ? draft.items.map(row) : [h('p', { class: 'empty', text: 'No featured products yet. The Hot Offers card stays hidden on the home page until you add one.' })]),
      h('div', { class: 'ho-add' }, [select, h('button', addAttrs, [icon('plus', 'btn-ico'), 'Add product']), h('span', { class: 'muted', text: draft.items.length + ' / ' + MAX })]),
      h('div', { class: 'ho-cta' }, [
        field('“View All Offers” text', bind(h('input', { type: 'text', maxlength: '40', placeholder: 'View All Offers', value: draft.ctaLabel }), draft, 'ctaLabel'), 'Leave empty for the default text (translated automatically).'),
        field('“View All Offers” destination', bind(h('input', { type: 'text', maxlength: '300', placeholder: '/store', value: draft.ctaUrl }), draft, 'ctaUrl'), 'A path like /store or a full https:// link.')
      ]),
      h('div', { class: 'ho-save' }, [
        h('button', { type: 'button', class: 'btn', onclick: function () { source = null; A.refresh(); } }, ['Discard changes']),
        h('button', saveAttrs, [saving ? 'Saving…' : 'Save changes'])
      ])
    ]);
  }

  A.views.hotoffers = hotOffersView;
})();
