/* Route table. Plain data only (no React): vite.config.ts imports it to write
   one real HTML file per route and the sitemap. */

export type RouteInfo = {
  title: string;
  description: string;
  lang: string;
  /* Left out of the sitemap when true. */
  noindex?: boolean;
};

const EN_NOTE = 'Not affiliated with Meta, WhatsApp, Telegram, TikTok, or LinkedIn.';

export const ROUTES: Record<string, RouteInfo> = {
  '/': {
    title: 'Ghostify — Read now. Reply when you’re ready.',
    description:
      'A free, open-source browser extension that hides your Seen, Typing, and Story View signals on Instagram, Messenger, and Facebook.',
    lang: 'en',
  },
  '/status': {
    title: 'Status — Ghostify',
    description:
      'The latest maintainer-approved status for each Ghostify switch on Instagram, Messenger, and Facebook.',
    lang: 'en',
  },
  '/status/history': {
    title: 'Status history — Ghostify',
    description: 'Dated Ghostify verification checks, platform-change reports, and releases.',
    lang: 'en',
  },
  '/pro': {
    title: 'Ghostify Pro — more apps, more control',
    description:
      'Ghostify Pro adds WhatsApp Web, Telegram Web, LinkedIn (beta), rules, a reply queue, and more to the free extension. $15 a year or $29 once.',
    lang: 'en',
  },
  '/pricing': {
    title: 'Pricing — Ghostify',
    description:
      'Ghostify is free. Ghostify Pro is $15 a year, or $29 one time. 14-day refund, no questions asked.',
    lang: 'en',
  },
  '/privacy': {
    title: 'Privacy — Ghostify',
    description:
      'Free Ghostify collects nothing. Ghostify Pro sends only a license key, a random device ID, and a device label to the license service.',
    lang: 'en',
  },
  '/refunds': {
    title: 'Refunds — Ghostify Pro',
    description: 'Ghostify Pro has a 14-day refund, no questions asked, handled by Gumroad.',
    lang: 'en',
  },
  '/ph': {
    title: 'Ghostify Pro for the Philippines — regional price',
    description:
      'Ghostify Pro with a lower regional price for buyers in the Philippines. Free core, 14-day refund.',
    lang: 'en-PH',
  },
  '/es': {
    title: 'Ghostify — Lee ahora, responde cuando quieras',
    description:
      'Extensión gratuita para ocultar Visto, Escribiendo y vistas de historias en Instagram, Messenger y Facebook. Ghostify Pro agrega más apps.',
    lang: 'es',
  },
  '/id': {
    title: 'Ghostify — Baca sekarang, balas kapan saja',
    description:
      'Ekstensi gratis untuk menyembunyikan status Dilihat, Mengetik, dan tayangan Story di Instagram, Messenger, dan Facebook. Ghostify Pro menambah aplikasi lain.',
    lang: 'id',
  },
  '/br': {
    title: 'Ghostify — Leia agora, responda quando quiser',
    description:
      'Extensão gratuita para ocultar Visto, Digitando e visualizações de stories no Instagram, Messenger e Facebook. O Ghostify Pro adiciona mais apps.',
    lang: 'pt-BR',
  },
  '/hide-seen-instagram': {
    title: 'Hide Seen on Instagram — Ghostify',
    description:
      'How to read Instagram messages on the web without sending Seen. Free browser extension, checked by hand and dated on a public status page.',
    lang: 'en',
  },
  '/instagram-story-viewer-anonymous': {
    title: 'Watch Instagram stories without being listed — Ghostify',
    description:
      'Hide your story view on Instagram web while you watch. Free, open source, and checked by hand.',
    lang: 'en',
  },
  '/hide-blue-ticks-whatsapp-web': {
    title: 'Hide blue ticks on WhatsApp Web — Ghostify Pro',
    description:
      'Read WhatsApp Web messages without sending blue ticks. This needs Ghostify Pro, which is not out yet.',
    lang: 'en',
  },
  '/hide-typing-indicator': {
    title: 'Hide the typing indicator — Ghostify',
    description:
      'Stop “typing…” from showing while you write on Instagram, Messenger, and Facebook. Free browser extension.',
    lang: 'en',
  },
  '/read-without-seen': {
    title: 'Read messages without Seen — Ghostify',
    description:
      'Read first, reply when you are ready. Ghostify holds the Seen signal on Instagram, Messenger, and Facebook web.',
    lang: 'en',
  },
};

export const NOT_AFFILIATED = EN_NOTE;
