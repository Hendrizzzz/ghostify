import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { DOCS, type Ui } from '../lib/content';
import { BUY, PRO_LIVE } from '../lib/gumroad';
import { installLink } from '../lib/links';

function Plans({ ui }: { ui: Ui }) {
  const plans = [
    { name: ui.yearlyName, price: '$15', per: ui.perYear, href: BUY.yearly },
    { name: ui.lifetimeName, price: '$29', per: ui.once, href: BUY.lifetime },
    { name: ui.founderName, price: '$19', per: ui.once, href: BUY.founder },
  ];
  return (
    <section className="doc-block" aria-labelledby="plans-title">
      <h2 id="plans-title">{ui.plansTitle}</h2>
      <div className="plans">
        <div className="plan">
          <h3>{ui.free}</h3>
          <p className="plan-price">$0</p>
          <p>{ui.freeIncludes}</p>
        </div>
        {plans.map((p) => (
          <div className="plan" key={p.name}>
            <h3>{p.name}</h3>
            <p className="plan-price">
              {p.price} <small>{p.per}</small>
            </p>
            <p>{ui.proIncludes}</p>
            {PRO_LIVE && (
              <a className="doc-btn" href={p.href} target="_blank" rel="noopener noreferrer">
                {ui.buy}
              </a>
            )}
          </div>
        ))}
      </div>
      <p className="doc-note">{ui.founderLine}</p>
      <p className="doc-note">{PRO_LIVE ? ui.checkoutNote : ui.comingSoon}</p>
      <p className="doc-note">{ui.refundLine}</p>
    </section>
  );
}

export default function Doc({ path }: { path: string }) {
  const page = DOCS[path];
  const install = installLink();
  const { ui } = page;
  return (
    <>
      <Header base="" />
      <main id="main-content" className="doc">
        <h1>{page.h1}</h1>
        <p className="doc-lede">{page.lede}</p>
        {page.storeCta && (
          <p>
            <a
              className="doc-btn"
              href={install.href}
              {...(install.external && { target: '_blank', rel: 'noopener noreferrer' })}
            >
              {ui.getFree}
            </a>
          </p>
        )}
        {page.sections.map((s) => (
          <section className="doc-block" key={s.h}>
            <h2>{s.h}</h2>
            {s.p?.map((t) => (
              <p key={t}>{t}</p>
            ))}
            {s.ul && (
              <ul>
                {s.ul.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
        {page.plans && <Plans ui={ui} />}
        {page.links && (
          <nav className="doc-links" aria-label={ui.related}>
            {page.links.map((l) => (
              <a key={l.href} href={l.href}>
                {l.label}
              </a>
            ))}
          </nav>
        )}
      </main>
      <Footer base="" note={ui.notAffiliated} />
    </>
  );
}
