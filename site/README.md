# Ghostify Website

The public Ghostify landing page and verification-status views live here.

## Development

```sh
npm install
npm run dev
```

Create a production build with:

```sh
npm run build
```

The app handles every path in `src/lib/routes.ts`: `/`, `/status`,
`/status/history`, `/pro`, `/pricing`, `/privacy`, `/refunds`, the localized
`/ph /es /id /br`, and the keyword pages. Page copy lives in `src/lib/content.ts`.
The build writes one real `index.html` per route (own title, description, and
canonical), plus `sitemap.xml` and `robots.txt`, so static hosts need no rewrites.

## Hosting

Two hosts are supported. Vercel uses `vercel.json`; Cloudflare Pages uses
`public/_headers` and `public/_redirects`, which are copied into `dist/`.
Keep the security headers and the `/status.json` rule the same in both.

- Build command: `cd site && npm ci && npm run build` (run from the repo root:
  the site embeds `../dist`). Output directory: `site/dist`.
- Set `VITE_SITE_ORIGIN` (for example `https://ghostify.pages.dev`) at build time
  to change canonical URLs, the sitemap, and robots. Unset, it stays on the
  Vercel address.
- Vercel Analytics loads only on `*.vercel.app`.
- `src/lib/gumroad.ts`: Gumroad links and the `PRO_LIVE` switch. While it is
  `false`, pages show prices but no buy buttons.

## Public status feed

`src/app/statusData.json` is the website source for `/status.json`.
`vite.config.ts` serves that file in development and copies it into `dist/`
during production builds. It is the single canonical status file committed to
the repository; the website and extension popup consume the deployed copy.
Both development and deployed responses use `Cache-Control: no-store` so a
newly deployed date, color, or title is not hidden by a stale browser response.

`.github/workflows/daily-verification.yml` proposes dated status changes in a
PR. It refreshes one pending daily proposal instead of creating duplicates. A
maintainer must complete the smoke checklist and merge before the public feed
changes. When the latest merged state is yellow, the scheduled job cannot
replace it with green. Manual dispatch supports `reported`, `in-progress`,
`known-issue`, and `verified` updates. Green proposals also require the recorded
Store version to match the verification build.

The site's code lives in `src/`: `pages/`, `film/` (the landing film),
`components/`, `lib/`, and `styles/` (see DESIGN.md). The site plays cropped
Ghostify recordings from `public/media/` as real feature evidence rather than
reconstructing the Meta interfaces, and embeds the shipped popup from the
repository's `dist/` 1:1, so the site build needs the whole repository, not
just `site/`. Keep the recordings current and avoid replacing them with
synthetic product mockups.
