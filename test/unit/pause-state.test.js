const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");

const {
    PAUSE_ALARM_NAME,
    PAUSE_DURATIONS,
    PAUSE_MAX_AHEAD_MS,
    PAUSE_STORAGE_KEY,
    clampPauseUntil,
    createPause,
    isExpiredPause,
    isPausedAt,
    normalizePause,
} = loadSrcModule("src/core/pause.js");
const { DEFAULT_PREFS, GHOSTIFY_PREFS_STORAGE_KEY, normalizePrefs } =
    loadSrcModule("src/settings/prefs.js");

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;

function testContractConstants() {
    assert.strictEqual(PAUSE_STORAGE_KEY, "ghostifyPause");
    assert.strictEqual(PAUSE_ALARM_NAME, "ghostify-pause-end");
    assert.deepStrictEqual(
        { ...PAUSE_DURATIONS },
        { "15m": 900000, "1h": 3600000, "24h": 86400000 },
    );
    assert.strictEqual(PAUSE_MAX_AHEAD_MS, 86400000 + 300000);
}

function testNormalizePauseAcceptsValidPauses() {
    const valid = {
        v: 1,
        until: NOW + HOUR,
        startedAt: NOW,
        duration: "1h",
        source: "menu",
    };
    assert.deepStrictEqual(normalizePause(valid, NOW), valid);
    assert.strictEqual(isPausedAt(valid, NOW), true);
    assert.strictEqual(isPausedAt(valid, NOW + HOUR - 1), true);

    // Boundary: exactly now + 24h + 5 min is the last accepted value.
    assert.notStrictEqual(
        normalizePause({ until: NOW + PAUSE_MAX_AHEAD_MS }, NOW),
        null,
    );

    // Only `until` is required; missing or odd side fields become null and
    // extra keys are dropped.
    assert.deepStrictEqual(
        normalizePause(
            {
                until: NOW + 1000,
                duration: "2h",
                source: "robot",
                startedAt: "yesterday",
                extra: { deep: true },
            },
            NOW,
        ),
        {
            v: 1,
            until: NOW + 1000,
            startedAt: null,
            duration: null,
            source: null,
        },
    );
}

function testNormalizePauseRejectsEverythingElse() {
    const rejected = [
        ["undefined", undefined],
        ["null", null],
        ["string", "1h"],
        ["number", NOW + HOUR],
        ["array", [{ until: NOW + HOUR }]],
        ["empty object", {}],
        ["until string", { until: String(NOW + HOUR) }],
        ["until NaN", { until: NaN }],
        ["until Infinity", { until: Infinity }],
        ["until float", { until: NOW + HOUR + 0.5 }],
        ["until null", { until: null }],
        ["until negative", { until: -5 }],
        ["until zero", { until: 0 }],
        ["until equals now", { until: NOW }],
        ["until in the past", { until: NOW - 1 }],
        [
            "until 24h + 5min + 1ms away",
            { until: NOW + PAUSE_MAX_AHEAD_MS + 1 },
        ],
        ["until 25h away", { until: NOW + 25 * HOUR }],
        ["until a year away", { until: NOW + 365 * 24 * HOUR }],
        ["until Number.MAX_SAFE_INTEGER", { until: Number.MAX_SAFE_INTEGER }],
    ];
    for (const [label, raw] of rejected) {
        assert.strictEqual(normalizePause(raw, NOW), null, label);
        assert.strictEqual(isPausedAt(raw, NOW), false, label);
    }
}

function testPauseEndsByTheClock() {
    const raw = { until: NOW + 15 * 60 * 1000 };
    assert.strictEqual(isPausedAt(raw, NOW), true);
    assert.strictEqual(isPausedAt(raw, raw.until - 1), true);
    assert.strictEqual(isPausedAt(raw, raw.until), false);
    assert.strictEqual(isPausedAt(raw, raw.until + HOUR), false);
}

function testExpiredAndClamp() {
    assert.strictEqual(isExpiredPause({ until: NOW - 1 }, NOW), true);
    assert.strictEqual(isExpiredPause({ until: NOW }, NOW), true);
    assert.strictEqual(isExpiredPause({ until: NOW + 1 }, NOW), false);
    assert.strictEqual(isExpiredPause({ until: "x" }, NOW), false);
    assert.strictEqual(isExpiredPause({ until: NOW - 0.5 }, NOW), false);
    assert.strictEqual(isExpiredPause(null, NOW), false);
    assert.strictEqual(isExpiredPause([], NOW), false);

    assert.strictEqual(clampPauseUntil(NOW + HOUR, NOW), NOW + HOUR);
    assert.strictEqual(clampPauseUntil(NOW - 1, NOW), 0);
    assert.strictEqual(clampPauseUntil(NOW + 30 * HOUR, NOW), 0);
    assert.strictEqual(clampPauseUntil("soon", NOW), 0);
    assert.strictEqual(clampPauseUntil(undefined, NOW), 0);
}

function testCreatePause() {
    assert.deepStrictEqual(createPause("1h", "menu", NOW), {
        v: 1,
        until: NOW + HOUR,
        startedAt: NOW,
        duration: "1h",
        source: "menu",
    });
    assert.strictEqual(createPause("15m", "command", NOW).until, NOW + 900000);
    assert.strictEqual(createPause("24h", "popup", NOW).until, NOW + 86400000);
    assert.strictEqual(createPause("forever", "popup", NOW), null);
    assert.strictEqual(createPause("toString", "popup", NOW), null);
    assert.strictEqual(createPause("1h", "other", NOW).source, "popup");
    // Every pause Ghostify writes is itself valid.
    for (const duration of Object.keys(PAUSE_DURATIONS)) {
        assert.notStrictEqual(
            normalizePause(createPause(duration, "menu", NOW), NOW),
            null,
            duration,
        );
    }
}

function testPrefs() {
    assert.strictEqual(GHOSTIFY_PREFS_STORAGE_KEY, "ghostifyPrefs");
    assert.deepStrictEqual(
        { ...DEFAULT_PREFS },
        { v: 1, warnBeforeReply: true, blurUntilHover: false },
    );
    assert.deepStrictEqual(normalizePrefs(undefined), { ...DEFAULT_PREFS });
    assert.deepStrictEqual(normalizePrefs("x"), { ...DEFAULT_PREFS });
    assert.deepStrictEqual(normalizePrefs([true]), { ...DEFAULT_PREFS });
    assert.deepStrictEqual(
        normalizePrefs({
            warnBeforeReply: false,
            blurUntilHover: true,
            junk: 1,
        }),
        { v: 1, warnBeforeReply: false, blurUntilHover: true },
    );
    assert.deepStrictEqual(
        normalizePrefs({ warnBeforeReply: "no", blurUntilHover: 1 }),
        { ...DEFAULT_PREFS },
        "invalid fields use defaults",
    );
}

testContractConstants();
testNormalizePauseAcceptsValidPauses();
testNormalizePauseRejectsEverythingElse();
testPauseEndsByTheClock();
testExpiredAndClamp();
testCreatePause();
testPrefs();
console.log("pause state and prefs unit tests passed");
