(() => {
  const $ = id => document.getElementById(id);
  const modal = $('order-modal'), box = modal.querySelector('.coupon-box'), side = modal.querySelector('.checkout-side');
  const steps = [...modal.querySelectorAll('.step')], total = $('side-total'), applied = $('coupon-total');
  const phone = matchMedia('(max-width:640px)');
  const show = n => steps.forEach((s, i) => {
    s.classList.toggle('open', i === n);
    s.querySelector('.step-body').hidden = i !== n;
    s.querySelector('.step-head b').textContent = i < n ? '✓' : i + 1;
  });
  const place = () => phone.matches ? $('coupon-slot').append(box) : side.prepend(box);
  phone.addEventListener('change', place);
  place();
  modal.addEventListener('click', e => {
    const b = e.target.closest('[data-step]');
    if (b) show(+b.dataset.step);
  });
  let wasOpen = false;
  new MutationObserver(() => {
    const open = modal.classList.contains('active');
    if (open && !wasOpen) show($('variants-container').style.display === 'none' ? 1 : 0);
    wasOpen = open;
  }).observe(modal, { attributes: true, attributeFilter: ['class'] });

  const sync = () => total.textContent = (applied.hidden ? $('modal-product-price') : applied.querySelector('b')).textContent;
  new MutationObserver(sync).observe($('modal-product-price'), { childList: true });

  const confetti = () => {
    const r = $('coupon-apply').getBoundingClientRect();
    for (let i = 0; i < 28; i++) {
      const d = document.createElement('i'), a = i / 28 * 6.283, l = 40 + Math.random() * 70;
      d.className = 'cf';
      d.style.cssText = `left:${r.x + r.width / 2}px;top:${r.y + r.height / 2}px;background:${['#26ef00', '#00ff52', '#ffd23f', '#fff'][i % 4]};--x:${Math.cos(a) * l}px;--y:${Math.sin(a) * l}px`;
      document.body.append(d);
      setTimeout(() => d.remove(), 900);
    }
  };
  const countDown = (from, to) => {
    const num = s => parseFloat((s.match(/\d+(\.\d+)?/) || [0])[0]);
    const a = num(from), b = num(to), start = performance.now();
    const step = now => {
      if (applied.hidden) return sync();
      const p = Math.min(1, Math.max(0, (now - start) / 800));
      total.textContent = p < 1 ? to.replace(/\d+(\.\d+)?/, (a + (b - a) * p).toFixed(2)) : to;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  new MutationObserver(() => {
    const msg = $('coupon-msg');
    box.classList.remove('ok', 'bad');
    if (msg.textContent) {
      box.classList.remove('loading');
      void box.offsetWidth;
      const ok = msg.className !== 'error';
      box.classList.add(ok ? 'ok' : 'bad');
      if (ok) {
        confetti();
        countDown(applied.querySelector('s').textContent, applied.querySelector('b').textContent);
        return;
      }
    }
    sync();
  }).observe($('coupon-msg'), { childList: true });

  const loading = () => {
    if ($('coupon-code').value.trim() && Auth.getUser()) box.classList.add('loading');
  };
  $('coupon-apply').addEventListener('click', loading);
  $('coupon-code').addEventListener('keydown', e => e.key === 'Enter' && loading());
})();
