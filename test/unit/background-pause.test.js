const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");
const { makeChrome, settle } = require("../helpers/fake-chrome");

const { startCoreBackground } = loadSrcModule("src/background.js");
const { createPauseController, PAUSE_BADGE_COLOR, PAUSE_BADGE_TEXT } =
    loadSrcModule("src/background/pause.js");

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const ALARM = "ghostify-pause-end";
const PAUSE_KEY = "ghostifyPause";

function install(chrome) {
    global.chrome = chrome;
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
    assert.strictEqual(chrome.log.alarms.size, 0);

    // A popup (or the menu) writes the key; the background reacts to it.
    const until = Date.now() + HOUR;
    chrome.storage.local.set({
        [PAUSE_KEY]: {
            v: 1,
            until,
            startedAt: Date.now(),
            duration: "1h",
            source: "popup",
        },
    });
    await settle();
    assert.strictEqual(chrome.log.rules.length, 0, "no rules while paused");
    assert.strictEqual(chrome.log.badge.text, PAUSE_BADGE_TEXT);
    assert.strictEqual(chrome.log.badge.text, "II");
    assert.strictEqual(chrome.log.badge.color, PAUSE_BADGE_COLOR);
    assert.deepStrictEqual(chrome.log.alarms.get(ALARM), { when: until });

    // Resume: removing the key brings everything back.
    chrome.storage.local.remove(PAUSE_KEY);
    await settle();
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(chrome.log.badge.text, "");
    assert.strictEqual(chrome.log.alarms.has(ALARM), false, "alarm cleared");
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
    chrome.storage.local.set({
        [PAUSE_KEY]: { until: Date.now() + HOUR, duration: "1h" },
    });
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

async function testWorkerRestartRearmsARunningPause() {
    // The service worker was killed: alarms and badge are gone, rules are
    // still off, the key is still valid.
    const until = Date.now() + 30 * MINUTE;
    const chrome = makeChrome({
        storage: { [PAUSE_KEY]: { v: 1, until, duration: "1h" } },
    });
    install(chrome);
    startCoreBackground({});
    await settle();
    assert.strictEqual(chrome.log.rules.length, 0);
    assert.deepStrictEqual(chrome.log.alarms.get(ALARM), { when: until });
    assert.strictEqual(chrome.log.badge.text, "II");
    assert.deepStrictEqual(
        Object.keys(chrome.storage.local.data),
        [PAUSE_KEY],
        "a running pause is left alone",
    );
}

async function testBrowserRestartAfterThePauseEndedRestoresRules() {
    const expired = { v: 1, until: Date.now() - 5 * MINUTE, duration: "15m" };
    const chrome = makeChrome({ storage: { [PAUSE_KEY]: expired } });
    install(chrome);
    startCoreBackground({});
    await settle();
    assert.strictEqual(
        chrome.log.rules.length,
        DEFAULT_RULE_COUNT,
        "expired pause: rules are back",
    );
    assert.strictEqual(
        chrome.storage.local.data[PAUSE_KEY],
        undefined,
        "expired key is cleaned up",
    );
    assert.strictEqual(chrome.log.alarms.size, 0);
    assert.strictEqual(chrome.log.badge.text, "");

    // The same on the browser's own startup event.
    const chrome2 = makeChrome({ storage: { [PAUSE_KEY]: expired } });
    install(chrome2);
    startCoreBackground({});
    chrome2.runtime.onStartup.fire();
    await settle();
    assert.strictEqual(chrome2.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(chrome2.storage.local.data[PAUSE_KEY], undefined);
}

async function testMissingOrInvalidKeyRestoresRules() {
    const invalid = [
        ["a string", "1h"],
        ["an array", [Date.now() + HOUR]],
        ["no until", { v: 1, duration: "1h" }],
        ["until as text", { until: String(Date.now() + HOUR) }],
        ["until 3 days away", { until: Date.now() + 72 * HOUR }],
        ["until NaN", { until: NaN }],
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
        assert.strictEqual(chrome.log.alarms.size, 0, label);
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

async function testAlarmEndsThePause() {
    const chrome = makeChrome({});
    install(chrome);
    startCoreBackground({});
    await settle();
    chrome.storage.local.set({
        [PAUSE_KEY]: { until: Date.now() + HOUR, duration: "1h" },
    });
    await settle();
    assert.strictEqual(chrome.log.rules.length, 0);

    // An unrelated alarm does nothing.
    chrome.alarms.onAlarm.fire({ name: "someone-else" });
    await settle();
    assert.strictEqual(chrome.log.rules.length, 0);

    // The pause time passes while the worker slept; the alarm wakes it.
    chrome.storage.local.data[PAUSE_KEY] = {
        until: Date.now() - 1000,
        duration: "1h",
    };
    chrome.alarms.onAlarm.fire({ name: ALARM });
    await settle();
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(chrome.log.badge.text, "");
}

async function testExpiredKeyIsOnlyRemovedWhenUnchanged() {
    // Between the first read (expired) and the removal, a new pause is
    // written. The new pause must survive.
    const t0 = 1_800_000_000_000;
    const oldPause = { until: t0 - 1000, duration: "15m" };
    const newPause = { until: t0 + HOUR, duration: "1h" };
    const chrome = makeChrome({ storage: { [PAUSE_KEY]: oldPause } });
    install(chrome);
    let swapped = false;
    chrome.storage.local.beforeGetCallback = (call) => {
        // Call 1 reads settings and pause; call 2 re-reads before removing.
        if (call === 2 && !swapped) {
            swapped = true;
            chrome.storage.local.data[PAUSE_KEY] = newPause;
        }
    };
    const controller = createPauseController({ now: () => t0 });
    await controller.reconcile();
    await settle();
    assert.deepStrictEqual(
        chrome.storage.local.data[PAUSE_KEY],
        newPause,
        "a newer pause is never removed by an older expiry",
    );
}

async function testPauseTimerAndControllerHelpers() {
    const t0 = 1_800_000_000_000;
    const chrome = makeChrome({});
    install(chrome);
    let clock = t0;
    const controller = createPauseController({ now: () => clock });

    const started = await controller.start("15m", "menu");
    assert.deepStrictEqual(started, {
        v: 1,
        until: t0 + 15 * MINUTE,
        startedAt: t0,
        duration: "15m",
        source: "menu",
    });
    assert.strictEqual(chrome.log.rules.length, 0);
    assert.deepStrictEqual(chrome.log.alarms.get(ALARM), {
        when: t0 + 15 * MINUTE,
    });
    assert.strictEqual(await controller.start("forever", "menu"), null);

    // The command toggles: paused -> resume, not paused -> 1 hour.
    assert.strictEqual(await controller.toggle("command"), null);
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    const again = await controller.toggle("command");
    assert.strictEqual(again.duration, "1h");
    assert.strictEqual(again.source, "command");
    assert.strictEqual(again.until, t0 + HOUR);

    // The clock passes `until` with no other event: reconcile ends it.
    clock = t0 + HOUR + 1;
    await controller.reconcile();
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(await controller.current(), null);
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
    chrome.storage.local.set({
        [PAUSE_KEY]: { until: Date.now() + HOUR, duration: "1h" },
    });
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
    bare.storage.local.set({ [PAUSE_KEY]: { until: Date.now() + HOUR } });
    await settle();
}

async function testFailingApisDoNotBlockTheRest() {
    const chrome = makeChrome({});
    chrome.declarativeNetRequest.fail = true;
    chrome.alarms.create = () => {
        throw new Error("alarms exploded");
    };
    chrome.action.setBadgeText = () => Promise.reject(new Error("badge"));
    install(chrome);
    startCoreBackground({});
    chrome.storage.local.set({
        [PAUSE_KEY]: { until: Date.now() + HOUR, duration: "1h" },
    });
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

    // Odd messages never throw.
    for (const message of [undefined, null, {}, { type: 5 }, "x"]) {
        chrome.runtime.onMessage.listeners[0](message, {}, () => {});
    }
}

(async () => {
    await testPauseRemovesRulesAndResumeRestoresThem();
    await testRestoredRulesFollowTheSavedSettings();
    await testWorkerRestartRearmsARunningPause();
    await testBrowserRestartAfterThePauseEndedRestoresRules();
    await testMissingOrInvalidKeyRestoresRules();
    await testAlarmEndsThePause();
    await testExpiredKeyIsOnlyRemovedWhenUnchanged();
    await testPauseTimerAndControllerHelpers();
    await testMissingOptionalApisAreTolerated();
    await testFailingApisDoNotBlockTheRest();
    await testBackgroundWiringStaysCompatible();
    delete global.chrome;
    console.log("background pause unit tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
