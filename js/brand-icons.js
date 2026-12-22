// Lucide 1.x ne fournit plus les icônes de marques : on les dessine nous-mêmes.
// À charger juste après le script Lucide.
(function () {
  var lucide = window.lucide;
  if (!lucide || !lucide.createIcons) return;

  var ICONS = {
    instagram: '<rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>',
    youtube: '<path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17"/><path d="m10 15 5-3-5-3z"/>',
    dribbble: '<circle cx="12" cy="12" r="10"/><path d="M19.13 5.09C15.22 9.14 10 10.44 2.25 10.94"/><path d="M21.75 12.84c-6.62-1.41-12.14 1-16.38 6.32"/><path d="M8.56 2.75c4.37 6 6 9.42 8 17.72"/>'
  };

  var original = lucide.createIcons;
  lucide.createIcons = function () {
    document.querySelectorAll('i[data-lucide]').forEach(function (el) {
      var name = el.getAttribute('data-lucide');
      if (!Object.prototype.hasOwnProperty.call(ICONS, name)) return;
      var holder = document.createElement('div');
      holder.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
      var svg = holder.firstChild;
      Array.prototype.forEach.call(el.attributes, function (a) {
        if (a.name !== 'data-lucide') svg.setAttribute(a.name, a.value);
      });
      svg.classList.add('lucide', 'lucide-' + name);
      el.replaceWith(svg);
    });
    return original.apply(this, arguments);
  };
})();
