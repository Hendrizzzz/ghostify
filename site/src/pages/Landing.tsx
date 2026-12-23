import { useEffect, useRef, useState, type RefObject } from 'react';
import { Film } from '../film/Film';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { orderedStores } from '../lib/links';
import { FilmSound } from '../film/sound';

const FAQ = [
  {
    q: 'Why does my browser say Ghostify can read and change data on these sites?',
    a: 'It needs access to Instagram, Messenger, and Facebook tabs to hold the signals you switch off. That access is limited to those Meta web apps.',
  },
  {
    q: 'Does Ghostify read my messages?',
    a: 'It checks requests inside your browser to find the signals. Your conversations are never sent to Ghostify or saved, and it never asks for your passwords.',
  },
  {
    q: 'Does it work in the phone apps?',
    a: 'Not in the apps. It works on the web versions in desktop browsers, and in Firefox for Android.',
  },
  {
    q: 'What if Meta changes something?',
    a: 'It can break a switch. Every switch is checked by hand and the results are published on the status page.',
  },
];

/* Plays the film if the visitor is still on its opener; set by the film. */
type Play = RefObject<(() => void) | null>;

/* How much each meter band is lifted: the drone fills the lowest band on its
   own, the higher ones only move on a hit. */
const METER_GAIN = [1.1, 2.5, 2.6, 3.5];

/* Always in the header, and it only ever shows what can be heard: a live meter
   while sound plays, a crossed speaker while it does not, whatever the reason.
   So one press always does what it looks like. On the opener, turning sound on
   also plays the film, since there is nothing to hear before it. */
function SoundToggle({ sound, play }: { sound: FilmSound; play: Play }) {
  const [live, setLive] = useState(false);
  const meter = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    sound.onChange = (running) => setLive(running && sound.on);
    return () => {
      sound.onChange = undefined;
    };
  }, [sound]);

  // The bars follow what is playing, frame by frame; still under reduced motion.
  useEffect(() => {
    const el = meter.current;
    if (!live || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const bars = Array.from(el.children) as HTMLElement[];
    const level = [0, 0, 0, 0];
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      sound.levels(level);
      bars.forEach((b, i) => {
        const v = Math.min(1, level[i] * METER_GAIN[i]);
        b.style.transform = `scaleY(${(0.2 + 0.8 * v).toFixed(3)})`;
      });
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      bars.forEach((b) => (b.style.transform = ''));
    };
  }, [live, sound]);

  const toggle = () => {
    if (live) {
      sound.disable();
      setLive(false);
    } else {
      // This press is itself the gesture that unlocks audio.
      sound.enable();
      setLive(sound.running);
      play.current?.();
    }
  };

  return (
    <button
      type="button"
      className={`sound${live ? ' is-on' : ''}`}
      aria-pressed={live}
      aria-label={live ? 'Sound is on. Press to mute' : 'Sound is off. Press to turn it on'}
      onClick={toggle}
    >
      {live ? (
        <span className="sound-bars" ref={meter} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
      ) : (
        <svg
          className="sound-glyph"
          aria-hidden="true"
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M11 5 6 9H3v6h3l5 4V5Z" />
          <path d="m16 9 5 6" />
          <path d="m21 9-5 6" />
        </svg>
      )}
      <span className="sound-word">Sound</span>
    </button>
  );
}

export default function Landing({ base }: { base: string }) {
  const [stores] = useState(orderedStores);
  const [sound] = useState(() => new FilmSound());
  const play: Play = useRef(null);

  useEffect(() => () => sound.dispose(), [sound]);

  // The film moves one shot per gesture, so a scrollbar only jumps around.
  useEffect(() => {
    document.documentElement.classList.add('is-film-page');
    return () => document.documentElement.classList.remove('is-film-page');
  }, []);

  return (
    <>
      <Header base={base} extra={<SoundToggle sound={sound} play={play} />} />
      <main id="main-content">
        <Film stores={stores} sound={sound} base={base} play={play} />

        <section className="credits" aria-labelledby="credits-title">
          <h2 id="credits-title">Questions</h2>
          <dl>
            {FAQ.map((f) => (
              <div key={f.q}>
                <dt>{f.q}</dt>
                <dd>{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
      <Footer base={base} credits />
    </>
  );
}
