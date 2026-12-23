let currentMethod = 'ooredoo';

function selectMethod(method) {
  if (currentMethod === method) return;
  currentMethod = method;

  const cards = document.querySelectorAll('.method-card');
  cards.forEach(card => {
    if(card.getAttribute('data-id') === method) {
      card.style.background = 'rgba(0,255,82,0.08)';
      card.style.borderColor = 'rgba(0,255,82,0.4)';
      card.querySelector('h4').style.color = '#fff';
      card.querySelector('span').style.color = '#00ff52';
      card.style.transform = 'scale(1.03)';
      setTimeout(() => card.style.transform = 'scale(1)', 200);
    } else {
      card.style.background = 'rgba(255,255,255,0.03)';
      card.style.borderColor = 'rgba(255,255,255,0.08)';
      card.querySelector('h4').style.color = '#fff';
      card.querySelector('span').style.color = '#9ca3af';
      card.style.transform = 'scale(1)';
    }
  });

  const calcBody = document.getElementById('calculator-body');
  calcBody.classList.remove('animate-transition');
  void calcBody.offsetWidth;
  calcBody.classList.add('animate-transition');

  const inputLabel = document.getElementById('input-label');
  const inputUnit = document.getElementById('input-unit');
  const resultLabel = document.getElementById('result-label');

  if (method === 'ooredoo') {
    inputLabel.textContent = 'Enter Amount (DT)';
    inputUnit.textContent = 'DT';
    resultLabel.textContent = 'Total Tax Amount';
  } else if (method === 'd17') {
    inputLabel.textContent = 'Enter Amount (DT)';
    inputUnit.textContent = 'DT';
    resultLabel.textContent = 'Total Tax Amount';
  } else if (method === 'binance') {
    inputLabel.textContent = 'Enter Amount (USDT)';
    inputUnit.textContent = 'USDT';
    resultLabel.textContent = 'Equivalent in TND';
  } else if (method === 'probot') {
    inputLabel.textContent = 'Enter Amount (DT)';
    inputUnit.textContent = 'K';
    resultLabel.textContent = 'Total with Probot Fee';
  }

  calculate();
}

function calculate() {
  const val = parseFloat(document.getElementById('calc-amount').value);
  const resultEl = document.getElementById('result-output');

  if (isNaN(val) || val <= 0) {
    resultEl.textContent = "0.00 " + (currentMethod === 'binance' ? 'TND' : 'DT');
    return;
  }

  let finalVal = 0;
  if (currentMethod === 'ooredoo') {
    finalVal = val / 0.75;
    resultEl.textContent = finalVal.toFixed(2) + " DT";
  } else if (currentMethod === 'd17') {
    finalVal = val / 0.98;
    resultEl.textContent = finalVal.toFixed(2) + " DT";
  } else if (currentMethod === 'binance') {
    finalVal = val * 3.6;
    resultEl.textContent = finalVal.toFixed(2) + " TND";
  } else if (currentMethod === 'probot') {
    finalVal = val + (val * 0.053);
    resultEl.textContent = finalVal.toFixed(2) + " k";
  }
}

function setAmount(val) {
  document.getElementById('calc-amount').value = val;
  calculate();
}

function copyResult() {
  const text = document.getElementById('result-output').innerText;
  if (!navigator.clipboard) return;
  navigator.clipboard.writeText(text).then(() => {
    const toast = document.getElementById('toast-notification');
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
  }).catch(() => {});
}

if (window.lucide) lucide.createIcons();

const menuBtn = document.getElementById('menu-btn');
const mobileMenu = document.getElementById('mobile-menu');
let menuOpen = false;

function setMenuOpen(open){
  menuOpen = open;
  mobileMenu.style.display = menuOpen ? 'flex' : 'none';
  if (menuBtn) {
    menuBtn.innerHTML = menuOpen
      ? '<i data-lucide="x" style="width:26px;height:26px;"></i>'
      : '<i data-lucide="menu" style="width:26px;height:26px;"></i>';
    if (window.lucide) lucide.createIcons();
  }
}
if (menuBtn) {
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenuOpen(!menuOpen);
  });
  mobileMenu.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => setMenuOpen(false));
  });
  document.addEventListener('click', (e) => {
    if (menuOpen && !mobileMenu.contains(e.target) && e.target !== menuBtn) {
      setMenuOpen(false);
    }
  });
}
const quickBtn = document.getElementById('quick-btn');
const quickMenu = document.getElementById('quick-menu');
if (quickBtn && quickMenu) {
  quickBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    quickMenu.classList.toggle('active');
  });
  document.addEventListener('click', (e) => {
    if (quickMenu.classList.contains('active') && !quickMenu.contains(e.target) && e.target !== quickBtn) {
      quickMenu.classList.remove('active');
    }
  });
}

document.getElementById('year').textContent = new Date().getFullYear();
if (window.lucide) lucide.createIcons();
