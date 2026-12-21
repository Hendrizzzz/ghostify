import { Suspense, lazy, useEffect } from 'react';
import { ORIGIN } from './lib/origin';
import { ROUTES } from './lib/routes';
import './styles/site.css';

/* Each page loads its own code: the status and text pages never fetch the
   film. vite.config.ts preloads the landing's code from its HTML. */
const Landing = lazy(() => import('./pages/Landing'));
const Status = lazy(() => import('./pages/Status'));
const Doc = lazy(() => import('./pages/Doc'));

const PAGES = ROUTES;

type Route = string;

function setMeta(selector: string, attribute: string, value: string) {
  document.querySelector(selector)?.setAttribute(attribute, value);
}

export default function Site({ path }: { path: string }) {
  const route: Route = path in PAGES ? path : '/';

  useEffect(() => {
    document.documentElement.classList.add('is-site');
  }, []);

  useEffect(() => {
    const { title, description } = PAGES[route];
    const url = `${ORIGIN}${route === '/' ? '/' : route}`;
    document.title = title;
    document.documentElement.lang = PAGES[route].lang;
    setMeta('meta[name="description"]', 'content', description);
    setMeta('link[rel="canonical"]', 'href', url);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[property="og:url"]', 'content', url);
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', description);
  }, [route]);

  return (
    <div className="site">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Suspense fallback={null}>
        {route === '/status' ? (
          <Status base="" view="current" />
        ) : route === '/status/history' ? (
          <Status base="" view="history" />
        ) : route === '/' ? (
          <Landing base="" />
        ) : (
          <Doc path={route} />
        )}
      </Suspense>
    </div>
  );
}
