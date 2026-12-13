// GH-POPUP-PAUSE-001 and GH-POPUP-001 (pause side): the popup pause strip.
// A pause has no end time: it lasts until the user presses Resume.
const assert = require("assert");

const { loadSrcModule } = require("../helpers/load-src-module");
const { createPopup, DEFAULT_NOW } = require("../popup/support/popup-harness");

const { PAUSE_STORAGE_KEY, PAUSE_VERSION, createPause, normalizePause } =
    loadSrcModule("src/core/pause.js");

const NOW = DEFAULT_NOW;
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const SIX_KEYS = [
    "igSeen",
    "igStory",
    "igTyping",
    "msgSeen",
    "msgStory",
    "msgTyping",
];

function plain(value) {
    return JSON.parse(JSON.stringify(value));
}

function wrote(popup, key) {
    return (
        popup.log.sets.some((values) => key in values) ||
        popup.log.removes.some((keys) => keys.includes(key))
    );
}

function validPause(overrides = {}) {
    return {
        v: 2,
        paused: true,
        startedAt: NOW,
        source: "menu",
        ...overrides,
    };
}

// A timed pause as earlier builds (v1) stored it.
function legacyTimedPause(overrides = {}) {
    return {
        v: 1,
        until: NOW + 15 * MIN,
        startedAt: NOW,
        duration: "15m",
        source: "popup",
        ...overrides,
    };
}

// True when popup.js declares a top-level binding with this name.
function declares(popup, name) {
    try {
        popup.read(name);
        return true;
    } catch (e) {
        return false;
    }
}

async function testContractMatchesSrcCore() {
    const popup = createPopup();
    const read = popup.read;
    assert.strictEqual(read("PAUSE_STORAGE_KEY"), PAUSE_STORAGE_KEY);
    assert.strictEqual(read("PAUSE_VERSION"), PAUSE_VERSION);
    assert.strictEqual(read("PAUSE_VERSION"), 2);
    for (const removed of [
        "PAUSE_DURATION_MS",
        "PAUSE_MAX_AHEAD_MS",
        "formatPauseRemaining",
    ]) {
        assert.strictEqual(
            declares(popup, removed),
            false,
            `${removed} is gone`,
        );
    }

    const table = [
        undefined,
        null,
        "paused",
        [],
        42,
        true,
        {},
        { paused: true },
        { v: 1, paused: true },
        { v: 3, paused: true },
        { v: "2", paused: true },
        { v: 2, paused: false },
        { v: 2, paused: "true" },
        { v: 2, paused: 1 },
        { until: NOW + HOUR },
        legacyTimedPause(),
        validPause(),
        validPause({ source: "popup" }),
        validPause({ source: "command" }),
        validPause({ source: "other" }),
        validPause({ startedAt: "yesterday" }),
        validPause({ startedAt: 1.5 }),
        validPause({ startedAt: undefined }),
        validPause({ extra: true, until: NOW + HOUR }),
    ];
    for (const raw of table) {
        assert.deepStrictEqual(
            plain(popup.context.normalizePopupPause(raw)),
            plain(normalizePause(raw)),
            `normalizePopupPause must match normalizePause for ${JSON.stringify(raw)}`,
        );
    }

    for (const now of [NOW, NOW + DAY, 0]) {
        assert.deepStrictEqual(
            plain(popup.context.createPopupPause(now)),
            plain(createPause("popup", now)),
            `createPopupPause must match createPause for ${now}`,
        );
    }
}

async function testIdleStrip() {
    const popup = createPopup();
    await popup.open();
    assert.strictEqual(popup.$("pause-idle").hidden, false);
    assert.strictEqual(popup.$("pause-active").hidden, true);
    const start = popup.$("pause-start");
    assert.strictEqual(start.localName, "button");
    assert.strictEqual(start.type, "button");
    assert.strictEqual(
        start.getAttribute("aria-label"),
        "Pause Ghostify until you resume",
    );
    assert.strictEqual(start.closest("#pause-idle"), popup.$("pause-idle"));
    assert.ok(start.textContent.includes("Pause"));
    assert.ok(start.textContent.includes("Until you resume"));
    assert.deepStrictEqual(
        popup.document.querySelectorAll("#pause-idle button").length,
        1,
        "one pause button, no durations",
    );
    assert.strictEqual(popup.document.querySelectorAll(".pause-btn").length, 0);
    for (const id of ["pause-15m", "pause-1h", "pause-24h", "pause-time"]) {
        assert.strictEqual(popup.$(id), null, `${id} is gone`);
    }
    assert.strictEqual(
        popup.$("public-status-link").dataset.status,
        "verified",
    );
    assert.strictEqual(popup.document.documentElement.dataset.paused, "false");
}

async function testStartWritesOnlyThePauseKey() {
    const popup = createPopup();
    await popup.open();
    popup.$("pause-start").click();
    await popup.flush();

    assert.deepStrictEqual(popup.writes(), [
        {
            ghostifyPause: {
                v: 2,
                paused: true,
                startedAt: NOW,
                source: "popup",
            },
        },
    ]);
    assert.deepStrictEqual(popup.log.removes, []);
    assert.strictEqual(wrote(popup, "ghostifySettings"), false);
    assert.strictEqual(popup.$("pause-idle").hidden, true);
    assert.strictEqual(popup.$("pause-active").hidden, false);
    assert.strictEqual(popup.document.documentElement.dataset.paused, "true");
    assert.ok(popup.$("pause-active").textContent.includes("Paused"));
    assert.ok(
        popup.$("pause-active").textContent.includes("Nothing is hidden"),
    );
    assert.strictEqual(
        popup.document.activeElement,
        popup.$("pause-resume"),
        "focus moves to Resume after a pause starts",
    );
    assert.strictEqual(popup.$("pause-announce").textContent, "Paused");
    assert.strictEqual(
        popup.$("pause-announce").getAttribute("aria-live"),
        "polite",
    );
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
        popup.$("pause-start"),
        "focus moves to the pause button after Resume",
    );
    assert.strictEqual(popup.$("pause-announce").textContent, "Resumed");
}

async function testStartIsANoOpWhilePaused() {
    const popup = createPopup({ storage: { ghostifyPause: validPause() } });
    await popup.open();
    assert.strictEqual(
        popup.$("pause-idle").hidden,
        true,
        "the pause button is hidden while paused (Resume first)",
    );
    assert.strictEqual(
        popup.context.startPause(),
        undefined,
        "startPause is a no-op while a pause is active",
    );
    await popup.flush();
    assert.deepStrictEqual(popup.writes(), []);
}

async function testLegacyAndInvalidKeysShowIdle() {
    const cases = [
        ["legacy timed pause", legacyTimedPause()],
        ["legacy pause long past", legacyTimedPause({ until: NOW - HOUR })],
        ["legacy without version", { until: NOW + HOUR }],
        ["version 1 flag", { v: 1, paused: true }],
        ["paused false", validPause({ paused: false })],
        ["paused as text", validPause({ paused: "true" })],
        ["not an object", "paused"],
        ["array", [validPause()]],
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

        // Pressing Pause replaces the leftover value with a real pause.
        popup.$("pause-start").click();
        await popup.flush();
        assert.deepStrictEqual(popup.writes(), [
            {
                ghostifyPause: {
                    v: 2,
                    paused: true,
                    startedAt: NOW,
                    source: "popup",
                },
            },
        ]);
    }
}

async function testPauseHasNoTimerAndNoEnd() {
    const idle = createPopup();
    await idle.open();
    const idleTimers = idle.timers.length;

    const popup = createPopup({ storage: { ghostifyPause: validPause() } });
    await popup.open();
    assert.strictEqual(
        popup.timers.length,
        idleTimers,
        "a pause starts no countdown or ticker",
    );
    assert.strictEqual(
        popup.timers.filter((t) => t.every === 1000).length,
        0,
        "no one-second interval",
    );

    // Time passing never ends the pause in the popup.
    await popup.advance(25 * HOUR);
    popup.clock.now += 30 * DAY;
    await popup.advance(1000);
    assert.strictEqual(popup.$("pause-active").hidden, false);
    assert.strictEqual(popup.$("public-status-link").dataset.status, "paused");
    assert.deepStrictEqual(popup.writes(), []);
    assert.deepStrictEqual(popup.log.removes, []);
    assert.strictEqual(popup.$("pause-announce").textContent, "");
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
    assert.strictEqual(popup.$("pause-announce").textContent, "Paused");

    popup.chrome.storage.local.remove("ghostifyPause");
    await popup.flush();
    assert.strictEqual(popup.$("pause-active").hidden, true);
    assert.strictEqual(popup.$("public-status-summary").textContent, "Jul 18");
    assert.strictEqual(popup.$("pause-announce").textContent, "Resumed");

    // A legacy timed pause written by an older build reads as not paused.
    popup.chrome.storage.local.set({ ghostifyPause: legacyTimedPause() });
    await popup.flush();
    assert.strictEqual(popup.$("pause-active").hidden, true);

    // Other keys never disturb the strip.
    popup.chrome.storage.local.set({ somethingElse: 1 });
    await popup.flush();
    assert.strictEqual(popup.$("pause-active").hidden, true);
}

async function testMissingOnChangedIsASilentNoOp() {
    const popup = createPopup({ noOnChanged: true });
    await popup.open();
    popup.$("pause-start").click();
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
    popup.$("pause-start").click();
    await popup.flush();
    popup.$("pause-resume").click();
    await popup.flush();
    assert.strictEqual(wrote(popup, "ghostifySettings"), false);

    // A real switch still writes exactly the six keys, while paused too.
    popup.$("pause-start").click();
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
    popup.$("pause-start").click();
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
    await testStartIsANoOpWhilePaused();
    await testLegacyAndInvalidKeysShowIdle();
    await testPauseHasNoTimerAndNoEnd();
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
