/* ---------- translations (English / Arabic) ---------- */
const translations = {
  en: {
    navHome: "Home",
    navRules: "Rules",
    navStore: "Store",
    navReviews: "Reviews",
    navFaq: "FAQ",
    loginDiscord: "Login",
    heroBadge: "The Premier Discord Marketplace in the MENA Region",
    heroDesc: "The Best Choose To You",
    joinDiscord: "Join Discord",
    buyNow: "Add to Panel",
    feat1Title: "Instant Delivery",
    feat1Desc: "Get your codes within seconds",
    feat2Title: "Secure Payments",
    feat2Desc: "100% safe transactions",
    feat3Title: "5 ans Experience",
    feat3Desc: "Premium Quality",
    aboutBadge: "About Us",
    aboutTitleTeam: "Team Of",
    aboutMainDesc: "Since its launch in 2021, Led by a skilled team of developers and designers, the store strives to become the Arab region’s premier destination for reliable and innovative Discord solutions",
    aboutUsSub: "About Us",
    aboutSubDesc: "With 5 ans of expertise in Discord development and digital product sales, our team blends a passion for tech with a deep understanding of online communities to deliver powerful, tailor-made solutions.",
    contactUs: "Contact Us",
    years: "Ans",
    statExp: "Experience",
    statClients: "Satisfied Customers",
    statBots: "Bots Developed",
    statProducts: "Products",
    advBadge: "Our Advantages",
    advTitle1: "Why are we",
    advTitle2: "your ideal choice ?",
    advSub: "We offer you a unique blend of technical expertise, boundless creativity and an unwavering commitment to exceeding your expectations.",
    servBadge: "What We Offer",
    servTitle1: "Our",
    servTitle2: "Services",
    servSub: "We provide everything you need to establish and manage a successful, thriving Discord community and for Your Social media.",
    payBadge: "Payments",
    payTitle1: "Secure",
    payTitle2: "Payments",
    paySub: "We Have Many Secure Payments .",
    liveOffers: "Live Offers",
    hotOffers: "Hot Offers",
    hotLimited: "Limited Time",
    hotFrom: "STARTING FROM",
    hotViewAll: "View All Offers",
    bannerSub: "Instant delivery on premium digital essentials. Live updates synced directly from our Discord bot!",
    qaStore: "Store",
    qaForfaits: "ForFaits",
    qaTax: "Tax",
    qaRules: "Rules",
    footerDesc: "Your premium digital marketplace for gaming and digital products. We provide instant delivery, secure payments, and 24/7 customer support.",
    quickLinks: "Quick Links",
    support: "Support",
    termsService: "Terms of Service",
    contactSub: "Have a question? Send us a message.",
    phEmail: "Enter your email",
    phMessage: "Enter your message",
    sendMessage: "Send Message",
    email: "Email",
    phone: "Phone",
    securePayments: "Secure Payments",
    allRights: "All rights reserved.",
    onlineStatus: "Online 24/7",
    instantDeliv: "Instant Delivery",
    secPayment: "Secure Payment",
    heroSub: "Digital Solutions & Services",
    words: ["Fast & Trust", "Top Quality", "Experience", "Trusted Expertise", "Community Approved"],
    features: [
      { icon: 'layers', title: 'Tailored Digital Solutions', desc: 'We engineer custom systems engineered specifically to match your brand identity, community workflow, and business goals.' },
      { icon: 'lock', title: 'Enterprise-Grade Security', desc: 'Built with bulletproof code architectures and hosted on ultra-secure infrastructure ensuring maximum uptime and data integrity.' },
      { icon: 'headphones', title: 'Dedicated 24/7 Support', desc: 'Our specialized technical team provides rapid-response assistance around the clock to keep your services running flawlessly.' },
      { icon: 'rocket', title: 'Instant Service Delivery', desc: 'Automated fulfillment workflows guarantee instant processing and immediate deployment for all your digital purchases.' },
      { icon: 'palette', title: 'Exclusive Visual Design', desc: 'Custom-crafted server graphics, branded emojis, and tailor-made sticker packs to elevate your community presence.' },
      { icon: 'cpu', title: 'High-Performance Engine', desc: 'Optimized algorithms delivering ultra-fast execution, low latency, and smooth performance under heavy community traffic.' }
    ],
    services: [
      { icon: 'gamepad-2', title: 'Gaming & Subscriptions', desc: 'Instant delivery on gaming currencies (Free Fire Diamonds, PUBG UC, eFootball Coins ....) and GTA keys.', badge: 'Best Seller' },
      { icon: 'tv', title: 'Streaming Accounts', desc: 'Premium accounts and subscriptions for Netflix, Spotify, and top entertainment platforms with instant delivery.', badge: 'Hot' },
      { icon: 'wifi', title: 'Telecom & Ooredoo Forfaits', desc: 'Fast and secure recharge options and internet forfaits for Ooredoo and Tunisie Telecom directly.', badge: 'Popular' },
      { icon: 'users', title: 'Social Media Growth', desc: 'Boost your presence with real, high-quality followers, likes, and views for Instagram and TikTok.', badge: 'New' },
      { icon: 'bot', title: 'Custom Discord Bots', desc: 'Tailored automation, moderation, economy systems, and ticket bots built specifically for your server needs.', badge: 'Best Seller' },
      { icon: 'settings-2', title: 'Server Setup & Design', desc: 'Complete high-end Discord server structure with optimized permissions, advanced security, and aesthetic role hierarchy.', badge: null },
      { icon: 'server', title: '24/7 Bot Hosting', desc: 'High-availability, low-latency, and secure hosting solutions to guarantee your bots stay online without interruptions.', badge: null }
    ],
    steps: [
      { logo: 'https://www.thd.tn/wp-content/uploads/2019/12/1200x630wa-1000x600.png', title: 'D17', desc: 'Fast and secure payment via La Poste Tunisienne mobile app.', badge: 'Tunisia' },
      { logo: 'https://e7.pngegg.com/pngimages/385/840/png-clipart-burma-ooredoo-kuwait-ooredoo-myanmar-telecommunication-business-text-people-thumbnail.png', title: 'Ooredoo', desc: 'Instant recharge and balance transfer for Ooredoo users.', badge: 'Tunisia' },
      { logo: 'https://cdn.simpleicons.org/binance/F0B90B', title: 'Binance Pay', desc: 'Global, instant crypto payments with zero transaction fees.', badge: 'Crypto' },
      { logo: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR1GWICwKOFZbYmIw5OqrZ8E9UoDBwmgcxu0pjaUQpDBmHdWkUn-dRiQuLa&s=10', title: 'ProBot Credits', desc: 'Direct payment using your Discord ProBot credit balance.', badge: 'Discord' },
      { logo: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSYpVadWU3ewOs8WnBvGj34q0Im8SDCLbZihXJjbO_42HyDlpt9cG5-RszD&s=10', title: 'Flouci', desc: 'Quick and safe payments via Flouci digital wallet.', badge: 'Tunisia' }
    ]
  },
  ar: {
    navHome: "الرئيسية",
    navRules: "القوانين",
    navStore: "المتجر",
    navReviews: "التقييمات",
    navFaq: "الأسئلة الشائعة",
    loginDiscord: "تسجيل الدخول",
    heroBadge: "المتجر الأول لبوتات ديسكورد والخدمات الرقمية في الوطن العربي",
    heroDesc: "الخيار الأفضل والأنسب لك دائماً",
    joinDiscord: "دخول سيرفر ديسكورد",
    buyNow: "أضف إلى اللوحة",
    feat1Title: "تسليم فوري",
    feat1Desc: "احصل على طلبك خلال ثوانٍ معدودة",
    feat2Title: "دفع آمن 100%",
    feat2Desc: "معاملات مالية مشفرة وآمنة تماماً",
    feat3Title: "خبرة 5 سنوات",
    feat3Desc: "جودة عالية وجودة مضمونة",
    aboutBadge: "من نحن",
    aboutTitleTeam: "فريق عمل",
    aboutMainDesc: "منذ انطلاقنا عام 2021، ويسعى متجرنا بقيادة نخبة من المطورين والمصممين لتوفير أفضل الحلول الرقمية وبوتات الديسكورد المبتكرة والآمنة في العالم العربي.",
    aboutUsSub: "نبذة عنا",
    aboutSubDesc: "مع أكثر من 5 سنوات من الخبرة في تطوير البوتات والخدمات الرقمية، يجمع فريقنا بين الشغف التقني والفهم العميق لاحتياجات المجتمعات الرقمية لتسليم أفضل الحلول المخصصة.",
    contactUs: "تواصل معنا",
    years: "سنوات",
    statExp: "سنوات خبرة",
    statClients: "عميل سعيد",
    statBots: "بوت تم تطويره",
    statProducts: "منتج رقمي",
    advBadge: "مميزاتنا",
    advTitle1: "لماذا نحن",
    advTitle2: "خيارك الأفضل والأنسب ؟",
    advSub: "نقدم لك مزيجاً فريداً من الخبرة التقنية، الإبداع غير المحدود والالتزام التام بتجاوز توقعاتك.",
    servBadge: "ماذا نقدم",
    servTitle1: "خدماتنا",
    servTitle2: "المميزة",
    servSub: "نوفر كل ما تحتاجه لتأسيس وإدارة مجتمع ديسكورد ناجح ومتكامل بالإضافة لخدمات وسائل التواصل الاجتماعي.",
    payBadge: "طرق الدفع",
    payTitle1: "وسائل دفع",
    payTitle2: "آمنة ومتنوعة",
    paySub: "نوفر لك العديد من وسائل الدفع المحلية والدولية الآمنة.",
    liveOffers: "العروض الحية",
    hotOffers: "العروض الساخنة",
    hotLimited: "لفترة محدودة",
    hotFrom: "ابتداءً من",
    hotViewAll: "عرض كل العروض",
    bannerSub: "تسليم فوري ومباشر لأفضل المنتجات الرقمية، تحديثات مباشرة ومزامنة مع بوت الديسكورد!",
    qaStore: "المتجر",
    qaForfaits: "العروض",
    qaTax: "الضرائب",
    qaRules: "القوانين",
    footerDesc: "وجهتك الرقمية الأولى لشراء أحدث المنتجات والخدمات. نوفر تسليماً فورياً ودفعاً آمناً مع دعم فني متواصل على مدار الساعة.",
    quickLinks: "روابط سريعة",
    support: "الدعم الفني",
    termsService: "شروط الخدمة",
    contactSub: "هل لديك سؤال؟ أرسل لنا رسالة مباشرة.",
    phEmail: "أدخل بريدك الإلكتروني",
    phMessage: "أدخل رسالتك هنا",
    sendMessage: "إرسال الرسالة",
    email: "البريد الإلكتروني",
    phone: "الهاتف",
    securePayments: "دفع آمن ومضمون",
    allRights: "جميع الحقوق محفوظة.",
    onlineStatus: "متواجدون 24/7",
    instantDeliv: "تسليم فوري",
    secPayment: "دفع آمن",
    heroSub: "حلول وخدمات رقمية متكاملة",
    words: ["سرعة وثقة", "أعلى جودة", "خبرة طويلة", "خدمة موثوقة", "معتمد من المجتمع"],
    features: [
      { icon: 'layers', title: 'حلول رقمية مخصصة', desc: 'نطور أنظمة مخصصة بالكامل لتناسب هوية براندك، وبنية مجتمعك وأهداف عملك.' },
      { icon: 'lock', title: 'أمان عالي المستوى', desc: 'أنظمة مبرمجة بأعلى معايير الأمان ومستضافة على سيرفرات فائقة السرعة والحماية.' },
      { icon: 'headphones', title: 'دعم فني 24/7', desc: 'فريقنا التقني المتخصص متواجد على مدار الساعة للرد على استفساراتك وحل أي مشكلة فوراً.' },
      { icon: 'rocket', title: 'تسليم تلقائي فوري', desc: 'أنظمة تنفيذ آلية تضمن لك الحصول على طلباتك والخدمات فور إتمام عملية الشراء.' },
      { icon: 'palette', title: 'تصاميم وإيموجيات حصرية', desc: 'تصاميم احترافية لسيرفرك، إيموجيات وملصقات مخصصة لترقية مظهر مجتمعك.' },
      { icon: 'cpu', title: 'أداء عالي وسريع', desc: 'خوارزميات برمجية محسنة تضمن سرعة الاستجابة وعدم انقطاع الخدمة تحت أي ضغط.' }
    ],
    services: [
      { icon: 'gamepad-2', title: 'ألعاب واشتراكات', desc: 'شحن فوري لعملات الألعاب (جواهر فري فاير، شدات ببجي، كوينز إيفوتبول...) ومفاتيح GTA.', badge: 'الأكثر مبيعاً' },
      { icon: 'tv', title: 'حسابات ستريمينج', desc: 'حسابات واشتراكات بريميوم لـ Netflix, Spotify وأحدث منصات الترفيه بتسليم فوري.', badge: 'عروض حارة' },
      { icon: 'wifi', title: 'عروض وإنترنت أوريدو', desc: 'خدمات شحن وتفعيل فورية لباقات الإنترنت لرصيد أوريدو وتونس اتصالات مباشرة.', badge: 'شائع' },
      { icon: 'users', title: 'دعم حسابات التواصل', desc: 'زيادة المتابعين، اللايكات والمشاهدات لحساباتك على إنستغرام وتيك توك بجودة عالية.', badge: 'جديد' },
      { icon: 'bot', title: 'بوتات ديسكورد مخصصة', desc: 'برمجة بوتات حماية، إدارية، اقتصاد، وتذاكر مخصصة بالكامل حسب احتياجات سيرفرك.', badge: 'الأكثر مبيعاً' },
      { icon: 'settings-2', title: 'تجهيز وتصميم السيرفرات', desc: 'بناء وتجهيز سيرفرات الديسكورد بالكامل مع ضبط الصلاحيات والرتب والحماية القصوى.', badge: null },
      { icon: 'server', title: 'استضافة بوتات 24/7', desc: 'استضافات سريعة وآمنة لضمان بقاء بوتاتك شغالة أونلاين بدون أي انقطاع.', badge: null }
    ],
    steps: [
      { logo: 'https://www.thd.tn/wp-content/uploads/2019/12/1200x630wa-1000x600.png', title: 'D17', desc: 'دفع سريع وآمن عبر تطبيق البريد التونسي للهاتف.', badge: 'تونس' },
      { logo: 'https://e7.pngegg.com/pngimages/385/840/png-clipart-burma-ooredoo-kuwait-ooredoo-myanmar-telecommunication-business-text-people-thumbnail.png', title: 'Ooredoo', desc: 'شحن ورصيد فوري لمستخدمي شريحة أوريدو.', badge: 'تونس' },
      { logo: 'https://cdn.simpleicons.org/binance/F0B90B', title: 'Binance Pay', desc: 'دفع بالعملات الرقمية بدون أي عمولات إضافية.', badge: 'كريبتو' },
      { logo: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR1GWICwKOFZbYmIw5OqrZ8E9UoDBwmgcxu0pjaUQpDBmHdWkUn-dRiQuLa&s=10', title: 'ProBot Credits', desc: 'دفع مباشر باستخدام كريدت بروبوت في الديسكورد.', badge: 'ديسكورد' },
      { logo: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSYpVadWU3ewOs8WnBvGj34q0Im8SDCLbZihXJjbO_42HyDlpt9cG5-RszD&s=10', title: 'Flouci', desc: 'دفع سريع وآمن عن طريق المحفظة الرقمية فلوسي.', badge: 'تونس' }
    ]
  }
};

/* ---------- language state ---------- */
// One language key for the whole site (migrates the older per-page keys).
let currentLang = ['en', 'ar'].find(l => l === localStorage.getItem('forest_lang')) ||
  ['en', 'ar'].find(l => l === localStorage.getItem('site_lang')) ||
  ['en', 'ar'].find(l => l === localStorage.getItem('app_lang')) || 'en';

/* ---------- apply language ---------- */
function setLanguage(lang) {
  currentLang = lang;
  localStorage.setItem('forest_lang', lang);

  const isAr = lang === 'ar';
  document.documentElement.lang = lang;
  document.documentElement.dir = isAr ? 'rtl' : 'ltr';

  const langText = document.getElementById('lang-text');
  const langTextMobile = document.getElementById('lang-text-mobile');
  if (langText) langText.textContent = isAr ? 'EN' : 'AR';
  if (langTextMobile) langTextMobile.textContent = isAr ? 'EN' : 'AR';

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (translations[lang][key]) {
      el.textContent = translations[lang][key];
    }
  });

  document.querySelectorAll('[data-i18n-ph]').forEach(el => {
    const key = el.getAttribute('data-i18n-ph');
    if (translations[lang][key]) {
      el.placeholder = translations[lang][key];
    }
  });

  const featuresGrid = document.getElementById('features-grid');
  if (featuresGrid) {
    featuresGrid.innerHTML = translations[lang].features.map(f => `
      <div class="card-hover" style="background:rgba(255,255,255,.03); border:1px solid rgba(255,255,255,.06); border-radius:16px; padding:24px;">
        <div class="icon-box" style="margin-bottom:16px;"><i data-lucide="${f.icon}" style="width:24px;height:24px;"></i></div>
        <h3 style="color:#fff; font-weight:700; font-size:18px; margin:0 0 8px;">${f.title}</h3>
        <p style="color:#8b93a1; font-size:14px; line-height:1.7; margin:0;">${f.desc}</p>
      </div>
    `).join('');
  }

  const servicesGrid = document.getElementById('services-grid');
  if (servicesGrid) {
    servicesGrid.innerHTML = translations[lang].services.map(s => `
      <div class="card-hover" style="position:relative; background:rgba(255,255,255,.02); border:1px solid rgba(255,255,255,.08); border-radius:20px; padding:28px; overflow:hidden;">
        ${s.badge ? `<span style="position:absolute; top:20px; ${isAr ? 'left:20px;' : 'right:20px;'} background:rgba(0,255,82,.12); border:1px solid rgba(0,255,82,.3); color:var(--green-a); font-size:11px; font-weight:800; padding:4px 12px; border-radius:9999px; text-transform:uppercase; letter-spacing:0.05em; box-shadow: 0 0 10px rgba(0,255,82,0.2);">${s.badge}</span>` : ''}
        <div style="width:52px; height:52px; border-radius:14px; background:linear-gradient(135deg, rgba(38,239,0,.2), rgba(21,128,61,.1)); border:1px solid rgba(0,255,82,.3); display:flex; align-items:center; justify-content:center; color:var(--green-a); margin-bottom:20px; box-shadow: 0 0 15px rgba(0,255,82,0.15);">
          <i data-lucide="${s.icon}" style="width:26px;height:26px;"></i>
        </div>
        <h3 style="color:#fff; font-weight:800; font-size:20px; margin:0 0 8px 0; letter-spacing:-0.02em;">${s.title}</h3>
        <p style="color:#9ca3af; font-size:14px; line-height:1.6; margin:0;">${s.desc}</p>
      </div>
    `).join('');
  }

  const stepsGrid = document.getElementById('steps-grid');
  if (stepsGrid) {
    stepsGrid.innerHTML = translations[lang].steps.map(s => `
      <div class="card-hover" style="position:relative; background:rgba(255,255,255,.03); border:1px solid rgba(0,255,82,.15); border-radius:20px; padding:28px; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; transition:all 0.3s ease;">
        ${s.badge ? `<span style="position:absolute; top:18px; ${isAr ? 'left:18px;' : 'right:18px;'} background:rgba(0,255,82,.1); border:1px solid rgba(0,255,82,.3); color:var(--green-a); font-size:10px; font-weight:800; padding:4px 10px; border-radius:9999px; text-transform:uppercase; letter-spacing:0.05em;">${s.badge}</span>` : ''}
        <div>
          <div style="width:60px; height:60px; border-radius:16px; background:rgba(10, 13, 10, 0.8); border:1px solid rgba(0,255,82,.3); display:flex; align-items:center; justify-content:center; padding:10px; margin-bottom:20px; box-shadow: 0 0 15px rgba(0,255,82,0.15);">
            <img src="${s.logo}" alt="${s.title}" style="max-width:100%; max-height:100%; object-fit:contain;" onerror="this.onerror=null; this.src='https://cdn-icons-png.flaticon.com/512/893/893081.png';" />
          </div>
          <h3 style="color:#fff; font-weight:800; font-size:20px; margin:0 0 8px 0; letter-spacing:-0.02em;">${s.title}</h3>
          <p style="color:#9ca3af; font-size:13px; line-height:1.6; margin:0;">${s.desc}</p>
        </div>
        <div style="margin-top:20px; display:flex; align-items:center; gap:6px; color:var(--green-a); font-size:12px; font-weight:700;">
          <i data-lucide="shield-check" style="width:14px; height:14px;"></i>
          <span>${isAr ? 'بوابة مشفرة وموثوقة' : 'Verified Gateway'}</span>
        </div>
      </div>
    `).join('');
  }

  if (window.lucide) lucide.createIcons();
}

/* ---------- language toggle buttons ---------- */
document.getElementById('lang-toggle-btn').addEventListener('click', () => {
  setLanguage(currentLang === 'en' ? 'ar' : 'en');
});
document.getElementById('lang-toggle-btn-mobile').addEventListener('click', () => {
  setLanguage(currentLang === 'en' ? 'ar' : 'en');
});
