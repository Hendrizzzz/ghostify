# DESIGN.md

The visual system for Ghostify's two UI surfaces: the extension popup and the
marketing/status site. Product truth lives in [PRODUCT.md](PRODUCT.md). This
file records the incumbent system; treat it as the authority when refining, and
update it deliberately when replacing parts.

## Brand core (shared)

- **Identity:** a quiet ghost — privacy that recedes. Friendly, calm, honest.
- **Palette:** both surfaces are dark-first. Site ink `#050506` / `#070607`,
  text `#f4f1ea`, violet light `#aa98ee` / `#b9a8ff` / `#8873cf`. Status ok
  `#4fb487`, review `#e0a63a`, issue `#e2725b` are reserved for verification
  semantics; never decorative.
- **Type:** the system UI stack only (`-apple-system`, Segoe UI Variable,
  `system-ui`). No webfonts, serif accents, mono eyebrows or numbered labels.
- **Voice:** short, plain, first-person-plural-free. "Read now. Reply when
  you're ready."

## Popup (`dist/popup.html/css/js`)

Dark-first, low-glare, fixed 320px shell.

- Tokens live in `:root` of `dist/css/popup.css` (`--ghost-*`, `--status-*`).
  Do not introduce one-off hexes; extend the ramp instead.
- Rows are `<label>` elements: the whole row toggles its switch; visible text
  is the accessible label alongside each input's `aria-label` (QA fixtures pin
  those strings).
- Status line under the name: a link to the status page, marked by a small
  chevron. Green dot = verified with date, amber = review,
  hollow dot = feed fallback (`.is-fallback`). No red tones, ever (test-pinned).
- "Checked" shows only beside a verified date.
- Paused is never green. While paused, "Paused" takes the wordmark's place with
  an amber dot and "Nothing is hidden" under it, Resume is the one filled
  button, both platform counts say Paused, and the table dims. A
  late status response cannot turn the status green.
- Text is translated (`dist/_locales`, `popup.html?lang=` previews it). Every
  button label has a length cap in `test/regression/popup-i18n.test.js`, and the
  footer links are kept short so the footer fits one row in each language.
- Tooltips: DOM tooltip pattern for the status pill; CSS `::after/data-tooltip`
  for footer links. No native `title=` attributes (test-pinned).
- One left edge and one right edge, 20px in. The mark spans both header lines;
  Pause, the last switch column, and the footer links all end on the right edge.
- Look: the logo and name, then one plain table. Three rows (Seen, Typing, Story
  Views) and two columns (Instagram; Facebook and Messenger). Flat surfaces,
  hairlines, and one color for a switch that is on.
- No pictures, drawn characters or scenes, gradients, glows, particles, or
  rounded card grids in the popup. The logo is the only graphic besides the
  platform marks.
- Long row names may wrap to two lines inside the 44px row; nothing else wraps.
- Seasonal themes: `popup.js` sets `html[data-theme]` from the user's local
  date every time the popup opens, so the switchover is automatic and nothing
  is changed by hand. The calendar lives in `getSeasonalTheme()` (and is
  pinned by `test/popup/seasonal-theme.test.js`):

  | Dates (inclusive) | Look |
  | --- | --- |
  | Sep 29 – Nov 4 | Halloween |
  | Nov 5 – Nov 28 | default |
  | Nov 29 – Dec 27 | Christmas |
  | Dec 28 – Jan 31 | New Year |
  | Feb 1 – Feb 7 | default |
  | Feb 8 – Feb 15 | Valentine's |
  | Feb 16 – Sep 28 | default |

  Each season starts two days before its calendar date so store-review lag does
  not eat into it.

  `popup.html?theme=<name>` previews any of them. A season changes the
  `--ghost-*` colors and nothing else: never `--status-*` or layout.
- Sound (opt-in, footer speaker): the default theme is a soft sine tick.
  Halloween uses breath, a low hollow note and a synthesized room, never above
  a whisper (a test caps voice level), plus one distant bell when the last
  switch hides the ghost. Synthesized only, no audio files.
- Motion: micro-lifts use 140–160ms cubic-bezier(0.2, 0.8, 0.2, 1); a few plain
  `ease` transitions remain for color fades.
  `prefers-reduced-motion` resets all of them.

## Site (`site/`)

**World:** a short film. The ghost is the only character; the footage is real
Ghostify recordings, cropped, never a reconstructed Meta interface. The popup
shot embeds the shipped `dist/popup.html` + `dist/css/popup.css` 1:1.

### Structure

All site code lives in `site/src/`; `site/src/app/statusData.*` is the status
feed source. `Site.tsx` routes `/`, `/status` and `/status/history` and sets
each page's meta tags; `pages/` holds the pages, `film/` the landing film,
`components/` the pieces they share, `lib/links.ts` the store and GitHub
links, and `styles/` the stylesheets.

- `film/Film.tsx` — the stepped film: one wheel, swipe or key gesture moves
  exactly one shot (GSAP Observer + ScrollTrigger), with a cooldown that
  absorbs trackpad momentum. Native scroll is released before the first and
  after the last shot. Esc / Skip / End jump to the end card; each shot has a
  URL hash. The two shots that run straight on with no cut (receipt, privacy)
  are left the way they came: stepping back plays them backwards, a little
  faster, so the way back retraces the way in instead of cutting. The shot
  list and its timings are in `film/shots.ts`, canvas positions in
  `film/layout.ts`, the match cut's ghost outline in `film/ghostPath.ts`, and
  the small pieces the shots share in `film/parts.tsx`.
- Shot order: opener ("Press anywhere to begin") → cold open → receipt →
  typing (a reply typed in the dark and erased) → story → switches → wide
  (official platform marks) → privacy → end card.
- `film/Stills.tsx` — the film as still frames for `prefers-reduced-motion` or
  a film that cannot start. Sound stays off there.
- `film/sound.ts` — procedural Web Audio score, no audio files. On by default,
  but only starts on a real user activation (press, key, tap); it never claims
  to be on before the context is running. Muting is remembered in
  localStorage. Every effect is a cue on its shot's timeline (`sfx(at, …)` in
  `film/Film.tsx`); the shot's cues are scheduled on the audio clock when it
  starts, so a sound lands on the frame it belongs to. A shot cut short drops
  its sounds; one that played out lets its tail ring under the next cut.
  Effects play at full level at once; only the drone bed fades in. The
  header's meter reads the real output level.
- `components/Ghost.tsx` — the vector mark: SMIL hem, CSS blink,
  pointer-following eyes, plus the back-lit silhouette and poses.
- `pages/Landing.tsx` (film + FAQ as end credits), `pages/Status.tsx`
  (current + history), `components/Header.tsx`, `components/Footer.tsx` and
  `components/StoreButtons.tsx`.
- `styles/base.css` holds the document-wide defaults. `styles/site.css`
  imports the partials in `styles/site/` in cascade order: later partials
  override earlier ones, and the responsive partials adjust rules from many
  others, so keep that order and put a new rule in the partial that matches
  its place in the cascade.

### Layout and motion

- Landscape screens get the widescreen cut; phones and portrait tablets get the
  vertical cut, chosen by aspect ratio, not device sniffing.
- Letterbox bars, grain, a subtitle scrim and light spill from the footage are
  the whole material language. Do not add glass, gradients-as-decoration or
  beams.
- No dots or boxes in the film: no keycap hints, chips, cards, dot separators,
  outlined pills or drawn frames. Hints are plain text, separators are space,
  and the world fades into the dark instead of sitting in a frame.
- Inactive shots use `content-visibility` so only the live shot lays out.

### Accessibility and performance floor

44px hit targets, `:focus-visible` rings, skip link, semantic landmarks,
reduced-motion stills, ≥4.5:1 text contrast. Lighthouse target is ≥90 in every
category on mobile and desktop.
