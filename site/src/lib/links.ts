export const CHROME_STORE_URL =
  'https://chromewebstore.google.com/detail/ghostify-hide-seen-typing/flpnibonbhdmnpgflnbemgghghhblmpm';
export const EDGE_STORE_URL =
  'https://microsoftedge.microsoft.com/addons/detail/ghostify-hide-seen-typ/mgbppdkolkeelimnemlbpmfdddhoeeal';
export const FIREFOX_STORE_URL =
  'https://addons.mozilla.org/en-US/firefox/addon/ghostify-privacy-controls/';
export const GITHUB_URL = 'https://github.com/Hendrizzzz/Ghostify';
export const SUPPORT_EMAIL = 'hendrizzzz.dev@gmail.com';

export type Store = {
  key: 'chrome' | 'edge' | 'firefox';
  name: string;
  url: string;
  logo: string;
};

export const STORES: Store[] = [
  { key: 'chrome', name: 'Chrome', url: CHROME_STORE_URL, logo: '/chrome-current.svg' },
  { key: 'edge', name: 'Edge', url: EDGE_STORE_URL, logo: '/edge-current.svg' },
  { key: 'firefox', name: 'Firefox', url: FIREFOX_STORE_URL, logo: '/firefox-current.svg' },
];

/* Where the visitor is. Ghostify installs in desktop Chrome, Edge and Firefox
   (and browsers built on Chrome), and in Firefox for Android; every browser on
   an iPhone or iPad, and Safari on a Mac, cannot run it. */
export type Device = 'desktop' | 'safari' | 'android' | 'ios';

const agent = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent);
const fingers = () => (typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints);

export function deviceOf(ua = agent(), touchPoints = fingers()): Device {
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrom(e|ium)\//.test(ua))
    // An iPad asks for desktop sites as a Mac; a Mac has no touch screen.
    return touchPoints > 1 ? 'ios' : 'safari';
  return 'desktop';
}

/* The one button that gets this visitor Ghostify: their browser's store, or
   the end card, which says where it does work. */
export function installLink(base = '', ua = agent(), touchPoints = fingers()) {
  const device = deviceOf(ua, touchPoints);
  if (device === 'ios' || device === 'safari')
    return { label: 'Get Ghostify', href: `${base}/#install`, external: false };
  const [store] = orderedStores(ua);
  return { label: `Add to ${store.name}`, href: store.url, external: true };
}

/* The visitor's own browser first. */
export function orderedStores(ua = agent()): Store[] {
  const first = /Firefox\/|Android/.test(ua) ? 'firefox' : /Edg\//.test(ua) ? 'edge' : 'chrome';
  return [...STORES].sort((a, b) => (a.key === first ? -1 : b.key === first ? 1 : 0));
}
