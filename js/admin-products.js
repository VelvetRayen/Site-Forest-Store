(function () {
  'use strict';

  var A = window.ForestAdmin;
  var h = A.h, icon = A.icon, state = A.state;

  var CATEGORIES = [['discord', 'Discord'], ['gaming', 'Gaming & Top-Ups'], ['media', 'Social Media'], ['subs', 'Subscriptions'], ['app', 'Recharge App']];
  var SUBCATEGORIES = [['', 'None'], ['server', 'Server'], ['profile', 'Profile']];
  var STATUS_FILTERS = [['all', 'All statuses'], ['in', 'In stock'], ['out', 'Out of stock'], ['visible', 'Visible'], ['hidden', 'Hidden']];
  var ICON_SUGGESTIONS = ['bot', 'box', 'briefcase', 'check-circle', 'coins', 'cpu', 'crosshair', 'film', 'gamepad-2', 'gem', 'globe', 'image', 'key', 'layout', 'music', 'radio', 'rocket', 'server', 'share-2', 'shield', 'sparkles', 'tv', 'video', 'zap'];
  var BADGE_SUGGESTIONS = ['BEST SELLER', 'BEST VALUE', 'FAST', 'HOT', 'NEW', 'POPULAR', 'PRO', 'SPECIAL', 'TRENDING', 'TRUSTED'];
  var FALLBACK_IMG = 'assets/img/logo.png';

  var PRICE_RE = /^(?:\$\s?\d+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?\s?TND)$/i;
  var ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
  var IMAGE_RE = /^(https?:\/\/[^\s"'<>]+|assets\/[\w./-]+)$/;
  var ICON_RE = /^[a-z0-9-]{1,40}$/;
  var LIMITS = { title: 100, badge: 30, desc: 400, feature: 120, features: 8, image: 600, variants: 12 };

  var filters = { category: 'all', status: 'all' };
  var FIELD_ORDER = ['title', 'id', 'category', 'badge', 'desc', 'features', 'image', 'icon', 'price', 'priceUsd'];

  function slugify(text) {
    return String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  }

  function toMinor(text) {
    var m = String(text).match(/(\d+)(?:[.,](\d+))?/);
    return m ? parseInt(m[1], 10) * 100 + parseInt(((m[2] || '') + '00').slice(0, 2), 10) : 0;
  }
  function currencyOf(text) { return /TND/i.test(text) ? 'TND' : (String(text).indexOf('$') > -1 ? '$' : ''); }
  function formatMinor(minor, currency) {
    var whole = Math.floor(minor / 100), cents = minor % 100;
    if (currency === '$') return '$' + whole + '.' + ('0' + cents).slice(-2);
    return (cents ? whole + '.' + ('0' + cents).slice(-2) : String(whole)) + ' TND';
  }

  function startingLabel(rows) {
    var valid = rows.filter(function (r) { return PRICE_RE.test(r.price) && toMinor(r.price) > 0; });
    if (!valid.length) return '';
    var currency = currencyOf(valid[0].price);
    var amounts = valid.filter(function (r) { return currencyOf(r.price) === currency; }).map(function (r) { return toMinor(r.price); });
    var min = Math.min.apply(null, amounts), max = Math.max.apply(null, amounts);
    return (valid.length === 1 || min === max ? '' : 'From ') + formatMinor(min, currency);
  }

  function isHidden(p) { return p.visible === false; }
  function categoryLabel(value) { var c = CATEGORIES.filter(function (x) { return x[0] === value; })[0]; return c ? c[1] : value; }

  function replaceProduct(saved) {
    var list = state.data.products;
    var i = list.findIndex(function (x) { return x.id === saved.id; });
    if (i > -1) list[i] = saved; else list.push(saved);
    state.loaded.products = true;
  }

  function uniqueId(base) {
    var id = base, n = 2;
    while (state.data.products.some(function (p) { return p.id === id; })) id = base + '-' + n++;
    return id;
  }

  function select(id, label, options, value, onChange) {
    var el = h('select', { id: id, 'aria-label': label }, options.map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    el.value = value;
    el.addEventListener('change', function () { onChange(el.value); });
    return el;
  }

  function iconButton(name, label, onClick, extraClass) {
    return h('button', { type: 'button', class: 'icon-action' + (extraClass ? ' ' + extraClass : ''), title: label, 'aria-label': label, onclick: onClick }, [icon(name)]);
  }

  function usdError(usd, price) {
    if (!usd) return '';
    if (!PRICE_RE.test(usd) || currencyOf(usd) !== '$' || toMinor(usd) <= 0) return 'The $ price must look like $5.00.';
    return currencyOf(price) === '$' ? 'Leave the $ price empty: the main price is already in $.' : '';
  }

  function autoUsd(price) {
    var rate = (window.FOREST_CONFIG && window.FOREST_CONFIG.usdToTnd) || 2.9;
    return currencyOf(price) === 'TND' && toMinor(price) > 0 ? 'Auto: $' + (Math.round(toMinor(price) / rate) / 100).toFixed(2) : '$ price (optional)';
  }

  function productsView() {
    var wrap = h('div', { class: 'pm' });
    var stats = h('div', { class: 'pm-stats' });
    var count = h('span', { class: 'pm-count muted' });
    var list = h('div', { class: 'pm-list' });
    var legacy = state.legacyProducts;

    function passes(p) {
      if (filters.category !== 'all' && p.category !== filters.category) return false;
      if (filters.status === 'in' && !p.inStock) return false;
      if (filters.status === 'out' && p.inStock) return false;
      if (filters.status === 'visible' && isHidden(p)) return false;
      if (filters.status === 'hidden' && !isHidden(p)) return false;
      return A.matches([p.title, p.id, categoryLabel(p.category), p.subCategory || '', p.badge || '', p.price]);
    }

    function chip(label, value, tone) {
      return h('div', { class: 'pm-chip' + (tone ? ' ' + tone : '') }, [h('strong', { text: String(value) }), h('span', { text: label })]);
    }

    function paint() {
      var all = state.data.products;
      var rows = all.filter(passes);
      stats.replaceChildren(
        chip('Products', all.length),
        chip('In stock', all.filter(function (p) { return p.inStock; }).length, 'ok'),
        chip('Out of stock', all.filter(function (p) { return !p.inStock; }).length, 'bad'),
        chip('Hidden', all.filter(isHidden).length, 'warn')
      );
      count.textContent = 'Showing ' + rows.length + ' of ' + all.length;

      if (!all.length) {
        list.replaceChildren(emptyState('No products yet', 'Create your first product to start selling.', 'Add product', function () { openEditor(null); }));
      } else if (!rows.length) {
        list.replaceChildren(emptyState('No products match', 'Try a different search or clear the filters.', 'Clear filters', function () {
          filters.category = 'all'; filters.status = 'all'; document.getElementById('search').value = ''; A.refresh();
        }));
      } else {
        list.replaceChildren(A.table(['Product', 'Category', 'Price', 'Status', 'Actions'], rows.map(function (p) { return row(p, legacy); }), 'ptable'));
      }
    }

    var addBtn = h('button', { type: 'button', class: 'btn primary pm-add', onclick: function () { openEditor(null); } }, [icon('plus', 'btn-ico'), h('span', { text: 'Add product' })]);
    if (legacy) { addBtn.disabled = true; addBtn.title = 'Requires the latest server'; }

    var toolbar = h('div', { class: 'pm-toolbar' }, [
      select('pm-filter-category', 'Filter by category', [['all', 'All categories']].concat(CATEGORIES), filters.category, function (v) { filters.category = v; paint(); }),
      select('pm-filter-status', 'Filter by status', STATUS_FILTERS, filters.status, function (v) { filters.status = v; paint(); }),
      count,
      addBtn
    ]);

    if (legacy) {
      wrap.appendChild(h('div', { class: 'pm-notice', role: 'status' }, [
        h('strong', { text: 'Read-only mode' }),
        h('p', { text: 'Your API server does not have the product management routes yet, so adding, editing, hiding and deleting are turned off. Deploy the latest server/ folder to Render, then press Refresh. You can still switch products in and out of stock.' })
      ]));
    }
    wrap.appendChild(stats);
    wrap.appendChild(toolbar);
    wrap.appendChild(list);
    paint();

    if (A.takeAction() === 'new-product') setTimeout(function () { openEditor(null); }, 0);
    return wrap;
  }

  function emptyState(title, text, actionLabel, onAction) {
    return h('div', { class: 'pm-empty' }, [
      h('span', { class: 'pm-empty-ico' }, [icon('package')]),
      h('strong', { text: title }), h('p', { class: 'muted', text: text }),
      h('button', { type: 'button', class: 'btn', onclick: onAction, text: actionLabel })
    ]);
  }

  function row(p, legacy) {
    var thumb = h('img', { class: 'thumb', src: p.image || FALLBACK_IMG, alt: '', width: '44', height: '44', loading: 'lazy', decoding: 'async' });
    thumb.addEventListener('error', function () { if (thumb.getAttribute('src') !== FALLBACK_IMG) thumb.setAttribute('src', FALLBACK_IMG); });

    var variantCount = (p.variants || []).length;
    var stock = h('button', {
      type: 'button', class: 'chip-toggle ' + (p.inStock ? 'ok' : 'bad'), title: 'Click to mark as ' + (p.inStock ? 'out of stock' : 'in stock'),
      onclick: function () { patch(p, { inStock: !p.inStock }, p.title + (p.inStock ? ' marked out of stock' : ' is back in stock'), stock); }
    }, [h('i', { class: 'dot' }), h('span', { text: p.inStock ? 'In stock' : 'Out of stock' })]);

    var visibilityBtn;
    visibilityBtn = iconButton(isHidden(p) ? 'eye-off' : 'eye', isHidden(p) ? 'Show in store' : 'Hide from store', function () {
      patch(p, { visible: isHidden(p) }, p.title + (isHidden(p) ? ' is now visible in the store' : ' is now hidden from the store'), visibilityBtn);
    });
    var deleteBtn;
    deleteBtn = iconButton('trash', 'Delete', function () { remove(p, deleteBtn); }, 'danger');

    [visibilityBtn, deleteBtn].forEach(function (b) { if (legacy) { b.disabled = true; b.title = 'Requires the latest server'; } });
    var editBtn = iconButton('edit', 'Edit', function () { openEditor(p); });
    var copyBtn = iconButton('copy', 'Duplicate', function () { duplicate(p); });
    [editBtn, copyBtn].forEach(function (b) { if (legacy) { b.disabled = true; b.title = 'Requires the latest server'; } });

    return h('tr', { class: isHidden(p) ? 'is-hidden' : '' }, [
      h('td', { 'data-label': 'Product' }, [h('div', { class: 'pcell' }, [
        thumb,
        h('div', { class: 'pinfo' }, [
          h('strong', { class: 'pname-text', text: p.title }),
          h('span', { class: 'muted pid', text: p.id + (variantCount ? ' · ' + variantCount + ' variant' + (variantCount > 1 ? 's' : '') : '') })
        ])
      ])]),
      h('td', { 'data-label': 'Category' }, [h('div', { text: categoryLabel(p.category) }), p.subCategory ? h('span', { class: 'muted', text: p.subCategory }) : null]),
      h('td', { 'data-label': 'Price' }, [h('strong', { class: 'price-text', text: p.price }), p.priceUsd ? h('div', { class: 'muted', text: p.priceUsd }) : null]),
      h('td', { 'data-label': 'Status' }, [h('div', { class: 'status-cell' }, [stock, isHidden(p) ? h('span', { class: 'badge neutral', text: 'Hidden' }) : null])]),
      h('td', { 'data-label': 'Actions' }, [h('div', { class: 'actions' }, [
        editBtn,
        copyBtn,
        visibilityBtn,
        deleteBtn
      ])])
    ]);
  }

  function patch(p, body, message, control) {
    if (control) control.disabled = true;
    A.api('/api/admin/products/' + encodeURIComponent(p.id), 'PATCH', body)
      .then(function (updated) { replaceProduct(updated); A.toast(message); A.refresh(); })
      .catch(function (err) { if (control) control.disabled = false; A.fail(err); });
  }

  function remove(p, control) {
    A.confirm({ title: 'Delete "' + p.title + '" permanently?', message: 'This cannot be undone. Hide it instead if you may want it back.', confirmLabel: 'Delete product' }).then(function (yes) {
      if (!yes) return;
      control.disabled = true;
      A.api('/api/admin/products/' + encodeURIComponent(p.id), 'DELETE')
        .then(function () {
          state.data.products = state.data.products.filter(function (x) { return x.id !== p.id; });
          A.toast(p.title + ' deleted');
          A.refresh();
        })
        .catch(function (err) { control.disabled = false; A.fail(err); });
    });
  }

  function duplicate(p) {
    var hasVariants = (p.variants || []).length > 0;
    var copy = {
      id: uniqueId(p.id + '-copy'), title: p.title + ' (copy)', category: p.category, subCategory: p.subCategory || '', badge: p.badge || '',
      desc: p.desc || '', icon: p.icon || 'box', image: p.image || '', features: (p.features || []).slice(), inStock: p.inStock, visible: false
    };
    if (hasVariants) copy.variants = p.variants.map(function (v) { return { title: v.title, price: v.price, priceUsd: v.priceUsd || '', originalPrice: v.originalPrice || '' }; });
    else {
      copy.price = p.price;
      if (p.priceUsd) copy.priceUsd = p.priceUsd;
    }
    A.api('/api/admin/products', 'POST', copy).then(function (created) {
      replaceProduct(created);
      A.refresh();
      A.toast('Copy created as hidden. Review it, then show it in the store.');
      openEditor(created);
    }).catch(A.fail);
  }

  function openEditor(product) {
    var isNew = !product;
    var opener = document.activeElement;
    var host = document.getElementById('app-view');
    var p = product || { title: '', id: '', category: '', subCategory: '', badge: '', desc: '', features: [], image: '', icon: 'box', price: '', inStock: true, visible: true, variants: [] };
    var fields = {};
    var touched = {};
    var variantRows = [];
    var variantSeq = 0;
    var idTouched = !isNew;
    var previewTimer;

    var overlay = h('div', { class: 'pm-overlay' });
    var drawer = h('aside', { class: 'pm-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pm-heading' });
    var banner = h('p', { class: 'form-banner', role: 'alert' });
    var form = h('form', { id: 'pm-form', class: 'pm-form', novalidate: '' });

    function control(id, attrs) { return h('input', Object.assign({ id: 'pm-' + id, type: 'text', autocomplete: 'off' }, attrs || {})); }

    function field(name, label, input, opts) {
      opts = opts || {};
      var error = h('p', { class: 'field-error', id: 'pm-err-' + name });
      var node = h('div', { class: 'field' + (opts.wide ? ' wide' : '') }, [
        h('label', { for: input.id, text: label + (opts.required ? ' *' : '') }),
        input,
        opts.hint ? h('p', { class: 'field-hint', text: opts.hint }) : null,
        error
      ]);
      input.setAttribute('aria-describedby', 'pm-err-' + name);
      fields[name] = {
        input: input, node: node,
        setError: function (message) {
          error.textContent = message || '';
          if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
          node.classList.toggle('invalid', !!message);
        }
      };
      return node;
    }

    function switchRow(id, title, hint, checked) {
      var input = h('input', { id: 'pm-' + id, type: 'checkbox', class: 'switch-input' });
      input.checked = checked;
      return { input: input, node: h('label', { class: 'switch-row', for: input.id }, [
        h('span', { class: 'switch-text' }, [h('strong', { text: title }), h('span', { class: 'muted', text: hint })]),
        input, h('span', { class: 'switch-track', 'aria-hidden': 'true' })
      ]) };
    }

    var title = control('title', { maxlength: '120', placeholder: 'e.g. Netflix Premium' });
    title.value = p.title;
    var id = control('id', { placeholder: 'auto-generated from the name' });
    id.value = p.id;
    if (!isNew) id.setAttribute('readonly', '');
    var category = h('select', { id: 'pm-category' }, [h('option', { value: '', text: 'Select a category' })].concat(CATEGORIES.map(function (c) { return h('option', { value: c[0], text: c[1] }); })));
    category.value = p.category;
    var sub = h('select', { id: 'pm-subCategory' }, SUBCATEGORIES.map(function (c) { return h('option', { value: c[0], text: c[1] }); }));
    sub.value = p.subCategory || '';
    var badge = control('badge', { list: 'pm-badges', maxlength: '40', placeholder: 'e.g. BEST SELLER' });
    badge.value = p.badge || '';
    var desc = h('textarea', { id: 'pm-desc', rows: '3', placeholder: 'One or two sentences shown on the product card' });
    desc.value = p.desc || '';
    var descCount = h('span', { class: 'counter muted' });
    var features = h('textarea', { id: 'pm-features', rows: '4', placeholder: 'One feature per line\nInstant delivery\nWarranty included' });
    features.value = (p.features || []).join('\n');

    var image = control('image', { type: 'url', placeholder: 'https://… or assets/img/…' });
    image.value = p.image || '';
    var iconInput = control('icon', { list: 'pm-icons', placeholder: 'e.g. gamepad-2' });
    iconInput.value = p.icon || 'box';
    var previewImg = h('img', { alt: 'Product image preview', hidden: '' });
    var previewMsg = h('span', { class: 'muted' });
    var preview = h('div', { class: 'img-preview' }, [h('div', { class: 'img-frame' }, [icon('image'), previewImg]), previewMsg]);

    var singleMode = h('input', { type: 'radio', name: 'pm-mode', id: 'pm-mode-single', value: 'single' });
    var variantMode = h('input', { type: 'radio', name: 'pm-mode', id: 'pm-mode-variants', value: 'variants' });
    var hasVariants = (p.variants || []).length > 0;
    singleMode.checked = !hasVariants;
    variantMode.checked = hasVariants;
    var price = control('price', { placeholder: '$15.00 or 16 TND', inputmode: 'decimal' });
    price.value = hasVariants ? '' : (p.price || '');
    var priceUsd = control('price-usd', { inputmode: 'decimal' });
    priceUsd.value = hasVariants ? '' : (p.priceUsd || '');
    function updateUsdHint() { priceUsd.setAttribute('placeholder', autoUsd(price.value)); }
    updateUsdHint();
    price.addEventListener('input', updateUsdHint);
    var variantList = h('div', { class: 'variant-list' });
    var variantNote = h('p', { class: 'field-error' });
    var variantSummary = h('p', { class: 'field-hint summary' });

    var stockSwitch = switchRow('stock', 'In stock', 'Customers can order it when this is on', p.inStock !== false);
    var visibleSwitch = switchRow('visible', 'Visible in store', 'Turn off to hide it without deleting', p.visible !== false);

    var priceField = field('price', 'Price', price, { required: true, hint: 'Use $ or TND, for example $15.00 or 16 TND.' });
    var priceUsdField = field('priceUsd', 'Price in $', priceUsd, { hint: 'Optional. Leave empty to convert the TND price automatically.' });
    var variantBlock = h('div', { class: 'variants-block' }, [
      h('p', { class: 'field-hint', text: 'Each variant is a pack customers can choose. The store card shows the cheapest one as "From …". Use one currency per product.' }),
      variantList, variantNote,
      h('div', { class: 'variant-actions' }, [
        h('button', { type: 'button', class: 'btn', onclick: function () { addVariant(); updateVariantsUi(); variantRows[variantRows.length - 1].title.focus(); } }, [icon('plus', 'btn-ico'), h('span', { text: 'Add variant' })]),
        variantSummary
      ])
    ]);

    function addVariant(v) {
      v = v || { title: '', price: '', priceUsd: '', originalPrice: '' };
      var n = variantSeq++;
      var r = { touched: false, title: control('vt' + n, { placeholder: 'e.g. 1 month', 'aria-label': 'Variant name' }), price: control('vp' + n, { placeholder: '16 TND', 'aria-label': 'Variant price' }), old: control('vo' + n, { placeholder: 'Old price (optional)', 'aria-label': 'Original price' }), usd: control('vu' + n, { 'aria-label': 'Variant price in $' }) };
      r.title.value = v.title; r.price.value = v.price; r.old.value = v.originalPrice || '';
      r.usd.value = v.priceUsd || '';
      var usdHint = function () { r.usd.setAttribute('placeholder', autoUsd(r.price.value)); };
      usdHint();
      r.price.addEventListener('input', usdHint);
      r.error = h('p', { class: 'field-error' });
      var removeBtn = h('button', { type: 'button', class: 'icon-action danger', title: 'Remove variant', 'aria-label': 'Remove variant', onclick: function () {
        variantRows = variantRows.filter(function (x) { return x !== r; }); r.node.remove(); updateVariantsUi();
      } }, [icon('trash')]);
      r.node = h('div', { class: 'variant-row' }, [h('div', { class: 'variant-inputs' }, [r.title, r.price, r.old, r.usd, removeBtn]), r.error]);
      [r.title, r.price, r.old, r.usd].forEach(function (el) { el.addEventListener('input', function () { r.touched = true; updateVariantsUi(); }); });
      variantRows.push(r);
      variantList.appendChild(r.node);
    }
    (p.variants || []).forEach(addVariant);

    function section(titleText, children) { return h('fieldset', { class: 'fgroup' }, [h('legend', { text: titleText }), h('div', { class: 'fgrid' }, children)]); }

    var pricingMode = h('div', { class: 'wide' }, [h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Pricing type' }, [
      h('label', { for: singleMode.id }, [singleMode, h('span', { text: 'Single price' })]),
      h('label', { for: variantMode.id }, [variantMode, h('span', { text: 'Variants' })])
    ])]);
    var priceWrap = h('div', { class: 'wide fgrid' }, [priceField, priceUsdField]);
    var variantWrap = h('div', { class: 'wide' }, [variantBlock]);

    var subField = field('subCategory', 'Sub-category', sub);
    form.appendChild(section('Basics', [
      field('title', 'Name', title, { required: true, wide: true }),
      field('id', 'Product ID', id, { required: true, hint: isNew ? 'Used in orders and links. It cannot be changed later.' : 'The ID cannot be changed after creation.' }),
      field('category', 'Category', category, { required: true }),
      subField,
      field('badge', 'Badge', badge, { hint: 'Small label on the card (max 30 characters).' }),
      field('desc', 'Description', desc, { wide: true }),
      field('features', 'Features', features, { wide: true, hint: 'One per line, up to 8.' })
    ]));
    form.appendChild(section('Media', [
      field('image', 'Image URL', image, { wide: true, hint: 'Leave empty to use the default logo.' }),
      h('div', { class: 'wide' }, [preview]),
      field('icon', 'Icon name', iconInput, { hint: 'A Lucide icon name shown on the card.' })
    ]));
    form.appendChild(section('Pricing', [pricingMode, priceWrap, variantWrap]));
    form.appendChild(section('Availability', [h('div', { class: 'wide switches' }, [stockSwitch.node, visibleSwitch.node])]));

    form.appendChild(h('datalist', { id: 'pm-badges' }, BADGE_SUGGESTIONS.map(function (b) { return h('option', { value: b }); })));
    form.appendChild(h('datalist', { id: 'pm-icons' }, ICON_SUGGESTIONS.map(function (b) { return h('option', { value: b }); })));
    fields.desc.node.appendChild(descCount);

    var saveBtn = h('button', { type: 'submit', form: 'pm-form', class: 'btn primary', text: isNew ? 'Create product' : 'Save changes' });
    var closeBtn = h('button', { type: 'button', class: 'icon-btn-plain', 'aria-label': 'Close', onclick: function () { close(); } }, [icon('x')]);

    drawer.appendChild(h('header', { class: 'pm-head' }, [
      h('div', {}, [h('h2', { id: 'pm-heading', text: isNew ? 'Add product' : 'Edit product' }), h('p', { class: 'muted', text: isNew ? 'Fill in the details, you can change them later.' : p.title })]),
      closeBtn
    ]));
    // Quick jump tabs + live card preview
    var body = h('div', { class: 'pm-body' }, [banner, form]);
    var groups = [].slice.call(form.querySelectorAll('.fgroup'));
    var tabs = groups.map(function (g) {
      return h('button', { type: 'button', class: 'pm-tab', text: g.querySelector('legend').textContent, onclick: function () {
        body.scrollTo({ top: body.scrollTop + g.getBoundingClientRect().top - body.getBoundingClientRect().top, behavior: 'smooth' });
      } });
    });
    function spy() {
      var at = 0, edge = body.getBoundingClientRect().top + 80;
      groups.forEach(function (g, i) { if (g.getBoundingClientRect().top <= edge) at = i; });
      if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) at = groups.length - 1;
      tabs.forEach(function (t, i) { t.classList.toggle('active', i === at); });
    }
    body.addEventListener('scroll', spy);
    tabs[0].classList.add("active");

    var cardImg = h('img', { alt: '' });
    cardImg.addEventListener('error', function () { if (cardImg.getAttribute('src') !== 'assets/img/logo.png') cardImg.src = 'assets/img/logo.png'; });
    var cardBadge = h('span', { class: 'pm-card-badge' });
    var cardName = h('strong');
    var cardDesc = h('p', { class: 'muted' });
    var cardPrice = h('span', { class: 'pm-card-price' });
    var cardStock = h('span', { class: 'muted' });
    function paintCard() {
      var v = collect();
      var src = v.image || 'assets/img/logo.png';
      if (cardImg.getAttribute('src') !== src) cardImg.src = src;
      cardBadge.textContent = v.badge;
      cardBadge.hidden = !v.badge;
      cardName.textContent = v.title || 'Product name';
      cardDesc.textContent = v.desc;
      var first = v.variants.filter(function (x) { return x.price; })[0];
      cardPrice.textContent = v.mode === 'variants' ? (first ? first.price + ' (first pack)' : 'No price yet') : (v.price || 'No price yet');
      cardStock.textContent = !v.visible ? 'Hidden from store' : v.inStock ? 'In stock' : 'Out of stock';
    }
    ['input', 'change', 'click'].forEach(function (type) { form.addEventListener(type, paintCard); });
    paintCard();

    drawer.appendChild(h('nav', { class: 'pm-tabs', 'aria-label': 'Sections' }, tabs));
    drawer.appendChild(h('div', { class: 'pm-main' }, [body, h('aside', { class: 'pm-live', 'aria-label': 'Live preview' }, [
      h('div', { class: 'pm-card' }, [cardImg, cardBadge, cardName, cardDesc, cardPrice, cardStock])
    ])]));
    drawer.appendChild(h('footer', { class: 'pm-foot' }, [h('button', { type: 'button', class: 'btn', onclick: function () { close(); }, text: 'Cancel' }), saveBtn]));

    function text(el) { return el.value.replace(/\s+/g, ' ').trim(); }
    function mode() { return variantMode.checked ? 'variants' : 'single'; }

    function collect() {
      return {
        title: text(title), id: text(id).toLowerCase(), category: category.value, subCategory: category.value === 'discord' ? sub.value : '',
        badge: text(badge), desc: text(desc),
        features: features.value.split('\n').map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean),
        image: text(image), icon: text(iconInput), mode: mode(), price: text(price), priceUsd: text(priceUsd),
        variants: variantRows.map(function (r) { return { title: text(r.title), price: text(r.price), originalPrice: text(r.old), priceUsd: text(r.usd) }; }),
        inStock: stockSwitch.input.checked, visible: visibleSwitch.input.checked
      };
    }

    function validate(v) {
      var e = {}, i;
      if (!v.title) e.title = 'Enter a name for the product.';
      else if (v.title.length > LIMITS.title) e.title = 'Keep the name under ' + LIMITS.title + ' characters.';
      if (!v.id) e.id = 'Enter a product ID.';
      else if (!ID_RE.test(v.id)) e.id = 'Use lowercase letters, numbers and dashes only.';
      else if (isNew && state.data.products.some(function (x) { return x.id === v.id; })) e.id = 'This ID is already used by another product.';
      if (!v.category) e.category = 'Choose a category.';
      if (v.badge.length > LIMITS.badge) e.badge = 'Keep the badge under ' + LIMITS.badge + ' characters.';
      if (v.desc.length > LIMITS.desc) e.desc = 'Keep the description under ' + LIMITS.desc + ' characters.';
      if (v.features.length > LIMITS.features) e.features = 'Add at most ' + LIMITS.features + ' features.';
      else if (v.features.some(function (f) { return f.length > LIMITS.feature; })) e.features = 'Each feature must be under ' + LIMITS.feature + ' characters.';
      if (v.image && !IMAGE_RE.test(v.image)) e.image = 'Enter a link starting with https:// (or a path inside assets/).';
      else if (v.image.length > LIMITS.image) e.image = 'This link is too long.';
      if (!ICON_RE.test(v.icon)) e.icon = 'Use a lowercase icon name such as gamepad-2.';

      if (v.mode === 'single') {
        if (!v.price) e.price = 'Enter a price.';
        else if (!PRICE_RE.test(v.price)) e.price = 'Use a format like $15.00 or 16 TND.';
        else if (toMinor(v.price) <= 0) e.price = 'The price must be greater than zero.';
        e.priceUsd = usdError(v.priceUsd, v.price);
      } else {
        e.rows = [];
        var titles = {}, currencies = {};
        if (!v.variants.length) e.variants = 'Add at least one variant.';
        else if (v.variants.length > LIMITS.variants) e.variants = 'Add at most ' + LIMITS.variants + ' variants.';
        for (i = 0; i < v.variants.length; i++) {
          var r = v.variants[i], msg = '';
          if (!r.title) msg = 'Give this variant a name.';
          else if (titles[r.title.toLowerCase()]) msg = 'Two variants share the name "' + r.title + '".';
          else if (!PRICE_RE.test(r.price) || toMinor(r.price) <= 0) msg = 'Enter a price like $15.00 or 16 TND.';
          else if (r.originalPrice && (!PRICE_RE.test(r.originalPrice) || toMinor(r.originalPrice) <= 0)) msg = 'The old price must look like $20.00 or 20 TND.';
          else msg = usdError(r.priceUsd, r.price);
          if (r.title) titles[r.title.toLowerCase()] = true;
          if (PRICE_RE.test(r.price) && toMinor(r.price) > 0) currencies[currencyOf(r.price)] = true;
          e.rows.push(msg);
        }
        if (Object.keys(currencies).length > 1) e.variants = 'Use one currency for all variants.';
      }
      return e;
    }

    function hasErrors(e) {
      return Object.keys(e).some(function (k) { return k !== 'rows' && e[k]; }) || (e.rows || []).some(Boolean);
    }

    function paint(errors, all) {
      Object.keys(fields).forEach(function (name) { if (all || touched[name]) fields[name].setError(errors[name] || ''); });
      variantRows.forEach(function (r, i) { r.error.textContent = (all || r.touched) && errors.rows ? errors.rows[i] || '' : ''; });
      variantNote.textContent = (all || variantRows.some(function (r) { return r.touched; })) && errors.variants ? errors.variants : '';
    }

    function updateVariantsUi() {
      var v = collect(), label = startingLabel(v.variants);
      variantSummary.textContent = label ? 'The store card will show: ' + label : '';
      paint(validate(v), false);
    }

    function updateMode() {
      var variantsOn = mode() === 'variants';
      priceWrap.hidden = variantsOn;
      variantWrap.hidden = !variantsOn;
      if (variantsOn && !variantRows.length) addVariant();
      updateVariantsUi();
    }

    function updateSub() {
      var isDiscord = category.value === 'discord';
      subField.hidden = !isDiscord;
      if (!isDiscord) sub.value = '';
    }

    function updateDescCount() { descCount.textContent = text(desc).length + ' / ' + LIMITS.desc; }

    function updatePreview() {
      var url = text(image);
      previewImg.hidden = true;
      if (!url) { previewMsg.textContent = 'No image: the card will use the default logo.'; return; }
      if (!IMAGE_RE.test(url)) { previewMsg.textContent = 'Enter a valid image link to see a preview.'; return; }
      previewMsg.textContent = 'Loading preview…';
      previewImg.setAttribute('src', url);
    }
    previewImg.addEventListener('load', function () { previewImg.hidden = false; previewMsg.textContent = ''; });
    previewImg.addEventListener('error', function () { previewImg.hidden = true; previewMsg.textContent = 'This image could not be loaded. Check the link.'; });

    FIELD_ORDER.forEach(function (name) {
      var input = fields[name].input;
      input.addEventListener('input', function () { touched[name] = true; paint(validate(collect()), false); });
      input.addEventListener('blur', function () { touched[name] = true; paint(validate(collect()), false); });
    });
    title.addEventListener('input', function () { if (!idTouched) id.value = slugify(title.value); });
    id.addEventListener('input', function () { idTouched = true; });
    category.addEventListener('change', updateSub);
    desc.addEventListener('input', updateDescCount);
    image.addEventListener('input', function () { clearTimeout(previewTimer); previewTimer = setTimeout(updatePreview, 300); });
    singleMode.addEventListener('change', updateMode);
    variantMode.addEventListener('change', updateMode);

    function payload(v) {
      var body = {
        title: v.title, category: v.category, subCategory: v.subCategory, badge: v.badge, desc: v.desc, icon: v.icon, image: v.image,
        features: v.features, inStock: v.inStock, visible: v.visible
      };
      if (isNew) body.id = v.id;
      if (v.mode === 'single') {
        body.price = v.price;
        if (v.priceUsd) body.priceUsd = v.priceUsd;
      }
      else body.variants = v.variants.map(function (r) { var out = { title: r.title, price: r.price }; if (r.originalPrice) out.originalPrice = r.originalPrice; if (r.priceUsd) out.priceUsd = r.priceUsd; return out; });
      return body;
    }

    function focusFirstInvalid() {
      var bad = FIELD_ORDER.filter(function (n) { return fields[n].input.getAttribute('aria-invalid') === 'true'; })[0];
      if (bad) { fields[bad].input.focus(); return; }
      var row = variantRows.filter(function (r) { return r.error.textContent; })[0];
      if (row) row.title.focus();
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var values = collect(), errors = validate(values);
      paint(errors, true);
      if (hasErrors(errors)) { banner.textContent = 'Please fix the highlighted fields.'; focusFirstInvalid(); return; }
      banner.textContent = '';
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
      var request = isNew
        ? A.api('/api/admin/products', 'POST', payload(values))
        : A.api('/api/admin/products/' + encodeURIComponent(p.id), 'PUT', payload(values));
      request.then(function (saved) {
        replaceProduct(saved);
        A.refresh();
        A.toast(isNew ? 'Product created' : 'Changes saved');
        close(true);
      }).catch(function (err) {
        saveBtn.disabled = false;
        saveBtn.textContent = isNew ? 'Create product' : 'Save changes';
        if (err.message === 'unauthorized') return;
        if (/already exists/i.test(err.message)) { fields.id.setError('This ID is already used by another product.'); fields.id.input.focus(); return; }
        banner.textContent = err.message || 'Could not save the product. Please try again.';
      });
    });

    var snapshot;
    function isDirty() { return JSON.stringify(collect()) !== snapshot; }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      var items = Array.prototype.filter.call(drawer.querySelectorAll('button, input, select, textarea, a[href]'), function (el) { return !el.disabled && !el.hidden && !el.closest('[hidden]'); });
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    function close(force) {
      if (!force && isDirty()) {
        A.confirm({ title: 'Discard your changes?', message: 'Your edits to this product have not been saved.', confirmLabel: 'Discard changes', cancelLabel: 'Keep editing' }).then(function (yes) { if (yes) close(true); });
        return;
      }
      document.removeEventListener('keydown', onKey);
      overlay.classList.remove('open');
      drawer.classList.remove('open');
      document.body.classList.remove('pm-lock');
      setTimeout(function () { drawer.remove(); overlay.remove(); }, 220);
      if (opener && opener.focus) opener.focus();
    }
    overlay.addEventListener('click', function () { close(); });

    updateSub();
    updateMode();
    updateDescCount();
    updatePreview();
    snapshot = JSON.stringify(collect());

    host.appendChild(overlay);
    host.appendChild(drawer);
    document.body.classList.add('pm-lock');
    document.addEventListener('keydown', onKey);
    requestAnimationFrame(function () { overlay.classList.add('open'); drawer.classList.add('open'); });
    setTimeout(function () { title.focus(); }, 60);
  }

  A.views.products = productsView;
})();
