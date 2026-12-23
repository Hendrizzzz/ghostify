/* Page copy. Plain words. No trademarks in the product name ("for Instagram"
   wording only), no mobile-support claims, no "hack / bypass / spy". */

export type Section = { h: string; p?: string[]; ul?: string[] };

export type Ui = {
  getFree: string;
  free: string;
  pro: string;
  perYear: string;
  once: string;
  founderName: string;
  yearlyName: string;
  lifetimeName: string;
  founderLine: string;
  comingSoon: string;
  buy: string;
  checkoutNote: string;
  refundLine: string;
  notAffiliated: string;
  freeIncludes: string;
  proIncludes: string;
  plansTitle: string;
  related: string;
};

export const UI: Record<'en' | 'es' | 'id' | 'pt', Ui> = {
  en: {
    getFree: 'Get the free extension',
    free: 'Free',
    pro: 'Pro',
    perYear: 'a year',
    once: 'one time',
    yearlyName: 'Pro yearly',
    lifetimeName: 'Pro lifetime',
    founderName: 'Founder lifetime',
    founderLine: 'Founder price: the first 300 buyers or the first 21 days, whichever comes first.',
    comingSoon: 'Ghostify Pro is not on sale yet. Prices are shown so you know what to expect.',
    buy: 'Buy on Gumroad',
    checkoutNote:
      'Payment and taxes are handled by Gumroad. A regional price is shown at checkout where one applies.',
    refundLine: '14-day refund, no questions asked.',
    notAffiliated: 'Not affiliated with Meta, WhatsApp, Telegram, TikTok, or LinkedIn.',
    freeIncludes: 'Hide Seen, Typing, and Story views on Instagram, Facebook, and Messenger.',
    proIncludes:
      'Everything in Free, plus WhatsApp Web, Telegram Web, LinkedIn (beta), your rules, a reply queue, unsent text recovery, follower insights, personal stats, and screen privacy.',
    plansTitle: 'Plans',
    related: 'More',
  },
  es: {
    getFree: 'Obtén la extensión gratis',
    free: 'Gratis',
    pro: 'Pro',
    perYear: 'al año',
    once: 'pago único',
    yearlyName: 'Pro anual',
    lifetimeName: 'Pro de por vida',
    founderName: 'De por vida (fundador)',
    founderLine:
      'Precio fundador: los primeros 300 compradores o los primeros 21 días, lo que ocurra primero.',
    comingSoon:
      'Ghostify Pro aún no está a la venta. Mostramos los precios para que sepas qué esperar.',
    buy: 'Comprar en Gumroad',
    checkoutNote:
      'Gumroad gestiona el pago y los impuestos. Si hay un precio regional, lo verás al pagar.',
    refundLine: 'Reembolso de 14 días, sin preguntas.',
    notAffiliated: 'No afiliado a Meta, WhatsApp, Telegram, TikTok ni LinkedIn.',
    freeIncludes:
      'Oculta Visto, Escribiendo y vistas de historias en Instagram, Facebook y Messenger.',
    proIncludes:
      'Todo lo gratis, más WhatsApp Web, Telegram Web, LinkedIn (beta), tus reglas, cola de respuestas, recuperación de texto eliminado, datos de seguidores, estadísticas personales y privacidad de pantalla.',
    plansTitle: 'Planes',
    related: 'Más',
  },
  id: {
    getFree: 'Dapatkan ekstensi gratis',
    free: 'Gratis',
    pro: 'Pro',
    perYear: 'per tahun',
    once: 'sekali bayar',
    yearlyName: 'Pro tahunan',
    lifetimeName: 'Pro seumur hidup',
    founderName: 'Seumur hidup (pendiri)',
    founderLine: 'Harga pendiri: 300 pembeli pertama atau 21 hari pertama, mana yang lebih dulu.',
    comingSoon: 'Ghostify Pro belum dijual. Harga ditampilkan agar kamu tahu apa yang akan datang.',
    buy: 'Beli di Gumroad',
    checkoutNote:
      'Pembayaran dan pajak diurus Gumroad. Harga regional muncul saat pembayaran jika berlaku.',
    refundLine: 'Uang kembali 14 hari, tanpa pertanyaan.',
    notAffiliated: 'Tidak berafiliasi dengan Meta, WhatsApp, Telegram, TikTok, atau LinkedIn.',
    freeIncludes:
      'Sembunyikan Dilihat, Mengetik, dan tayangan Story di Instagram, Facebook, dan Messenger.',
    proIncludes:
      'Semua fitur gratis, plus WhatsApp Web, Telegram Web, LinkedIn (beta), aturanmu sendiri, antrean balasan, pemulihan teks yang ditarik, wawasan pengikut, statistik pribadi, dan privasi layar.',
    plansTitle: 'Paket',
    related: 'Lainnya',
  },
  pt: {
    getFree: 'Baixe a extensão grátis',
    free: 'Grátis',
    pro: 'Pro',
    perYear: 'por ano',
    once: 'pagamento único',
    yearlyName: 'Pro anual',
    lifetimeName: 'Pro vitalício',
    founderName: 'Vitalício (fundador)',
    founderLine:
      'Preço de fundador: os primeiros 300 compradores ou os primeiros 21 dias, o que vier primeiro.',
    comingSoon:
      'O Ghostify Pro ainda não está à venda. Mostramos os preços para você saber o que esperar.',
    buy: 'Comprar no Gumroad',
    checkoutNote:
      'O Gumroad cuida do pagamento e dos impostos. Um preço regional aparece no checkout quando houver.',
    refundLine: 'Reembolso de 14 dias, sem perguntas.',
    notAffiliated: 'Sem afiliação com Meta, WhatsApp, Telegram, TikTok ou LinkedIn.',
    freeIncludes:
      'Oculte Visto, Digitando e visualizações de stories no Instagram, Facebook e Messenger.',
    proIncludes:
      'Tudo do grátis, mais WhatsApp Web, Telegram Web, LinkedIn (beta), suas regras, fila de respostas, recuperação de texto apagado, dados de seguidores, estatísticas pessoais e privacidade de tela.',
    plansTitle: 'Planos',
    related: 'Mais',
  },
};

export type DocPage = {
  ui: Ui;
  h1: string;
  lede: string;
  sections: Section[];
  plans?: boolean;
  storeCta?: boolean;
  links?: { label: string; href: string }[];
};

const KEYWORD_FOOT: Section = {
  h: 'Good to know',
  ul: [
    'It works in desktop browsers on the web versions of the apps.',
    'A platform can change at any time and break a switch. Every switch is checked by hand and dated on the status page.',
    'Free Ghostify has no account and collects nothing.',
  ],
};

const STATUS_LINK = { label: 'Check the status page', href: '/status' };

export const DOCS: Record<string, DocPage> = {
  '/pro': {
    ui: UI.en,
    h1: 'Ghostify Pro',
    lede: 'The free extension stays free. Pro adds more apps and more control, for people who want them.',
    plans: true,
    sections: [
      {
        h: 'What Pro adds',
        ul: [
          'WhatsApp Web: read without blue ticks, hide typing, and more.',
          'Telegram Web: read, typing, and online signals.',
          'LinkedIn (beta, opt-in): Seen and Typing, with a warning before you turn it on.',
          'Your rules: choose who gets Seen, and switch Ghostify on or off by time of day.',
          'Reply queue: chats you read and have not answered yet, across apps.',
          'Unsent message recovery: keeps the text on your device for 7 days.',
          'Follower insights for Instagram: you start it, it runs slowly and only reads.',
          'Personal stats, kept on your device.',
          'Screen privacy: blur the page, a panic key, and a PIN lock.',
        ],
      },
      {
        h: 'What stays free',
        p: [
          'Hiding Seen, Typing, and Story views on Instagram, Facebook, and Messenger stays free, with the same features it has today.',
        ],
      },
      {
        h: 'Kept simple and safe',
        ul: [
          'Your messages, stats, and lists never leave your browser.',
          'No bulk sending, no auto-follow, no mass unfollow.',
          'Pro never changes what the free extension does.',
        ],
      },
    ],
    links: [
      { label: 'Pricing', href: '/pricing' },
      { label: 'Privacy', href: '/privacy' },
      { label: 'Refunds', href: '/refunds' },
    ],
  },
  '/pricing': {
    ui: UI.en,
    h1: 'Pricing',
    lede: 'Ghostify is free. Pro is optional.',
    plans: true,
    sections: [
      {
        h: 'Common questions',
        p: [
          'Yearly renews each year. You can cancel any time in Gumroad, and Pro stays on until the year ends.',
          'Lifetime and Founder lifetime are paid once and include all Pro modules, now and later.',
          'Your license works in up to 3 browsers. You can release a device in the Pro hub when you change browsers.',
        ],
      },
    ],
    links: [
      { label: 'What Pro adds', href: '/pro' },
      { label: 'Refunds', href: '/refunds' },
    ],
  },
  '/refunds': {
    ui: UI.en,
    h1: 'Refunds',
    lede: '14 days, no questions asked.',
    sections: [
      {
        h: 'How it works',
        ul: [
          'Ask within 14 days of buying. Use the refund link in your Gumroad receipt, or email us from the address on your receipt.',
          'The refund goes back to the way you paid.',
          'Pro turns off in your browser the next time it checks your license, usually within a day. Free Ghostify keeps working.',
        ],
      },
      {
        h: 'Need help?',
        p: ['Open a help request on GitHub or email us. We reply within 48 hours.'],
      },
    ],
    links: [{ label: 'Pricing', href: '/pricing' }],
  },
  '/privacy': {
    ui: UI.en,
    h1: 'Privacy',
    lede: 'Your messages stay in your browser.',
    sections: [
      {
        h: 'Free Ghostify',
        ul: [
          'No account. No analytics inside the extension. It collects nothing.',
          'It reads page requests inside your browser to hold the signals you switch off. Nothing is sent to us.',
        ],
      },
      {
        h: 'Ghostify Pro',
        ul: [
          'Pro sends three things to our license service: your license key, a random device ID, and a device label such as “Chrome on Windows”.',
          'Message text, stats, follower lists, and downloads stay in your browser. They are never sent to us.',
          'Unsent message recovery keeps text on your device for 7 days, then deletes it.',
          'You can export or delete everything Pro keeps, from the Pro hub.',
          'The only network calls are to the license service and to a signed list of fixes (short text and on/off switches, no code).',
        ],
      },
      {
        h: 'Payments',
        p: [
          'Gumroad takes your payment and handles taxes. We see only what Gumroad shows the seller, such as your email and license key. We never see your card.',
        ],
      },
      {
        h: 'This website',
        p: [
          'The site has no ads and no tracking cookies. Page views are counted with Vercel Analytics, which sets no cookies. The hosting provider may keep basic server logs.',
        ],
      },
      { h: 'More', p: ['The full policy is on GitHub, next to the source code.'] },
    ],
    links: [
      {
        label: 'Full policy on GitHub',
        href: 'https://github.com/Hendrizzzz/Ghostify/blob/main/PRIVACY.md',
      },
    ],
  },
  '/ph': {
    ui: UI.en,
    h1: 'Ghostify for the Philippines',
    lede: 'Read first, reply when you are ready. Free to start, with a regional price on Pro where one applies.',
    plans: true,
    storeCta: true,
    sections: [
      {
        h: 'About the price',
        p: [
          'Ghostify Pro uses regional pricing through Gumroad. If a lower price applies to your country, you see it at checkout.',
        ],
      },
      {
        h: 'On the desktop',
        p: [
          'Ghostify works in desktop browsers (Chrome, Edge, Firefox) on the web versions of the apps.',
        ],
      },
    ],
    links: [{ label: 'Refunds', href: '/refunds' }],
  },
  '/es': {
    ui: UI.es,
    h1: 'Ghostify: lee ahora, responde cuando quieras',
    lede: 'Extensión gratuita y de código abierto para navegadores de escritorio.',
    plans: true,
    storeCta: true,
    sections: [
      {
        h: 'Qué hace',
        p: [
          'Ghostify oculta las señales de Visto, Escribiendo y vistas de historias en Instagram, Facebook y Messenger, para que leas a tu ritmo.',
        ],
      },
      {
        h: 'Privacidad',
        p: [
          'La versión gratis no pide cuenta y no recopila datos. Tus mensajes nunca salen de tu navegador.',
        ],
      },
      {
        h: 'Estado',
        p: ['Cada interruptor se revisa a mano y se publica con fecha en la página de estado.'],
      },
    ],
    links: [{ label: 'Estado', href: '/status' }],
  },
  '/id': {
    ui: UI.id,
    h1: 'Ghostify: baca sekarang, balas kapan saja',
    lede: 'Ekstensi gratis dan open source untuk browser desktop.',
    plans: true,
    storeCta: true,
    sections: [
      {
        h: 'Fungsinya',
        p: [
          'Ghostify menyembunyikan sinyal Dilihat, Mengetik, dan tayangan Story di Instagram, Facebook, dan Messenger, agar kamu bisa membaca dengan tenang.',
        ],
      },
      {
        h: 'Privasi',
        p: [
          'Versi gratis tanpa akun dan tidak mengumpulkan data. Pesanmu tidak pernah keluar dari browser.',
        ],
      },
      {
        h: 'Status',
        p: ['Setiap fitur dicek manual dan dicatat dengan tanggal di halaman status.'],
      },
    ],
    links: [{ label: 'Status', href: '/status' }],
  },
  '/br': {
    ui: UI.pt,
    h1: 'Ghostify: leia agora, responda quando quiser',
    lede: 'Extensão gratuita e de código aberto para navegadores de computador.',
    plans: true,
    storeCta: true,
    sections: [
      {
        h: 'O que faz',
        p: [
          'O Ghostify oculta os sinais de Visto, Digitando e visualizações de stories no Instagram, Facebook e Messenger, para você ler no seu ritmo.',
        ],
      },
      {
        h: 'Privacidade',
        p: [
          'A versão grátis não pede conta e não coleta dados. Suas mensagens nunca saem do navegador.',
        ],
      },
      {
        h: 'Status',
        p: ['Cada recurso é verificado à mão e registrado com data na página de status.'],
      },
    ],
    links: [{ label: 'Status', href: '/status' }],
  },
  '/hide-seen-instagram': {
    ui: UI.en,
    h1: 'Hide Seen on Instagram',
    lede: 'Read your Instagram messages on the web without telling the sender you saw them.',
    storeCta: true,
    sections: [
      {
        h: 'How it works',
        p: [
          'Install Ghostify, open Instagram in your desktop browser, and leave the Seen switch on. You can read a message, and the sender does not get the Seen mark until you decide to reply.',
        ],
      },
      {
        h: 'Reply when you are ready',
        p: [
          'Sending a reply can show the sender that you read the chat. To turn Ghostify off for a while, pause it from the popup and resume when you are done.',
        ],
      },
      KEYWORD_FOOT,
    ],
    links: [STATUS_LINK],
  },
  '/instagram-story-viewer-anonymous': {
    ui: UI.en,
    h1: 'Watch Instagram stories without being listed',
    lede: 'Ghostify holds back your story view while you watch stories on Instagram web.',
    storeCta: true,
    sections: [
      {
        h: 'How it works',
        p: [
          'Turn on the Story Views switch, then watch stories in your desktop browser as usual. Your name is not added to the viewer list.',
        ],
      },
      {
        h: 'What it is not',
        p: [
          'Ghostify does not download stories and does not log in for you. It only holds a signal your own browser would send.',
        ],
      },
      KEYWORD_FOOT,
    ],
    links: [STATUS_LINK],
  },
  '/hide-blue-ticks-whatsapp-web': {
    ui: UI.en,
    h1: 'Hide blue ticks on WhatsApp Web',
    lede: 'Read WhatsApp Web messages without sending blue ticks. This is a Ghostify Pro feature.',
    plans: true,
    storeCta: true,
    sections: [
      {
        h: 'Needs Ghostify Pro',
        p: [
          'WhatsApp Web support is part of Ghostify Pro. The free extension does not cover WhatsApp Web.',
          'Pro is not on sale yet, and we have no release date to share. Prices are on this page so you know what to expect.',
        ],
      },
      {
        h: 'What to expect',
        ul: [
          'Read receipts (blue ticks), including in groups, and typing and recording signals.',
          'Works on the web version in a desktop browser.',
          'WhatsApp can change its site at any time. The status page will show the date each switch was last checked.',
        ],
      },
      {
        h: 'While you wait',
        p: [
          'The free extension already hides Seen, Typing, and Story views on Instagram, Facebook, and Messenger.',
        ],
      },
    ],
    links: [{ label: 'What Pro adds', href: '/pro' }],
  },
  '/hide-typing-indicator': {
    ui: UI.en,
    h1: 'Hide the typing indicator',
    lede: 'Stop “typing…” from showing while you write a message.',
    storeCta: true,
    sections: [
      {
        h: 'How it works',
        p: [
          'Leave the Typing switch on. You can start a reply, stop, and think, and the other person sees nothing.',
        ],
      },
      {
        h: 'Where it works',
        p: ['Instagram, Facebook, and Messenger on the web, in the free extension.'],
      },
      KEYWORD_FOOT,
    ],
    links: [STATUS_LINK],
  },
  '/read-without-seen': {
    ui: UI.en,
    h1: 'Read messages without Seen',
    lede: 'Read first. Reply when you are ready.',
    storeCta: true,
    sections: [
      {
        h: 'Why people use it',
        p: [
          'Some messages need time. Ghostify lets you read them without the pressure of a Seen mark.',
        ],
      },
      {
        h: 'Where it works',
        ul: [
          'Free: Instagram, Facebook, and Messenger on the web.',
          'With Ghostify Pro: also WhatsApp Web, Telegram Web, and LinkedIn (beta).',
        ],
      },
      KEYWORD_FOOT,
    ],
    links: [{ label: 'What Pro adds', href: '/pro' }, STATUS_LINK],
  },
};
