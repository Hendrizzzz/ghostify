const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");
const { makeChrome, settle } = require("../helpers/fake-chrome");

const { startCoreBackground } = loadSrcModule("src/background.js");
const { createPauseController, PAUSE_BADGE_COLOR, PAUSE_BADGE_TEXT } =
    loadSrcModule("src/background/pause.js");

const HOUR = 60 * 60 * 1000;
const LEGACY_ALARM = "ghostify-pause-end";
const PAUSE_KEY = "ghostifyPause";
const VALID_PAUSE = { v: 2, paused: true, startedAt: 1, source: "popup" };
const LEGACY_TIMED_PAUSE = {
    v: 1,
    until: Date.now() + HOUR,
    startedAt: Date.now(),
    duration: "1h",
    source: "popup",
};

function install(chrome) {
    global.chrome = chrome;
}

function alarmsCreated(chrome) {
    return chrome.log.alarmCalls.filter((call) => call[0] === "create");
}

// All rules a default install keeps on: 1 story rule + 6 typing rules.
const DEFAULT_RULE_COUNT = 7;

async function testPauseRemovesRulesAndResumeRestoresThem() {
    const chrome = makeChrome({});
    install(chrome);
    startCoreBackground({});
    await settle();
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(chrome.log.badge.text, "");

    // The popup writes the key; the background reacts to it.
    chrome.storage.local.set({ [PAUSE_KEY]: VALID_PAUSE });
    await settle();
    assert.strictEqual(chrome.log.rules.length, 0, "no rules while paused");
    assert.strictEqual(chrome.log.badge.text, PAUSE_BADGE_TEXT);
    assert.strictEqual(chrome.log.badge.text, "II");
    assert.strictEqual(chrome.log.badge.color, PAUSE_BADGE_COLOR);
    assert.deepStrictEqual(
        chrome.storage.local.data[PAUSE_KEY],
        VALID_PAUSE,
        "a valid pause is left alone",
    );

    // Resume: removing the key brings everything back.
    chrome.storage.local.remove(PAUSE_KEY);
    await settle();
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(chrome.log.badge.text, "");
    assert.deepStrictEqual(alarmsCreated(chrome), [], "no alarm is created");
}

async function testRestoredRulesFollowTheSavedSettings() {
    const chrome = makeChrome({
        storage: { ghostifySettings: { igStory: false, msgTyping: true } },
    });
    install(chrome);
    startCoreBackground({});
    await settle();
    // igStory off: only the six typing rules.
    assert.strictEqual(chrome.log.rules.length, 6);
    chrome.storage.local.set({ [PAUSE_KEY]: VALID_PAUSE });
    await settle();
    assert.strictEqual(chrome.log.rules.length, 0);
    chrome.storage.local.remove(PAUSE_KEY);
    await settle();
    assert.strictEqual(
        chrome.log.rules.length,
        6,
        "the pause never edited the settings, so they come back unchanged",
    );
    assert.deepStrictEqual(chrome.storage.local.data.ghostifySettings, {
        igStory: false,
        msgTyping: true,
    });
}

async function testWorkerRestartKeepsARunningPause() {
    // The service worker was killed: the badge is gone, the key is valid.
    // A pause has no end, so it is still on however long the worker slept.
    const chrome = makeChrome({ storage: { [PAUSE_KEY]: VALID_PAUSE } });
    install(chrome);
    startCoreBackground({});
    await settle();
    assert.strictEqual(chrome.log.rules.length, 0);
    assert.strictEqual(chrome.log.badge.text, "II");
    assert.deepStrictEqual(chrome.storage.local.data, {
        [PAUSE_KEY]: VALID_PAUSE,
    });
    assert.deepStrictEqual(alarmsCreated(chrome), []);

    // The browser's own startup event: still paused.
    chrome.runtime.onStartup.fire();
    await settle();
    assert.strictEqual(chrome.log.rules.length, 0);
    assert.strictEqual(chrome.log.badge.text, "II");
}

async function testLegacyTimedPauseIsNotPausedAndIsRemoved() {
    // An update from a build with timed pauses leaves a v1 key behind. It
    // reads as "not paused" (protection on) and reconcile removes it, so it
    // can never become an endless pause.
    const chrome = makeChrome({
        storage: { [PAUSE_KEY]: LEGACY_TIMED_PAUSE },
    });
    chrome.log.alarms.set(LEGACY_ALARM, { when: LEGACY_TIMED_PAUSE.until });
    install(chrome);
    startCoreBackground({});
    await settle();
    assert.strictEqual(
        chrome.log.rules.length,
        DEFAULT_RULE_COUNT,
        "legacy timed pause: rules are on",
    );
    assert.strictEqual(
        Object.prototype.hasOwnProperty.call(
            chrome.storage.local.data,
            PAUSE_KEY,
        ),
        false,
        "legacy key is removed",
    );
    assert.strictEqual(chrome.log.badge.text, "");
    assert.strictEqual(
        chrome.log.alarms.has(LEGACY_ALARM),
        false,
        "the old pause-end alarm is cleared",
    );
    assert.deepStrictEqual(alarmsCreated(chrome), []);

    // The same through install (an update) and the browser's startup event.
    for (const event of ["onInstalled", "onStartup"]) {
        const next = makeChrome({
            storage: { [PAUSE_KEY]: LEGACY_TIMED_PAUSE },
        });
        install(next);
        startCoreBackground({});
        next.runtime[event].fire();
        await settle();
        assert.strictEqual(next.log.rules.length, DEFAULT_RULE_COUNT, event);
        assert.strictEqual(next.storage.local.data[PAUSE_KEY], undefined);
        assert.strictEqual(next.log.badge.text, "", event);
    }
}

// A Pause written between reading a stale key and removing it must survive:
// the controller reads the key again before it deletes anything.
async function testStaleKeyCleanupNeverDeletesANewPause() {
    const chrome = makeChrome({
        storage: { [PAUSE_KEY]: LEGACY_TIMED_PAUSE },
    });
    install(chrome);
    const local = chrome.storage.local;
    const originalGet = local.get.bind(local);
    let reads = 0;
    local.get = (keys, callback) => {
        reads += 1;
        // The user presses Pause right after the first read saw the old key.
        if (reads === 2) local.data[PAUSE_KEY] = { ...VALID_PAUSE };
        return originalGet(keys, callback);
    };
    const controller = createPauseController();
    await controller.reconcile();
    assert.deepStrictEqual(
        local.data[PAUSE_KEY],
        VALID_PAUSE,
        "the new pause is kept",
    );
}

async function testMalformedValuesNeverPause() {
    const invalid = [
        ["a string", "paused"],
        ["true", true],
        ["an array", [VALID_PAUSE]],
        ["empty object", {}],
        ["paused false", { v: 2, paused: false }],
        ["paused as text", { v: 2, paused: "true" }],
        ["no version", { paused: true }],
        ["version 1 flag", { v: 1, paused: true }],
        ["version as text", { v: "2", paused: true }],
        ["legacy without version", { until: Date.now() + HOUR }],
    ];
    for (const [label, raw] of invalid) {
        const chrome = makeChrome({ storage: { [PAUSE_KEY]: raw } });
        install(chrome);
        startCoreBackground({});
        await settle();
        assert.strictEqual(
            chrome.log.rules.length,
            DEFAULT_RULE_COUNT,
            `${label}: protection stays on`,
        );
        assert.strictEqual(chrome.log.badge.text, "", label);
        assert.strictEqual(
            chrome.storage.local.data[PAUSE_KEY],
            undefined,
            `${label}: removed`,
        );
        assert.deepStrictEqual(alarmsCreated(chrome), [], label);
    }

    // A rule-less state left by an earlier pause, with the key now missing.
    const chrome = makeChrome({});
    install(chrome);
    startCoreBackground({});
    await settle();
    chrome.log.rules = [];
    chrome.runtime.onStartup.fire();
    await settle();
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
}

async function testControllerStartResumeToggle() {
    const t0 = 1_800_000_000_000;
    const chrome = makeChrome({});
    install(chrome);
    const controller = createPauseController({ now: () => t0 });

    assert.strictEqual(await controller.current(), null);
    const started = await controller.start("menu");
    assert.deepStrictEqual(started, {
        v: 2,
        paused: true,
        startedAt: t0,
        source: "menu",
    });
    assert.deepStrictEqual(chrome.storage.local.data[PAUSE_KEY], started);
    assert.deepStrictEqual(await controller.current(), started);
    assert.strictEqual(chrome.log.rules.length, 0);
    assert.strictEqual(chrome.log.badge.text, "II");

    await controller.resume();
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(await controller.current(), null);
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(chrome.log.badge.text, "");

    // The command toggles: not paused -> pause, paused -> resume.
    const toggled = await controller.toggle("command");
    assert.deepStrictEqual(toggled, {
        v: 2,
        paused: true,
        startedAt: t0,
        source: "command",
    });
    assert.strictEqual(chrome.log.rules.length, 0);
    assert.strictEqual(await controller.toggle("command"), null);
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);

    // A stored legacy pause counts as "not paused": toggle starts a new one.
    chrome.storage.local.data[PAUSE_KEY] = LEGACY_TIMED_PAUSE;
    assert.strictEqual(await controller.current(), null);
    const fresh = await controller.toggle("command");
    assert.strictEqual(fresh.v, 2);
    assert.deepStrictEqual(chrome.storage.local.data[PAUSE_KEY], fresh);

    // Unknown sources are recorded as the popup.
    await controller.resume();
    assert.strictEqual((await controller.start("robot")).source, "popup");

    // Reconcile resolves with the current pause.
    assert.deepStrictEqual(
        await controller.reconcile(),
        chrome.storage.local.data[PAUSE_KEY],
    );
    await controller.resume();
    assert.strictEqual(await controller.reconcile(), null);

    // No timers or alarms at any point: a pause only ends when resumed.
    assert.deepStrictEqual(alarmsCreated(chrome), []);
}

async function testOverlappingShortcuts() {
    const chrome = makeChrome({});
    install(chrome);
    const controller = createPauseController();
    const [first, second] = await Promise.all([
        controller.toggle("command"),
        controller.toggle("command"),
    ]);
    assert(first, "the first shortcut pauses");
    assert.strictEqual(second, null, "the second shortcut must resume");
    assert.strictEqual(await controller.current(), null);
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(chrome.log.badge.text, "");

    await controller.start("menu");
    await Promise.all([
        controller.toggle("command"),
        controller.toggle("command"),
    ]);
    assert(await controller.current(), "resumed, then paused again");
    assert.strictEqual(chrome.log.rules.length, 0);
}

async function testTransientRuleFailure() {
    const chrome = makeChrome({});
    install(chrome);
    const controller = createPauseController();
    await controller.start("menu");
    const dnr = chrome.declarativeNetRequest;
    const update = dnr.updateDynamicRules;
    let attempts = 0;
    dnr.updateDynamicRules = (change) => {
        if (++attempts === 1) return Promise.reject(new Error("temporary"));
        return update(change);
    };
    await controller.resume();
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(attempts, 2);

    // A pause requested during recovery must win over a stale restore.
    attempts = 0;
    dnr.updateDynamicRules = (change) => {
        if (++attempts === 1) {
            chrome.storage.local.set({
                [PAUSE_KEY]: { ...VALID_PAUSE, startedAt: Date.now() },
            });
            return Promise.reject(new Error("temporary"));
        }
        return update(change);
    };
    await controller.reconcile();
    assert.strictEqual(chrome.log.rules.length, 0);
    assert.strictEqual(chrome.log.badge.text, PAUSE_BADGE_TEXT);

    attempts = 0;
    dnr.updateDynamicRules = () => {
        attempts++;
        return Promise.reject(new Error("persistent"));
    };
    await controller.resume();
    assert.strictEqual(attempts, 2, "persistent errors must not loop");
    assert.strictEqual(chrome.log.badge.text, "");
}

async function testMissingOptionalApisAreTolerated() {
    const chrome = makeChrome({
        alarms: false,
        action: false,
        contextMenus: false,
        commands: false,
        tabs: false,
    });
    install(chrome);
    startCoreBackground({});
    chrome.runtime.onInstalled.fire();
    chrome.runtime.onStartup.fire();
    chrome.storage.local.set({ [PAUSE_KEY]: VALID_PAUSE });
    await settle();
    assert.strictEqual(
        chrome.log.rules.length,
        0,
        "pause works without extras",
    );
    chrome.storage.local.remove(PAUSE_KEY);
    await settle();
    assert.strictEqual(
        chrome.log.rules.length,
        DEFAULT_RULE_COUNT,
        "rules return without alarms, badge, or menus",
    );

    // No declarativeNetRequest at all.
    const bare = makeChrome({
        declarativeNetRequest: false,
        alarms: false,
        action: false,
        contextMenus: false,
        commands: false,
        tabs: false,
    });
    install(bare);
    startCoreBackground({});
    bare.storage.local.set({ [PAUSE_KEY]: VALID_PAUSE });
    await settle();
}

async function testFailingApisDoNotBlockTheRest() {
    const chrome = makeChrome({});
    chrome.declarativeNetRequest.fail = true;
    chrome.alarms.clear = () => {
        throw new Error("alarms exploded");
    };
    chrome.action.setBadgeText = () => Promise.reject(new Error("badge"));
    install(chrome);
    startCoreBackground({});
    chrome.storage.local.set({ [PAUSE_KEY]: VALID_PAUSE });
    await settle();
    chrome.declarativeNetRequest.fail = false;
    chrome.storage.local.remove(PAUSE_KEY);
    await settle();
    assert.strictEqual(
        chrome.log.rules.length,
        DEFAULT_RULE_COUNT,
        "a failed step never leaves protection off for good",
    );
}

async function testBackgroundWiringStaysCompatible() {
    const chrome = makeChrome({ storage: { ghostifyConfig: { old: true } } });
    install(chrome);
    startCoreBackground({});
    assert.strictEqual(
        chrome.runtime.onInstalled.listeners.length,
        1,
        "one install listener",
    );
    assert.strictEqual(chrome.runtime.onStartup.listeners.length, 1);
    assert.strictEqual(chrome.runtime.onMessage.listeners.length, 1);
    assert.strictEqual(chrome.storage.onChanged.listeners.length, 1);
    // The timed pause and Let Seen through are gone: no alarm or tab
    // listeners are registered.
    assert.strictEqual(chrome.alarms.onAlarm.listeners.length, 0);
    assert.strictEqual(chrome.tabs.onRemoved.listeners.length, 0);
    chrome.runtime.onInstalled.fire();
    await settle();
    assert.strictEqual(
        chrome.storage.local.data.ghostifyConfig,
        undefined,
        "obsolete runtime config cache is removed on update",
    );

    // GHOSTIFY_PING behaves exactly as before.
    let response;
    const returned = chrome.runtime.onMessage.listeners[0](
        { type: "GHOSTIFY_PING" },
        {},
        (value) => {
            response = value;
        },
    );
    assert.deepStrictEqual(response, { status: "alive" });
    assert.strictEqual(returned, true);

    // Removed message types get no answer and leave the channel closed.
    for (const type of [
        "GHOSTIFY_LETSEEN_GET",
        "GHOSTIFY_LETSEEN_TOGGLE",
        "GHOSTIFY_LETSEEN_END",
        "GHOSTIFY_FRAME_INIT",
    ]) {
        let answered = false;
        const kept = chrome.runtime.onMessage.listeners[0](
            { type, tabId: 7 },
            {},
            () => {
                answered = true;
            },
        );
        assert.strictEqual(kept, false, type);
        assert.strictEqual(answered, false, type);
    }

    // Odd messages never throw.
    for (const message of [undefined, null, {}, { type: 5 }, "x"]) {
        chrome.runtime.onMessage.listeners[0](message, {}, () => {});
    }
}

(async () => {
    await testPauseRemovesRulesAndResumeRestoresThem();
    await testRestoredRulesFollowTheSavedSettings();
    await testWorkerRestartKeepsARunningPause();
    await testLegacyTimedPauseIsNotPausedAndIsRemoved();
    await testStaleKeyCleanupNeverDeletesANewPause();
    await testMalformedValuesNeverPause();
    await testControllerStartResumeToggle();
    await testOverlappingShortcuts();
    await testTransientRuleFailure();
    await testMissingOptionalApisAreTolerated();
    await testFailingApisDoNotBlockTheRest();
    await testBackgroundWiringStaysCompatible();
    delete global.chrome;
    console.log("background pause unit tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
