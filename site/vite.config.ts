import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { defineConfig, searchForWorkspaceRoot, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { ROUTES } from './src/lib/routes';

const statusSource = resolve(process.cwd(), 'src/app/statusData.json');

function publicStatusFeed(): Plugin {
  let dist = '';
  return {
    name: 'ghostify-public-status-feed',
    configResolved(config) {
      dist = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?')[0] !== '/status.json') {
          next();
          return;
        }

        response.statusCode = 200;
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Access-Control-Allow-Origin', '*');
        response.setHeader('Cache-Control', 'no-store');
        response.end(readFileSync(statusSource));
      });
    },
    closeBundle() {
      copyFileSync(statusSource, resolve(dist, 'status.json'));
    },
  };
}

const DEFAULT_ORIGIN = 'https://ghostify-extension.vercel.app';
const origin = (process.env.VITE_SITE_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/* Writes one real HTML file per route (own title, description, canonical),
   plus sitemap.xml and robots.txt for the chosen origin. Static hosts such as
   Cloudflare Pages then serve /pro, /pricing and the rest without rewrites. */
function routePages(): Plugin {
  const meta = (html: string, attr: string, key: string, value: string) =>
    html.replace(
      new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`),
      (_m, a, b) => `${a}${esc(value)}${b}`,
    );
  let dist = '';
  let preload = '';
  return {
    name: 'ghostify-route-pages',
    configResolved(config) {
      dist = resolve(config.root, config.build.outDir);
    },
    // The landing's code is split from the other pages; its own HTML asks for
    // it at once instead of after the shared code has run.
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk' || !file.facadeModuleId?.endsWith('/pages/Landing.tsx')) continue;
        preload = [file.fileName, ...file.imports]
          .filter((name) => {
            const chunk = bundle[name];
            return chunk?.type === 'chunk' && !chunk.isEntry;
          })
          .map((name) => `<link rel="modulepreload" crossorigin href="/${name}">`)
          .join('\n    ');
      }
    },
    closeBundle() {
      const base = readFileSync(resolve(dist, 'index.html'), 'utf8');
      const render = (path: string) => {
        const info = ROUTES[path];
        const url = `${origin}${path === '/' ? '/' : path}`;
        let html = base.split(DEFAULT_ORIGIN).join(origin);
        html = html.replace(/<html lang="[^"]*"/, `<html lang="${info.lang}"`);
        html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(info.title)}</title>`);
        html = meta(html, 'name', 'description', info.description);
        html = meta(html, 'property', 'og:title', info.title);
        html = meta(html, 'property', 'og:description', info.description);
        html = meta(html, 'property', 'og:url', url);
        html = meta(html, 'name', 'twitter:title', info.title);
        html = meta(html, 'name', 'twitter:description', info.description);
        html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
        if (path === '/') html = html.replace('</head>', `  ${preload}\n  </head>`);
        else {
          html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/, '');
        }
        return html;
      };
      for (const path of Object.keys(ROUTES)) {
        const file = path === '/' ? 'index.html' : `${path.slice(1)}/index.html`;
        const target = resolve(dist, file);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, render(path));
      }
      const urls = Object.entries(ROUTES)
        .filter(([, info]) => !info.noindex)
        .map(([path]) => `  <url><loc>${origin}${path === '/' ? '/' : path}</loc></url>`)
        .join('\n');
      writeFileSync(
        resolve(dist, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      );
      writeFileSync(
        resolve(dist, 'robots.txt'),
        `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
      );
    },
  };
}

export default defineConfig({
  publicDir: 'public',
  plugins: [react(), publicStatusFeed(), routePages()],
  server: {
    fs: {
      // The landing page embeds the shipped popup markup and styles 1:1.
      allow: [searchForWorkspaceRoot(process.cwd()), resolve(process.cwd(), '../dist')],
    },
  },
});
