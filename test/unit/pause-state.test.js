const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");

const pauseModule = loadSrcModule("src/core/pause.js");
const {
    PAUSE_SOURCES,
    PAUSE_STORAGE_KEY,
    PAUSE_VERSION,
    createPause,
    isPaused,
    isStalePause,
    normalizePause,
} = pauseModule;

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;

// A timed pause as earlier builds (v1) stored it.
const LEGACY_TIMED_PAUSE = {
    v: 1,
    until: NOW + HOUR,
    startedAt: NOW,
    duration: "1h",
    source: "popup",
};

function testContractConstants() {
    assert.strictEqual(PAUSE_STORAGE_KEY, "ghostifyPause");
    assert.strictEqual(PAUSE_VERSION, 2);
    assert.deepStrictEqual([...PAUSE_SOURCES], ["popup", "menu", "command"]);
    assert.strictEqual(Object.isFrozen(PAUSE_SOURCES), true);
    // The timed pause is gone: no durations, no clock limit, no alarm name.
    for (const removed of [
        "PAUSE_DURATIONS",
        "PAUSE_MAX_AHEAD_MS",
        "PAUSE_ALARM_NAME",
        "clampPauseUntil",
        "isExpiredPause",
        "isPausedAt",
    ]) {
        assert.strictEqual(pauseModule[removed], undefined, removed);
    }
}

function testNormalizePauseAcceptsValidPauses() {
    const valid = {
        v: 2,
        paused: true,
        startedAt: NOW,
        source: "menu",
    };
    assert.deepStrictEqual(normalizePause(valid), valid);
    assert.strictEqual(isPaused(valid), true);
    assert.strictEqual(isStalePause(valid), false);

    // Only `v` and `paused` are required; odd side fields become null and
    // extra keys are dropped.
    assert.deepStrictEqual(
        normalizePause({
            v: 2,
            paused: true,
            source: "robot",
            startedAt: "yesterday",
            until: NOW + HOUR,
            extra: { deep: true },
        }),
        { v: 2, paused: true, startedAt: null, source: null },
    );
    assert.deepStrictEqual(normalizePause({ v: 2, paused: true }), {
        v: 2,
        paused: true,
        startedAt: null,
        source: null,
    });
    assert.strictEqual(
        normalizePause({ v: 2, paused: true, startedAt: NOW + 0.5 }).startedAt,
        null,
        "a non-integer start time is dropped",
    );

    // A pause has no end: it is valid whenever it was started.
    for (const startedAt of [0, NOW - 365 * 24 * HOUR, NOW + HOUR]) {
        assert.strictEqual(isPaused({ v: 2, paused: true, startedAt }), true);
    }
}

function testNormalizePauseRejectsEverythingElse() {
    const rejected = [
        ["undefined", undefined],
        ["null", null],
        ["string", "paused"],
        ["number", NOW + HOUR],
        ["true", true],
        ["array", [{ v: 2, paused: true }]],
        ["empty object", {}],
        ["no version", { paused: true }],
        ["version 1 with paused", { v: 1, paused: true }],
        ["version 3", { v: 3, paused: true }],
        ["version as text", { v: "2", paused: true }],
        ["paused false", { v: 2, paused: false }],
        ["paused missing", { v: 2, startedAt: NOW }],
        ["paused as text", { v: 2, paused: "true" }],
        ["paused as 1", { v: 2, paused: 1 }],
        ["legacy timed pause", LEGACY_TIMED_PAUSE],
        ["legacy pause without version", { until: NOW + HOUR }],
    ];
    for (const [label, raw] of rejected) {
        assert.strictEqual(normalizePause(raw), null, label);
        assert.strictEqual(isPaused(raw), false, label);
    }
}

function testStalePause() {
    // Anything stored that is not a valid pause is stale, so the background
    // removes it. A leftover timed pause never turns into an endless one.
    for (const raw of [
        LEGACY_TIMED_PAUSE,
        { until: NOW - HOUR },
        { v: 2, paused: false },
        {},
        "1h",
        0,
        false,
        [],
    ]) {
        assert.strictEqual(isStalePause(raw), true, JSON.stringify(raw));
    }
    // Nothing stored is not stale; a valid pause is not stale.
    assert.strictEqual(isStalePause(undefined), false);
    assert.strictEqual(isStalePause(null), false);
    assert.strictEqual(isStalePause({ v: 2, paused: true }), false);
}

function testCreatePause() {
    assert.deepStrictEqual(createPause("menu", NOW), {
        v: 2,
        paused: true,
        startedAt: NOW,
        source: "menu",
    });
    assert.strictEqual(createPause("command", NOW).source, "command");
    assert.strictEqual(createPause("popup", NOW).source, "popup");
    assert.strictEqual(
        createPause("other", NOW).source,
        "popup",
        "unknown sources fall back to popup",
    );
    assert.strictEqual(createPause(undefined, NOW).source, "popup");
    assert.strictEqual("until" in createPause("menu", NOW), false);
    assert.strictEqual("duration" in createPause("menu", NOW), false);

    // A missing or odd clock value uses Date.now().
    const before = Date.now();
    const started = createPause("menu", NaN).startedAt;
    assert.ok(started >= before && started <= Date.now());

    // Every pause Ghostify writes is itself valid.
    for (const source of PAUSE_SOURCES) {
        const pause = createPause(source, NOW);
        assert.deepStrictEqual(normalizePause(pause), pause, source);
        assert.strictEqual(isStalePause(pause), false, source);
    }
}

testContractConstants();
testNormalizePauseAcceptsValidPauses();
testNormalizePauseRejectsEverythingElse();
testStalePause();
testCreatePause();
console.log("pause state unit tests passed");
