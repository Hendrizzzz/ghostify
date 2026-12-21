# DESIGN.md

The visual system for Ghostify's two UI surfaces: the extension popup and the
marketing/status site. Product truth lives in [PRODUCT.md](PRODUCT.md). This
file records the incumbent system; treat it as the authority when refining, and
update it deliberately when replacing parts.

## Brand core (shared)

- **Identity:** a quiet ghost — privacy that recedes. Friendly, calm, honest.
- **Palette:** both surfaces are dark-first. Site ink `#050506` / `#070607`,
  text `#f4f1ea`, violet `#aa98ee` / `#b9a8ff` / `#8873cf`. The film uses
  the first, flat, as its one colour (`--light`). Status ok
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
- Status pill semantics: green dot = verified with date, amber = review, neutral
  dashed pill + dimmed dot = feed fallback (`.is-fallback`). No red tones, ever
  (test-pinned).
- Paused is never green. While paused the status pill is the neutral dashed
  look with the word Paused (`data-status="paused"`), both platform counts say
  Paused, the pause strip dot is the amber token, and nothing celebrates. A
  late status response cannot turn the pill green. The pause strip, the Let Seen
  row, and the review question use 40px rows and tokens only (no new hex), so a
  chat tab with the Let Seen note still fits the 600px browser popup limit. The
  review question never shares a popup with the Let Seen row.
- Text is translated (`dist/_locales`, `popup.html?lang=` previews it). Every
  button label has a length cap in `test/regression/popup-i18n.test.js`, and the
  footer links are kept short so the footer fits one row in each language.
- Tooltips: DOM tooltip pattern for the status pill; CSS `::after/data-tooltip`
  for footer links. No native `title=` attributes (test-pinned).
- Look: flat and quiet. Solid surfaces, hairline borders, no gradients, glows
  or tinted shadows. Feature icons are 18px line glyphs on 28px chips that
  take a flat accent tint when their switch is on.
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

  `popup.html?theme=<name>` previews any of them. A theme swaps surface
  and accent tokens, adds one small line mark in the header and a few flat
  effects. It never touches `--status-*` or layout. Every animated piece stops
  under `prefers-reduced-motion`.
- Halloween is the festive one, by choice: bats cross the header, a spider
  drops on a thread, ghosts peek over the cards, a pumpkin patch sits on the
  footer line and the tally is three pumpkins. Its story: ghost visible means
  you are still visible. As more switches are on the header ghost fades, the
  room darkens, the moon brightens and rows light up like candles
  (`--on-ratio` on `<html>`). Hovering the logo shows the ghost. Idle motion
  is deliberately rare (bats every ~34s, spider ~52s).
- Each season is built on the ghost, so it reads at first glance:
  - Christmas: deep pine green with red and gold; a Santa hat on the ghost, a
    pine garland with berries and baubles across the top, snow on the cards and
    snow drifting behind the UI. Story: a small tree gets one ornament per
    switch that is on and its star at all six. Sound: music-box notes climbing a
    pentatonic line, then a soft chord.
  - New Year: midnight navy with gold; a party hat on the ghost, pennant
    bunting across the top, the coming year in gold beside the wordmark and
    confetti drifting behind the UI. Story: a clock creeps toward 12 as more
    switches are on and strikes midnight at all six. Sound: glass clinks that
    rise, then a low bell and a few clinks.
  - Valentine's: wine and rose; the ghost blushes, hearts hang from the top and
    rise behind the UI. Story: six hearts fill as you hide more and the ghost
    gets heart-eyes at all six. Sound: warm plucked notes, then a soft
    heartbeat and a shimmer.
- Opening shower: the first time the popup opens each day in Christmas, New
  Year or Valentine's, a short shower (snow and stars, confetti, rising hearts)
  crosses the popup. After that it stays calm. `?flourish=always` forces it for
  previews; stored under `ghostifyFlourishDay`.
- Like Halloween, neither theme adds popup height (decor sits in the footer
  gap) and all motion stops under `prefers-reduced-motion`.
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
  after the last shot. A key press or a new swipe moves on once a shot is 0.9 s
  in. Ctrl/Cmd + wheel and pinches are left to the browser. Esc / Skip / End
  jump to the end card and move focus there; each shot has a URL hash, but
  stepping keeps one history entry, so Back leaves the page. The two shots that run straight on with no cut (receipt, privacy)
  are left the way they came: stepping back plays them backwards, a little
  faster, so the way back retraces the way in instead of cutting. The shot
  list and its timings are in `film/shots.ts`, canvas positions in
  `film/layout.ts`, the match cut's ghost outline in `film/ghostPath.ts`, and
  the small pieces the shots share in `film/parts.tsx`.
- Shot order: opener (the ghost is the button; never write on it) → cold open → receipt →
  typing (a reply typed in the dark and erased, then "They see nothing.") → story → switches → wide
  (official platform marks) → privacy (the screens go dark
  one by one) → end card.
- `film/Stills.tsx` — the film as still frames for `prefers-reduced-motion`, a
  window too small for the opener, a visitor who picks "Read as a page
  instead" (the first Tab stops), or a film that cannot start. Sound stays off there.
- `film/sound.ts` — procedural Web Audio score, no audio files. On by default,
  but only starts on a real user activation (press, key, tap); it never claims
  to be on before the context is running. Muting is remembered in
  localStorage. The header's button shows only what can be heard, so one press
  always does what it looks like; on the opener it also plays the film. Every effect is a cue on its shot's timeline (`sfx(at, …)` in
  `film/Film.tsx`); the shot's cues are scheduled on the audio clock when it
  starts, so a sound lands on the frame it belongs to. A shot cut short drops
  its sounds; one that played out lets its tail ring under the next cut.
  Effects play at full level at once; only the bed fades in. The header's meter
  reads the real output level.
- `components/Ghost.tsx` — the vector mark in flat fills: SMIL hem, CSS blink,
  pointer-following eyes. Every ghost in the film is solid ink with two plain
  white eyes: never pupils, glints or a white body (the white ghost is the
  logo's alone). `GhostSilhouette` is
  the ghost in the dark: eyes, and one hard crescent where a screen lights it.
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
- Flat, like cut paper. No gradients, glows, blurs, shadows, grain, glass or
  soft light anywhere on the site (the platforms' own logos excepted). Light is
  a solid shape with a hard edge.
- Colour carries the story. The light `--light` is being seen; the dark is the
  ghost's. In the receipt the light floods the frame, Seen is set in the dark's
  own colour so it reads only where there is light, and the ghost's lunge takes
  both away. The story and the end card sit in the light, the opener and the
  switches on paper, everything else in the dark. Do not add a second accent.
- Drawn like manga ink: on paper and in the light the ghost is solid black with
  white eyes. The opener's ink ghost grows into the dark of the cold open, and
  the hit holds one impact frame (strokes on paper) before the lunge. That
  frame is the film's only flash; keep it to one.
- The header and the foot of the frame are solid bands of dark, so the controls
  never sit on a bright shot.
- No dots or boxes in the film: no keycap hints, chips, cards, dot separators,
  outlined pills or drawn frames. Hints are plain text and separators are space.
- Inactive shots use `content-visibility` so only the live shot lays out.

### Accessibility and performance floor

44px hit targets, `:focus-visible` rings, skip link, semantic landmarks,
reduced-motion stills, ≥4.5:1 text contrast. Lighthouse target is ≥90 in every
category on mobile and desktop.
