const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");
const { makeChrome, settle } = require("../helpers/fake-chrome");

const { startCoreBackground } = loadSrcModule("src/background.js");
const { createLetThrough, LETSEEN_SESSION_KEY } = loadSrcModule(
    "src/background/letthrough.js",
);
const { MENU_IDS, MENU_TITLES, buildMenuItems } = loadSrcModule(
    "src/background/menus.js",
);

const HOUR = 60 * 60 * 1000;
const PAUSE_KEY = "ghostifyPause";
const PREFS_KEY = "ghostifyPrefs";
const DEFAULT_PREFS = { v: 1, warnBeforeReply: true, blurUntilHover: false };

function install(chrome) {
    global.chrome = chrome;
}

function testMenuItems() {
    const notPaused = buildMenuItems({ paused: false, prefs: DEFAULT_PREFS });
    assert.deepStrictEqual(
        notPaused.map((item) => item.id),
        [
            MENU_IDS.pause15m,
            MENU_IDS.pause1h,
            MENU_IDS.pause24h,
            MENU_IDS.separator,
            MENU_IDS.letSeen,
            MENU_IDS.warn,
            MENU_IDS.blur,
        ],
        "Resume is hidden while not paused",
    );
    const paused = buildMenuItems({ paused: true, prefs: DEFAULT_PREFS });
    assert.deepStrictEqual(
        paused.map((item) => item.id),
        [
            MENU_IDS.pause15m,
            MENU_IDS.pause1h,
            MENU_IDS.pause24h,
            MENU_IDS.resume,
            MENU_IDS.separator,
            MENU_IDS.letSeen,
            MENU_IDS.warn,
            MENU_IDS.blur,
        ],
    );
    for (const item of paused) {
        assert.deepStrictEqual(item.contexts, ["action"]);
        if (item.type !== "separator") {
            assert.strictEqual(item.title, MENU_TITLES[item.id]);
            assert.strictEqual(typeof item.title, "string");
        }
    }
    assert.deepStrictEqual(
        paused
            .filter((item) => item.type === "checkbox")
            .map((i) => [i.id, i.checked]),
        [
            [MENU_IDS.warn, true],
            [MENU_IDS.blur, false],
        ],
    );
    const changed = buildMenuItems({
        paused: false,
        prefs: { v: 1, warnBeforeReply: false, blurUntilHover: true },
    });
    assert.deepStrictEqual(
        changed
            .filter((item) => item.type === "checkbox")
            .map((i) => i.checked),
        [false, true],
    );
    assert.deepStrictEqual(Object.values(MENU_TITLES), [
        "Pause for 15 minutes",
        "Pause for 1 hour",
        "Pause for 24 hours",
        "Resume Ghostify",
        "Let Seen through for this chat",
        "Warn before replying",
        "Blur chats until hover",
    ]);
}

async function testMenusAreBuiltOnInstallAndStartup() {
    const chrome = makeChrome({});
    install(chrome);
    startCoreBackground({});
    assert.strictEqual(chrome.contextMenus.onClicked.listeners.length, 1);
    chrome.runtime.onInstalled.fire();
    await settle();
    assert.strictEqual(chrome.log.menuCalls[0], "removeAll");
    assert.strictEqual(
        chrome.log.menus.some((m) => m.id === MENU_IDS.resume),
        false,
    );
    chrome.runtime.onStartup.fire();
    await settle();
    assert.strictEqual(
        chrome.log.menuCalls.filter((c) => c === "removeAll").length,
        2,
    );

    // Pausing adds Resume; resuming removes it again.
    chrome.storage.local.set({
        [PAUSE_KEY]: { until: Date.now() + HOUR, duration: "1h" },
    });
    await settle();
    assert.strictEqual(
        chrome.log.menus.some((m) => m.id === MENU_IDS.resume),
        true,
    );
    chrome.storage.local.remove(PAUSE_KEY);
    await settle();
    assert.strictEqual(
        chrome.log.menus.some((m) => m.id === MENU_IDS.resume),
        false,
    );
}

async function testMenuClicksWritePauseAndPrefs() {
    const chrome = makeChrome({});
    install(chrome);
    startCoreBackground({});
    const click = (id, extra = {}, tab) =>
        chrome.contextMenus.onClicked.fire({ menuItemId: id, ...extra }, tab);

    for (const [id, duration, ms] of [
        [MENU_IDS.pause15m, "15m", 15 * 60 * 1000],
        [MENU_IDS.pause1h, "1h", HOUR],
        [MENU_IDS.pause24h, "24h", 24 * HOUR],
    ]) {
        const before = Date.now();
        click(id);
        await settle();
        const stored = chrome.storage.local.data[PAUSE_KEY];
        assert.strictEqual(stored.duration, duration);
        assert.strictEqual(stored.source, "menu");
        assert.strictEqual(stored.v, 1);
        assert.ok(
            stored.until - ms >= before && stored.until - ms <= Date.now(),
        );
        assert.strictEqual(
            chrome.log.rules.length,
            0,
            `${duration}: rules off`,
        );
    }
    click(MENU_IDS.resume);
    await settle();
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(chrome.log.rules.length, 7);

    // Checkbox items write ghostifyPrefs (and keep the other field).
    click(MENU_IDS.blur, { checked: true });
    await settle();
    assert.deepStrictEqual(chrome.storage.local.data[PREFS_KEY], {
        v: 1,
        warnBeforeReply: true,
        blurUntilHover: true,
    });
    click(MENU_IDS.warn, { checked: false });
    await settle();
    assert.deepStrictEqual(chrome.storage.local.data[PREFS_KEY], {
        v: 1,
        warnBeforeReply: false,
        blurUntilHover: true,
    });
    // No `checked` in the click info: the stored value is flipped.
    click(MENU_IDS.warn, {});
    await settle();
    assert.strictEqual(
        chrome.storage.local.data[PREFS_KEY].warnBeforeReply,
        true,
    );

    // Unknown ids and odd input never throw.
    click("something-else");
    chrome.contextMenus.onClicked.fire(undefined, undefined);
    chrome.contextMenus.onClicked.fire({}, {});
    await settle();
}

async function testCommandTogglesPause() {
    const chrome = makeChrome({});
    install(chrome);
    startCoreBackground({});
    assert.strictEqual(chrome.commands.onCommand.listeners.length, 1);
    chrome.commands.onCommand.fire("toggle-pause");
    await settle();
    const stored = chrome.storage.local.data[PAUSE_KEY];
    assert.strictEqual(stored.duration, "1h");
    assert.strictEqual(stored.source, "command");
    assert.strictEqual(chrome.log.rules.length, 0);
    assert.strictEqual(chrome.log.badge.text, "II");

    chrome.commands.onCommand.fire("toggle-pause");
    await settle();
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
    assert.strictEqual(chrome.log.rules.length, 7);
    assert.strictEqual(chrome.log.badge.text, "");

    chrome.commands.onCommand.fire("some-other-command");
    await settle();
    assert.strictEqual(chrome.storage.local.data[PAUSE_KEY], undefined);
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
    await settle();
    assert.strictEqual(chrome.log.menuCalls.length, 0);
}

// ---- Let Seen through ----

const CHAT = "https://www.messenger.com/t/111";
const OTHER_CHAT = "https://www.messenger.com/t/222";

async function testLetThroughToggleAndPush() {
    const chrome = makeChrome({
        session: {},
        tabUrls: { 7: CHAT, 8: "https://www.messenger.com/" },
    });
    install(chrome);
    const letThrough = createLetThrough();

    assert.deepStrictEqual(await letThrough.status(7), {
        supported: true,
        active: false,
        threadKey: "messenger:111",
    });
    assert.deepStrictEqual(await letThrough.toggle(7), {
        supported: true,
        active: true,
        threadKey: "messenger:111",
    });
    assert.deepStrictEqual(chrome.log.tabMessages.pop(), {
        tabId: 7,
        message: { type: "GHOSTIFY_LETSEEN_STATE", threadKey: "messenger:111" },
    });
    assert.deepStrictEqual(chrome.storage.session.data[LETSEEN_SESSION_KEY], {
        7: "messenger:111",
    });
    assert.deepStrictEqual(await letThrough.status(7), {
        supported: true,
        active: true,
        threadKey: "messenger:111",
    });

    // Toggling again turns it off and tells every frame.
    assert.deepStrictEqual(await letThrough.toggle(7), {
        supported: true,
        active: false,
        threadKey: "messenger:111",
    });
    assert.deepStrictEqual(chrome.log.tabMessages.pop().message, {
        type: "GHOSTIFY_LETSEEN_STATE",
        threadKey: null,
    });
    assert.deepStrictEqual(
        chrome.storage.session.data[LETSEEN_SESSION_KEY],
        {},
    );

    // A page that is not a chat is "not available here".
    assert.deepStrictEqual(await letThrough.toggle(8), {
        supported: false,
        active: false,
        threadKey: null,
    });
    assert.strictEqual(chrome.log.tabMessages.length, 0);
    assert.deepStrictEqual(await letThrough.toggle(99), {
        supported: false,
        active: false,
        threadKey: null,
    });
    assert.deepStrictEqual(await letThrough.toggle("7"), {
        supported: false,
        active: false,
        threadKey: null,
    });

    // The menu passes the tab URL it already has.
    const viaMenu = await letThrough.toggle(5, OTHER_CHAT);
    assert.strictEqual(viaMenu.threadKey, "messenger:222");
}

async function testLetThroughEndsWhenTheChatChanges() {
    const urls = { 7: CHAT };
    const chrome = makeChrome({ session: {}, tabUrls: urls });
    install(chrome);
    const letThrough = createLetThrough();
    await letThrough.toggle(7);
    urls[7] = OTHER_CHAT;
    const status = await letThrough.status(7);
    assert.deepStrictEqual(status, {
        supported: true,
        active: false,
        threadKey: "messenger:222",
    });
    assert.deepStrictEqual(chrome.log.tabMessages.pop().message, {
        type: "GHOSTIFY_LETSEEN_STATE",
        threadKey: null,
    });
    // Toggling on a non-chat page while on clears it.
    urls[7] = CHAT;
    await letThrough.toggle(7);
    urls[7] = "https://www.messenger.com/";
    assert.strictEqual((await letThrough.toggle(7)).supported, false);
    assert.strictEqual(letThrough._keys.has(7), false);
}

async function testFrameInitAndEnd() {
    const chrome = makeChrome({ session: {}, tabUrls: { 7: CHAT } });
    install(chrome);
    const letThrough = createLetThrough();
    await letThrough.toggle(7);

    // A sub-frame (the Messenger proxy frame) learns the tab state.
    assert.deepStrictEqual(await letThrough.frameInit(7, 3), {
        letThrough: "messenger:111",
    });
    // A top-frame load ends it: a reload always starts protected.
    chrome.log.tabMessages.length = 0;
    assert.deepStrictEqual(await letThrough.frameInit(7, 0), {
        letThrough: null,
    });
    assert.strictEqual(letThrough._keys.has(7), false);
    assert.deepStrictEqual(
        chrome.storage.session.data[LETSEEN_SESSION_KEY],
        {},
    );
    assert.deepStrictEqual(await letThrough.frameInit(7, 3), {
        letThrough: null,
    });
    assert.deepStrictEqual(await letThrough.frameInit(undefined, 0), {
        letThrough: null,
    });

    // Message routing: only the top frame can end it.
    await letThrough.toggle(7);
    const topEnd = letThrough.handleMessage(
        { type: "GHOSTIFY_LETSEEN_END" },
        { tab: { id: 7 }, frameId: 3 },
    );
    await topEnd;
    assert.strictEqual(
        letThrough._keys.has(7),
        true,
        "sub-frame cannot end it",
    );
    await letThrough.handleMessage(
        { type: "GHOSTIFY_LETSEEN_END" },
        { tab: { id: 7 }, frameId: 0 },
    );
    assert.strictEqual(letThrough._keys.has(7), false);
    assert.deepStrictEqual(chrome.log.tabMessages.pop().message, {
        type: "GHOSTIFY_LETSEEN_STATE",
        threadKey: null,
    });
}

async function testPopupMessageApi() {
    const chrome = makeChrome({ session: {}, tabUrls: { 7: CHAT } });
    install(chrome);
    startCoreBackground({});
    const send = (message, sender = {}) =>
        new Promise((resolve) => {
            const returned = chrome.runtime.onMessage.listeners[0](
                message,
                sender,
                resolve,
            );
            assert.strictEqual(returned, true, "keeps the channel open");
        });

    assert.deepStrictEqual(
        await send({ type: "GHOSTIFY_LETSEEN_GET", tabId: 7 }),
        {
            supported: true,
            active: false,
            threadKey: "messenger:111",
        },
    );
    assert.deepStrictEqual(
        await send({ type: "GHOSTIFY_LETSEEN_TOGGLE", tabId: 7 }),
        { supported: true, active: true, threadKey: "messenger:111" },
    );
    assert.deepStrictEqual(
        await send({ type: "GHOSTIFY_LETSEEN_GET", tabId: 7 }),
        {
            supported: true,
            active: true,
            threadKey: "messenger:111",
        },
    );
    // A content script (it has sender.tab) cannot drive the popup API.
    assert.deepStrictEqual(
        await send(
            { type: "GHOSTIFY_LETSEEN_TOGGLE", tabId: 7 },
            { tab: { id: 7 }, frameId: 0 },
        ),
        { supported: false, active: false, threadKey: null },
    );
    // Frame init through the real listener.
    assert.deepStrictEqual(
        await send(
            { type: "GHOSTIFY_FRAME_INIT" },
            { tab: { id: 7 }, frameId: 2 },
        ),
        { letThrough: "messenger:111" },
    );
    assert.deepStrictEqual(
        await send(
            { type: "GHOSTIFY_FRAME_INIT" },
            { tab: { id: 7 }, frameId: 0 },
        ),
        { letThrough: null },
    );

    // Closing the tab clears it.
    await send({ type: "GHOSTIFY_LETSEEN_TOGGLE", tabId: 7 });
    assert.strictEqual(
        chrome.storage.session.data[LETSEEN_SESSION_KEY][7],
        "messenger:111",
    );
    chrome.tabs.onRemoved.fire(7);
    await settle();
    assert.deepStrictEqual(
        chrome.storage.session.data[LETSEEN_SESSION_KEY],
        {},
    );

    // Through the menu (uses the tab given with the click).
    chrome.contextMenus.onClicked.fire(
        { menuItemId: MENU_IDS.letSeen },
        { id: 9, url: OTHER_CHAT },
    );
    await settle();
    assert.strictEqual(
        chrome.storage.session.data[LETSEEN_SESSION_KEY][9],
        "messenger:222",
    );
}

async function testSessionMirrorSurvivesAWorkerRestart() {
    const session = {
        [LETSEEN_SESSION_KEY]: { 7: "messenger:111", 8: "junk" },
    };
    const chrome = makeChrome({ session, tabUrls: { 7: CHAT } });
    install(chrome);
    const letThrough = createLetThrough();
    assert.deepStrictEqual(await letThrough.frameInit(7, 2), {
        letThrough: "messenger:111",
    });
    assert.deepStrictEqual(await letThrough.frameInit(8, 2), {
        letThrough: null,
    });
    assert.deepStrictEqual(await letThrough.status(7), {
        supported: true,
        active: true,
        threadKey: "messenger:111",
    });
}

async function testWorksWithoutSessionStorageAndTabsApi() {
    const chrome = makeChrome({ tabUrls: { 7: CHAT } });
    install(chrome);
    assert.strictEqual(chrome.storage.session, undefined);
    const letThrough = createLetThrough();
    assert.strictEqual((await letThrough.toggle(7)).active, true);
    assert.strictEqual((await letThrough.status(7)).active, true);

    const noTabs = makeChrome({ tabs: false });
    install(noTabs);
    const bare = createLetThrough();
    assert.strictEqual((await bare.toggle(7, CHAT)).active, true);
    assert.deepStrictEqual(await bare.toggle(7), {
        supported: false,
        active: false,
        threadKey: null,
    });
    assert.strictEqual(bare.handleMessage({ type: "GHOSTIFY_PING" }, {}), null);
    assert.strictEqual(bare.handleMessage(undefined, {}), null);
}

(async () => {
    testMenuItems();
    await testMenusAreBuiltOnInstallAndStartup();
    await testMenuClicksWritePauseAndPrefs();
    await testCommandTogglesPause();
    await testNoMenuApiIsASilentNoOp();
    await testLetThroughToggleAndPush();
    await testLetThroughEndsWhenTheChatChanges();
    await testFrameInitAndEnd();
    await testPopupMessageApi();
    await testSessionMirrorSurvivesAWorkerRestart();
    await testWorksWithoutSessionStorageAndTabsApi();
    delete global.chrome;
    console.log("background menu and let-through unit tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
