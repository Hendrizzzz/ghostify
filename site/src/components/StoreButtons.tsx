import { useState } from 'react';
import { deviceOf, type Store } from '../lib/links';

const NOTE = {
  desktop: '',
  safari: 'Ghostify works in Chrome, Edge, and Firefox.',
  android: 'On Android, Ghostify works in Firefox.',
  ios: 'Ghostify works in Chrome, Edge, and Firefox on a computer.',
} as const;

/* A phone that cannot install Ghostify passes the link on to a computer. */
function SendLink({ primary }: { primary: boolean }) {
  const [copied, setCopied] = useState(false);
  const send = async () => {
    const url = `${location.origin}/`;
    try {
      if (navigator.share) await navigator.share({ title: 'Ghostify', url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      /* Closed without sharing. */
    }
  };
  return (
    <button type="button" className={`store is-wide${primary ? ' is-primary' : ''}`} onClick={send}>
      <span aria-live="polite">{copied ? 'Link copied' : 'Send to my computer'}</span>
    </button>
  );
}

export function StoreButtons({ stores }: { stores: Store[] }) {
  const [device] = useState(() => deviceOf());
  const shown = device === 'ios' ? [] : device === 'android' ? stores.slice(0, 1) : stores;
  return (
    <div className="stores">
      {shown.map((s, i) => (
        <a
          key={s.key}
          className={`store${i === 0 ? ' is-primary' : ''}`}
          href={s.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <img src={s.logo} alt="" width={22} height={22} />
          Add to {s.name}
        </a>
      ))}
      {(device === 'ios' || device === 'android') && <SendLink primary={device === 'ios'} />}
      {NOTE[device] && <p className="store-note">{NOTE[device]}</p>}
    </div>
  );
}
