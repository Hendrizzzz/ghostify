/* The mark as a vector, sharp on any screen. */
import mark from '../assets/mark.svg';
import { GITHUB_URL, SUPPORT_EMAIL } from '../lib/links';

/* `credits` sets the footer as the last lines of the landing's end credits. */
export function Footer({
  base,
  credits = false,
  note = 'Not affiliated with Meta, WhatsApp, Telegram, TikTok, or LinkedIn.',
}: {
  base: string;
  credits?: boolean;
  note?: string;
}) {
  return (
    <footer className={`foot${credits ? ' is-credits' : ''}`}>
      <a className="wordmark" href={base || '/'}>
        <img src={mark} alt="" width={20} height={20} />
        Ghostify
      </a>
      <nav aria-label="Footer">
        <a href={`${base}/status`}>Status</a>
        <a href={`${base}/pro`}>Pro</a>
        <a href={`${base}/pricing`}>Pricing</a>
        <a href={`${base}/privacy`}>Privacy</a>
        <a href={`${base}/refunds`}>Refunds</a>
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          Source
        </a>
        <a
          href={`${GITHUB_URL}/issues/new?template=help_feedback.yml`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Help
        </a>
        <a href={`mailto:${SUPPORT_EMAIL}`}>Email</a>
      </nav>
      <p>{note}</p>
    </footer>
  );
}
