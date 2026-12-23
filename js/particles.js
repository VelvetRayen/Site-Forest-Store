// Background particles shared by the content pages.
(function () {
  'use strict';
  var canvas = document.getElementById('particles-canvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var particles = [];

  // The glow is drawn once; redrawing shadowBlur on every frame is expensive.
  var sprite = document.createElement('canvas');
  sprite.width = sprite.height = 46;
  var g = sprite.getContext('2d');
  g.fillStyle = g.shadowColor = '#00ff52';
  g.shadowBlur = 20;
  g.arc(23, 23, 6, 0, Math.PI * 2);
  g.fill();

  function init() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    var count = still ? 0 : Math.floor(canvas.width * canvas.height / 18000);
    particles = Array.from({ length: count }, function () {
      return {
        x: Math.random() * canvas.width, y: Math.random() * canvas.height,
        size: Math.random() * 2.5 + 0.5,
        vx: (Math.random() - 0.5) * 0.6, vy: (Math.random() - 0.5) * 0.6,
        alpha: Math.random() * 0.6 + 0.2
      };
    });
  }

  function frame() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(function (p) {
      p.x = (p.x + p.vx + canvas.width) % canvas.width;
      p.y = (p.y + p.vy + canvas.height) % canvas.height;
      var d = p.size * 46 / 6;
      ctx.globalAlpha = p.alpha;
      ctx.drawImage(sprite, p.x - d / 2, p.y - d / 2, d, d);
    });
    requestAnimationFrame(frame);
  }

  init();
  window.addEventListener('resize', init);
  if (!still) frame();
})();
