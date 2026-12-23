const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");
const { makeChrome, settle } = require("../helpers/fake-chrome");

const { startCoreBackground } = loadSrcModule("src/background.js");
const {
    COMMAND_TOGGLE_PAUSE,
    MENU_IDS,
    MENU_MESSAGE_KEYS,
    MENU_TITLES,
    buildMenuItems,
} = loadSrcModule("src/background/menus.js");

const PAUSE_KEY = "ghostifyPause";
const VALID_PAUSE = { v: 2, paused: true, startedAt: 1, source: "popup" };
const DEFAULT_RULE_COUNT = 7;

function install(chrome) {
    global.chrome = chrome;
}

function menuIds(chrome) {
    return chrome.log.menus.map((item) => item.id);
}

function testMenuItems() {
    assert.deepStrictEqual(
        { ...MENU_IDS },
        { pause: "ghostify-pause", resume: "ghostify-resume" },
    );
    assert.deepStrictEqual(
        { ...MENU_TITLES },
        {
            "ghostify-pause": "Pause Ghostify",
            "ghostify-resume": "Resume Ghostify",
        },
    );
    assert.deepStrictEqual(
        { ...MENU_MESSAGE_KEYS },
        {
            "ghostify-pause": "pauseGhostify",
            "ghostify-resume": "resumeGhostify",
        },
    );
    assert.strictEqual(COMMAND_TOGGLE_PAUSE, "toggle-pause");

    // Without chrome.i18n the English titles are used.
    install(makeChrome({}));
    assert.deepStrictEqual(buildMenuItems({ paused: false }), [
        { id: "ghostify-pause", title: "Pause Ghostify", contexts: ["action"] },
    ]);
    assert.deepStrictEqual(buildMenuItems({ paused: true }), [
        {
            id: "ghostify-resume",
            title: "Resume Ghostify",
            contexts: ["action"],
        },
    ]);

    // With chrome.i18n the translation is shown; an empty answer falls back.
    const chrome = makeChrome({});
    const asked = [];
    chrome.i18n = {
        getMessage(key) {
            asked.push(key);
            return key === "pauseGhostify" ? "Pausar Ghostify" : "";
        },
    };
    install(chrome);
    assert.strictEqual(
        buildMenuItems({ paused: false })[0].title,
        "Pausar Ghostify",
    );
    assert.strictEqual(
        buildMenuItems({ paused: true })[0].title,
        "Resume Ghostify",
    );
    assert.deepStrictEqual(asked, ["pauseGhostify", "resumeGhostify"]);
}

async function testMenusAreBuiltOnInstallAndStartup() {
    const chrome = makeChrome({});
    install(chrome);
    startCoreBackground({});
    assert.strictEqual(chrome.contextMenus.onClicked.listeners.length, 1);
    chrome.runtime.onInstalled.fire();
    await settle();
    assert.deepStrictEqual(chrome.log.menuCalls, [
        "removeAll",
        "create:ghostify-pause",
    ]);
    assert.deepStrictEqual(menuIds(chrome), [MENU_IDS.pause]);
    chrome.runtime.onStartup.fire();
    await settle();
    assert.strictEqual(
        chrome.log.menuCalls.filter((c) => c === "removeAll").length,
        2,
    );
    assert.deepStrictEqual(menuIds(chrome), [MENU_IDS.pause]);

    // Pausing swaps the one item to Resume; resuming swaps it back.
    chrome.storage.local.set({ [PAUSE_KEY]: VALID_PAUSE });
    await settle();
    assert.deepStrictEqual(menuIds(chrome), [MENU_IDS.resume]);
    chrome.storage.local.remove(PAUSE_KEY);
    await settle();
    assert.deepStrictEqual(menuIds(chrome), [MENU_IDS.pause]);

    // A legacy timed pause reads as not paused.
    chrome.storage.local.set({
        [PAUSE_KEY]: { v: 1, until: Date.now() + 60000, duration: "1h" },
    });
    await settle();
    assert.deepStrictEqual(menuIds(chrome), [MENU_IDS.pause]);

    // An unrelated storage change does not rebuild the menu.
    const calls = chrome.log.menuCalls.length;
    chrome.storage.local.set({ ghostifySettings: { igSeen: false } });
    await settle();
    assert.strictEqual(chrome.log.menuCalls.length, calls);
}

async function testMenuClicksPauseAndResume() {
    const chrome = makeChrome({});
    install(chrome);
    startCoreBackground({});
    const click = (id) =>
        chrome.contextMenus.onClicked.fire({ menuItemId: id }, { id: 7 });

    const before = Date.now();
    click(MENU_IDS.pause);
    await settle();
    const stored = chrome.storage.local.data[PAUSE_KEY];
    assert.strictEqual(stored.v, 2);
    assert.strictEqual(stored.paused, true);
    assert.strictEqual(stored.source, "menu");
    assert.ok(stored.startedAt >= before && stored.startedAt <= Date.now());
    assert.deepStrictEqual(Object.keys(stored).sort(), [
        "paused",
        "source",
        "startedAt",
        "v",
    ]);
    assert.strictEqual(chrome.log.rules.length, 0, "rules off");
    assert.strictEqual(chrome.log.badge.text, "II");
    assert.deepStrictEqual(menuIds(chrome), [MENU_IDS.resume]);

    click(MENU_IDS.resume);
    await settle();
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(chrome.log.badge.text, "");
    assert.deepStrictEqual(menuIds(chrome), [MENU_IDS.pause]);

    // Removed items, unknown ids and odd input do nothing and never throw.
    for (const id of [
        "ghostify-pause-15m",
        "ghostify-pause-1h",
        "ghostify-pause-24h",
        "ghostify-letseen",
        "ghostify-pref-warn",
        "ghostify-pref-blur",
        "something-else",
    ]) {
        click(id);
    }
    chrome.contextMenus.onClicked.fire(undefined, undefined);
    chrome.contextMenus.onClicked.fire({}, {});
    await settle();
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(chrome.storage.local.data.ghostifyPrefs, undefined);
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
}

async function testCommandTogglesPause() {
    const chrome = makeChrome({});
    install(chrome);
    startCoreBackground({});
    assert.strictEqual(chrome.commands.onCommand.listeners.length, 1);
    chrome.commands.onCommand.fire("toggle-pause");
    await settle();
    const stored = chrome.storage.local.data[PAUSE_KEY];
    assert.strictEqual(stored.v, 2);
    assert.strictEqual(stored.paused, true);
    assert.strictEqual(stored.source, "command");
    assert.strictEqual("until" in stored, false, "no end time");
    assert.strictEqual(chrome.log.rules.length, 0);
    assert.strictEqual(chrome.log.badge.text, "II");
    assert.deepStrictEqual(menuIds(chrome), [MENU_IDS.resume]);

    chrome.commands.onCommand.fire("toggle-pause");
    await settle();
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(chrome.log.rules.length, DEFAULT_RULE_COUNT);
    assert.strictEqual(chrome.log.badge.text, "");
    assert.deepStrictEqual(menuIds(chrome), [MENU_IDS.pause]);

    chrome.commands.onCommand.fire("some-other-command");
    chrome.commands.onCommand.fire(undefined);
    await settle();
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.deepStrictEqual(
        chrome.log.alarmCalls.filter((call) => call[0] === "create"),
        [],
        "no alarms are created",
    );
}

async function testNoMenuApiIsASilentNoOp() {
    const chrome = makeChrome({
        contextMenus: false,
        commands: false,
        tabs: false,
        alarms: false,
        action: false,
    });
    install(chrome);
    startCoreBackground({});
    chrome.runtime.onInstalled.fire();
    chrome.runtime.onStartup.fire();
    chrome.storage.local.set({ [PAUSE_KEY]: VALID_PAUSE });
    await settle();
    assert.strictEqual(chrome.log.menuCalls.length, 0);
    assert.strictEqual(chrome.log.rules.length, 0, "pause still works");
}

(async () => {
    testMenuItems();
    await testMenusAreBuiltOnInstallAndStartup();
    await testMenuClicksPauseAndResume();
    await testCommandTogglesPause();
    await testNoMenuApiIsASilentNoOp();
    delete global.chrome;
    console.log("background menu and command unit tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
