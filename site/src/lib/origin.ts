/* Public origin of the site. Set VITE_SITE_ORIGIN when building for the new
   host. The default is the current Vercel address, so nothing changes until
   the owner sets it. */
export const DEFAULT_ORIGIN = 'https://ghostify-extension.vercel.app';

export const ORIGIN: string = (import.meta.env.VITE_SITE_ORIGIN || DEFAULT_ORIGIN).replace(
  /\/+$/,
  '',
);
