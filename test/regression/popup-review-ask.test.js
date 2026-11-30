// GH-POPUP-REVIEW-001: the one-time review ask.
const assert = require("assert");
const fs = require("fs");

const {
    AMO_REVIEW_URL,
    CHROME_REVIEW_URL,
    DEFAULT_NOW,
    EDGE_URL,
    FakeEvent,
    createPopup,
} = require("../popup/support/popup-harness");

const DAY = 24 * 60 * 60 * 1000;
const MIN = 60 * 1000;
const T0 = DEFAULT_NOW;

function plain(value) {
    return JSON.parse(JSON.stringify(value));
}

// Opens the popup `count` times against the same storage, `gap` apart, and
// returns the last popup plus whether each open showed the ask.
async function openRepeatedly(count, gap, start = {}, options = {}) {
    let storage = start;
    let now = options.firstAt ?? T0;
    const shown = [];
    let popup;
    for (let i = 0; i < count; i += 1) {
        popup = createPopup({ ...options, storage, now });
        await popup.open();
        shown.push(popup.$("review-ask").hidden === false);
        storage = plain(popup.storage);
        now += gap;
    }
    return { popup, shown, storage };
}

async function testNoAskOnTheFirstFourOpens() {
    // Even a month apart, four opens are not enough.
    const { shown, storage } = await openRepeatedly(4, 10 * DAY);
    assert.deepStrictEqual(shown, [false, false, false, false]);
    assert.strictEqual(storage.ghostifyReview.opens, 4);
    assert.strictEqual(storage.ghostifyReview.answered, null);
}

async function testFifthOpenBeforeDaySevenHasNoAsk() {
    const { shown } = await openRepeatedly(5, 60 * MIN);
    assert.deepStrictEqual(shown, [false, false, false, false, false]);
    const sixth = await openRepeatedly(8, 60 * MIN);
    assert.strictEqual(
        sixth.shown.some(Boolean),
        false,
        "never before day seven, however many opens",
    );
}

async function testFifthOpenAfterDaySevenShowsTheAsk() {
    // Opens 1-4 on day 0, the fifth on day 7: that open counts.
    let storage = {};
    for (let i = 0; i < 4; i += 1) {
        const popup = createPopup({ storage, now: T0 + i * MIN });
        await popup.open();
        assert.strictEqual(popup.$("review-ask").hidden, true);
        storage = plain(popup.storage);
    }
    const fifth = createPopup({ storage, now: T0 + 7 * DAY });
    await fifth.open();
    assert.strictEqual(fifth.$("review-ask").hidden, false);
    assert.strictEqual(fifth.storage.ghostifyReview.opens, 5);
    assert.strictEqual(fifth.storage.ghostifyReview.firstOpenAt, T0);

    // One millisecond short of seven days is still too early.
    const early = createPopup({ storage, now: T0 + 7 * DAY - 1 });
    await early.open();
    assert.strictEqual(early.$("review-ask").hidden, true);
}

async function testExistingUsersStartTheClockAtTheirFirstOpen() {
    const first = createPopup({ now: T0 });
    await first.open();
    assert.deepStrictEqual(first.storage.ghostifyReview, {
        v: 1,
        firstOpenAt: T0,
        opens: 1,
        answered: null,
        answeredAt: null,
    });
}

async function testOpenCountIsCapped() {
    const popup = createPopup({
        now: T0 + 30 * DAY,
        storage: {
            ghostifyReview: {
                v: 1,
                firstOpenAt: T0,
                opens: 999,
                answered: null,
                answeredAt: null,
            },
        },
    });
    await popup.open();
    assert.strictEqual(popup.storage.ghostifyReview.opens, 999);
}

async function testProTriggerAsksWithinThreeDays() {
    const first = createPopup({
        now: T0,
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 - DAY } },
    });
    await first.open();
    assert.strictEqual(
        first.$("review-ask").hidden,
        false,
        "right after Pro activation, even on the first open",
    );
    assert.strictEqual(
        "ghostifyReviewTrigger" in first.storage,
        true,
        "the free popup never writes or removes the Pro trigger",
    );
    assert.strictEqual(
        first.log.sets.some((v) => "ghostifyReviewTrigger" in v),
        false,
    );
    assert.strictEqual(
        first.log.removes.some((k) => k.includes("ghostifyReviewTrigger")),
        false,
    );

    const edge = createPopup({
        now: T0,
        storage: {
            ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 - 3 * DAY },
        },
    });
    await edge.open();
    assert.strictEqual(
        edge.$("review-ask").hidden,
        false,
        "exactly 3 days still asks",
    );

    const stale = createPopup({
        now: T0,
        storage: {
            ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 - 3 * DAY - 1 },
        },
    });
    await stale.open();
    assert.strictEqual(
        stale.$("review-ask").hidden,
        true,
        "after three days the trigger is ignored and the normal rule applies",
    );

    for (const bad of [
        { v: 1, proActivatedAt: T0 + DAY },
        { v: 1, proActivatedAt: "yesterday" },
        { v: 1, proActivatedAt: T0 - 1.5 },
        { v: 2, proActivatedAt: T0 },
        "now",
        null,
    ]) {
        const popup = createPopup({
            now: T0,
            storage: { ghostifyReviewTrigger: bad },
        });
        await popup.open();
        assert.strictEqual(
            popup.$("review-ask").hidden,
            true,
            `bad trigger ${JSON.stringify(bad)} must not ask`,
        );
    }
}

async function testBothAnswersEndTheAskForever() {
    const base = {
        ghostifyReview: {
            v: 1,
            firstOpenAt: T0 - 8 * DAY,
            opens: 4,
            answered: null,
            answeredAt: null,
        },
    };
    for (const [id, expected] of [
        ["review-dismiss", "dismiss"],
        ["review-rate", "rate"],
    ]) {
        const popup = createPopup({ now: T0, storage: plain(base) });
        await popup.open();
        assert.strictEqual(popup.$("review-ask").hidden, false);
        popup.$(id).click();
        await popup.flush();
        assert.strictEqual(popup.$("review-ask").hidden, true);
        assert.deepStrictEqual(popup.storage.ghostifyReview, {
            v: 1,
            firstOpenAt: T0 - 8 * DAY,
            opens: 5,
            answered: expected,
            answeredAt: T0,
        });

        // Never again, however long it has been and however often it opens.
        let storage = plain(popup.storage);
        for (let i = 0; i < 3; i += 1) {
            const again = createPopup({ now: T0 + (30 + i) * DAY, storage });
            await again.open();
            assert.strictEqual(again.$("review-ask").hidden, true);
            assert.deepStrictEqual(
                again.log.sets,
                [],
                "an answered ask stops all writes",
            );
            storage = plain(again.storage);
        }
        // A fresh Pro trigger does not bring it back either.
        const withTrigger = createPopup({
            now: T0 + 40 * DAY,
            storage: {
                ...storage,
                ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 + 39 * DAY },
            },
        });
        await withTrigger.open();
        assert.strictEqual(withTrigger.$("review-ask").hidden, true);
    }
}

async function testRateWritesBeforeOpeningTheStore() {
    const popup = createPopup({
        now: T0,
        storage: {
            ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 },
        },
    });
    await popup.open();
    const link = popup.$("review-rate");
    assert.strictEqual(link.getAttribute("href"), CHROME_REVIEW_URL);
    assert.strictEqual(link.getAttribute("target"), "_blank");
    assert(link.getAttribute("rel").includes("noopener"));

    const event = new FakeEvent("click");
    link.dispatchEvent(event);
    assert.strictEqual(
        event.defaultPrevented,
        true,
        "Rate it prevents default",
    );
    assert.deepStrictEqual(
        popup.log.tabsCreated,
        [],
        "the tab opens after the write",
    );
    await popup.flush();
    assert.strictEqual(popup.storage.ghostifyReview.answered, "rate");
    assert.deepStrictEqual(popup.log.tabsCreated, [{ url: CHROME_REVIEW_URL }]);
    assert.strictEqual(popup.log.opened.length, 0);
}

async function testRateStillOpensWhenTheWriteHangs() {
    const popup = createPopup({
        now: T0,
        hangSet: true,
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await popup.open();
    // The open-count write hangs too, so the ask has not shown. Show it by
    // using a state that needs no write: answer straight away.
    assert.strictEqual(popup.$("review-ask").hidden, true);

    const answering = createPopup({
        now: T0,
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await answering.open();
    answering.chrome.storage.local.set = () => {};
    answering.$("review-rate").click();
    await answering.advance(399);
    assert.deepStrictEqual(answering.log.tabsCreated, []);
    await answering.advance(2);
    assert.deepStrictEqual(
        answering.log.tabsCreated,
        [{ url: CHROME_REVIEW_URL }],
        "after 400 ms the page opens even if the write callback never came",
    );
    assert.strictEqual(answering.log.tabsCreated.length, 1, "only once");
}

async function testLeavingWithoutAnsweringDoesNotAnswer() {
    const popup = createPopup({
        now: T0,
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await popup.open();
    assert.strictEqual(popup.$("review-ask").hidden, false);
    popup.pressKey("Escape");
    popup.fireWindow("pagehide");
    await popup.flush();
    assert.strictEqual(popup.storage.ghostifyReview.answered, null);
    assert.strictEqual(popup.log.tabsCreated.length, 0);

    // It shows again next time (the trigger window is still open).
    const next = createPopup({
        now: T0 + MIN,
        storage: plain(popup.storage),
    });
    await next.open();
    assert.strictEqual(next.$("review-ask").hidden, false);
}

async function testPausedDefersWithoutConsuming() {
    const paused = {
        v: 1,
        until: T0 + 15 * MIN,
        startedAt: T0,
        duration: "15m",
        source: "menu",
    };
    const popup = createPopup({
        now: T0,
        storage: {
            ghostifyPause: paused,
            ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 },
        },
    });
    await popup.open();
    assert.strictEqual(popup.$("review-ask").hidden, true, "not while paused");
    assert.strictEqual(popup.storage.ghostifyReview.answered, null);

    // When the pause ends the same open can show it.
    popup.$("pause-resume").click();
    await popup.flush();
    assert.strictEqual(popup.$("review-ask").hidden, false);

    // Starting a pause hides it again without answering.
    popup.$("pause-15m").click();
    await popup.flush();
    assert.strictEqual(popup.$("review-ask").hidden, true);
    assert.strictEqual(popup.storage.ghostifyReview.answered, null);
}

async function testNeverSharesAPopupWithTheLetSeenRow() {
    // On a chat tab the Let Seen row is visible: the ask is deferred, and the
    // open is not used up (the answer stays null and the count still rises).
    const chat = createPopup({
        now: T0,
        onMessage: () => ({ supported: true, active: false }),
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await chat.open();
    assert.strictEqual(chat.$("letseen-switch").hidden, false);
    assert.strictEqual(chat.$("review-ask").hidden, true);
    assert.strictEqual(chat.storage.ghostifyReview.answered, null);

    // The next open on a normal tab asks.
    const next = createPopup({
        now: T0 + MIN,
        storage: plain(chat.storage),
    });
    await next.open();
    assert.strictEqual(next.$("review-ask").hidden, false);

    // It waits for the probe, so the two never flash together. A probe that
    // never answers is given up on after 1.5 seconds.
    const slow = createPopup({
        now: T0,
        onMessage: () => new Promise(() => {}),
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await slow.open();
    assert.strictEqual(
        slow.$("review-ask").hidden,
        true,
        "waits for the probe",
    );
    await slow.advance(1499);
    assert.strictEqual(slow.$("review-ask").hidden, true);
    await slow.advance(2);
    assert.strictEqual(slow.$("review-ask").hidden, false);

    // No tabs API: nothing to wait for.
    const noTabs = createPopup({
        now: T0,
        noTabs: true,
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await noTabs.open();
    assert.strictEqual(noTabs.$("review-ask").hidden, false);
    assert.strictEqual(noTabs.timers.length, 0);
}

async function testStorageFailureShowsNothing() {
    const readFail = createPopup({
        now: T0,
        failGet: true,
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await readFail.open();
    assert.strictEqual(readFail.$("review-ask").hidden, true);
    assert.strictEqual(
        readFail.log.sets.some((v) => "ghostifyReview" in v),
        false,
    );

    const writeFail = createPopup({
        now: T0,
        failSet: true,
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await writeFail.open();
    assert.strictEqual(
        writeFail.$("review-ask").hidden,
        true,
        "a write that failed means the ask is not shown (fail closed)",
    );

    for (const bad of [
        "answered",
        { v: 1, firstOpenAt: "x", opens: 5, answered: null, answeredAt: null },
        { v: 1, firstOpenAt: T0, opens: -1, answered: null, answeredAt: null },
        {
            v: 1,
            firstOpenAt: T0,
            opens: 5,
            answered: "maybe",
            answeredAt: null,
        },
        {
            v: 2,
            firstOpenAt: T0 - 9 * DAY,
            opens: 9,
            answered: null,
            answeredAt: null,
        },
    ]) {
        const popup = createPopup({
            now: T0,
            storage: {
                ghostifyReview: bad,
                ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 },
            },
        });
        await popup.open();
        assert.strictEqual(
            popup.$("review-ask").hidden,
            true,
            `unreadable state ${JSON.stringify(bad)} shows nothing`,
        );
        assert.strictEqual(
            popup.log.sets.some((v) => "ghostifyReview" in v),
            false,
            "and is not overwritten",
        );
    }
}

async function testNoGatingOnStatusOrSettings() {
    for (const options of [
        { statusData: { schemaVersion: 1, entries: [], history: [] } },
        {
            storage: {
                ghostifySettings: {
                    igSeen: false,
                    igTyping: false,
                    igStory: false,
                    msgSeen: false,
                    msgTyping: false,
                    msgStory: false,
                },
            },
        },
        { onMessage: () => ({ supported: false }) },
    ]) {
        const popup = createPopup({
            now: T0,
            ...options,
            storage: {
                ...(options.storage || {}),
                ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 },
            },
        });
        await popup.open();
        assert.strictEqual(popup.$("review-ask").hidden, false);
    }
}

async function testTheAskNeverTouchesOtherKeys() {
    const popup = createPopup({
        now: T0,
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await popup.open();
    popup.$("review-dismiss").click();
    await popup.flush();
    for (const values of popup.log.sets) {
        assert.deepStrictEqual(Object.keys(values), ["ghostifyReview"]);
    }
    assert.deepStrictEqual(popup.log.removes, []);
}

async function testStoreUrlPerBrowser() {
    const chrome = createPopup();
    assert.strictEqual(
        chrome.context.getReviewUrl(
            "Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36",
            {
                version: "2.3.0",
            },
        ),
        CHROME_REVIEW_URL,
    );
    assert.strictEqual(
        chrome.context.getReviewUrl(
            "Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0",
            { version: "2.3.0" },
        ),
        EDGE_URL,
    );
    assert.strictEqual(
        chrome.context.getReviewUrl("Mozilla/5.0 Chrome/140 Brave/1", {
            version: "2.3.0",
        }),
        CHROME_REVIEW_URL,
        "Brave and other Chromium browsers use the Chrome Web Store",
    );
    assert.strictEqual(
        chrome.context.getReviewUrl(
            "Mozilla/5.0 Gecko/20100101 Firefox/141.0",
            {
                version: "2.3.0",
                browser_specific_settings: { gecko: { id: "x@y" } },
            },
        ),
        AMO_REVIEW_URL,
    );
    // Firefox is detected from the manifest, not the user agent.
    assert.strictEqual(
        chrome.context.getReviewUrl("anything", {
            browser_specific_settings: { gecko: { id: "x@y" } },
        }),
        AMO_REVIEW_URL,
    );
    const edge = createPopup({
        now: T0,
        userAgent: "Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0",
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await edge.open();
    assert.strictEqual(edge.$("review-rate").getAttribute("href"), EDGE_URL);
    assert.strictEqual(
        edge.$("review-rate").getAttribute("aria-label"),
        "Rate Ghostify on Microsoft Edge Add-ons",
    );

    const firefox = createPopup({
        now: T0,
        firefox: true,
        userAgent: "Mozilla/5.0 Gecko/20100101 Firefox/141.0",
        storage: { ghostifyReviewTrigger: { v: 1, proActivatedAt: T0 } },
    });
    await firefox.open();
    assert.strictEqual(
        firefox.$("review-rate").getAttribute("href"),
        AMO_REVIEW_URL,
    );
    assert.strictEqual(
        firefox.$("review-rate").getAttribute("aria-label"),
        "Rate Ghostify on Firefox Add-ons",
    );
}

function testFirefoxHtmlCarriesNoChromeStoreUrlInTheAsk() {
    const html = fs.readFileSync("dist/popup.html", "utf8");
    const start = html.indexOf('id="review-ask"');
    assert(start > -1, "the review ask markup exists");
    const ask = html.slice(
        start,
        html.indexOf("</div>", html.indexOf("review-dismiss")),
    );
    assert(
        !ask.includes("chromewebstore") &&
            !ask.includes("microsoftedge") &&
            !ask.includes("addons.mozilla.org") &&
            !ask.includes("http") &&
            !ask.includes("Rate Ghostify"),
        "the ask markup holds no store URL and says only Rate it",
    );
    assert(ask.includes("Rate it") && ask.includes("Not now"));
    assert(
        ask.includes("Is Ghostify working well for you?") ||
            html.includes("Is Ghostify working well for you?"),
    );
    assert(html.includes("hidden"), "the ask is hidden by default");
    assert(/id="review-ask"[^>]*\bhidden\b/.test(html));
}

(async () => {
    await testNoAskOnTheFirstFourOpens();
    await testFifthOpenBeforeDaySevenHasNoAsk();
    await testFifthOpenAfterDaySevenShowsTheAsk();
    await testExistingUsersStartTheClockAtTheirFirstOpen();
    await testOpenCountIsCapped();
    await testProTriggerAsksWithinThreeDays();
    await testBothAnswersEndTheAskForever();
    await testRateWritesBeforeOpeningTheStore();
    await testRateStillOpensWhenTheWriteHangs();
    await testLeavingWithoutAnsweringDoesNotAnswer();
    await testPausedDefersWithoutConsuming();
    await testNeverSharesAPopupWithTheLetSeenRow();
    await testStorageFailureShowsNothing();
    await testNoGatingOnStatusOrSettings();
    await testTheAskNeverTouchesOtherKeys();
    await testStoreUrlPerBrowser();
    testFirefoxHtmlCarriesNoChromeStoreUrlInTheAsk();
    console.log("popup review ask tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
