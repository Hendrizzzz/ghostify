// GH-PAUSE-001 offline proof. These run against the built bundles
// (GHOSTIFY_DIST_DIR), so they also protect the Pro build. A pause has no end
// time: it lasts until the content script posts `paused: false`.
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
const DAY = 24 * 60 * 60 * 1000;

// The page's clock is the fake one in `window.__fakeNow`, so the tests can
// prove that no amount of time ends a pause on its own.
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

function pause(window) {
    sendState(window, { paused: true });
}

function resume(window) {
    sendState(window, { paused: false });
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

async function testPauseReleasesEverySignalOnEveryPlatformUntilResumed() {
    for (const platform of ["messenger", "facebook", "instagram"]) {
        const window = makePage(PAGES[platform], {});
        assertAllHeld(await outcomes(window, platform), `${platform} baseline`);

        pause(window);
        assertAllReleased(
            await outcomes(window, platform),
            `${platform} paused`,
        );

        // Time alone never ends a pause: a month later it is still on.
        window.__fakeNow = T0 + 30 * DAY;
        assertAllReleased(
            await outcomes(window, platform),
            `${platform} 30 days later`,
        );

        // Resume: protection is back right away.
        resume(window);
        assertAllHeld(await outcomes(window, platform), `${platform} resumed`);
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

    pause(window);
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

    resume(window);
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
        pause(window);
        assert.strictEqual(window.document.hasFocus(), true, `${name} paused`);
        resume(window);
        assert.strictEqual(
            window.document.hasFocus(),
            false,
            `${name} resumed`,
        );
    }
}

// A page remembers "unfocused" until its next focus event, so ending the spoof
// has to send one or the site keeps withholding Seen by itself.
async function testPauseTellsAFocusedPageItIsFocused() {
    const countFocus = (window) => {
        const seen = { count: 0 };
        window.addEventListener("focus", () => {
            // The page reacts right here, so the release must already apply.
            assert.strictEqual(window.document.hasFocus(), true);
            seen.count += 1;
        });
        return seen;
    };
    for (const pageKey of ["messenger", "facebook", "instagramStory"]) {
        const window = makePage(PAGES[pageKey], {});
        const focus = countFocus(window);
        pause(window);
        assert.strictEqual(focus.count, 1, `${pageKey} told once`);
        pause(window);
        assert.strictEqual(focus.count, 1, `${pageKey} repeat is quiet`);
        resume(window);
        assert.strictEqual(focus.count, 1, `${pageKey} resume is quiet`);
    }

    // A page the user is not looking at gets its real event later.
    const background = makePage(
        { ...PAGES.messenger, nativeHasFocus: false },
        {},
    );
    const backgroundFocus = countFocus(background);
    pause(background);
    assert.strictEqual(backgroundFocus.count, 0, "background tab is quiet");

    // Nothing was spoofed on Instagram chats, so nothing is sent.
    const direct = makePage(PAGES.instagram, {});
    const directFocus = countFocus(direct);
    pause(direct);
    assert.strictEqual(directFocus.count, 0, "instagram chat is quiet");

    // Turning Hide Seen off ends the spoof the same way.
    const switched = makePage(PAGES.messenger, {});
    const switchedFocus = countFocus(switched);
    switched.postMessage({
        type: "GHOSTIFY_SETTINGS_UPDATE",
        source: "GHOSTIFY_EXTENSION",
        settings: { msgSeen: false },
    });
    assert.strictEqual(switchedFocus.count, 1, "Hide Seen off tells the page");
}

async function testPauseDoesNotTouchSettingsOrEnableDisabledSignals() {
    // A signal the user turned off stays released after the pause too.
    const window = makePage(PAGES.messenger, { msgTyping: false });
    assert.strictEqual(await fetchOutcome(window, messengerTyping), "allowed");
    pause(window);
    resume(window);
    assert.strictEqual(await fetchOutcome(window, messengerTyping), "allowed");
    assert.notStrictEqual(
        await fetchOutcome(window, messengerReadReceipt),
        "allowed",
    );
}

async function testBadPauseValuesNeverPause() {
    const window = makePage(PAGES.messenger, {});
    for (const state of [
        { paused: "true" },
        { paused: 1 },
        { paused: [true] },
        { paused: {} },
        { paused: null },
        {},
        // The timed message shape of earlier builds no longer pauses.
        { pauseUntil: T0 + 60 * 60 * 1000 },
        { pauseUntil: T0 + 60 * 60 * 1000, letThrough: null },
        // Let Seen through was removed: it releases nothing.
        { letThrough: { threadKey: "messenger:111" } },
    ]) {
        sendState(window, state);
        assertAllHeld(
            await outcomes(window, "messenger"),
            JSON.stringify(state),
        );
    }
    // A valid pause then an invalid one: the last message wins.
    pause(window);
    assertAllReleased(await outcomes(window, "messenger"), "valid");
    sendState(window, { paused: "yes" });
    assertAllHeld(await outcomes(window, "messenger"), "cleared");

    // A message without the extension source is ignored.
    window.postMessage({ type: "GHOSTIFY_RUNTIME_STATE", paused: true });
    assertAllHeld(await outcomes(window, "messenger"), "no source");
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
    assert.notStrictEqual(await typing(), "allowed", "baseline typing held");
    sendState(window, { letThrough: { threadKey: "messenger:999" } });
    assert.notStrictEqual(
        await seen(),
        "allowed",
        "a removed let-through message releases nothing",
    );
    pause(window);
    assert.strictEqual(await seen(), "allowed", "paused releases seen");
    assert.strictEqual(await typing(), "allowed", "paused releases typing");
    resume(window);
    assert.notStrictEqual(await seen(), "allowed", "resumed holds again");
    pause(window);
    window.dispatchEvent({ type: "pageshow", persisted: true });
    assert.notStrictEqual(
        await seen(),
        "allowed",
        "a page restored from the cache starts protected",
    );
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

    // Pause adds no page-visible key (counters from the existing sanitizer
    // are already present after the send above).
    const keysBefore = Object.keys(window).sort();

    // Let Seen through was removed: its message changes nothing.
    sendState(window, { letThrough: { threadKey: "messenger:111" } });
    assert.strictEqual(window.__policy.shouldHold("seen", {}), true);

    // The provider is an ordinary policy provider.
    pause(window);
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
    window.__fakeNow = T0 + 30 * DAY;
    assert.strictEqual(
        window.__policy.shouldHold("seen", {}),
        false,
        "still paused: no clock ends it",
    );
    resume(window);
    for (const signal of ["seen", "typing", "story"]) {
        assert.strictEqual(
            window.__policy.shouldHold(signal, {}),
            true,
            `resumed holds ${signal}`,
        );
    }

    // No window key is added by pause.
    assert.deepStrictEqual(Object.keys(window).sort(), keysBefore);

    // A Pro-style provider on the same policy still works on top.
    window.__policy.add((signal) => (signal === "typing" ? false : undefined));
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

    // Let Seen through was removed: its message opens nothing.
    postPatchState(context, { letThrough: { threadKey: "facebook:111" } });
    assert.deepStrictEqual(patchGates(context), { typing: true, seen: true });

    // Pause: both gates open until resumed; waiting does not close them.
    postPatchState(context, { paused: true });
    assert.deepStrictEqual(patchGates(context), { typing: false, seen: false });
    assert.strictEqual(
        workerOutcome(context, bareBridgeReadReceipt).postCount,
        1,
        "the native read command reaches the worker",
    );
    await sleep(50);
    assert.deepStrictEqual(patchGates(context), { typing: false, seen: false });
    postPatchState(context, { paused: false });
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
    postPatchState(off, { paused: true });
    postPatchState(off, { paused: false });
    assert.strictEqual(patchGates(off).typing, false);
    assert.strictEqual(patchGates(off).seen, true);

    // Bad values never open the gates.
    const bad = makeMessengerPatchPage(
        {},
        {
            hostname: "www.messenger.com",
            pathname: "/t/111",
            href: "https://www.messenger.com/t/111",
        },
    );
    for (const state of [
        { paused: "true" },
        { paused: 1 },
        { paused: null },
        {},
        { pauseUntil: Date.now() + 60 * 60 * 1000 },
    ]) {
        postPatchState(bad, state);
        assert.deepStrictEqual(
            patchGates(bad),
            { typing: true, seen: true },
            JSON.stringify(state),
        );
    }
}

(async () => {
    await testPauseReleasesEverySignalOnEveryPlatformUntilResumed();
    await testPauseCoversWebSocketsAndTheBatchSanitizer();
    await testPauseCoversFocusAndVisibilitySpoof();
    await testPauseTellsAFocusedPageItIsFocused();
    await testPauseDoesNotTouchSettingsOrEnableDisabledSignals();
    await testBadPauseValuesNeverPause();
    await testProxyFrameFollowsPushedState();
    await testPolicyProviderTapsAndGlobals();
    await testMessengerPatchGates();
    console.log("pause regression tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
