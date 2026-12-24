(function () {
  'use strict';

  var STORAGE_KEY = 'forest_currency';
  var OPTIONS = [
    { code: 'TND', short: 'TND', name: 'TND · Dinar tunisien' },
    { code: '$', short: 'USD', name: 'USD · Dollar ($)' }
  ];
  var MONEY = /\$\s?\d+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?\s?TND/gi;

  var rate = (window.FOREST_CONFIG && window.FOREST_CONFIG.usdToTnd) || 2.9;
  var current = 'TND';
  var listeners = [];
  var menus = [];

  try {
    if (localStorage.getItem(STORAGE_KEY) === '$') current = '$';
  } catch (e) {}

  function convertMinor(minor, from) {
    if (!from || from === current) return minor;
    return current === 'TND' ? Math.round(minor * rate / 50) * 50 : Math.round(minor / rate);
  }

  function format(minor, currency) {
    var value = minor / 100;
    if (currency === '$') return '$' + value.toFixed(2);
    var text = minor % 100 === 0 ? String(value) : value.toFixed(2);
    return currency ? text + ' ' + currency : text;
  }

  function unitMinor(amount, from, usd) {
    return current === '$' && usd ? Math.round(usd * 100) : convertMinor(Math.round(amount * 100), from);
  }

  function money(amount, from, qty, usd) {
    return format(unitMinor(amount, from, usd) * (qty || 1), from ? current : '');
  }

  function label(text, usdText) {
    if (current === '$' && usdText) text = (/^\s*from\s/i.test(text) ? 'From ' : '') + String(usdText).replace(/^\s*from\s+/i, '');
    return String(text == null ? '' : text).replace(MONEY, function (found) {
      var amount = parseFloat(found.match(/\d+(?:[.,]\d+)?/)[0].replace(',', '.'));
      return money(amount, /TND/i.test(found) ? 'TND' : '$');
    });
  }

  function total(items) {
    var sum = 0;
    items.forEach(function (i) {
      sum += unitMinor(i.amount, i.currency, i.usd) * i.qty;
    });
    return format(sum, current);
  }

  function refreshMenus() {
    var option = OPTIONS.filter(function (o) { return o.code === current; })[0];
    menus.forEach(function (menu) {
      menu.value.textContent = option.short;
      menu.items.forEach(function (item) {
        item.setAttribute('aria-checked', String(item.dataset.code === current));
      });
    });
  }

  function set(code) {
    if (code === current) return;
    current = code;
    try { localStorage.setItem(STORAGE_KEY, code); } catch (e) {}
    refreshMenus();
    listeners.forEach(function (fn) { fn(code); });
  }

  function createMenu() {
    var root = document.createElement('div');
    root.className = 'currency-menu';

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'currency-toggle';
    toggle.setAttribute('aria-haspopup', 'menu');
    toggle.setAttribute('aria-expanded', 'false');
    var value = document.createElement('span');
    toggle.appendChild(value);
    toggle.insertAdjacentHTML('beforeend', '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>');

    var list = document.createElement('div');
    list.className = 'currency-list';
    list.setAttribute('role', 'menu');

    var items = OPTIONS.map(function (option) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'currency-option';
      item.setAttribute('role', 'menuitemradio');
      item.dataset.code = option.code;
      item.textContent = option.name;
      item.addEventListener('click', function () {
        set(option.code);
        show(false);
        toggle.focus();
      });
      list.appendChild(item);
      return item;
    });

    function show(open) {
      root.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    }

    toggle.addEventListener('click', function () { show(!root.classList.contains('is-open')); });
    document.addEventListener('click', function (e) { if (!root.contains(e.target)) show(false); });
    root.addEventListener('focusout', function (e) { if (e.relatedTarget && !root.contains(e.relatedTarget)) show(false); });
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        show(false);
        toggle.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        show(true);
        var at = items.indexOf(document.activeElement);
        var step = e.key === 'ArrowDown' ? 1 : -1;
        items[at < 0 ? 0 : (at + step + items.length) % items.length].focus();
      }
    });

    root.appendChild(toggle);
    root.appendChild(list);
    menus.push({ value: value, items: items });
    refreshMenus();
    return root;
  }

  window.Currency = {
    code: function () { return current; },
    money: money,
    label: label,
    total: total,
    createMenu: createMenu,
    subscribe: function (fn) { listeners.push(fn); }
  };
})();
