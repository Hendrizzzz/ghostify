const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");

const { createRuntimeState } = loadSrcModule("src/core/runtime-state.js");

const NOW = 1_800_000_000_000;
const MINUTE = 60 * 1000;
const ALL_FEATURES = [
    "igTyping",
    "igSeen",
    "igStory",
    "msgTyping",
    "msgSeen",
    "msgStory",
];

function makeState(href, { proxy = false } = {}) {
    const env = {
        clock: NOW,
        href,
        proxy,
        now: () => env.clock,
        getHref: () => env.href,
        isProxyFrame: () => env.proxy,
    };
    return { env, state: createRuntimeState(env) };
}

function testStartsWithNothingSuspended() {
    const { state } = makeState("https://www.messenger.com/t/1");
    for (const feature of ALL_FEATURES) {
        assert.strictEqual(state.isSuspended(feature), false, feature);
    }
    assert.strictEqual(state.isPaused(), false);
    assert.strictEqual(state.releases("seen"), false);
}

function testPauseSuspendsAllSixAndEndsByTheClock() {
    const { env, state } = makeState("https://www.instagram.com/");
    state.apply({ pauseUntil: NOW + 15 * MINUTE, letThrough: null });
    for (const feature of ALL_FEATURES) {
        assert.strictEqual(state.isSuspended(feature), true, feature);
    }
    for (const signal of ["seen", "typing", "story"]) {
        assert.strictEqual(state.releases(signal), true, signal);
    }
    assert.strictEqual(state.isSuspended("notAFeature"), false);
    assert.strictEqual(state.isSuspended("__proto__"), false);

    // No message arrives at the end: the clock alone ends the pause.
    env.clock = NOW + 15 * MINUTE - 1;
    assert.strictEqual(state.isPaused(), true);
    env.clock = NOW + 15 * MINUTE;
    assert.strictEqual(state.isPaused(), false);
    for (const feature of ALL_FEATURES) {
        assert.strictEqual(state.isSuspended(feature), false, feature);
    }
}

function testPauseValuesAreClamped() {
    const { env, state } = makeState("https://www.instagram.com/");
    for (const bad of [
        NOW - 1,
        NOW,
        NOW + 25 * 60 * MINUTE,
        "later",
        null,
        undefined,
        NaN,
        Infinity,
        NOW + 0.5,
        [NOW + MINUTE],
    ]) {
        state.apply({ pauseUntil: bad });
        assert.strictEqual(state.isPaused(), false, String(bad));
    }
    // A bad message also clears an earlier good one: last message wins.
    state.apply({ pauseUntil: NOW + MINUTE });
    assert.strictEqual(state.isPaused(), true);
    state.apply({ pauseUntil: 0 });
    assert.strictEqual(state.isPaused(), false);
    assert.strictEqual(env.clock, NOW);
    assert.strictEqual(state.apply(null), false);
    assert.strictEqual(state.apply("x"), false);
}

function testLetThroughReleasesSeenForTheNamedChatOnly() {
    const { env, state } = makeState("https://www.messenger.com/t/111");
    state.apply({ pauseUntil: 0, letThrough: { threadKey: "messenger:111" } });
    assert.strictEqual(state.isLetThroughActive(), true);
    assert.strictEqual(state.isSuspended("msgSeen"), true);
    assert.strictEqual(state.isSuspended("igSeen"), true, "seen features only");
    assert.strictEqual(state.releases("seen"), true);
    // Typing and story are never released by let-through.
    for (const feature of ["msgTyping", "msgStory", "igTyping", "igStory"]) {
        assert.strictEqual(state.isSuspended(feature), false, feature);
    }
    assert.strictEqual(state.releases("typing"), false);
    assert.strictEqual(state.releases("story"), false);

    // Another chat: held.
    env.href = "https://www.messenger.com/t/222";
    assert.strictEqual(state.isLetThroughActive(), false);
    assert.strictEqual(state.isSuspended("msgSeen"), false);
    assert.strictEqual(state.releases("seen"), false);

    // Back in the named chat: released again (the background ends it on
    // leaving; the engine itself never extends it).
    env.href = "https://www.messenger.com/t/111";
    assert.strictEqual(state.isSuspended("msgSeen"), true);

    // Not a chat page at all (key null): held.
    env.href = "https://www.messenger.com/";
    assert.strictEqual(state.isSuspended("msgSeen"), false);
    env.href = "https://www.facebook.com/";
    assert.strictEqual(state.isSuspended("msgSeen"), false);

    // The same id on another platform is a different chat.
    env.href = "https://www.facebook.com/messages/t/111";
    assert.strictEqual(state.isSuspended("msgSeen"), false);
}

function testLetThroughNeedsAValidKey() {
    const { state } = makeState("https://www.messenger.com/t/111");
    for (const bad of [
        { threadKey: null },
        { threadKey: "" },
        { threadKey: "111" },
        { threadKey: "whatsapp:111" },
        { threadKey: "messenger:" },
        { threadKey: 111 },
        { threadKey: "messenger:111 " },
        {},
        "messenger:111",
        null,
    ]) {
        state.apply({ pauseUntil: 0, letThrough: bad });
        assert.strictEqual(
            state.isLetThroughActive(),
            false,
            JSON.stringify(bad),
        );
    }
    state.apply({ pauseUntil: 0, letThrough: { threadKey: "messenger:111" } });
    assert.strictEqual(state.isLetThroughActive(), true);
    state.apply({ pauseUntil: 0, letThrough: null });
    assert.strictEqual(
        state.isLetThroughActive(),
        false,
        "cleared state holds",
    );
}

function testProxyFrameFollowsTabLevelState() {
    // The MAW proxy frame has no thread id; it follows the pushed state.
    const { env, state } = makeState("https://www.fbsbx.com/maw_proxy_page/", {
        proxy: true,
    });
    assert.strictEqual(state.isSuspended("msgSeen"), false);
    state.apply({ letThrough: { threadKey: "messenger:999" } });
    assert.strictEqual(state.isSuspended("msgSeen"), true);
    assert.strictEqual(state.isSuspended("msgTyping"), false);
    assert.strictEqual(state.isSuspended("msgStory"), false);
    state.apply({ letThrough: null });
    assert.strictEqual(state.isSuspended("msgSeen"), false);

    // A non-proxy frame that is not a chat never gets the tab-level release.
    env.proxy = false;
    state.apply({ letThrough: { threadKey: "messenger:999" } });
    assert.strictEqual(state.isSuspended("msgSeen"), false);
}

function testPauseWinsOverEverythingAndResetClears() {
    const { state } = makeState("https://www.messenger.com/t/111");
    state.apply({
        pauseUntil: NOW + MINUTE,
        letThrough: { threadKey: "messenger:222" },
    });
    assert.strictEqual(state.isSuspended("msgTyping"), true, "pause is global");
    state.reset();
    assert.strictEqual(state.isPaused(), false);
    assert.strictEqual(state.isLetThroughActive(), false);
}

function testAFailingEnvironmentHolds() {
    const state = createRuntimeState({
        now: () => NOW,
        getHref: () => {
            throw new Error("no location");
        },
        isProxyFrame: () => {
            throw new Error("no location");
        },
    });
    state.apply({ letThrough: { threadKey: "messenger:1" } });
    assert.strictEqual(state.isSuspended("msgSeen"), false);
}

testStartsWithNothingSuspended();
testPauseSuspendsAllSixAndEndsByTheClock();
testPauseValuesAreClamped();
testLetThroughReleasesSeenForTheNamedChatOnly();
testLetThroughNeedsAValidKey();
testProxyFrameFollowsTabLevelState();
testPauseWinsOverEverythingAndResetClears();
testAFailingEnvironmentHolds();
console.log("runtime state unit tests passed");
