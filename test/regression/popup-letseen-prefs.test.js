// GH-POPUP-LETSEEN-001, GH-POPUP-PREFS-001 and the six-switch counting rule.
const assert = require("assert");

const { loadSrcModule } = require("../helpers/load-src-module");
const { createPopup, DEFAULT_NOW } = require("../popup/support/popup-harness");

const { DEFAULT_PREFS, normalizePrefs } = loadSrcModule(
    "src/settings/prefs.js",
);

const NOW = DEFAULT_NOW;
const MIN = 60 * 1000;
const THREAD_KEY = "ig:thread-secret-12345";

function plain(value) {
    return JSON.parse(JSON.stringify(value));
}

function wrote(popup, key) {
    return popup.log.sets.some((values) => key in values);
}

async function testRowIsHiddenUnlessSupported() {
    const cases = [
        ["unsupported", { supported: false, active: false, threadKey: null }],
        ["no response", undefined],
        ["wrong type", { supported: "yes", active: true }],
        ["garbage", "hello"],
        ["null", null],
    ];
    for (const [label, response] of cases) {
        const popup = createPopup({ onMessage: () => response });
        await popup.open();
        assert.strictEqual(
            popup.$("letseen-switch").hidden,
            true,
            `${label}: Let Seen row stays hidden`,
        );
        assert.strictEqual(popup.$("letseen-note").hidden, true);
    }

    const supported = createPopup({
        onMessage: () => ({
            supported: true,
            active: false,
            threadKey: THREAD_KEY,
        }),
    });
    await supported.open();
    const row = supported.$("letseen-switch");
    assert.strictEqual(row.hidden, false);
    assert.strictEqual(row.getAttribute("role"), "switch");
    assert.strictEqual(row.getAttribute("aria-checked"), "false");
    assert.strictEqual(row.type, "button");
    assert.strictEqual(supported.$("letseen-note").hidden, true);
    assert(row.textContent.includes("Let Seen through for this chat"));
    assert.deepStrictEqual(supported.log.messages, [
        { type: "GHOSTIFY_LETSEEN_GET", tabId: 7 },
    ]);
}

async function testNoTabOrMissingApisKeepTheRowHidden() {
    for (const options of [
        { tabs: [] },
        { tabs: [{ url: "https://example.test/" }] },
        { tabs: [{ id: "7" }] },
        { noTabs: true },
    ]) {
        const popup = createPopup({
            ...options,
            onMessage: () => ({ supported: true, active: true }),
        });
        await popup.open();
        assert.strictEqual(popup.$("letseen-switch").hidden, true);
        assert.deepStrictEqual(popup.log.messages, []);
        // The six switches still work.
        popup.$("ig-seen").click();
        await popup.flush();
        assert(wrote(popup, "ghostifySettings"));
    }
}

async function testToggleRendersFromTheResponse() {
    let active = false;
    const popup = createPopup({
        onMessage: (message) => {
            if (message.type === "GHOSTIFY_LETSEEN_TOGGLE") active = !active;
            return { supported: true, active, threadKey: THREAD_KEY };
        },
    });
    await popup.open();
    const row = popup.$("letseen-switch");

    row.click();
    assert.strictEqual(
        row.getAttribute("aria-checked"),
        "false",
        "the click alone does not change the state",
    );
    await popup.flush();
    assert.deepStrictEqual(popup.log.messages[1], {
        type: "GHOSTIFY_LETSEEN_TOGGLE",
        tabId: 7,
    });
    assert.strictEqual(row.getAttribute("aria-checked"), "true");
    assert.strictEqual(popup.$("letseen-note").hidden, false);
    assert.strictEqual(
        popup.$("letseen-note").textContent,
        "Seen can show in this chat until you leave it or reload.",
    );

    row.click();
    await popup.flush();
    assert.strictEqual(row.getAttribute("aria-checked"), "false");
    assert.strictEqual(popup.$("letseen-note").hidden, true);

    // The response wins even when it disagrees with what the click expected.
    const stubborn = createPopup({
        onMessage: () => ({ supported: true, active: false }),
    });
    await stubborn.open();
    stubborn.$("letseen-switch").click();
    await stubborn.flush();
    assert.strictEqual(
        stubborn.$("letseen-switch").getAttribute("aria-checked"),
        "false",
    );
}

async function testToggleErrorKeepsTheState() {
    let failing = false;
    const popup = createPopup({
        onMessage: (message) =>
            failing && message.type === "GHOSTIFY_LETSEEN_TOGGLE"
                ? undefined
                : { supported: true, active: true },
    });
    await popup.open();
    failing = true;
    popup.$("letseen-switch").click();
    await popup.flush();
    assert.strictEqual(
        popup.$("letseen-switch").getAttribute("aria-checked"),
        "true",
    );
}

async function testRowIsHiddenWhilePaused() {
    const popup = createPopup({
        onMessage: () => ({ supported: true, active: true }),
        storage: {
            ghostifyPause: {
                v: 1,
                until: NOW + 15 * MIN,
                startedAt: NOW,
                duration: "15m",
                source: "menu",
            },
        },
    });
    await popup.open();
    assert.strictEqual(popup.$("letseen-switch").hidden, true);
    assert.strictEqual(popup.$("letseen-note").hidden, true);
    popup.$("pause-resume").click();
    await popup.flush();
    assert.strictEqual(popup.$("letseen-switch").hidden, false);
    assert.strictEqual(popup.$("letseen-note").hidden, false);
    popup.$("pause-15m").click();
    await popup.flush();
    assert.strictEqual(popup.$("letseen-switch").hidden, true);
}

async function testThreadKeyAndUrlAreNeverShownOrStored() {
    const popup = createPopup({
        tabs: [{ id: 7, url: "https://www.instagram.com/direct/t/999/" }],
        onMessage: () => ({
            supported: true,
            active: true,
            threadKey: THREAD_KEY,
        }),
    });
    await popup.open();
    popup.$("letseen-switch").click();
    await popup.flush();

    const everything = [];
    const walk = (node) => {
        if (node.nodeType === 3) everything.push(node.textContent);
        if (node.nodeType === 1) {
            everything.push(...node.attributes.values());
            node.childNodes.forEach(walk);
        }
    };
    walk(popup.document.documentElement);
    const dump = everything.join("\n") + JSON.stringify(popup.storage);
    assert(
        !dump.includes(THREAD_KEY),
        "threadKey must never reach the DOM or storage",
    );
    assert(
        !dump.includes("/direct/t/999"),
        "the tab URL must never be shown or stored",
    );
    assert.strictEqual(
        popup.log.sets.some((v) => JSON.stringify(v).includes(THREAD_KEY)),
        false,
    );
    assert.strictEqual(wrote(popup, "ghostifySettings"), false);
    assert.strictEqual(wrote(popup, "ghostifyPrefs"), false);
}

// ── Prefs ───────────────────────────────────────────────────────────────

async function testPrefsDefaultsAndBadData() {
    const defaults = createPopup();
    await defaults.open();
    assert.strictEqual(
        defaults.$("pref-warn").getAttribute("aria-checked"),
        "true",
    );
    assert.strictEqual(
        defaults.$("pref-blur").getAttribute("aria-checked"),
        "false",
    );

    for (const bad of [
        "yes",
        42,
        null,
        [],
        { warnBeforeReply: "no", blurUntilHover: 1 },
    ]) {
        const popup = createPopup({ storage: { ghostifyPrefs: bad } });
        await popup.open();
        assert.strictEqual(
            popup.$("pref-warn").getAttribute("aria-checked"),
            "true",
        );
        assert.strictEqual(
            popup.$("pref-blur").getAttribute("aria-checked"),
            "false",
        );
    }

    const stored = createPopup({
        storage: {
            ghostifyPrefs: {
                v: 1,
                warnBeforeReply: false,
                blurUntilHover: true,
            },
        },
    });
    await stored.open();
    assert.strictEqual(
        stored.$("pref-warn").getAttribute("aria-checked"),
        "false",
    );
    assert.strictEqual(
        stored.$("pref-blur").getAttribute("aria-checked"),
        "true",
    );
}

async function testPrefsMatchSrcSettings() {
    const popup = createPopup();
    const raws = [
        undefined,
        null,
        [],
        "x",
        {},
        { v: 1 },
        { warnBeforeReply: false },
        { blurUntilHover: true },
        { warnBeforeReply: 0, blurUntilHover: "true" },
        { v: 9, warnBeforeReply: false, blurUntilHover: true, extra: 1 },
    ];
    for (const raw of raws) {
        assert.deepStrictEqual(
            plain(popup.context.normalizePopupPrefs(raw)),
            plain(normalizePrefs(raw)),
            `normalizePopupPrefs must match normalizePrefs for ${JSON.stringify(raw)}`,
        );
    }
    assert.deepStrictEqual(
        plain(popup.read("DEFAULT_PREFS")),
        plain(DEFAULT_PREFS),
    );
    assert.strictEqual(popup.read("PREFS_STORAGE_KEY"), "ghostifyPrefs");
}

async function testPrefsWriteKeepsTheShape() {
    const popup = createPopup();
    await popup.open();
    popup.$("pref-blur").click();
    await popup.flush();
    assert.deepStrictEqual(popup.writes(), [
        {
            ghostifyPrefs: {
                v: 1,
                warnBeforeReply: true,
                blurUntilHover: true,
            },
        },
    ]);
    assert.strictEqual(
        popup.$("pref-blur").getAttribute("aria-checked"),
        "true",
    );

    popup.$("pref-warn").click();
    await popup.flush();
    assert.deepStrictEqual(popup.writes()[1], {
        ghostifyPrefs: { v: 1, warnBeforeReply: false, blurUntilHover: true },
    });
    assert.strictEqual(wrote(popup, "ghostifySettings"), false);
    assert.strictEqual(wrote(popup, "ghostifyPause"), false);

    // Bad stored data is repaired on the next write.
    const bad = createPopup({ storage: { ghostifyPrefs: "junk" } });
    await bad.open();
    bad.$("pref-warn").click();
    await bad.flush();
    assert.deepStrictEqual(bad.writes(), [
        {
            ghostifyPrefs: {
                v: 1,
                warnBeforeReply: false,
                blurUntilHover: false,
            },
        },
    ]);
}

async function testPrefsFollowMenuChanges() {
    const popup = createPopup();
    await popup.open();
    popup.chrome.storage.local.set({
        ghostifyPrefs: { v: 1, warnBeforeReply: false, blurUntilHover: true },
    });
    await popup.flush();
    assert.strictEqual(
        popup.$("pref-warn").getAttribute("aria-checked"),
        "false",
    );
    assert.strictEqual(
        popup.$("pref-blur").getAttribute("aria-checked"),
        "true",
    );
    popup.chrome.storage.local.remove("ghostifyPrefs");
    await popup.flush();
    assert.strictEqual(
        popup.$("pref-warn").getAttribute("aria-checked"),
        "true",
    );
    assert.strictEqual(
        popup.$("pref-blur").getAttribute("aria-checked"),
        "false",
    );
}

// ── Counting rule ───────────────────────────────────────────────────────

async function testNewSwitchesAreNotCounted() {
    const popup = createPopup({
        onMessage: () => ({ supported: true, active: true }),
        storage: {
            ghostifySettings: {
                igSeen: true,
                igTyping: true,
                igStory: false,
                msgSeen: true,
                msgTyping: false,
                msgStory: false,
            },
            ghostifyPrefs: {
                v: 1,
                warnBeforeReply: true,
                blurUntilHover: true,
            },
        },
    });
    await popup.open();
    assert.deepStrictEqual(plain(popup.context.countEnabled()), {
        enabled: 3,
        total: 6,
    });
    assert.deepStrictEqual(
        popup.document
            .querySelectorAll(".platform-count")
            .map((c) => c.dataset.label),
        ["2 of 3 on", "1 of 3 on"],
    );
    assert.strictEqual(
        popup.document.querySelectorAll(".platform").length,
        2,
        "pause, Let Seen and the review ask are not platforms",
    );
    for (const id of ["letseen-switch", "pref-warn", "pref-blur"]) {
        assert.notStrictEqual(
            popup.$(id).localName,
            "input",
            `${id} must not be a checkbox that countEnabled could see`,
        );
        assert.strictEqual(popup.$(id).closest(".platform"), null);
    }
    assert.strictEqual(
        popup.document.documentElement.style["--on-ratio"],
        "0.5",
    );
    assert.strictEqual(
        popup.document.documentElement.dataset.complete,
        "false",
    );

    // Pressing the extra switches never moves the counters.
    popup.$("pref-blur").click();
    popup.$("letseen-switch").click();
    await popup.flush();
    assert.deepStrictEqual(plain(popup.context.countEnabled()), {
        enabled: 3,
        total: 6,
    });
    assert.deepStrictEqual(
        popup.document
            .querySelectorAll(".platform-count")
            .map((c) => c.dataset.label),
        ["2 of 3 on", "1 of 3 on"],
    );
}

async function testAllSixStillCompleteTheStory() {
    const popup = createPopup();
    await popup.open();
    assert.strictEqual(popup.document.documentElement.dataset.complete, "true");
    assert.strictEqual(
        popup.document.querySelectorAll(".xm-orn").length,
        6,
        "six ornaments",
    );
    assert.strictEqual(popup.document.querySelectorAll(".vl-h").length, 6);
}

// ── Popovers ────────────────────────────────────────────────────────────

async function testOptionsPopoverBehavesLikeTheHelpMenu() {
    const popup = createPopup();
    await popup.open();
    const trigger = popup.$("options-trigger");
    const menu = popup.$("options-menu");
    const help = popup.$("help-menu");
    assert.strictEqual(trigger.getAttribute("aria-haspopup"), "true");
    assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");
    assert.strictEqual(trigger.getAttribute("aria-controls"), "options-menu");
    assert.strictEqual(trigger.getAttribute("aria-label"), "Options");
    assert.strictEqual(menu.hidden, true);

    trigger.click();
    assert.strictEqual(menu.hidden, false);
    assert.strictEqual(trigger.getAttribute("aria-expanded"), "true");

    popup.pressKey("Escape");
    assert.strictEqual(menu.hidden, true);
    assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");
    assert.strictEqual(popup.document.activeElement, trigger);

    trigger.click();
    popup.clickOutside();
    assert.strictEqual(menu.hidden, true);

    // A click inside the menu keeps it open.
    trigger.click();
    popup.$("pref-warn").click();
    await popup.flush();
    assert.strictEqual(menu.hidden, false);

    // Opening one popover closes the other.
    popup.$("help-trigger").click();
    assert.strictEqual(help.hidden, false);
    assert.strictEqual(menu.hidden, true);
    assert.strictEqual(trigger.getAttribute("aria-expanded"), "false");
    trigger.click();
    assert.strictEqual(menu.hidden, false);
    assert.strictEqual(help.hidden, true);
    assert.strictEqual(
        popup.$("help-trigger").getAttribute("aria-expanded"),
        "false",
    );
}

async function testProRowOpensTheHub() {
    // Free edition: the row stays hidden and does nothing.
    const free = createPopup({ edition: { id: "free" } });
    await free.open();
    assert.strictEqual(free.$("edition-row").hidden, true);

    const none = createPopup();
    await none.open();
    assert.strictEqual(none.$("edition-row").hidden, true);

    const pro = createPopup({ edition: { id: "pro" } });
    await pro.open();
    const row = pro.$("edition-row");
    assert.strictEqual(row.hidden, false);
    assert.strictEqual(row.localName, "button");
    assert.strictEqual(row.type, "button");
    assert.strictEqual(row.textContent, "Ghostify Pro");
    row.click();
    assert.deepStrictEqual(pro.log.tabsCreated, [
        { url: "chrome-extension://test-id/pro/hub.html" },
    ]);

    // A missing tabs API is a silent no-op.
    const noTabs = createPopup({ edition: { id: "pro" }, noTabs: true });
    await noTabs.open();
    noTabs.$("edition-row").click();
    assert.strictEqual(noTabs.$("edition-row").hidden, false);
}

(async () => {
    await testProRowOpensTheHub();
    await testRowIsHiddenUnlessSupported();
    await testNoTabOrMissingApisKeepTheRowHidden();
    await testToggleRendersFromTheResponse();
    await testToggleErrorKeepsTheState();
    await testRowIsHiddenWhilePaused();
    await testThreadKeyAndUrlAreNeverShownOrStored();
    await testPrefsDefaultsAndBadData();
    await testPrefsMatchSrcSettings();
    await testPrefsWriteKeepsTheShape();
    await testPrefsFollowMenuChanges();
    await testNewSwitchesAreNotCounted();
    await testAllSixStillCompleteTheStory();
    await testOptionsPopoverBehavesLikeTheHelpMenu();
    console.log("popup Let Seen and prefs tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
