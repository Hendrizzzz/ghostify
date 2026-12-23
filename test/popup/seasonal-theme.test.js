const assert = require("node:assert");
const fs = require("node:fs");
const vm = require("node:vm");

const popupSource = fs.readFileSync("dist/js/popup.js", "utf8");
const popupCss = fs.readFileSync("dist/css/popup.css", "utf8");
const popupHtml = fs.readFileSync("dist/popup.html", "utf8");
const popupJs = popupSource;

const context = {
    document: { addEventListener() {} },
    window: null,
};
context.window = context;
vm.runInNewContext(popupSource, context, { filename: "popup.js" });

const cases = [
    ["2026-09-28", "default"],
    ["2026-09-29", "halloween"],
    ["2026-10-15", "halloween"],
    ["2026-11-04", "halloween"],
    ["2026-11-05", "default"],
    ["2026-11-28", "default"],
    ["2026-11-29", "christmas"],
    ["2026-12-15", "christmas"],
    ["2026-12-27", "christmas"],
    ["2026-12-28", "newyear"],
    ["2026-12-31", "newyear"],
    ["2027-01-01", "newyear"],
    ["2027-01-31", "newyear"],
    ["2027-02-01", "default"],
    ["2027-02-07", "default"],
    ["2027-02-08", "valentine"],
    ["2027-02-15", "valentine"],
    ["2027-02-16", "default"],
    ["2027-06-15", "default"],
];

for (const [iso, expected] of cases) {
    const [year, month, day] = iso.split("-").map(Number);
    assert.strictEqual(
        context.getSeasonalTheme(new Date(year, month - 1, day)),
        expected,
        `${iso} should use the ${expected} theme`,
    );
}

// A season is a set of colors on the same layout, nothing else.
const themeCss = popupCss.slice(popupCss.indexOf("/* ── Seasonal themes"));
for (const theme of ["halloween", "christmas", "newyear", "valentine"]) {
    const start = themeCss.indexOf(`html[data-theme="${theme}"] {`);
    assert(start > -1, `${theme} should have its own colors`);
    const rule = themeCss.slice(start, themeCss.indexOf("}", start));
    for (const token of ["bg", "text", "muted", "soft", "ink", "off"]) {
        assert(
            rule.includes(`--ghost-${token}: #`),
            `${theme} should set --ghost-${token}`,
        );
    }
    assert(
        rule
            .split("\n")
            .slice(1)
            .every((line) => !line.trim() || /^ {4}--ghost-/.test(line)),
        `${theme} should only change color tokens`,
    );
}
// No pictures, drawn scenes, gradients, particles or idle animation.
assert(
    !/gradient\(|url\(/.test(popupCss) &&
        !/@keyframes (?!help-menu-in)/.test(popupCss) &&
        !/spawnParticles|buildSeasonLayer|seasonFlourish/.test(popupJs) &&
        !/<img|<symbol|Gradient/.test(popupHtml),
    "The popup should stay free of pictures and decoration",
);
assert(
    popupCss.includes("prefers-reduced-motion"),
    "Motion should stop under reduced motion",
);

// Smoke-test every Halloween sound path against a fake Web Audio graph, and
// keep it quiet: no single voice may ever ramp above a whisper.
let loudestVoice = 0;
function fakeParam() {
    return {
        value: 0,
        setValueAtTime() {},
        exponentialRampToValueAtTime() {},
    };
}
function fakeGainParam() {
    return {
        value: 0,
        setValueAtTime() {},
        exponentialRampToValueAtTime(level) {
            loudestVoice = Math.max(loudestVoice, level);
        },
    };
}
function fakeNode() {
    return {
        frequency: fakeParam(),
        gain: fakeGainParam(),
        Q: fakeParam(),
        connect() {},
        start() {},
        stop() {},
    };
}
const fakeAudio = {
    currentTime: 0,
    sampleRate: 8000,
    destination: {},
    createGain: fakeNode,
    createOscillator: fakeNode,
    createBiquadFilter: fakeNode,
    createConvolver: fakeNode,
    createBuffer: (channels, length) => ({
        getChannelData: () => new Float32Array(length),
    }),
    createBufferSource: fakeNode,
};
vm.runInContext("var __fake = null;", context);
context.__fake = fakeAudio;
for (const [kind, mood] of [
    ["on", { ratio: 0.5 }],
    ["on", { ratio: 1, vanished: true }],
    ["off", {}],
    ["off", { reappeared: true }],
    ["tap", {}],
]) {
    vm.runInContext("audioContext = __fake;", context);
    assert.doesNotThrow(
        () => context.playSpookySound(kind, mood),
        `Halloween ${kind} sound should run${mood.vanished ? " (bell)" : ""}${mood.reappeared ? " (breath in)" : ""}`,
    );
}
for (const play of [
    "playChristmasSound",
    "playNewYearSound",
    "playValentineSound",
]) {
    for (const [kind, mood] of [
        ["on", { ratio: 1 / 6, count: 1 }],
        ["on", { ratio: 5 / 6, count: 5 }],
        ["on", { ratio: 1, count: 6, vanished: true }],
        ["off", { ratio: 0.5, count: 3 }],
        ["off", { ratio: 5 / 6, count: 5, reappeared: true }],
        ["tap", {}],
    ]) {
        vm.runInContext("audioContext = __fake;", context);
        assert.doesNotThrow(
            () => context[play](kind, mood),
            `${play} ${kind} sound should run`,
        );
    }
}

assert(
    loudestVoice > 0 && loudestVoice <= 0.08,
    `Halloween sounds should stay quiet (loudest voice ${loudestVoice})`,
);

assert(
    !/--status-/.test(themeCss),
    "Seasonal themes must never override verification status colors",
);

console.log("popup seasonal theme tests passed");
