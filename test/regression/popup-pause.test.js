// GH-POPUP-PAUSE-001 and GH-POPUP-001 (pause side): the popup pause strip.
const assert = require("assert");

const { loadSrcModule } = require("../helpers/load-src-module");
const { createPopup, DEFAULT_NOW } = require("../popup/support/popup-harness");

const {
    PAUSE_DURATIONS,
    PAUSE_MAX_AHEAD_MS,
    PAUSE_STORAGE_KEY,
    createPause,
    normalizePause,
} = loadSrcModule("src/core/pause.js");

const NOW = DEFAULT_NOW;
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

const SIX_KEYS = [
    "igSeen",
    "igStory",
    "igTyping",
    "msgSeen",
    "msgStory",
    "msgTyping",
];

function wrote(popup, key) {
    return (
        popup.log.sets.some((values) => key in values) ||
        popup.log.removes.some((keys) => keys.includes(key))
    );
}

function validPause(overrides = {}) {
    return {
        v: 1,
        until: NOW + 15 * MIN,
        startedAt: NOW,
        duration: "15m",
        source: "menu",
        ...overrides,
    };
}

async function testContractMatchesSrcCore() {
    const popup = createPopup();
    const read = popup.read;
    assert.strictEqual(read("PAUSE_STORAGE_KEY"), PAUSE_STORAGE_KEY);
    assert.deepStrictEqual(
        JSON.parse(JSON.stringify(read("PAUSE_DURATION_MS"))),
        { ...PAUSE_DURATIONS },
        "popup durations must equal src/core/pause.js",
    );
    assert.strictEqual(read("PAUSE_MAX_AHEAD_MS"), PAUSE_MAX_AHEAD_MS);

    const table = [
        undefined,
        null,
        "paused",
        [],
        42,
        {},
        { until: "soon" },
        { until: NOW + 1.5 },
        { until: NaN },
        { until: Infinity },
        { until: NOW },
        { until: NOW - 1 },
        { until: NOW + 1 },
        { until: NOW + 15 * MIN },
        { until: NOW + PAUSE_MAX_AHEAD_MS },
        { until: NOW + PAUSE_MAX_AHEAD_MS + 1 },
        { until: NOW + 365 * 24 * HOUR },
        validPause(),
        validPause({ duration: "2h" }),
        validPause({ source: "other" }),
        validPause({ startedAt: "yesterday" }),
        validPause({ startedAt: 1.5 }),
        validPause({ extra: true }),
    ];
    for (const raw of table) {
        assert.deepStrictEqual(
            JSON.parse(
                JSON.stringify(popup.context.normalizePopupPause(raw, NOW)),
            ),
            JSON.parse(JSON.stringify(normalizePause(raw, NOW))),
            `normalizePopupPause must match normalizePause for ${JSON.stringify(raw)}`,
        );
    }

    for (const duration of ["15m", "1h", "24h", "2h", "", undefined]) {
        assert.deepStrictEqual(
            JSON.parse(
                JSON.stringify(popup.context.createPopupPause(duration, NOW)),
            ),
            JSON.parse(JSON.stringify(createPause(duration, "popup", NOW))),
            `createPopupPause must match createPause for ${duration}`,
        );
    }
}

async function testIdleStrip() {
    const popup = createPopup();
    await popup.open();
    assert.strictEqual(popup.$("pause-idle").hidden, false);
    assert.strictEqual(popup.$("pause-active").hidden, true);
    assert.deepStrictEqual(
        popup.document
            .querySelectorAll(".pause-btn")
            .map((b) => [b.textContent, b.getAttribute("aria-label"), b.type]),
        [
            ["15m", "Pause for 15 minutes", "button"],
            ["1h", "Pause for 1 hour", "button"],
            ["24h", "Pause for 24 hours", "button"],
        ],
    );
    assert.strictEqual(
        popup.$("public-status-link").dataset.status,
        "verified",
    );
    assert.notStrictEqual(
        popup.document.documentElement.dataset.paused,
        "true",
    );
}

async function testStartWritesOnlyThePauseKey() {
    for (const [id, duration, ms, announce] of [
        ["pause-15m", "15m", 15 * MIN, "Paused for 15 minutes"],
        ["pause-1h", "1h", HOUR, "Paused for 1 hour"],
        ["pause-24h", "24h", 24 * HOUR, "Paused for 24 hours"],
    ]) {
        const popup = createPopup();
        await popup.open();
        popup.$(id).click();
        await popup.flush();

        assert.deepStrictEqual(popup.writes(), [
            {
                ghostifyPause: {
                    v: 1,
                    until: NOW + ms,
                    startedAt: NOW,
                    duration,
                    source: "popup",
                },
            },
        ]);
        assert.deepStrictEqual(popup.log.removes, []);
        assert.strictEqual(wrote(popup, "ghostifySettings"), false);
        assert.strictEqual(popup.$("pause-idle").hidden, true);
        assert.strictEqual(popup.$("pause-active").hidden, false);
        assert.strictEqual(
            popup.document.activeElement,
            popup.$("pause-resume"),
            "focus moves to Resume after a pause starts",
        );
        assert.strictEqual(popup.$("pause-announce").textContent, announce);
        assert.strictEqual(
            popup.$("pause-announce").getAttribute("aria-live"),
            "polite",
        );
    }
}

async function testResumeRemovesOnlyThePauseKey() {
    const popup = createPopup({
        storage: { ghostifyPause: validPause({ source: "popup" }) },
    });
    await popup.open();
    assert.strictEqual(popup.$("pause-active").hidden, false);
    popup.$("pause-resume").click();
    await popup.flush();

    assert.deepStrictEqual(popup.log.removes, [["ghostifyPause"]]);
    assert.deepStrictEqual(popup.writes(), []);
    assert.strictEqual(popup.$("pause-idle").hidden, false);
    assert.strictEqual(popup.$("pause-active").hidden, true);
    assert.strictEqual(
        popup.document.activeElement,
        popup.$("pause-15m"),
        "focus moves to the first duration button after Resume",
    );
    assert.strictEqual(popup.$("pause-announce").textContent, "Resumed");
}

async function testNoExtendWhilePaused() {
    const popup = createPopup({ storage: { ghostifyPause: validPause() } });
    await popup.open();
    assert.strictEqual(
        popup.$("pause-idle").hidden,
        true,
        "duration buttons are hidden while paused (Resume first)",
    );
    assert.strictEqual(
        popup.context.startPause("24h"),
        undefined,
        "startPause is a no-op while a pause is active",
    );
    await popup.flush();
    assert.deepStrictEqual(popup.writes(), []);
}

async function testExpiredAndInvalidKeysShowIdle() {
    const cases = [
        ["expired", validPause({ until: NOW - 1 })],
        ["ends now", validPause({ until: NOW })],
        ["far future", validPause({ until: NOW + PAUSE_MAX_AHEAD_MS + 1 })],
        ["fractional", validPause({ until: NOW + 1000.5 })],
        ["string until", { until: String(NOW + HOUR) }],
        ["not an object", "paused"],
    ];
    for (const [label, raw] of cases) {
        const popup = createPopup({ storage: { ghostifyPause: raw } });
        await popup.open();
        assert.strictEqual(
            popup.$("pause-active").hidden,
            true,
            `${label} must show idle`,
        );
        assert.strictEqual(popup.$("pause-idle").hidden, false);
        assert.strictEqual(
            popup.$("public-status-link").dataset.status,
            "verified",
            `${label}: pill is not forced to paused`,
        );
        assert.deepStrictEqual(
            popup.writes(),
            [],
            `${label}: popup never writes`,
        );
        assert.deepStrictEqual(popup.log.removes, []);
    }
}

async function testCountdownComesFromTheClock() {
    const popup = createPopup({
        storage: { ghostifyPause: validPause({ until: NOW + 15 * MIN }) },
    });
    await popup.open();
    assert.strictEqual(popup.$("pause-time").textContent, "15:00 left");
    assert.strictEqual(
        popup.$("pause-time").getAttribute("aria-live"),
        null,
        "the countdown text itself is never live",
    );
    assert.strictEqual(
        popup.timers.filter((t) => t.every === 1000).length,
        1,
        "exactly one one-second interval while paused",
    );

    await popup.advance(1000);
    assert.strictEqual(popup.$("pause-time").textContent, "14:59 left");

    // A throttled timer must not make the display drift: jump the clock by
    // 10 minutes and let one tick run.
    popup.clock.now += 10 * MIN;
    await popup.advance(1000);
    assert.strictEqual(popup.$("pause-time").textContent, "04:58 left");
}

async function testCountdownFormatForLongPauses() {
    const popup = createPopup();
    const f = (ms) => popup.context.formatPauseRemaining(ms);
    assert.strictEqual(f(15 * MIN), "15:00");
    assert.strictEqual(f(59 * MIN + 59 * 1000), "59:59");
    assert.strictEqual(f(HOUR), "1h 00m");
    assert.strictEqual(f(HOUR + 5 * MIN), "1h 05m");
    assert.strictEqual(f(24 * HOUR), "24h 00m");
    assert.strictEqual(f(1), "00:01", "a part second rounds up, never to zero");
    assert.strictEqual(f(0), "00:00");
    assert.strictEqual(f(-5000), "00:00");
}

async function testHittingZeroGoesIdleWithoutAWrite() {
    const popup = createPopup({
        storage: { ghostifyPause: validPause({ until: NOW + 3000 }) },
    });
    await popup.open();
    assert.strictEqual(popup.$("pause-active").hidden, false);
    await popup.advance(3000);
    assert.strictEqual(popup.$("pause-active").hidden, true);
    assert.strictEqual(popup.$("pause-idle").hidden, false);
    assert.deepStrictEqual(popup.writes(), []);
    assert.deepStrictEqual(popup.log.removes, []);
    assert.strictEqual(
        popup.timers.length,
        0,
        "the interval stops when the pause ends",
    );
    assert.strictEqual(popup.$("pause-announce").textContent, "Resumed");
    assert.strictEqual(
        popup.$("public-status-link").dataset.status,
        "verified",
    );
}

async function testPagehideClearsTheInterval() {
    const popup = createPopup({ storage: { ghostifyPause: validPause() } });
    await popup.open();
    assert.strictEqual(popup.timers.length, 1);
    popup.fireWindow("pagehide");
    assert.strictEqual(popup.timers.length, 0);
}

async function testStorageSyncFromMenuOrCommand() {
    const popup = createPopup();
    await popup.open();
    assert.strictEqual(popup.$("pause-active").hidden, true);

    popup.chrome.storage.local.set({
        ghostifyPause: validPause({ source: "menu" }),
    });
    await popup.flush();
    assert.strictEqual(popup.$("pause-active").hidden, false);
    assert.strictEqual(popup.$("public-status-summary").textContent, "Paused");
    assert.strictEqual(
        popup.$("pause-announce").textContent,
        "Paused for 15 minutes",
    );

    popup.chrome.storage.local.remove("ghostifyPause");
    await popup.flush();
    assert.strictEqual(popup.$("pause-active").hidden, true);
    assert.strictEqual(popup.$("public-status-summary").textContent, "Jul 18");
    assert.strictEqual(popup.$("pause-announce").textContent, "Resumed");

    // Other keys never disturb the strip.
    popup.chrome.storage.local.set({ somethingElse: 1 });
    await popup.flush();
    assert.strictEqual(popup.$("pause-active").hidden, true);
}

async function testMissingOnChangedIsASilentNoOp() {
    const popup = createPopup({ noOnChanged: true });
    await popup.open();
    popup.$("pause-15m").click();
    await popup.flush();
    assert.strictEqual(popup.$("pause-active").hidden, false);
    assert.strictEqual(popup.writes().length, 1);
}

async function testPausedPillIsNeverGreen() {
    // The status feed resolves AFTER the pause is shown.
    const popup = createPopup({
        storage: { ghostifyPause: validPause() },
        deferStatus: true,
    });
    await popup.open();
    const link = popup.$("public-status-link");
    assert.strictEqual(link.dataset.status, "paused");
    assert.strictEqual(popup.$("public-status-summary").textContent, "Paused");
    assert.strictEqual(
        link.getAttribute("aria-label"),
        "Open Ghostify status page. Ghostify is paused.",
    );

    popup.statusRequests[0].onload();
    await popup.flush();
    assert.strictEqual(
        link.dataset.status,
        "paused",
        "a late status response must not turn the paused pill green",
    );
    assert.strictEqual(popup.$("public-status-summary").textContent, "Paused");
    assert(
        !link.getAttribute("aria-label").includes("Verified"),
        "no verified wording while paused",
    );

    // After resume the pill shows the real status again.
    popup.$("pause-resume").click();
    await popup.flush();
    assert.strictEqual(link.dataset.status, "verified");
    assert.strictEqual(popup.$("public-status-summary").textContent, "Jul 18");
    assert.strictEqual(
        link.getAttribute("aria-label"),
        "Open Ghostify status page. Verified Jul 18.",
    );
}

async function testPausedPillAfterFeedFailureStaysPaused() {
    const popup = createPopup({
        storage: { ghostifyPause: validPause() },
        deferStatus: true,
    });
    await popup.open();
    popup.statusRequests[0].onerror();
    await popup.flush();
    assert.strictEqual(popup.$("public-status-link").dataset.status, "paused");
    popup.$("pause-resume").click();
    await popup.flush();
    assert.strictEqual(popup.$("public-status-link").dataset.status, "review");
    assert.strictEqual(
        popup.$("public-status-link").getAttribute("aria-label"),
        "Open Ghostify status page. Public status feed unavailable.",
    );
}

async function testCountsAndCelebrationWhilePaused() {
    const all = Object.fromEntries(SIX_KEYS.map((k) => [k, true]));
    const popup = createPopup({
        storage: { ghostifySettings: all, ghostifyPause: validPause() },
    });
    await popup.open();
    for (const count of popup.document.querySelectorAll(".platform-count")) {
        assert.strictEqual(count.dataset.state, "paused");
        assert(count.textContent.startsWith("Paused"));
    }
    for (const platform of popup.document.querySelectorAll(".platform")) {
        assert.strictEqual(platform.dataset.state, "paused");
    }
    assert.strictEqual(
        popup.document.documentElement.dataset.complete,
        "false",
        "paused is never complete",
    );

    // The six switches keep their real values and stay editable.
    for (const input of popup.document.querySelectorAll(
        'input[type="checkbox"]',
    )) {
        assert.strictEqual(input.checked, true);
        assert.strictEqual(input.disabled, false);
    }

    let celebrated = 0;
    popup.context.spawnParticles = () => {
        celebrated += 1;
    };
    popup.document.documentElement.dataset.theme = "christmas";
    popup.context.celebrate();
    assert.strictEqual(celebrated, 0, "celebrate() is suppressed while paused");

    // Resume brings the real counts back.
    popup.$("pause-resume").click();
    await popup.flush();
    for (const count of popup.document.querySelectorAll(".platform-count")) {
        assert(!count.textContent.startsWith("Paused"));
    }
    assert.strictEqual(popup.document.documentElement.dataset.complete, "true");
}

async function testPauseNeverTouchesSettings() {
    const popup = createPopup();
    await popup.open();
    popup.$("pause-1h").click();
    await popup.flush();
    popup.$("pause-resume").click();
    await popup.flush();
    assert.strictEqual(wrote(popup, "ghostifySettings"), false);

    // A real switch still writes exactly the six keys, while paused too.
    popup.$("pause-15m").click();
    await popup.flush();
    popup.$("ig-seen").click();
    await popup.flush();
    const writes = popup.writes().filter((v) => "ghostifySettings" in v);
    assert.strictEqual(writes.length, 1);
    assert.deepStrictEqual(
        Object.keys(writes[0].ghostifySettings).sort(),
        SIX_KEYS,
    );
}

async function testFailedWriteRevertsTheStrip() {
    const popup = createPopup({ failSet: true });
    await popup.open();
    popup.$("pause-15m").click();
    await popup.flush();
    assert.strictEqual(
        popup.$("pause-active").hidden,
        true,
        "a pause that was not stored must not look active",
    );
    assert.strictEqual(
        popup.$("public-status-link").dataset.status,
        "verified",
    );
}

async function testSixSwitchesWorkWhenPauseApisFail() {
    const popup = createPopup({ failGet: true });
    await popup.open();
    popup.$("ig-typing").click();
    await popup.flush();
    assert(wrote(popup, "ghostifySettings"));
}

(async () => {
    await testContractMatchesSrcCore();
    await testIdleStrip();
    await testStartWritesOnlyThePauseKey();
    await testResumeRemovesOnlyThePauseKey();
    await testNoExtendWhilePaused();
    await testExpiredAndInvalidKeysShowIdle();
    await testCountdownComesFromTheClock();
    await testCountdownFormatForLongPauses();
    await testHittingZeroGoesIdleWithoutAWrite();
    await testPagehideClearsTheInterval();
    await testStorageSyncFromMenuOrCommand();
    await testMissingOnChangedIsASilentNoOp();
    await testPausedPillIsNeverGreen();
    await testPausedPillAfterFeedFailureStaysPaused();
    await testCountsAndCelebrationWhilePaused();
    await testPauseNeverTouchesSettings();
    await testFailedWriteRevertsTheStrip();
    await testSixSwitchesWorkWhenPauseApisFail();
    console.log("popup pause tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
