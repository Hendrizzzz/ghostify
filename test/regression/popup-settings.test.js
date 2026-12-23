const assert = require("assert");
const { createPopup } = require("../popup/support/popup-harness");
const { loadSrcModule } = require("../helpers/load-src-module");
const { normalizePrivacySettings } = loadSrcModule("src/settings/storage.js");

async function testStoredSettings() {
    for (const raw of [
        { igSeen: false },
        { msgSeen: "false", igTyping: 0 },
        [],
    ]) {
        const popup = createPopup({ storage: { ghostifySettings: raw } });
        await popup.open();
        const expected = normalizePrivacySettings(raw);
        for (const [key, id] of Object.entries(
            popup.read("SETTING_INPUT_IDS"),
        )) {
            assert.strictEqual(popup.$(id).checked, expected[key], key);
        }
        popup.$("msg-story").click();
        await popup.flush();
        assert.deepStrictEqual(popup.storage.ghostifySettings, {
            ...expected,
            msgStory: false,
        });
    }
}

async function testFailedWrite() {
    const popup = createPopup({
        storage: { ghostifySettings: { msgSeen: false } },
        failSet: true,
    });
    const opening = popup.open();
    assert.strictEqual(popup.$("msg-seen").disabled, true);
    await opening;
    assert.strictEqual(popup.$("msg-seen").disabled, false);
    popup.$("msg-seen").click();
    await popup.flush();
    assert.strictEqual(popup.$("msg-seen").checked, false);
    assert.strictEqual(popup.storage.ghostifySettings.msgSeen, false);
}

async function testReadRecovery() {
    const options = {
        failGet: true,
        storage: { ghostifySettings: { igSeen: false, msgSeen: false } },
    };
    const popup = createPopup(options);
    await popup.open();
    assert.strictEqual(popup.$("msg-story").disabled, true);
    popup.$("msg-story").click();
    await popup.flush();
    assert.deepStrictEqual(popup.writes(), []);
    options.failGet = false;
    await popup.advance(1000);
    assert.strictEqual(popup.$("msg-story").disabled, false);
    popup.$("msg-story").click();
    await popup.flush();
    assert.strictEqual(popup.storage.ghostifySettings.igSeen, false);
    assert.strictEqual(popup.storage.ghostifySettings.msgSeen, false);
}

async function testOverlappingWrites() {
    const popup = createPopup();
    await popup.open();
    const original = popup.chrome.storage.local.set;
    let rejectFirst;
    popup.chrome.storage.local.set = (values, callback) => {
        popup.chrome.storage.local.set = original;
        rejectFirst = () => {
            popup.chrome.runtime.lastError = { message: "failed" };
            callback();
            popup.chrome.runtime.lastError = null;
        };
    };
    popup.$("msg-story").click();
    popup.$("ig-seen").click();
    await popup.flush();
    rejectFirst();
    await popup.flush();
    assert.strictEqual(popup.$("ig-seen").checked, false);
    assert.strictEqual(popup.storage.ghostifySettings.igSeen, false);
}

async function testReorderedConfirmations() {
    const popup = createPopup();
    await popup.open();
    const callbacks = [];
    const original = popup.chrome.storage.local.set;
    popup.chrome.storage.local.set = (values, callback) => {
        if (values.ghostifySettings) callbacks.push(callback);
        else original(values, callback);
    };
    popup.$("msg-story").click();
    popup.$("ig-seen").click();
    assert.strictEqual(callbacks.length, 2);
    callbacks[1]();
    callbacks[0]();
    await popup.flush();
    assert.strictEqual(popup.read("confirmedSettings").igSeen, false);
}

(async () => {
    const unavailable = createPopup({ failGet: true });
    await unavailable.open();
    await unavailable.advance(1000);
    assert.strictEqual(unavailable.$("settings-unavailable").hidden, false);
    assert.strictEqual(unavailable.$("msg-seen").disabled, true);
    await testReadRecovery();
    await testOverlappingWrites();
    await testReorderedConfirmations();
    await testFailedWrite();
    await testStoredSettings();
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
