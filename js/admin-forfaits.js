(function () {
  'use strict';

  var A = window.ForestAdmin;
  if (!A) return;
  var h = A.h;
  var productsView = A.views.products;
  var overviewView = A.views.overview;

  function forfaitsPanel() {
    var body = h('div', { class: 'ff-body' }, [h('p', { class: 'empty', text: 'Loading…' })]);
    var panel = h('section', { class: 'card-panel ff' }, [
      h('div', { class: 'card-head' }, [h('h2', { text: 'Internet forfaits' })]),
      body
    ]);

    A.api('/api/admin/forfaits').then(function (data) {
      var rows = data.items.map(function (item) {
        var gb = h('input', { inputmode: 'numeric', 'aria-label': item.name + ' GB' });
        var price = h('input', { inputmode: 'decimal', 'aria-label': item.name + ' price in TND' });
        gb.value = item.gb;
        price.value = item.price;
        return { id: item.id, name: item.name, gb: gb, price: price };
      });
      var save = h('button', { type: 'button', class: 'btn primary', text: 'Save forfaits' });
      save.addEventListener('click', function () {
        save.disabled = true;
        var items = rows.map(function (r) { return { id: r.id, gb: r.gb.value, price: r.price.value }; });
        A.api('/api/admin/forfaits', 'PUT', { items: items })
          .then(function (saved) {
            saved.items.forEach(function (item, i) { rows[i].gb.value = item.gb; rows[i].price.value = item.price; });
            A.toast('Forfaits saved');
          })
          .catch(A.fail)
          .then(function () { save.disabled = false; });
      });
      var head = h('div', { class: 'ff-row ff-head' }, [h('span', { text: 'Forfait' }), h('span', { text: 'GB' }), h('span', { text: 'Price (TND)' })]);
      body.replaceChildren.apply(body, [head].concat(rows.map(function (r) {
        return h('div', { class: 'ff-row' }, [h('strong', { text: r.name }), r.gb, r.price]);
      }), [save]));
    }).catch(function (err) {
      body.replaceChildren(h('p', { class: 'empty', text: 'Forfaits could not be loaded.' }));
      A.fail(err);
    });

    return panel;
  }

  function askCode() {
    var input = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Code', 'aria-label': 'Reset code' });
    var cancel = h('button', { type: 'button', class: 'btn', text: 'Cancel' });
    var confirm = h('button', { type: 'button', class: 'btn danger', text: 'Delete data' });
    var form = h('form', { class: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-title' }, [
      h('h2', { id: 'dlg-title', text: 'Reset orders and tickets?' }),
      h('p', { class: 'muted', text: 'All orders and support tickets will be permanently deleted. Download a backup first from the Status page.' }),
      input,
      h('div', { class: 'dlg-actions' }, [cancel, confirm])
    ]);
    var overlay = h('div', { class: 'dlg-overlay' }, [form]);
    var previous = document.activeElement;
    function dismiss() {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      if (previous && previous.focus) previous.focus();
    }
    function onKey(e) { if (e.key === 'Escape') dismiss(); }
    function submit(e) {
      e.preventDefault();
      if (!input.value || confirm.disabled) return input.focus();
      confirm.disabled = true;
      A.api('/api/admin/reset', 'POST', { code: input.value })
        .then(function () {
          dismiss();
          A.state.data.orders = [];
          A.state.data.tickets = [];
          A.state.stats = null;
          A.state.pulse = null;
          A.refresh();
          A.repaint();
          document.getElementById('refresh').click();
          A.toast('Orders and tickets deleted');
        })
        .catch(function (err) { confirm.disabled = false; A.fail(err); });
    }
    form.addEventListener('submit', submit);
    confirm.addEventListener('click', submit);
    cancel.addEventListener('click', dismiss);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    input.focus();
  }

  A.views.products = function () {
    var view = productsView();
    view.appendChild(forfaitsPanel());
    return view;
  };

  A.views.overview = function () {
    var view = overviewView();
    var button = h('button', { type: 'button', class: 'btn danger', text: 'Reset orders & tickets' });
    button.addEventListener('click', askCode);
    view.appendChild(h('div', { class: 'reset-zone' }, [button]));
    return view;
  };
})();
