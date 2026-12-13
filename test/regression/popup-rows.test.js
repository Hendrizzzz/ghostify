// The six-switch counting rule and the popup rows that are not switches:
// pause and the review ask never count, and the Pro row opens the hub.
const assert = require("assert");

const { createPopup } = require("../popup/support/popup-harness");

function plain(value) {
    return JSON.parse(JSON.stringify(value));
}

async function testRowsThatAreNotSwitchesAreNotCounted() {
    const popup = createPopup({
        storage: {
            ghostifySettings: {
                igSeen: true,
                igTyping: true,
                igStory: false,
                msgSeen: true,
                msgTyping: false,
                msgStory: false,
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
        "pause and the review ask are not platforms",
    );
    for (const id of ["pause-start", "pause-resume", "review-dismiss"]) {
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

    // Pausing and resuming never move the counters.
    popup.$("pause-start").click();
    await popup.flush();
    assert.strictEqual(popup.$("pause-active").hidden, false, "paused");
    assert.deepStrictEqual(plain(popup.context.countEnabled()), {
        enabled: 3,
        total: 6,
    });
    popup.$("pause-resume").click();
    await popup.flush();
    assert.strictEqual(popup.$("pause-idle").hidden, false, "resumed");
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

// ── Pro row ─────────────────────────────────────────────────────────────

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
    await testRowsThatAreNotSwitchesAreNotCounted();
    await testAllSixStillCompleteTheStory();
    console.log("popup rows and counting tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
