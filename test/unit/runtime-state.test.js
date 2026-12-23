const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");

const runtimeModule = loadSrcModule("src/core/runtime-state.js");
const { createRuntimeState } = runtimeModule;

const ALL_FEATURES = [
    "igTyping",
    "igSeen",
    "igStory",
    "msgTyping",
    "msgSeen",
    "msgStory",
];

function testStartsWithNothingSuspended() {
    const state = createRuntimeState();
    for (const feature of ALL_FEATURES) {
        assert.strictEqual(state.isSuspended(feature), false, feature);
    }
    assert.strictEqual(state.isPaused(), false);
    assert.strictEqual(state.releases("seen"), false);
}

function testPauseSuspendsAllSixUntilResumed() {
    const state = createRuntimeState();
    assert.strictEqual(state.apply({ paused: true }), true);
    assert.strictEqual(state.isPaused(), true);
    for (const feature of ALL_FEATURES) {
        assert.strictEqual(state.isSuspended(feature), true, feature);
    }
    for (const signal of ["seen", "typing", "story"]) {
        assert.strictEqual(state.releases(signal), true, signal);
    }
    assert.strictEqual(state.isSuspended("notAFeature"), false);
    assert.strictEqual(state.isSuspended("__proto__"), false);

    // No clock: the pause lasts until a message says otherwise.
    assert.strictEqual(state.isPaused(), true);

    state.apply({ paused: false });
    assert.strictEqual(state.isPaused(), false);
    for (const feature of ALL_FEATURES) {
        assert.strictEqual(state.isSuspended(feature), false, feature);
    }
    assert.strictEqual(state.releases("seen"), false);
}

function testOnlyStrictTrueEverPauses() {
    const state = createRuntimeState();
    for (const bad of [
        {},
        { paused: "true" },
        { paused: 1 },
        { paused: [true] },
        { paused: { yes: true } },
        { paused: null },
        { paused: undefined },
        // The old timed message shape no longer pauses anything.
        { pauseUntil: Number.MAX_SAFE_INTEGER },
        { pauseUntil: Date.now() + 60 * 60 * 1000, letThrough: null },
        { letThrough: { threadKey: "messenger:111" } },
    ]) {
        state.apply({ paused: true });
        state.apply(bad);
        assert.strictEqual(
            state.isPaused(),
            false,
            `${JSON.stringify(bad)} clears an earlier pause: last message wins`,
        );
        assert.strictEqual(state.isSuspended("msgSeen"), false);
    }

    // Non-objects are ignored and leave the current state alone.
    state.apply({ paused: true });
    for (const ignored of [null, undefined, "paused", true, 1]) {
        assert.strictEqual(state.apply(ignored), false, String(ignored));
        assert.strictEqual(state.isPaused(), true, String(ignored));
    }
    state.apply({ paused: false });
    assert.strictEqual(state.apply(null), false);
    assert.strictEqual(state.isPaused(), false);
}

function testResetClears() {
    const state = createRuntimeState();
    state.apply({ paused: true });
    state.reset();
    assert.strictEqual(state.isPaused(), false);
    assert.strictEqual(state.isSuspended("msgTyping"), false);
}

function testNoLetThroughSurfaceRemains() {
    const state = createRuntimeState();
    assert.deepStrictEqual(Object.keys(state).sort(), [
        "apply",
        "isPaused",
        "isSuspended",
        "releases",
        "reset",
    ]);
    // Instances are independent.
    const other = createRuntimeState();
    state.apply({ paused: true });
    assert.strictEqual(other.isPaused(), false);
}

function testSharedStateAndPolicyProvider() {
    const {
        applyRuntimeState,
        isSuspended,
        runtimePolicyProvider,
        runtimeState,
    } = runtimeModule;
    runtimeState.reset();
    assert.strictEqual(runtimePolicyProvider("seen"), undefined, "no opinion");
    assert.strictEqual(isSuspended("igSeen"), false);
    assert.strictEqual(applyRuntimeState({ paused: true }), true);
    for (const signal of ["seen", "typing", "story"]) {
        assert.strictEqual(runtimePolicyProvider(signal), false, signal);
    }
    assert.strictEqual(isSuspended("igSeen"), true);
    applyRuntimeState({ paused: false });
    assert.strictEqual(runtimePolicyProvider("seen"), undefined);
    assert.strictEqual(isSuspended("igSeen"), false);
    runtimeState.reset();
}

testStartsWithNothingSuspended();
testPauseSuspendsAllSixUntilResumed();
testOnlyStrictTrueEverPauses();
testResetClears();
testNoLetThroughSurfaceRemains();
testSharedStateAndPolicyProvider();
console.log("runtime state unit tests passed");
