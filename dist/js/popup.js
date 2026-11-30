const DEFAULT_SETTINGS = {
    igTyping: true,
    igSeen: true,
    igStory: true,
    msgTyping: true,
    msgSeen: true,
    msgStory: true
};

const SETTING_INPUT_IDS = {
    igTyping: 'ig-typing',
    igSeen: 'ig-seen',
    igStory: 'ig-story',
    msgTyping: 'msg-typing',
    msgSeen: 'msg-seen',
    msgStory: 'msg-story'
};

const SETTING_INPUT_ID_SET = new Set(Object.values(SETTING_INPUT_IDS));

// The status feed stays on this host until two store updates have shipped with
// the new site. The later move to Cloudflare Pages is one change, and this is
// its switch checklist:
//   1. PUBLIC_STATUS_FEED_URL below (it must stay one full literal string,
//      because the validator searches for the exact text).
//   2. The two hrefs in popup.html: the brand link and the status link.
//   3. scripts/lib/validation/popup.js (assertPopupPublicStatusLink).
//   4. The URL pins in test/popup/browser-targets.test.js and
//      test/regression/popup-contracts.test.js.
//   5. The manifest host ghostify-extension.vercel.app/*. Do not add a new
//      required host: the Pages feed answers with Access-Control-Allow-Origin,
//      so no host permission is needed (the site stream confirms that header).
const PUBLIC_STATUS_FEED_URL = 'https://ghostify-extension.vercel.app/status.json';
const PUBLIC_STATUS_TIMEOUT_MS = 4000;
const EDGE_ADDONS_LISTING_URL = 'https://microsoftedge.microsoft.com/addons/detail/mgbppdkolkeelimnemlbpmfdddhoeeal';
const EDGE_USER_AGENT_PATTERN = /\bEdg(?:A|iOS)?\//;
const CHROME_STORE_REVIEWS_URL = 'https://chromewebstore.google.com/detail/ghostify-hide-seen-typing/flpnibonbhdmnpgflnbemgghghhblmpm/reviews';
const AMO_REVIEWS_URL = 'https://addons.mozilla.org/en-US/firefox/addon/ghostify-privacy-controls/reviews/';

// Storage keys the popup shares with the background and the content script.
// The pause rules below copy src/core/pause.js; a unit test compares them.
const PAUSE_STORAGE_KEY = 'ghostifyPause';
const PAUSE_DURATION_MS = { '15m': 15 * 60 * 1000, '1h': 60 * 60 * 1000, '24h': 24 * 60 * 60 * 1000 };
const PAUSE_MAX_AHEAD_MS = PAUSE_DURATION_MS['24h'] + 5 * 60 * 1000;
const PREFS_STORAGE_KEY = 'ghostifyPrefs';
const DEFAULT_PREFS = { v: 1, warnBeforeReply: true, blurUntilHover: false };
// Written by this popup only. The Pro build writes the trigger key.
const REVIEW_STORAGE_KEY = 'ghostifyReview';
const REVIEW_TRIGGER_STORAGE_KEY = 'ghostifyReviewTrigger';
const DAY_MS = 24 * 60 * 60 * 1000;
const REVIEW_MIN_AGE_MS = 7 * DAY_MS;
const REVIEW_MIN_OPENS = 5;
const REVIEW_OPENS_CAP = 999;
const REVIEW_TRIGGER_WINDOW_MS = 3 * DAY_MS;
const REVIEW_WRITE_WAIT_MS = 400;
const PREVIEW_LANGUAGES = ['en', 'es', 'pt_BR', 'id'];

const PUBLIC_STATUS_VERIFIED = new Set([
    'maintainer_verified',
    'community_verified_reviewed'
]);

// Interface sound is opt-in and stays off until the user turns it on. The
// preference lives under its own key so the privacy settings schema is untouched.
const SOUND_STORAGE_KEY = 'ghostifyPopupSound';
let soundEnabled = false;
let audioContext = null;

function playTone(kind, mood = {}) {
    if (!soundEnabled) return;
    try {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return;
        audioContext = audioContext || new AudioCtor();
        if (audioContext.state === 'suspended') audioContext.resume();

        const theme = document.documentElement.dataset.theme;
        if (theme === 'halloween') {
            playSpookySound(kind, mood);
        } else if (theme === 'christmas') {
            playChristmasSound(kind, mood);
        } else if (theme === 'newyear') {
            playNewYearSound(kind, mood);
        } else if (theme === 'valentine') {
            playValentineSound(kind, mood);
        } else {
            playSoftTick(kind);
        }
    } catch (e) {
        // Sound is a nicety; never let it affect the controls.
    }
}

function playSoftTick(kind) {
    const start = kind === 'on' ? 620 : kind === 'off' ? 520 : 700;
    const end = kind === 'on' ? start * 1.3 : kind === 'off' ? start * 0.75 : start;
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + 0.07);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.1);
}

// Halloween sound is meant to be felt more than heard: a breath, a low hollow
// note and a room it all sits in. Soft attacks, nothing above a whisper, no
// stings or shrieks. "On" exhales and sinks a little deeper the more switches
// are on; "off" is a short breath out. Hiding the last one rings a single
// distant bell (the ghost has vanished); showing one again is a breath in.
// All synthesized, no audio files.
let spaceCache = null;

function getSpace(ctx) {
    if (spaceCache && spaceCache.ctx === ctx) return spaceCache;
    const master = ctx.createBiquadFilter();
    master.type = 'lowpass';
    master.frequency.value = 4800;
    master.connect(ctx.destination);

    // A synthetic room: stereo noise that decays and darkens over 1.6 seconds.
    const length = Math.floor(ctx.sampleRate * 1.6);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
        const data = impulse.getChannelData(channel);
        let smoothed = 0;
        for (let i = 0; i < length; i++) {
            const progress = i / length;
            smoothed += ((Math.random() * 2 - 1) - smoothed) * (0.55 - 0.45 * progress);
            data[i] = smoothed * Math.pow(1 - progress, 2.6);
        }
    }
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse;
    reverb.connect(master);

    spaceCache = { ctx, master, reverb };
    return spaceCache;
}

function route(ctx, node, wetAmount) {
    const space = getSpace(ctx);
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    wet.gain.value = wetAmount;
    node.connect(dry);
    node.connect(wet);
    dry.connect(space.master);
    wet.connect(space.reverb);
}

function breath(ctx, start, fromHz, toHz, peak, attack, duration, wetAmount) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(fromHz, start);
    filter.frequency.exponentialRampToValueAtTime(toHz, start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    route(ctx, gain, wetAmount);
    source.start(start);
    source.stop(start + duration);
}

function hollowTone(ctx, start, freq, peak, decay, wetAmount, endFreq) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(freq, start);
    if (endFreq) oscillator.frequency.exponentialRampToValueAtTime(endFreq, start + decay);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    oscillator.connect(gain);
    route(ctx, gain, wetAmount);
    oscillator.start(start);
    oscillator.stop(start + decay + 0.05);
}

function playSpookySound(kind, mood = {}) {
    const ctx = audioContext;
    const now = ctx.currentTime;
    const depth = 1 - 0.18 * (mood.ratio || 0);

    if (kind === 'on' && mood.vanished) {
        // One distant bell. Inharmonic partials are what make it a bell.
        [[98, 0.07], [270.5, 0.035], [529, 0.016]].forEach(([freq, level]) => {
            hollowTone(ctx, now, freq, level, 1.6, 0.8);
        });
        breath(ctx, now, 380, 900, 0.03, 0.12, 0.5, 0.7);
    } else if (kind === 'off' && mood.reappeared) {
        breath(ctx, now, 380, 1100, 0.045, 0.16, 0.42, 0.6);
    } else if (kind === 'on') {
        breath(ctx, now, 420, 980, 0.07, 0.09, 0.36, 0.55);
        hollowTone(ctx, now, 98 * depth, 0.05, 0.42, 0.55);
        hollowTone(ctx, now, 196 * depth, 0.018, 0.3, 0.55);
    } else if (kind === 'off') {
        breath(ctx, now, 980, 380, 0.05, 0.05, 0.28, 0.5);
    } else {
        // A soft knock on old wood.
        hollowTone(ctx, now, 190, 0.06, 0.1, 0.3, 120);
        breath(ctx, now, 2200, 1500, 0.012, 0.01, 0.05, 0.3);
    }
}

// Christmas: music-box notes. Each switch you turn on plays the next note of a
// rising pentatonic line, and the sixth resolves into a soft chord as the star
// lights. Turning one off steps back down. Taps are a tiny bell tick.
function bellNote(ctx, start, freq, peak, decay, wetAmount) {
    // Harmonic partials of decreasing level and shorter life: a music box.
    [[1, 1, 1], [2, 0.4, 0.6], [3, 0.18, 0.4], [4.2, 0.07, 0.3]].forEach(([multiple, level, life]) => {
        hollowTone(ctx, start, freq * multiple, peak * level, decay * life, wetAmount);
    });
}

const CHRISTMAS_SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

function playChristmasSound(kind, mood = {}) {
    const ctx = audioContext;
    const now = ctx.currentTime;
    const index = Math.min(CHRISTMAS_SCALE.length - 1, Math.max(0, (mood.count || 1) - 1));

    if (kind === 'on' && mood.vanished) {
        // The star lights: a soft major chord, notes arriving a breath apart.
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
            bellNote(ctx, now + i * 0.06, freq, 0.035, 1.6, 0.8);
        });
    } else if (kind === 'off' && mood.reappeared) {
        bellNote(ctx, now, 392, 0.03, 0.9, 0.7);
    } else if (kind === 'on') {
        bellNote(ctx, now, CHRISTMAS_SCALE[index], 0.05, 0.9, 0.7);
    } else if (kind === 'off') {
        const freq = CHRISTMAS_SCALE[Math.min(CHRISTMAS_SCALE.length - 1, (mood.count || 0))];
        bellNote(ctx, now, freq, 0.035, 0.6, 0.6);
        bellNote(ctx, now + 0.09, freq * 0.75, 0.022, 0.6, 0.6);
    } else {
        hollowTone(ctx, now, 1568, 0.02, 0.12, 0.6);
    }
}

// New Year: clear glass clinks that rise a little with every switch. The sixth
// strikes midnight: one low bell stroke, then a few clinks of glasses.
function glassClink(ctx, start, freq, peak, decay, wetAmount) {
    hollowTone(ctx, start, freq, peak, decay, wetAmount);
    hollowTone(ctx, start, freq * 2.76, peak * 0.4, decay * 0.55, wetAmount);
    hollowTone(ctx, start, freq * 5.4, peak * 0.15, decay * 0.3, wetAmount);
}

function playNewYearSound(kind, mood = {}) {
    const ctx = audioContext;
    const now = ctx.currentTime;

    if (kind === 'on' && mood.vanished) {
        [[196, 0.07], [540, 0.03], [1050, 0.014]].forEach(([freq, level]) => {
            hollowTone(ctx, now, freq, level, 1.8, 0.8);
        });
        [0.55, 0.7, 0.9, 1.05, 1.3].forEach((offset, i) => {
            glassClink(ctx, now + offset, 1250 + i * 230 + (i % 2) * 140, 0.02, 0.7, 0.7);
        });
    } else if (kind === 'off' && mood.reappeared) {
        // Tick, tock: the clock starts running again.
        hollowTone(ctx, now, 900, 0.03, 0.06, 0.3, 600);
        hollowTone(ctx, now + 0.22, 720, 0.026, 0.06, 0.3, 480);
    } else if (kind === 'on') {
        glassClink(ctx, now, 880 * (1 + 0.07 * ((mood.count || 1) - 1)), 0.04, 0.6, 0.6);
    } else if (kind === 'off') {
        hollowTone(ctx, now, 523, 0.03, 0.4, 0.5, 392);
    } else {
        hollowTone(ctx, now, 1760, 0.016, 0.1, 0.5);
    }
}

// Valentine's: warm plucked notes. Each switch adds the next note of a rising
// line; the sixth is a soft heartbeat, lub-dub, then a little shimmer. Turning
// one off steps down; taps are a tiny pluck.
function pluck(ctx, start, freq, peak, decay, wetAmount) {
    [[1, 1, 1], [2, 0.3, 0.5], [3, 0.1, 0.3]].forEach(([multiple, level, life]) => {
        hollowTone(ctx, start, freq * multiple, peak * level, decay * life, wetAmount);
    });
}

const VALENTINE_SCALE = [392, 493.88, 587.33, 659.25, 783.99, 987.77];

function playValentineSound(kind, mood = {}) {
    const ctx = audioContext;
    const now = ctx.currentTime;
    const index = Math.min(VALENTINE_SCALE.length - 1, Math.max(0, (mood.count || 1) - 1));

    if (kind === 'on' && mood.vanished) {
        hollowTone(ctx, now, 72, 0.075, 0.18, 0.3, 50);
        hollowTone(ctx, now + 0.19, 64, 0.06, 0.2, 0.3, 46);
        [587.33, 783.99, 987.77, 1174.66].forEach((freq, i) => {
            pluck(ctx, now + 0.5 + i * 0.09, freq, 0.03, 1.2, 0.8);
        });
    } else if (kind === 'off' && mood.reappeared) {
        pluck(ctx, now, 293.66, 0.035, 0.8, 0.7);
    } else if (kind === 'on') {
        pluck(ctx, now, VALENTINE_SCALE[index], 0.05, 0.8, 0.65);
    } else if (kind === 'off') {
        const freq = VALENTINE_SCALE[Math.min(VALENTINE_SCALE.length - 1, mood.count || 0)];
        pluck(ctx, now, freq, 0.034, 0.5, 0.6);
        pluck(ctx, now + 0.1, freq * 0.8, 0.022, 0.5, 0.6);
    } else {
        hollowTone(ctx, now, 1174.66, 0.02, 0.1, 0.5);
    }
}

function setupSoundToggle() {
    const button = document.getElementById('sound-toggle');
    if (!button) return;

    const render = () => {
        button.setAttribute('aria-pressed', String(soundEnabled));
        button.setAttribute('aria-label', soundEnabled
            ? t('soundOnAria', 'Sound effects on')
            : t('soundOffAria', 'Sound effects off'));
    };

    chrome.storage.local.get([SOUND_STORAGE_KEY], (result) => {
        soundEnabled = result[SOUND_STORAGE_KEY] === true;
        render();
    });

    button.addEventListener('click', () => {
        soundEnabled = !soundEnabled;
        chrome.storage.local.set({ [SOUND_STORAGE_KEY]: soundEnabled });
        render();
        playTone('on');
    });
}

function pulseRow(input) {
    const row = input.closest('.row');
    if (!row) return;
    row.classList.remove('is-pulsing');
    void row.offsetWidth;
    row.classList.add('is-pulsing');
    setTimeout(() => row.classList.remove('is-pulsing'), 320);
}

// Per-theme particle sets for toggle/hover effects (symbols live in popup.html).
const THEME_FX = {
    halloween: ['fx-bat', 'fx-bat', 'fx-pumpkin', 'fx-ghost'],
    christmas: ['fx-snow', 'fx-snow', 'fx-star'],
    newyear: ['fx-spark', 'fx-spark', 'fx-ring'],
    valentine: ['fx-heart', 'fx-heart', 'fx-spark']
};

const FX_COLORS = {
    'fx-bat': 'var(--ghost-text)',
    'fx-pumpkin': 'var(--ghost-soft)',
    'fx-ghost': 'var(--ghost-text)',
    'fx-snow': 'var(--ghost-text)',
    'fx-star': 'var(--ghost-soft-light)',
    'fx-spark': 'var(--ghost-soft-light)',
    'fx-ring': 'var(--ghost-soft)',
    'fx-heart': 'var(--ghost-soft)'
};

// Symbol used for the lit/unlit counter on each platform heading.
const THEME_GLYPH = {
    halloween: 'fx-pumpkin'
};

function getThemeFxSymbols(theme) {
    return THEME_FX[theme] ? THEME_FX[theme].slice() : [];
}

function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function spawnParticles(row, originSelector, count) {
    try {
        const symbols = getThemeFxSymbols(document.documentElement.dataset.theme);
        if (!row || !symbols.length || prefersReducedMotion() || !row.animate) return;
        if (row.querySelectorAll('.fx-particle').length > 14) return;

        const origin = row.querySelector(originSelector) || row;
        const rowRect = row.getBoundingClientRect();
        const originRect = origin.getBoundingClientRect();
        const x = originRect.left - rowRect.left + originRect.width / 2;
        const y = originRect.top - rowRect.top + originRect.height / 2;

        for (let i = 0; i < count; i++) {
            const symbol = symbols[Math.floor(Math.random() * symbols.length)];
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            use.setAttribute('href', '#' + symbol);
            svg.appendChild(use);
            svg.setAttribute('class', 'fx-particle');
            svg.setAttribute('aria-hidden', 'true');
            svg.style.left = x + 'px';
            svg.style.top = y + 'px';
            svg.style.color = FX_COLORS[symbol] || 'currentColor';
            const size = 17 + Math.random() * 9;
            svg.style.width = size + 'px';
            svg.style.height = size + 'px';
            row.appendChild(svg);

            const dx = (Math.random() - 0.7) * 150;
            const dy = -(34 + Math.random() * 44);
            const turn = (Math.random() - 0.5) * 90;
            const animation = svg.animate([
                { transform: 'translate(-50%, -50%) scale(0.3) rotate(0deg)', opacity: 0 },
                { opacity: 1, offset: 0.2 },
                { transform: 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px)) scale(1) rotate(' + turn + 'deg)', opacity: 0 }
            ], { duration: 800 + Math.random() * 500, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', delay: i * 45 });
            animation.onfinish = () => svg.remove();
        }
    } catch (e) {
        // Effects are decoration only.
    }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const SEASON_LAYER_COUNT = { christmas: 8, newyear: 8, valentine: 6 };
const FLOURISH_STORAGE_KEY = 'ghostifyFlourishDay';

function makeHeart(extraClass) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', '#fx-heart');
    svg.appendChild(use);
    if (extraClass) svg.setAttribute('class', extraClass);
    return svg;
}

// Snow, confetti or rising hearts drifting behind the UI. It only shows in the
// gaps because the cards sit above it. Negative delays mean it is already
// mid-air the moment the popup opens.
function buildSeasonLayer(theme) {
    const count = SEASON_LAYER_COUNT[theme];
    const shell = document.querySelector('.popup-shell');
    if (!count || !shell || prefersReducedMotion()) return;
    const layer = document.createElement('div');
    layer.className = 'season-layer';
    layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < count; i++) {
        const piece = theme === 'valentine' ? makeHeart() : document.createElement('span');
        const size = theme === 'newyear' ? 5 + Math.random() * 4 : theme === 'valentine' ? 9 + Math.random() * 9 : 2.5 + Math.random() * 3;
        piece.style.setProperty('--x', (3 + Math.random() * 94) + '%');
        piece.style.setProperty('--s', size + 'px');
        piece.style.setProperty('--t', (9 + Math.random() * 9) + 's');
        piece.style.setProperty('--d', (-Math.random() * 18) + 's');
        piece.style.setProperty('--drift', ((Math.random() - 0.5) * 50) + 'px');
        piece.style.setProperty('--spin', (360 + Math.random() * 540) + 'deg');
        layer.appendChild(piece);
    }
    shell.insertBefore(layer, shell.firstChild);
}

// The first time the popup opens each day: a short shower over the whole popup
// (snow and stars, confetti, or rising hearts). After that the popup stays calm.
// ?flourish=always forces it for previews.
function seasonFlourish(theme) {
    if (!SEASON_LAYER_COUNT[theme] || prefersReducedMotion()) return;
    const forced = new URLSearchParams(window.location.search).get('flourish') === 'always';
    if (forced) {
        runFlourish(theme);
        return;
    }
    const now = new Date();
    const today = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
    chrome.storage.local.get([FLOURISH_STORAGE_KEY], (result) => {
        if (result[FLOURISH_STORAGE_KEY] === today) return;
        chrome.storage.local.set({ [FLOURISH_STORAGE_KEY]: today });
        runFlourish(theme);
    });
}

function runFlourish(theme) {
    try {
        const shell = document.querySelector('.popup-shell');
        if (!shell || !shell.animate) return;
        const height = shell.offsetHeight || 420;
        const total = theme === 'newyear' ? 28 : theme === 'christmas' ? 20 : 14;
        for (let i = 0; i < total; i++) {
            let piece;
            if (theme === 'valentine') {
                piece = makeHeart('fl-piece ' + (i % 3 === 0 ? 'fl-heart--light' : 'fl-heart'));
            } else if (theme === 'christmas' && i % 5 === 0) {
                piece = makeHeart('fl-piece fl-gold');
                piece.firstChild.setAttribute('href', '#fx-star');
            } else {
                piece = document.createElement('span');
                piece.className = theme === 'newyear' ? 'fl-piece fl-conf--' + (i % 4) : 'fl-piece fl-snow';
            }
            const size = theme === 'newyear' ? 6 + Math.random() * 5 : theme === 'valentine' ? 11 + Math.random() * 10 : 3 + Math.random() * 4;
            piece.style.left = (2 + Math.random() * 96) + '%';
            piece.style.width = size + 'px';
            piece.style.height = (theme === 'newyear' ? size * 0.55 : size) + 'px';
            piece.style.opacity = '0';
            const rising = theme === 'valentine';
            if (rising) piece.style.bottom = '-16px';
            else piece.style.top = '-14px';
            const drift = (Math.random() - 0.5) * 70;
            const travel = (rising ? -1 : 1) * (height + 30);
            const spin = rising ? 0 : 200 + Math.random() * 520;
            shell.appendChild(piece);
            const animation = piece.animate([
                { opacity: 0, transform: 'translate(0, 0) rotate(0deg)' },
                { opacity: 1, offset: 0.12 },
                { opacity: 1, offset: 0.8 },
                { opacity: 0, transform: 'translate(' + drift + 'px, ' + travel + 'px) rotate(' + spin + 'deg)' }
            ], { duration: 1700 + Math.random() * 1300, delay: Math.random() * 800, easing: 'cubic-bezier(0.3, 0.55, 0.4, 1)', fill: 'both' });
            animation.onfinish = () => piece.remove();
        }
    } catch (e) {
        // Decoration only.
    }
}

// All six switches on: Christmas lights the star, New Year strikes midnight.
// While paused nothing is protected, so nothing celebrates.
function celebrate() {
    if (isPopupPaused()) return;
    const theme = document.documentElement.dataset.theme;
    const header = document.querySelector('.header');
    if (!header) return;
    if (theme === 'christmas') spawnParticles(header, '.xm-tree', 9);
    if (theme === 'newyear') spawnParticles(header, '.ny-clock', 12);
    if (theme === 'valentine') spawnParticles(header, '.vl-hearts', 10);
}

const SEASONAL_THEMES = ['halloween', 'christmas', 'newyear', 'valentine'];

// Date windows are local time and inclusive; each season starts two days early
// to absorb store review lag. Outside them the popup keeps the default look:
// Halloween Sep 29-Nov 4, Christmas Nov 29-Dec 27, New Year Dec 28-Jan 31,
// Valentine's Feb 8-15.
function getSeasonalTheme(date = new Date()) {
    const month = date.getMonth() + 1;
    const day = date.getDate();
    if (month === 2 && day >= 8 && day <= 15) return 'valentine';
    if ((month === 9 && day >= 29) || month === 10 || (month === 11 && day <= 4)) return 'halloween';
    if ((month === 11 && day >= 29) || (month === 12 && day <= 27)) return 'christmas';
    if ((month === 12 && day >= 28) || month === 1) return 'newyear';
    return 'default';
}

function applyTheme(forced) {
    try {
        const requested = forced || new URLSearchParams(window.location.search).get('theme');
        const theme = SEASONAL_THEMES.includes(requested) || requested === 'default'
            ? requested
            : getSeasonalTheme();
        if (theme !== 'default') {
            document.documentElement.dataset.theme = theme;
            buildSeasonLayer(theme);
            seasonFlourish(theme);
            const year = document.querySelector('.ny-year');
            if (year) {
                const now = new Date();
                year.textContent = String(now.getFullYear() + (now.getMonth() === 11 ? 1 : 0));
            }
            const symbols = getThemeFxSymbols(theme);
            const ambientSymbol = theme === 'halloween' ? 'fx-bat' : symbols[symbols.length - 1];
            document.querySelectorAll('.ambient-fx use').forEach(use => {
                use.setAttribute('href', '#' + ambientSymbol);
            });
        }
    } catch (e) {
        // Theming is cosmetic; fall back to the default look.
    }
}

// Every new feature starts behind its own guard, so a failing API or a missing
// element can never stop the six privacy switches from working.
function runSafely(step) {
    try {
        step();
    } catch (e) {
        // The core controls keep working without this feature.
    }
}

function startPopup() {
    applyTheme();
    runSafely(applyTranslations);
    loadSettings();
    attachEventListeners();
    configureStoreRatingLink();
    setupHelpMenu();
    runSafely(setupOptionsMenu);
    setupSoundToggle();
    runSafely(setupPauseStrip);
    runSafely(setupLetSeenRow);
    runSafely(setupPrefs);
    runSafely(setupReviewButtons);
    updatePublicStatusSummary();
    runSafely(loadPauseAndPrefs);
    runSafely(probeLetSeen);

    const manifestData = chrome.runtime.getManifest();
    const versionSpan = document.getElementById('version-number');
    if (versionSpan) {
        versionSpan.innerText = `v${manifestData.version}`;
    }
    configureEditionRow();
}

document.addEventListener('DOMContentLoaded', () => {
    // ?lang=es|pt_BR|id|en previews a language without changing the browser.
    if (!getPreviewLanguage()) {
        startPopup();
        return;
    }
    loadPreviewMessages().then(startPopup, startPopup);
});

// js/edition.js defines GHOSTIFY_EDITION. The free build is { id: 'free' } and
// shows nothing; only a Pro build ({ id: 'pro' }) reveals the quiet row.
function configureEditionRow() {
    const edition = typeof GHOSTIFY_EDITION === 'undefined' ? null : GHOSTIFY_EDITION;
    if (!edition || edition.id !== 'pro') return;
    const row = document.getElementById('edition-row');
    if (!row) return;
    row.hidden = false;
    // The Pro build ships pro/hub.html. Creating a tab needs no tabs permission.
    row.addEventListener('click', () => {
        try {
            chrome.tabs.create({ url: chrome.runtime.getURL('pro/hub.html') });
        } catch (e) {
            // Without the tabs API the row does nothing.
        }
    });
}

// ── Translations ─────────────────────────────────────────────────────────
// Text lives in _locales/<lang>/messages.json. popup.html keeps its English
// text, so the popup reads the same without any translation; t() returns the
// browser's message and falls back to the English passed in (with $1 and $2 for
// substitutions) whenever chrome.i18n is missing or returns nothing.
let previewMessages = null;

function fillPositional(text, subs) {
    const list = subs === undefined ? [] : [].concat(subs);
    return String(text).replace(/\$(\d)/g, (match, digit) => {
        const value = list[Number(digit) - 1];
        return value === undefined ? '' : String(value);
    });
}

// The same rules as chrome.i18n for named placeholders, used by ?lang= only.
function formatPreviewMessage(entry, subs) {
    if (!entry || typeof entry.message !== 'string') return '';
    const placeholders = entry.placeholders || {};
    const text = entry.message.replace(/\$([A-Za-z0-9_@]+)\$/g, (match, name) => {
        const key = Object.keys(placeholders).find(item => item.toLowerCase() === name.toLowerCase());
        const content = key && placeholders[key] ? placeholders[key].content : '';
        return typeof content === 'string' ? content : '';
    });
    return fillPositional(text, subs);
}

function t(key, fallback, subs) {
    let text = '';
    try {
        if (previewMessages) {
            text = formatPreviewMessage(previewMessages[key], subs);
        } else if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getMessage === 'function') {
            text = chrome.i18n.getMessage(key, subs === undefined ? undefined : [].concat(subs).map(String)) || '';
        }
    } catch (e) {
        text = '';
    }
    if (text) return text;
    return typeof fallback === 'string' ? fillPositional(fallback, subs) : '';
}

function getPreviewLanguage() {
    try {
        const lang = new URLSearchParams(window.location.search).get('lang');
        return PREVIEW_LANGUAGES.includes(lang) ? lang : null;
    } catch (e) {
        return null;
    }
}

function loadPreviewMessages() {
    const lang = getPreviewLanguage();
    if (!lang || typeof fetch !== 'function') return Promise.resolve(null);
    return Promise.resolve()
        .then(() => fetch('_locales/' + lang + '/messages.json'))
        .then(response => (response && response.ok ? response.json() : null))
        .then(messages => {
            if (messages && typeof messages === 'object') previewMessages = messages;
            return previewMessages;
        })
        .catch(() => null);
}

function getUiLanguage() {
    try {
        const preview = getPreviewLanguage();
        if (preview) return preview.replace('_', '-');
        if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
            return chrome.i18n.getUILanguage() || '';
        }
    } catch (e) {
        // Keep the default language attribute.
    }
    return '';
}

function applyTranslations() {
    const lang = getUiLanguage();
    if (lang && document.documentElement) document.documentElement.lang = lang;

    document.querySelectorAll('[data-i18n]').forEach(element => {
        const text = t(element.dataset.i18n, null);
        if (text) element.textContent = text;
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(element => {
        const text = t(element.dataset.i18nAria, null);
        if (text) element.setAttribute('aria-label', text);
    });
    document.querySelectorAll('[data-i18n-tooltip]').forEach(element => {
        const text = t(element.dataset.i18nTooltip, null);
        if (text) element.dataset.tooltip = text;
    });
}

// ── Store links ──────────────────────────────────────────────────────────
function isEdgeBrowser(userAgent) {
    return EDGE_USER_AGENT_PATTERN.test(userAgent || '');
}

function isFirefoxManifest(manifest) {
    return Boolean(manifest && manifest.browser_specific_settings && manifest.browser_specific_settings.gecko);
}

// The store page that takes a rating. Every store URL lives here and not in
// popup.html, so the Firefox popup HTML never carries a Chrome store link.
function getReviewUrl(userAgent, manifest) {
    if (isEdgeBrowser(userAgent)) return EDGE_ADDONS_LISTING_URL;
    if (isFirefoxManifest(manifest)) return AMO_REVIEWS_URL;
    return CHROME_STORE_REVIEWS_URL;
}

function getReviewAriaLabel(userAgent, manifest) {
    if (isEdgeBrowser(userAgent)) return t('rateAriaEdge', 'Rate Ghostify on Microsoft Edge Add-ons');
    if (isFirefoxManifest(manifest)) return t('rateAriaFirefox', 'Rate Ghostify on Firefox Add-ons');
    return t('rateAriaChrome', 'Rate Ghostify on the Chrome Web Store');
}

function configureStoreRatingLink(userAgent = navigator.userAgent) {
    const ratingLink = document.querySelector('.rate-link');
    if (!ratingLink || !isEdgeBrowser(userAgent)) return;

    ratingLink.href = EDGE_ADDONS_LISTING_URL;
    ratingLink.setAttribute('aria-label', t('rateAriaEdge', 'Rate Ghostify on Microsoft Edge Add-ons'));
    ratingLink.dataset.tooltip = t('rateTooltipEdge', 'Enjoying Ghostify? Leave a quick rating on Microsoft Edge Add-ons.');
}

// ── Popovers ─────────────────────────────────────────────────────────────
// The help menu and the display options open the same way: Escape closes,
// an outside click closes, and opening one closes the other.
const popovers = [];

function registerPopover(trigger, menu) {
    const setOpen = (open) => {
        menu.hidden = !open;
        trigger.setAttribute('aria-expanded', String(open));
    };
    if (!popovers.length) {
        document.addEventListener('click', (event) => {
            popovers.forEach(popover => {
                if (!popover.menu.hidden && !popover.menu.contains(event.target) && !popover.trigger.contains(event.target)) {
                    popover.setOpen(false);
                }
            });
        });
        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            popovers.forEach(popover => {
                if (!popover.menu.hidden) {
                    popover.setOpen(false);
                    popover.trigger.focus();
                }
            });
        });
    }
    popovers.push({ trigger, menu, setOpen });
    trigger.addEventListener('click', () => {
        const open = menu.hidden;
        popovers.forEach(popover => {
            if (popover.menu !== menu) popover.setOpen(false);
        });
        setOpen(open);
        playTone('tap');
    });
}

function setupHelpMenu() {
    const trigger = document.getElementById('help-trigger');
    const menu = document.getElementById('help-menu');
    const copyButton = document.getElementById('help-copy');
    if (!trigger || !menu) return;

    registerPopover(trigger, menu);

    if (!copyButton) return;
    const copyTitle = document.getElementById('help-copy-title');
    copyButton.setAttribute('aria-label', t('helpCopyAria', 'Copy email address $1', [copyButton.dataset.email]));
    copyButton.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(copyButton.dataset.email);
            playTone('tap');
            if (copyTitle) copyTitle.textContent = t('helpCopiedTitle', 'Copied to clipboard');
            copyButton.classList.add('is-copied');
            setTimeout(() => {
                if (copyTitle) copyTitle.textContent = t('helpCopyTitle', 'Copy email address');
                copyButton.classList.remove('is-copied');
            }, 1600);
        } catch (e) {
            // Clipboard can be unavailable; the address stays visible to copy by hand.
        }
    });
}

function setupOptionsMenu() {
    const trigger = document.getElementById('options-trigger');
    const menu = document.getElementById('options-menu');
    if (!trigger || !menu) return;
    registerPopover(trigger, menu);
}

// ── Storage helpers ──────────────────────────────────────────────────────
// Callbacks always read lastError so a failed call never logs a warning.
function storageSet(values, done) {
    try {
        chrome.storage.local.set(values, () => {
            const failed = Boolean(chrome.runtime && chrome.runtime.lastError);
            if (done) done(!failed);
        });
    } catch (e) {
        if (done) done(false);
    }
}

function storageRemove(key, done) {
    try {
        chrome.storage.local.remove(key, () => {
            const failed = Boolean(chrome.runtime && chrome.runtime.lastError);
            if (done) done(!failed);
        });
    } catch (e) {
        if (done) done(false);
    }
}

function storageGet(keys, done) {
    try {
        chrome.storage.local.get(keys, (result) => {
            const failed = Boolean(chrome.runtime && chrome.runtime.lastError);
            done(failed ? null : (result || {}));
        });
    } catch (e) {
        done(null);
    }
}

// ── Pause ────────────────────────────────────────────────────────────────
// The rules copy src/core/pause.js: the key must hold an integer `until` that
// is still ahead, and not further away than the longest pause plus 5 minutes.
function normalizePopupPause(raw, now) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const current = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    const until = raw.until;
    if (typeof until !== 'number' || !Number.isInteger(until)) return null;
    if (!(current < until)) return null;
    if (until > current + PAUSE_MAX_AHEAD_MS) return null;
    return {
        v: 1,
        until,
        startedAt: typeof raw.startedAt === 'number' && Number.isInteger(raw.startedAt) ? raw.startedAt : null,
        duration: Object.prototype.hasOwnProperty.call(PAUSE_DURATION_MS, raw.duration) ? raw.duration : null,
        source: ['popup', 'menu', 'command'].includes(raw.source) ? raw.source : null
    };
}

function createPopupPause(duration, now) {
    if (!Object.prototype.hasOwnProperty.call(PAUSE_DURATION_MS, duration)) return null;
    const startedAt = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    return {
        v: 1,
        until: startedAt + PAUSE_DURATION_MS[duration],
        startedAt,
        duration,
        source: 'popup'
    };
}

let pauseState = null;
let pauseLoaded = false;
let settingsLoaded = false;
let renderedPaused = null;
let pauseTicker = null;

function isPopupPaused() {
    return normalizePopupPause(pauseState, Date.now()) !== null;
}

function pad2(value) {
    return value < 10 ? '0' + value : String(value);
}

// Under one hour: mm:ss. One hour and over: hours and minutes. Rounded up, so
// a pause that just started reads 15:00 and the display never shows 00:00
// while time is left.
function formatPauseRemaining(milliseconds) {
    const total = Math.max(0, Math.ceil(milliseconds / 1000));
    if (total >= 3600) {
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        return t('timeHoursMinutes', '$1h $2m', [hours, pad2(minutes)]);
    }
    return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
}

function describePauseDuration(duration) {
    if (duration === '15m') return t('duration15m', '15 minutes');
    if (duration === '1h') return t('duration1h', '1 hour');
    if (duration === '24h') return t('duration24h', '24 hours');
    return '';
}

function announcePause(active) {
    const region = document.getElementById('pause-announce');
    if (!region) return;
    if (!active) {
        region.textContent = t('resumedAnnounce', 'Resumed');
        return;
    }
    const length = describePauseDuration(active.duration);
    region.textContent = length
        ? t('pausedFor', 'Paused for $1', [length])
        : t('pausedLabel', 'Paused');
}

function setPauseTime(active, now) {
    const timeElement = document.getElementById('pause-time');
    if (!timeElement) return;
    timeElement.textContent = t('pauseTimeLeft', '$1 left', [formatPauseRemaining(active.until - now)]);
}

function stopPauseTicker() {
    if (pauseTicker === null) return;
    clearInterval(pauseTicker);
    pauseTicker = null;
}

// The countdown always comes from `until - now`, never from a counter, so a
// throttled timer cannot make it drift. When it reaches zero the strip goes
// idle by itself; the background removes the key, the popup writes nothing.
function tickPause() {
    const now = Date.now();
    const active = normalizePopupPause(pauseState, now);
    if (!active) {
        renderPause();
        return;
    }
    setPauseTime(active, now);
}

function renderPause(options = {}) {
    const now = Date.now();
    const active = normalizePopupPause(pauseState, now);
    const paused = active !== null;

    const idleRow = document.getElementById('pause-idle');
    const activeRow = document.getElementById('pause-active');
    if (idleRow) idleRow.hidden = paused;
    if (activeRow) activeRow.hidden = !paused;
    if (paused) setPauseTime(active, now);
    else {
        const timeElement = document.getElementById('pause-time');
        if (timeElement) timeElement.textContent = '';
    }

    const root = document.documentElement;
    if (root && root.dataset) root.dataset.paused = String(paused);

    if (renderedPaused !== null && renderedPaused !== paused && !options.silent) {
        announcePause(active);
    }
    renderedPaused = paused;

    if (paused && pauseTicker === null) pauseTicker = setInterval(tickPause, 1000);
    if (!paused) stopPauseTicker();

    renderStatusPill();
    if (settingsLoaded && pauseLoaded) updatePlatformCounts();
    renderLetSeen();
    renderReview();
}

function focusElement(id) {
    const element = document.getElementById(id);
    if (element && typeof element.focus === 'function') element.focus();
}

function startPause(duration) {
    if (isPopupPaused()) return;
    const payload = createPopupPause(duration, Date.now());
    if (!payload) return;
    const previous = pauseState;
    pauseState = payload;
    renderPause();
    focusElement('pause-resume');
    storageSet({ [PAUSE_STORAGE_KEY]: payload }, (ok) => {
        if (ok || pauseState !== payload) return;
        // Not stored, so the strip must not claim a pause.
        pauseState = previous;
        renderPause({ silent: true });
    });
}

function resumePause() {
    const previous = pauseState;
    pauseState = null;
    renderPause();
    focusElement('pause-15m');
    storageRemove(PAUSE_STORAGE_KEY, (ok) => {
        if (ok || pauseState !== null) return;
        pauseState = previous;
        renderPause({ silent: true });
    });
}

function setupPauseStrip() {
    document.querySelectorAll('.pause-btn').forEach(button => {
        button.addEventListener('click', () => startPause(button.dataset.pause));
    });
    const resume = document.getElementById('pause-resume');
    if (resume) resume.addEventListener('click', resumePause);

    if (window.addEventListener) window.addEventListener('pagehide', stopPauseTicker);

    // The toolbar menu, Alt+Shift+G, and another popup window all write these
    // keys; an open popup follows them.
    if (chrome.storage && chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area && area !== 'local') return;
            if (changes[PAUSE_STORAGE_KEY]) {
                pauseState = changes[PAUSE_STORAGE_KEY].newValue || null;
                renderPause();
            }
            if (changes[PREFS_STORAGE_KEY]) {
                prefsState = normalizePopupPrefs(changes[PREFS_STORAGE_KEY].newValue);
                renderPrefs();
            }
        });
    }
}

// ── Display options (warn and blur) ──────────────────────────────────────
let prefsState = { ...DEFAULT_PREFS };

function normalizePopupPrefs(raw) {
    const prefs = { ...DEFAULT_PREFS };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return prefs;
    if (typeof raw.warnBeforeReply === 'boolean') prefs.warnBeforeReply = raw.warnBeforeReply;
    if (typeof raw.blurUntilHover === 'boolean') prefs.blurUntilHover = raw.blurUntilHover;
    return prefs;
}

function renderPrefs() {
    const warn = document.getElementById('pref-warn');
    const blur = document.getElementById('pref-blur');
    if (warn) warn.setAttribute('aria-checked', String(prefsState.warnBeforeReply));
    if (blur) blur.setAttribute('aria-checked', String(prefsState.blurUntilHover));
}

// Reads the stored value first, so a change made in the toolbar menu in the
// meantime is not overwritten, and always writes the full {v, warn, blur} shape.
function togglePref(name) {
    storageGet([PREFS_STORAGE_KEY], (result) => {
        if (!result) return;
        const current = normalizePopupPrefs(result[PREFS_STORAGE_KEY]);
        const next = {
            v: 1,
            warnBeforeReply: current.warnBeforeReply,
            blurUntilHover: current.blurUntilHover
        };
        next[name] = !current[name];
        storageSet({ [PREFS_STORAGE_KEY]: next }, (ok) => {
            if (!ok) return;
            prefsState = next;
            renderPrefs();
        });
    });
}

function setupPrefs() {
    const warn = document.getElementById('pref-warn');
    const blur = document.getElementById('pref-blur');
    if (warn) warn.addEventListener('click', () => togglePref('warnBeforeReply'));
    if (blur) blur.addEventListener('click', () => togglePref('blurUntilHover'));
}

function loadPauseAndPrefs() {
    storageGet([PAUSE_STORAGE_KEY, PREFS_STORAGE_KEY], (result) => {
        if (result) {
            pauseState = result[PAUSE_STORAGE_KEY] || null;
            prefsState = normalizePopupPrefs(result[PREFS_STORAGE_KEY]);
        }
        pauseLoaded = true;
        renderPrefs();
        renderPause();
        // The review decision waits for the pause state, so a paused popup
        // never flashes the question.
        runSafely(setupReviewAsk);
    });
}

// ── Let Seen through for this chat ───────────────────────────────────────
// The background owns the state. The popup only learns `supported` and
// `active` for the active tab; it never reads, shows, or stores the thread key
// or the tab address.
let letSeenTabId = null;
let letSeenState = { supported: false, active: false };
// The probe has answered (or failed). The review ask waits for this, because it
// never shares a popup with the Let Seen row: both together would pass the 600 px
// height a browser allows for a popup.
let letSeenSettled = false;
let letSeenSettleTimer = null;
const LETSEEN_PROBE_WAIT_MS = 1500;

function settleLetSeen() {
    if (letSeenSettled) return;
    letSeenSettled = true;
    if (letSeenSettleTimer !== null) {
        clearTimeout(letSeenSettleTimer);
        letSeenSettleTimer = null;
    }
    renderReview();
}

function applyLetSeenResponse(response) {
    const supported = Boolean(response) && typeof response === 'object' && response.supported === true;
    letSeenState = { supported, active: supported && response.active === true };
    renderLetSeen();
}

function renderLetSeen() {
    const row = document.getElementById('letseen-switch');
    const note = document.getElementById('letseen-note');
    const visible = letSeenState.supported && !isPopupPaused();
    if (row) {
        row.hidden = !visible;
        row.setAttribute('aria-checked', String(letSeenState.active));
    }
    if (note) note.hidden = !(visible && letSeenState.active);
}

function sendLetSeenMessage(type) {
    if (!Number.isInteger(letSeenTabId)) return;
    try {
        chrome.runtime.sendMessage({ type, tabId: letSeenTabId }, (response) => {
            const failed = Boolean(chrome.runtime.lastError);
            if (type === 'GHOSTIFY_LETSEEN_GET') {
                applyLetSeenResponse(failed ? null : response);
                settleLetSeen();
            } else if (!failed && response !== undefined) {
                applyLetSeenResponse(response);
            }
        });
    } catch (e) {
        // The row stays as it is.
    }
}

function probeLetSeen() {
    try {
        if (!chrome.tabs || typeof chrome.tabs.query !== 'function' ||
            !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
            settleLetSeen();
            return;
        }
        letSeenSettleTimer = setTimeout(settleLetSeen, LETSEEN_PROBE_WAIT_MS);
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            void chrome.runtime.lastError;
            const tab = Array.isArray(tabs) ? tabs[0] : null;
            if (!tab || !Number.isInteger(tab.id)) {
                settleLetSeen();
                return;
            }
            letSeenTabId = tab.id;
            sendLetSeenMessage('GHOSTIFY_LETSEEN_GET');
        });
    } catch (e) {
        settleLetSeen();
    }
}

function setupLetSeenRow() {
    const row = document.getElementById('letseen-switch');
    if (row) row.addEventListener('click', () => sendLetSeenMessage('GHOSTIFY_LETSEEN_TOGGLE'));
}

// ── One-time review ask ──────────────────────────────────────────────────
// Shown once, only here, never gated on anything. It needs five opens and seven
// days, or a fresh Pro activation. Both answers end it for good. The state is
// local and written by this popup only. Not shown while paused, and not on an
// open where the Let Seen row is visible; those opens are deferred, not used up.
let reviewState = null;
let reviewEligible = false;

function isWholeNumber(value) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function freshReviewState(now) {
    return { v: 1, firstOpenAt: now, opens: 0, answered: null, answeredAt: null };
}

// Returns a clean state, or null when the stored value is not usable. An
// unusable value shows nothing and is never overwritten.
function normalizeReviewState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.v !== 1 || !isWholeNumber(raw.firstOpenAt) || !isWholeNumber(raw.opens)) return null;
    if (![null, 'rate', 'dismiss'].includes(raw.answered)) return null;
    if (raw.answeredAt !== null && !isWholeNumber(raw.answeredAt)) return null;
    return {
        v: 1,
        firstOpenAt: raw.firstOpenAt,
        opens: Math.min(raw.opens, REVIEW_OPENS_CAP),
        answered: raw.answered,
        answeredAt: raw.answeredAt
    };
}

function recordReviewOpen(state) {
    return { ...state, opens: Math.min(state.opens + 1, REVIEW_OPENS_CAP) };
}

function isReviewTriggerActive(trigger, now) {
    if (!trigger || typeof trigger !== 'object' || trigger.v !== 1) return false;
    if (!isWholeNumber(trigger.proActivatedAt)) return false;
    const age = now - trigger.proActivatedAt;
    return age >= 0 && age <= REVIEW_TRIGGER_WINDOW_MS;
}

function shouldShowReviewAsk(state, trigger, now) {
    if (!state || state.answered !== null) return false;
    if (isReviewTriggerActive(trigger, now)) return true;
    return now - state.firstOpenAt >= REVIEW_MIN_AGE_MS && state.opens >= REVIEW_MIN_OPENS;
}

function setupReviewAsk() {
    storageGet([REVIEW_STORAGE_KEY, REVIEW_TRIGGER_STORAGE_KEY], (result) => {
        if (!result) return;
        const now = Date.now();
        const stored = result[REVIEW_STORAGE_KEY];
        const state = stored === undefined ? freshReviewState(now) : normalizeReviewState(stored);
        if (!state || state.answered !== null) return;
        const next = recordReviewOpen(state);
        storageSet({ [REVIEW_STORAGE_KEY]: next }, (ok) => {
            // Fail closed: if the count could not be saved, nothing is shown.
            if (!ok) return;
            reviewState = next;
            reviewEligible = shouldShowReviewAsk(next, result[REVIEW_TRIGGER_STORAGE_KEY], now);
            renderReview();
        });
    });
}

function renderReview() {
    const ask = document.getElementById('review-ask');
    if (!ask) return;
    const show = reviewEligible && reviewState !== null && reviewState.answered === null &&
        !isPopupPaused() && letSeenSettled && !letSeenState.supported;
    ask.hidden = !show;
    if (!show) return;
    const link = document.getElementById('review-rate');
    if (!link) return;
    const manifest = chrome.runtime.getManifest();
    link.setAttribute('href', getReviewUrl(navigator.userAgent, manifest));
    link.setAttribute('aria-label', getReviewAriaLabel(navigator.userAgent, manifest));
}

function openReviewPage(url) {
    try {
        if (chrome.tabs && typeof chrome.tabs.create === 'function') {
            chrome.tabs.create({ url });
            return;
        }
    } catch (e) {
        // Fall through to a plain window.
    }
    try {
        window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
        // Nothing else to try.
    }
}

// Writes the answer, then runs `then`. If the write callback does not come
// within 400 ms, `then` still runs once, so a closing popup cannot trap the user.
function answerReview(kind, then) {
    if (!reviewState || reviewState.answered !== null) return;
    const answered = { ...reviewState, answered: kind, answeredAt: Date.now() };
    reviewState = answered;
    reviewEligible = false;
    renderReview();

    let finished = false;
    const finish = () => {
        if (finished) return;
        finished = true;
        if (then) then();
    };
    storageSet({ [REVIEW_STORAGE_KEY]: answered }, finish);
    if (then) setTimeout(finish, REVIEW_WRITE_WAIT_MS);
}

function setupReviewButtons() {
    const rate = document.getElementById('review-rate');
    const dismiss = document.getElementById('review-dismiss');
    if (rate) {
        rate.addEventListener('click', (event) => {
            event.preventDefault();
            const url = getReviewUrl(navigator.userAgent, chrome.runtime.getManifest());
            answerReview('rate', () => openReviewPage(url));
        });
    }
    if (dismiss) dismiss.addEventListener('click', () => answerReview('dismiss'));
}

// ── Switches ─────────────────────────────────────────────────────────────
// The six privacy switches are found by id. Every other control in the popup
// is a button, never one of these checkboxes, so the counts stay "of 3".
function getSettingInputs() {
    return Object.values(SETTING_INPUT_IDS)
        .map(id => document.getElementById(id))
        .filter(Boolean);
}

function getPlatformInputs(platform) {
    return Array.from(platform.querySelectorAll('input[type="checkbox"]'))
        .filter(input => SETTING_INPUT_ID_SET.has(input.id));
}

function loadSettings() {
    chrome.storage.local.get(['ghostifySettings'], (result) => {
        const settings = result.ghostifySettings || DEFAULT_SETTINGS;

        Object.entries(SETTING_INPUT_IDS).forEach(([settingKey, elementId]) => {
            const element = document.getElementById(elementId);
            if (element) {
                element.checked = settings[settingKey];
            }
        });
        settingsLoaded = true;
        if (pauseLoaded) updatePlatformCounts();
    });
}

function updatePlatformCounts() {
    const paused = isPopupPaused();
    document.querySelectorAll('.platform').forEach(platform => {
        const countElement = platform.querySelector('.platform-count');
        if (!countElement) return;
        const inputs = getPlatformInputs(platform);
        const active = inputs.filter(input => input.checked).length;
        // While paused nothing is protected: no count, no lit glyphs, no "all".
        const shown = paused ? 0 : active;
        const label = paused
            ? t('pausedLabel', 'Paused')
            : t('countOn', '$1 of $2 on', [active, inputs.length]);
        const changed = countElement.dataset.label && countElement.dataset.label !== label;
        countElement.dataset.label = label;
        countElement.textContent = '';

        const text = document.createElement('span');
        text.className = 'count-text';
        text.textContent = label;
        countElement.appendChild(text);

        const glyph = THEME_GLYPH[document.documentElement.dataset.theme];
        if (glyph) {
            const glyphs = document.createElement('span');
            glyphs.className = 'count-glyphs';
            glyphs.setAttribute('aria-hidden', 'true');
            inputs.forEach((input, index) => {
                const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
                use.setAttribute('href', '#' + glyph);
                svg.appendChild(use);
                svg.setAttribute('class', 'count-glyph' + (index < shown ? ' is-lit' : ''));
                glyphs.appendChild(svg);
            });
            countElement.appendChild(glyphs);
        }
        if (changed) {
            countElement.classList.remove('is-updating');
            void countElement.offsetWidth;
            countElement.classList.add('is-updating');
        }
        countElement.dataset.state = paused ? 'paused' : active === 0 ? 'none' : active === inputs.length ? 'all' : 'some';
        platform.dataset.state = countElement.dataset.state;
    });

    const { enabled, total } = countEnabled();
    const shownEnabled = paused ? 0 : enabled;
    document.documentElement.style.setProperty('--on-ratio', String(total ? shownEnabled / total : 0));
    document.documentElement.dataset.complete = !paused && total && enabled === total ? 'true' : 'false';
    document.querySelectorAll('.xm-orn').forEach((ornament, index) => {
        ornament.classList.toggle('is-lit', index < shownEnabled);
    });
    document.querySelectorAll('.vl-h').forEach((heart, index) => {
        heart.classList.toggle('is-lit', index < shownEnabled);
    });
}

function countEnabled() {
    const inputs = getSettingInputs();
    const enabled = inputs.filter(input => input.checked).length;
    return { enabled, total: inputs.length };
}


function attachEventListeners() {
    // Most rows are one <label>; any plain <div> row should toggle on a click
    // in its padding too, so every row behaves the same.
    document.querySelectorAll('div.row').forEach(row => {
        row.addEventListener('click', (event) => {
            if (event.target.closest('label')) return;
            const input = row.querySelector('input[type="checkbox"]');
            if (input) input.click();
        });
    });

    document.querySelectorAll('.row').forEach(row => {
        let lastHover = 0;
        row.addEventListener('mouseenter', () => {
            const now = Date.now();
            if (now - lastHover < 900) return;
            lastHover = now;
            spawnParticles(row, '.feature-chip', 1);
        });
    });

    getSettingInputs().forEach(input => {
        input.addEventListener('change', () => {
            saveSettings();
            updatePlatformCounts();
            pulseRow(input);
            spawnParticles(input.closest('.row'), '.switch', input.checked ? 6 : 2);
            const { enabled, total } = countEnabled();
            const paused = isPopupPaused();
            playTone(input.checked ? 'on' : 'off', {
                ratio: total ? enabled / total : 0,
                count: enabled,
                vanished: !paused && input.checked && enabled === total,
                reappeared: !paused && !input.checked && enabled === total - 1
            });
            if (input.checked && enabled === total) celebrate();
        });
    });
}

function saveSettings() {
    const settings = {};

    Object.entries(SETTING_INPUT_IDS).forEach(([settingKey, elementId]) => {
        settings[settingKey] = document.getElementById(elementId)?.checked ?? DEFAULT_SETTINGS[settingKey];
    });

    chrome.storage.local.set({ ghostifySettings: settings });
}

// ── Public status pill ───────────────────────────────────────────────────
// The latest feed result is kept, and the pill is drawn from it. While paused
// the pill says Paused whatever the feed says (a late response cannot turn it
// green), and it returns to the feed result on Resume.
let publicStatusView = null;
let pillShowsPaused = false;

function renderStatusPill() {
    const summaryElement = document.getElementById('public-status-summary');
    const linkElement = document.getElementById('public-status-link');
    const tooltipElement = document.getElementById('public-status-tooltip');
    if (!summaryElement) return;

    if (isPopupPaused()) {
        pillShowsPaused = true;
        summaryElement.textContent = t('pausedLabel', 'Paused');
        if (linkElement) {
            linkElement.classList.remove('is-fallback');
            linkElement.dataset.status = 'paused';
            linkElement.setAttribute('aria-label', t('statusAriaPaused', 'Open Ghostify status page. Ghostify is paused.'));
        }
        return;
    }

    if (!publicStatusView) {
        if (pillShowsPaused) {
            // Resumed before the feed answered: back to the loading look.
            pillShowsPaused = false;
            summaryElement.textContent = t('statusSummaryReview', 'Review');
            if (linkElement) {
                linkElement.dataset.status = 'review';
                linkElement.setAttribute('aria-label', t('statusAriaDefault', 'Open Ghostify status page. Verification needs review.'));
            }
        }
        return;
    }

    pillShowsPaused = false;
    const tone = publicStatusView.tone;
    summaryElement.textContent = publicStatusView.summary;
    if (tooltipElement) tooltipElement.textContent = publicStatusView.description;
    if (linkElement) {
        if (publicStatusView.fallback) linkElement.classList.add('is-fallback');
        else linkElement.classList.remove('is-fallback');
        linkElement.dataset.status = tone;
        linkElement.setAttribute('aria-label', publicStatusView.ariaLabel);
    }
}

async function updatePublicStatusSummary() {
    const summaryElement = document.getElementById('public-status-summary');
    if (!summaryElement) return;

    try {
        const data = await fetchPublicStatus();
        const summary = summarizePublicStatus(data);
        const tone = getPublicStatusTone(data);
        publicStatusView = {
            summary,
            tone,
            description: getPublicStatusDescription(data),
            ariaLabel: buildPublicStatusAriaLabel(tone, summary),
            fallback: false
        };
    } catch (e) {
        publicStatusView = {
            summary: t('statusSummaryReview', 'Review'),
            tone: 'review',
            description: t('statusUnavailableTooltip', 'Public status details are temporarily unavailable.'),
            ariaLabel: t('statusAriaUnavailable', 'Open Ghostify status page. Public status feed unavailable.'),
            fallback: true
        };
    }
    renderStatusPill();
}

function fetchPublicStatus() {
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('GET', PUBLIC_STATUS_FEED_URL, true);
        request.responseType = 'json';
        request.timeout = PUBLIC_STATUS_TIMEOUT_MS;
        request.withCredentials = false;
        request.onload = () => {
            try {
                if (request.status < 200 || request.status >= 300) {
                    throw new Error(`status ${request.status}`);
                }
                const data = request.response;
                validatePublicStatusData(data);
                resolve(data);
            } catch (error) {
                reject(error);
            }
        };
        request.onerror = () => reject(new Error('status request failed'));
        request.ontimeout = () => reject(new Error('status timeout'));
        request.send();
    });
}

function validatePublicStatusData(data) {
    if (!data || typeof data !== 'object') throw new Error('invalid status data');
    if (data.schemaVersion !== 1) throw new Error('unsupported status schema');
    if (!Array.isArray(data.entries)) throw new Error('missing status entries');
    if (data.entries.length > 32) throw new Error('status feed too large');
    if (!Array.isArray(data.history) || !data.history.length) throw new Error('missing status history');
}

function summarizePublicStatus(data) {
    const latestRecord = latestPublicStatusRecord(data.history || []);
    return formatStatusRecordDate(latestRecord) || formatLastVerifiedDate(data) || t('statusSummaryReview', 'Review');
}

function getPublicStatusDescription(data) {
    const latestRecord = latestPublicStatusRecord(data.history || []);
    return latestRecord?.title || latestRecord?.summary || t('statusOpenStatusPage', 'Open the public status page for the latest review.');
}

function getPublicStatusTone(data) {
    if (data.release?.matchesVerificationBuild === false) return 'review';
    const latestRecord = latestPublicStatusRecord(data.history || []);
    if (latestRecord && PUBLIC_STATUS_VERIFIED.has(latestRecord.publicStatus)) return 'verified';
    return 'review';
}

function latestPublicStatusRecord(history) {
    return history.find(record =>
        record?.date &&
        record?.publicStatus &&
        record.eventType !== 'release' &&
        record.eventType !== 'fix'
    ) || null;
}

function buildPublicStatusAriaLabel(tone, summary) {
    if (tone === 'verified') return t('statusAriaVerified', 'Open Ghostify status page. Verified $1.', [summary]);
    return t('statusAriaReview', 'Open Ghostify status page. Reports or review recorded $1.', [summary]);
}

function formatStatusRecordDate(record) {
    if (!record?.date) return '';
    const date = new Date(record.date);
    if (Number.isNaN(date.getTime())) return '';
    return formatShortUtcDate(date);
}

function formatLastVerifiedDate(data) {
    const entries = data.entries || [];
    const verifiedDate = latestVerificationDate(entries);
    if (!verifiedDate || Number.isNaN(verifiedDate.getTime())) return '';
    return formatShortUtcDate(verifiedDate);
}

function latestVerificationDate(entries) {
    const verifiedDates = entries
        .map(entry => entry.verifiedAt ? new Date(entry.verifiedAt) : null)
        .filter(date => date && !Number.isNaN(date.getTime()))
        .sort((left, right) => right.getTime() - left.getTime());

    return verifiedDates[0] || null;
}

function formatShortUtcDate(date) {
    return date.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
