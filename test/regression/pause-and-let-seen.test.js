// GH-PAUSE-001 and GH-LETSEEN-001 offline proof. These run against the built
// bundles (GHOSTIFY_DIST_DIR), so they also protect the Pro build.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const {
    makeGhostPage,
    makeMessengerPatchPage,
    fetchOutcome,
    fetchOutcomeAt,
    messengerBatchedSendWithReadReceipt,
    messengerReadReceipt,
    messengerTyping,
    websocketOutcome,
    workerOutcome,
} = require("../helpers/regression-harness");

const distDir = process.env.GHOSTIFY_DIST_DIR || "dist";
const ghostBundle = fs.readFileSync(
    path.join(distDir, "js", "ghost.js"),
    "utf8",
);

const T0 = 1_800_000_000_000;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// The page's clock is the fake one in `window.__fakeNow`, so the tests can
// move time without waiting and without sending any message at the end.
function withFakeClock(source) {
    return (
        "window.__fakeNow = window.__fakeNow || " +
        T0 +
        ";\nDate.now = function () { return window.__fakeNow; };\n" +
        source
    );
}

function makePage(page, settings, source = ghostBundle) {
    return makeGhostPage(
        {
            ...page,
            ghostSource: withFakeClock(source),
        },
        settings,
    );
}

function sendState(window, state) {
    window.postMessage({
        type: "GHOSTIFY_RUNTIME_STATE",
        source: "GHOSTIFY_EXTENSION",
        ...state,
    });
}

function navigate(window, href) {
    const url = new URL(href);
    window.location.href = href;
    window.location.pathname = url.pathname;
    window.location.search = url.search;
}

const PAGES = {
    messenger: {
        hostname: "www.messenger.com",
        pathname: "/t/111",
        href: "https://www.messenger.com/t/111",
    },
    facebook: {
        hostname: "www.facebook.com",
        pathname: "/messages/t/111",
        href: "https://www.facebook.com/messages/t/111",
    },
    instagram: {
        hostname: "www.instagram.com",
        pathname: "/direct/t/111/",
        href: "https://www.instagram.com/direct/t/111/",
    },
    instagramStory: {
        hostname: "www.instagram.com",
        pathname: "/stories/someone/123/",
        href: "https://www.instagram.com/stories/someone/123/",
    },
};

const messengerStoryBody = JSON.stringify({
    operationName: "StoriesUpdateSeenMutation",
    doc_id: "redacted-doc",
    variables: { reel_seen: true, mark_story_seen: true },
});

// signal name -> function returning "allowed" or a blocked label.
const PROBES = {
    messenger: {
        seen: (w) => fetchOutcome(w, messengerReadReceipt),
        typing: (w) => fetchOutcome(w, messengerTyping),
        story: (w) => fetchOutcomeAt(w, "/api/graphql/", messengerStoryBody),
    },
    facebook: {
        seen: (w) => fetchOutcome(w, messengerReadReceipt),
        typing: (w) => fetchOutcome(w, messengerTyping),
        story: (w) => fetchOutcomeAt(w, "/api/graphql/", messengerStoryBody),
    },
    instagram: {
        seen: (w) =>
            fetchOutcomeAt(
                w,
                "/api/v1/direct_v2/threads/123/mark_seen/",
                "x=1",
            ),
        typing: (w) =>
            fetchOutcomeAt(
                w,
                "/api/v1/direct_v2/threads/broadcast/typing/",
                "is_typing=1",
            ),
        story: (w) =>
            fetchOutcomeAt(w, "/api/v1/stories/reel/seen", "reelMediaId=1"),
    },
};

async function outcomes(window, platform) {
    const probes = PROBES[platform];
    return {
        seen: await probes.seen(window),
        typing: await probes.typing(window),
        story: await probes.story(window),
    };
}

function assertAllHeld(result, label) {
    for (const [signal, outcome] of Object.entries(result)) {
        assert.notStrictEqual(outcome, "allowed", `${label}: ${signal} held`);
    }
}

function assertAllReleased(result, label) {
    for (const [signal, outcome] of Object.entries(result)) {
        assert.strictEqual(outcome, "allowed", `${label}: ${signal} released`);
    }
}

async function testPauseReleasesEverySignalOnEveryPlatformAndEndsByClock() {
    for (const platform of ["messenger", "facebook", "instagram"]) {
        const window = makePage(PAGES[platform], {});
        assertAllHeld(await outcomes(window, platform), `${platform} baseline`);

        sendState(window, { pauseUntil: T0 + 15 * MINUTE, letThrough: null });
        assertAllReleased(
            await outcomes(window, platform),
            `${platform} paused`,
        );

        // The clock passes `until`. No message is sent: protection is back.
        window.__fakeNow = T0 + 15 * MINUTE - 1;
        assertAllReleased(
            await outcomes(window, platform),
            `${platform} 1ms left`,
        );
        window.__fakeNow = T0 + 15 * MINUTE;
        assertAllHeld(await outcomes(window, platform), `${platform} ended`);
    }
}

async function testPauseCoversWebSocketsAndTheBatchSanitizer() {
    const window = makePage(PAGES.messenger, {});
    assert.strictEqual(
        websocketOutcome(window, messengerReadReceipt),
        "blocked",
        "baseline websocket read receipt is held",
    );
    await window.fetch("/ls_req", {
        method: "POST",
        body: messengerBatchedSendWithReadReceipt,
    });
    const bodyOf = () =>
        String(window.fetchCalls[window.fetchCalls.length - 1].init.body);
    assert.ok(
        !bodyOf().includes("read_receipt"),
        "baseline: the sanitizer strips the bundled read receipt",
    );
    assert.ok(bodyOf().includes("send_message"), "the send is kept");

    sendState(window, { pauseUntil: T0 + HOUR });
    assert.strictEqual(
        websocketOutcome(window, messengerReadReceipt),
        "allowed",
    );
    await window.fetch("/ls_req", {
        method: "POST",
        body: messengerBatchedSendWithReadReceipt,
    });
    assert.strictEqual(
        bodyOf(),
        messengerBatchedSendWithReadReceipt,
        "paused: the batch is sent untouched",
    );

    window.__fakeNow = T0 + HOUR;
    assert.strictEqual(
        websocketOutcome(window, messengerReadReceipt),
        "blocked",
    );
    await window.fetch("/ls_req", {
        method: "POST",
        body: messengerBatchedSendWithReadReceipt,
    });
    assert.ok(!bodyOf().includes("read_receipt"), "protected again");
}

async function testPauseCoversFocusAndVisibilitySpoof() {
    for (const [name, pageKey] of [
        ["messenger", "messenger"],
        ["facebook", "facebook"],
        ["instagram stories", "instagramStory"],
    ]) {
        const window = makePage(PAGES[pageKey], {});
        assert.strictEqual(
            window.document.hasFocus(),
            false,
            `${name} spoofed`,
        );
        sendState(window, { pauseUntil: T0 + HOUR });
        assert.strictEqual(window.document.hasFocus(), true, `${name} paused`);
        window.__fakeNow = T0 + HOUR;
        assert.strictEqual(window.document.hasFocus(), false, `${name} ended`);
    }
}

async function testPauseDoesNotTouchSettingsOrEnableDisabledSignals() {
    // A signal the user turned off stays released after the pause too.
    const window = makePage(PAGES.messenger, { msgTyping: false });
    assert.strictEqual(await fetchOutcome(window, messengerTyping), "allowed");
    sendState(window, { pauseUntil: T0 + HOUR });
    window.__fakeNow = T0 + 2 * HOUR;
    assert.strictEqual(await fetchOutcome(window, messengerTyping), "allowed");
    assert.notStrictEqual(
        await fetchOutcome(window, messengerReadReceipt),
        "allowed",
    );
}

async function testBadPauseValuesNeverPause() {
    const window = makePage(PAGES.messenger, {});
    for (const pauseUntil of [
        T0 - 1,
        T0,
        T0 + 25 * HOUR,
        "later",
        null,
        undefined,
        NaN,
        Infinity,
        T0 + 0.5,
        {},
    ]) {
        sendState(window, { pauseUntil });
        assertAllHeld(await outcomes(window, "messenger"), String(pauseUntil));
    }
    // A valid pause then an invalid one: the last message wins.
    sendState(window, { pauseUntil: T0 + HOUR });
    assertAllReleased(await outcomes(window, "messenger"), "valid");
    sendState(window, { pauseUntil: 0 });
    assertAllHeld(await outcomes(window, "messenger"), "cleared");
}

async function testLetThroughReleasesOnlySeenForTheNamedChat() {
    for (const platform of ["messenger", "facebook", "instagram"]) {
        const page = PAGES[platform];
        const key = {
            messenger: "messenger:111",
            facebook: "facebook:111",
            instagram: "instagram:111",
        }[platform];
        const window = makePage(page, {});
        sendState(window, { pauseUntil: 0, letThrough: { threadKey: key } });
        const result = await outcomes(window, platform);
        assert.strictEqual(
            result.seen,
            "allowed",
            `${platform}: seen released`,
        );
        assert.notStrictEqual(
            result.typing,
            "allowed",
            `${platform}: typing held`,
        );
        assert.notStrictEqual(
            result.story,
            "allowed",
            `${platform}: story held`,
        );

        // Another chat: held.
        const otherHref = page.href.replace("111", "222");
        navigate(window, otherHref);
        assertAllHeld(
            await outcomes(window, platform),
            `${platform} other chat`,
        );

        // Back to the named chat: released again.
        navigate(window, page.href);
        assert.strictEqual((await outcomes(window, platform)).seen, "allowed");

        // The state is cleared (toggle off, leaving, reload): held.
        sendState(window, { pauseUntil: 0, letThrough: null });
        assertAllHeld(await outcomes(window, platform), `${platform} cleared`);
    }
}

async function testLetThroughHoldsWhenTheKeyIsNullOrWrong() {
    const window = makePage(PAGES.messenger, {});
    sendState(window, { letThrough: { threadKey: "messenger:111" } });
    // Not a chat page: key null -> held.
    navigate(window, "https://www.messenger.com/");
    assertAllHeld(await outcomes(window, "messenger"), "inbox");
    // A chat page with a hostile id: key null -> held.
    navigate(window, "https://www.messenger.com/t/111%2F..");
    assertAllHeld(await outcomes(window, "messenger"), "hostile id");
    // Same id on another platform: held.
    const facebook = makePage(PAGES.facebook, {});
    sendState(facebook, { letThrough: { threadKey: "messenger:111" } });
    assertAllHeld(await outcomes(facebook, "facebook"), "wrong platform");
    // Garbage keys never release anything.
    for (const threadKey of ["111", "", null, 111, "messenger:", "x:111"]) {
        const w = makePage(PAGES.messenger, {});
        sendState(w, { letThrough: { threadKey } });
        assertAllHeld(await outcomes(w, "messenger"), `key ${threadKey}`);
    }
}

async function testLetThroughFocusSpoofAndReadHeldTap() {
    const window = makePage(PAGES.messenger, {});
    assert.strictEqual(window.document.hasFocus(), false);
    sendState(window, { letThrough: { threadKey: "messenger:111" } });
    assert.strictEqual(
        window.document.hasFocus(),
        true,
        "native focus in the chat",
    );
    navigate(window, "https://www.messenger.com/t/222");
    assert.strictEqual(window.document.hasFocus(), false, "other chat spoofed");
}

async function testProxyFrameFollowsPushedState() {
    const window = makePage(
        {
            hostname: "www.fbsbx.com",
            pathname: "/maw_proxy_page/",
            href: "https://www.fbsbx.com/maw_proxy_page/?x=1",
        },
        {},
    );
    const seen = () => fetchOutcome(window, messengerReadReceipt);
    const typing = () => fetchOutcome(window, messengerTyping);
    assert.notStrictEqual(await seen(), "allowed", "baseline held");
    sendState(window, { letThrough: { threadKey: "messenger:999" } });
    assert.strictEqual(
        await seen(),
        "allowed",
        "tab-level state releases seen",
    );
    assert.notStrictEqual(await typing(), "allowed", "typing still held");
    sendState(window, { letThrough: null });
    assert.notStrictEqual(await seen(), "allowed", "cleared state holds again");
}

// ---- hooks: policy provider, taps, no new globals ----

function bundleWithHooks(setup) {
    const result = esbuild.buildSync({
        stdin: {
            contents: `
import { startCoreGhost } from "./src/ghost.js";
import { createTaps } from "./src/core/taps.js";
import { createPolicy } from "./src/core/policy.js";
const taps = createTaps();
const policy = createPolicy();
${setup}
startCoreGhost({ hooks: { taps, policy } });
`,
            resolveDir: process.cwd(),
            sourcefile: "test-entry.js",
        },
        bundle: true,
        write: false,
        format: "iife",
        target: ["chrome89"],
        logLevel: "silent",
    });
    return result.outputFiles[0].text;
}

async function testPolicyProviderTapsAndGlobals() {
    const events = [];
    const source = bundleWithHooks(`
        window.__policy = policy;
        taps.on("read.held", (e) => window.__events.push(["held", e.signal, e.threadKey, e.platform]));
        taps.on("reply.sent", (e) => window.__events.push(["reply", e.threadKey, e.platform]));
    `);
    const window = makePage(PAGES.messenger, {}, source);
    window.__events = events;

    assert.strictEqual(
        window.__policy.shouldHold("typing", { platform: "messenger" }),
        true,
    );
    // Held request: the tap carries the thread key.
    await fetchOutcome(window, messengerReadReceipt);
    assert.strictEqual(
        JSON.stringify(events.pop()),
        JSON.stringify(["held", "seen", "messenger:111", "messenger"]),
    );
    // Normal send: reply.sent carries it too.
    await window.fetch("/ls_req", {
        method: "POST",
        body: messengerBatchedSendWithReadReceipt,
    });
    assert.strictEqual(
        JSON.stringify(events.pop()),
        JSON.stringify(["reply", "messenger:111", "messenger"]),
    );

    // Pause and let-through add no page-visible key (counters from the
    // existing sanitizer are already present after the send above).
    const keysBefore = Object.keys(window).sort();

    // The provider is an ordinary policy provider.
    sendState(window, { pauseUntil: T0 + HOUR });
    for (const signal of ["seen", "typing", "story"]) {
        assert.strictEqual(
            window.__policy.shouldHold(signal, { platform: "messenger" }),
            false,
            `paused releases ${signal}`,
        );
    }
    assert.strictEqual(
        await fetchOutcome(window, messengerReadReceipt),
        "allowed",
    );
    assert.strictEqual(events.length, 0, "released seen emits no read.held");
    window.__fakeNow = T0 + HOUR;
    assert.strictEqual(window.__policy.shouldHold("seen", {}), true);

    sendState(window, { letThrough: { threadKey: "messenger:111" } });
    assert.strictEqual(window.__policy.shouldHold("seen", {}), false);
    assert.strictEqual(window.__policy.shouldHold("typing", {}), true);
    assert.strictEqual(window.__policy.shouldHold("story", {}), true);
    assert.strictEqual(
        await fetchOutcome(window, messengerReadReceipt),
        "allowed",
    );
    assert.strictEqual(events.length, 0, "let-through seen emits no read.held");
    assert.notStrictEqual(
        await fetchOutcome(window, messengerTyping),
        "allowed",
    );

    // No window key is added by pause or let-through.
    assert.deepStrictEqual(Object.keys(window).sort(), keysBefore);

    // A Pro-style provider on the same policy still works on top.
    window.__policy.add((signal) => (signal === "typing" ? false : undefined));
    sendState(window, { letThrough: null });
    assert.strictEqual(await fetchOutcome(window, messengerTyping), "allowed");
    assert.notStrictEqual(
        await fetchOutcome(window, messengerReadReceipt),
        "allowed",
    );

    // Instagram carries its own key.
    const igEvents = [];
    const ig = makePage(PAGES.instagram, {}, source);
    ig.__events = igEvents;
    await PROBES.instagram.seen(ig);
    assert.strictEqual(
        JSON.stringify(igEvents.pop()),
        JSON.stringify(["held", "seen", "instagram:111", "instagram"]),
    );
    // The inbox has no thread: null.
    const inbox = makePage(
        {
            hostname: "www.messenger.com",
            pathname: "/",
            href: "https://www.messenger.com/",
        },
        {},
        source,
    );
    const inboxEvents = [];
    inbox.__events = inboxEvents;
    await fetchOutcome(inbox, messengerReadReceipt);
    assert.strictEqual(inboxEvents.pop()[2], null);
}

// ---- messenger_patch.js gates ----

const bareBridgeReadReceipt = [
    {
        label: "markThreadAsRead",
        thread_key: { thread_fbid: "redacted-thread" },
        readReceipt: true,
    },
];

function postPatchState(context, state) {
    context.window.postMessage({
        type: "GHOSTIFY_RUNTIME_STATE",
        source: "GHOSTIFY_EXTENSION",
        ...state,
    });
}

function patchGates(context) {
    return {
        typing: context.window.__ghostify_shouldBlockTyping(),
        seen: context.window.__ghostify_shouldBlockMessengerSeen(),
    };
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function testMessengerPatchGates() {
    const context = makeMessengerPatchPage(
        {},
        {
            hostname: "www.facebook.com",
            pathname: "/messages/t/111",
            href: "https://www.facebook.com/messages/t/111",
        },
    );
    assert.deepStrictEqual(patchGates(context), { typing: true, seen: true });
    assert.strictEqual(
        workerOutcome(context, bareBridgeReadReceipt).postCount,
        0,
    );

    // Let-through: seen only, only for this chat.
    postPatchState(context, { letThrough: { threadKey: "facebook:111" } });
    assert.deepStrictEqual(patchGates(context), { typing: true, seen: false });
    assert.strictEqual(
        workerOutcome(context, bareBridgeReadReceipt).postCount,
        1,
        "the native read command reaches the worker",
    );
    context.window.location.href = "https://www.facebook.com/messages/t/222";
    assert.deepStrictEqual(patchGates(context), { typing: true, seen: true });
    context.window.location.href = "https://www.facebook.com/";
    assert.deepStrictEqual(patchGates(context), { typing: true, seen: true });
    postPatchState(context, { letThrough: null });
    context.window.location.href = "https://www.facebook.com/messages/t/111";
    assert.deepStrictEqual(patchGates(context), { typing: true, seen: true });

    // Pause: both gates open, and it ends by the clock alone.
    postPatchState(context, { pauseUntil: Date.now() + 120, letThrough: null });
    assert.deepStrictEqual(patchGates(context), { typing: false, seen: false });
    await sleep(200);
    assert.deepStrictEqual(patchGates(context), { typing: true, seen: true });

    // Settings the user turned off stay off and never turn on.
    const off = makeMessengerPatchPage(
        { msgTyping: false },
        {
            hostname: "www.messenger.com",
            pathname: "/t/111",
            href: "https://www.messenger.com/t/111",
        },
    );
    assert.strictEqual(patchGates(off).typing, false);
    postPatchState(off, { pauseUntil: Date.now() + 120 });
    await sleep(200);
    assert.strictEqual(patchGates(off).typing, false);
    assert.strictEqual(patchGates(off).seen, true);

    // Bad values.
    const bad = makeMessengerPatchPage(
        {},
        {
            hostname: "www.messenger.com",
            pathname: "/t/111",
            href: "https://www.messenger.com/t/111",
        },
    );
    for (const pauseUntil of [
        Date.now() - 5,
        Date.now() + 30 * HOUR,
        "x",
        NaN,
    ]) {
        postPatchState(bad, { pauseUntil });
        assert.deepStrictEqual(patchGates(bad), { typing: true, seen: true });
    }
}

(async () => {
    await testPauseReleasesEverySignalOnEveryPlatformAndEndsByClock();
    await testPauseCoversWebSocketsAndTheBatchSanitizer();
    await testPauseCoversFocusAndVisibilitySpoof();
    await testPauseDoesNotTouchSettingsOrEnableDisabledSignals();
    await testBadPauseValuesNeverPause();
    await testLetThroughReleasesOnlySeenForTheNamedChat();
    await testLetThroughHoldsWhenTheKeyIsNullOrWrong();
    await testLetThroughFocusSpoofAndReadHeldTap();
    await testProxyFrameFollowsPushedState();
    await testPolicyProviderTapsAndGlobals();
    await testMessengerPatchGates();
    console.log("pause and let-through regression tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
