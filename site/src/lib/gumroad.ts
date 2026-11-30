/* Gumroad product permalinks (non-secret; from ghostify-pro release/gumroad-products.json).
   If a link is wrong, fix it here only. */
const link = (permalink: string) => `https://gumroad.com/l/${permalink}`;

export const BUY = {
  yearly: link('uiemm'),
  lifetime: link('ovckbg'),
  founder: link('gwiose'),
} as const;

/* Flip to true on the day Ghostify Pro is live in the stores. While false the
   pages show prices but no buy buttons, so nobody pays for something they
   cannot install yet. */
export const PRO_LIVE = false;
