// Single source of truth for the site's contact details, API location and Discord settings.
// oauthRedirectUri: leave empty to use <site>/login. Whatever is used must be listed under
// OAuth2 > Redirects in the Discord Developer Portal (add <site>/login and <site>/login.html).
window.FOREST_CONFIG = {
  apiBaseUrl: 'https://forest-store-api.onrender.com',
  discordInvite: 'https://discord.gg/akJzbRqeK',
  discordClientId: '1553131920823689226',
  oauthRedirectUri: '',
  phone: '+216 27966681',
  whatsappNumber: '+21625310421'
};

(function () {
  function apply() {
    var cfg = window.FOREST_CONFIG;
    document.querySelectorAll('a[href*="discord.gg/"]').forEach(function (a) {
      a.setAttribute('href', cfg.discordInvite);
    });
    document.querySelectorAll('[data-phone]').forEach(function (el) {
      el.textContent = cfg.phone;
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
