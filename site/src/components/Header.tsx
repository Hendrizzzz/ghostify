import type { ReactNode } from 'react';
/* The mark as a vector, sharp on any screen. */
import mark from '../assets/mark.svg';
import { GITHUB_URL, installLink } from '../lib/links';

export function Header({ base, extra }: { base: string; extra?: ReactNode }) {
  const install = installLink(base);
  return (
    <header className="bar">
      <a className="wordmark" href={base || '/'}>
        <img src={mark} alt="" width={24} height={24} />
        <span className="wordmark-name">Ghostify</span>
      </a>
      <nav aria-label="Primary">
        <a href={`${base}/status`}>Status</a>
        <a href={`${base}/pro`}>Pro</a>
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          Source
        </a>
        {extra}
        <a
          className="bar-cta"
          href={install.href}
          {...(install.external && { target: '_blank', rel: 'noopener noreferrer' })}
        >
          {install.label}
        </a>
      </nav>
    </header>
  );
}
