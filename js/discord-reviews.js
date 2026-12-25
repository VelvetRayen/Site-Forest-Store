(function () {
  const box = document.getElementById('discord-reviews');
  let last = '';

  function add(parent, tag, text) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  function empty(text) {
    box.textContent = '';
    add(box, 'p', text).className = 'discord-empty';
  }

  async function load() {
    try {
      const res = await Auth.request('/api/discord-reviews');
      if (!res.ok || !Array.isArray(res.data)) throw new Error('bad response');
      const snapshot = JSON.stringify(res.data.map(m => m.id));
      if (snapshot === last) return;
      last = snapshot;
      if (!res.data.length) return empty('No Discord reviews yet.');
      box.textContent = '';
      res.data.forEach(m => {
        const card = add(box, 'article');
        card.className = 'discord-msg';
        add(card, 'strong', m.title || m.author);
        if (m.text) add(card, 'div', m.text);
        m.images.forEach(url => {
          const img = add(card, 'img');
          img.src = url;
          img.alt = 'Review image';
          img.loading = 'lazy';
        });
        add(card, 'small', new Date(m.date).toLocaleString());
      });
    } catch (e) {
      if (!last) empty('Could not load Discord reviews. Trying again shortly.');
    }
  }

  load();
  setInterval(load, 30000);
})();
