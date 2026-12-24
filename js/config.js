window.FOREST_CONFIG = {
  apiBaseUrl: 'https://forest-store-api.onrender.com',
  discordInvite: 'https://discord.gg/Zh6n2mQDh7',
  discordClientId: '1553131920823689226',
  oauthRedirectUri: '',
  googleClientId: '605091258305-pdq9v1nffkuheugd01qupmm6bta4tnsh.apps.googleusercontent.com', // Google OAuth Client ID (public value)
  usdToTnd: 2.9,
  instagramUrl: 'https://www.instagram.com/med_rayen.2/',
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
