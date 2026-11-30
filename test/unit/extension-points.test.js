const assert = require("assert");
const esbuild = require("esbuild");
const { loadSrcModule } = require("../helpers/load-src-module");
const {
    makeGhostPage,
    fetchOutcome,
    websocketOutcome,
    messengerReadReceipt,
    messengerTyping,
    messengerSendWithWatermark,
} = require("../helpers/regression-harness");

const { createTaps, TAP_EVENTS } = loadSrcModule("src/core/taps.js");
const { createPolicy } = loadSrcModule("src/core/policy.js");

function testTaps() {
    assert.deepStrictEqual(
        [...TAP_EVENTS],
        ["read.held", "reply.sent", "frame.received"],
    );
    const taps = createTaps();
    assert.strictEqual(taps.has("read.held"), false);
    taps.emit("read.held", {}); // no listeners: no-op
    const seen = [];
    const off = taps.on("read.held", (payload) => seen.push(payload));
    taps.on("read.held", () => {
        throw new Error("listener failure must be swallowed");
    });
    assert.strictEqual(taps.has("read.held"), true);
    taps.emit("read.held", { a: 1 });
    assert.deepStrictEqual(seen, [{ a: 1 }]);
    off();
    taps.emit("read.held", { a: 2 });
    assert.strictEqual(seen.length, 1);
    const offUnknown = taps.on("nope", () => {});
    assert.strictEqual(typeof offUnknown, "function");
    assert.strictEqual(taps.has("nope"), false);
}

function testPolicy() {
    const policy = createPolicy();
    assert.strictEqual(policy.shouldHold("seen", {}), true);
    assert.strictEqual(
        policy.shouldHold("seen", { platform: "messenger", threadKey: null }),
        true,
    );
    assert.strictEqual(policy.shouldHold("seen"), true, "missing ctx is fine");
    const calls = [];
    const remove = policy.add((signal, ctx) => {
        calls.push([signal, ctx]);
        return signal === "seen" ? false : undefined;
    });
    assert.strictEqual(
        policy.shouldHold("seen", { platform: "instagram", threadKey: null }),
        false,
    );
    assert.strictEqual(policy.shouldHold("typing", {}), true);
    assert.deepStrictEqual(calls[0], [
        "seen",
        { platform: "instagram", threadKey: null },
    ]);
    remove();
    assert.strictEqual(policy.shouldHold("seen", {}), true);
    policy.add(() => {
        throw new Error("provider failure holds");
    });
    assert.strictEqual(policy.shouldHold("seen", {}), true);
}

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

async function testIntegration() {
    // Release seen via policy; typing stays held.
    const events = [];
    const source = bundleWithHooks(`
        policy.add((signal) => (signal === "seen" ? false : undefined));
        taps.on("read.held", (e) => window.__events.push(["held", e.signal]));
        taps.on("reply.sent", (e) => window.__events.push(["reply", e.via]));
    `);
    const window = makeMessengerWith(source);
    window.__events = events;
    assert.strictEqual(
        await fetchOutcome(window, messengerReadReceipt),
        "allowed",
    );
    assert.strictEqual(
        await fetchOutcome(window, messengerTyping),
        "MSG_TYPING",
    );
    assert.strictEqual(
        events.filter((e) => e[0] === "held").length,
        0,
        "released seen and held typing emit no read.held",
    );
}

function makeMessengerWith(ghostSource) {
    return makeGhostPage(
        {
            hostname: "www.messenger.com",
            pathname: "/t/123",
            href: "https://www.messenger.com/t/123",
            ghostSource,
        },
        {},
    );
}

async function testHeldTapAndNoGlobals() {
    const events = [];
    const source = bundleWithHooks(`
        taps.on("read.held", (e) => window.__events.push(["held", e.signal, e.via, e.platform]));
        taps.on("reply.sent", (e) => window.__events.push(["reply", e.via]));
    `);
    const window = makeMessengerWith(source);
    window.__events = events;
    assert.strictEqual(
        await fetchOutcome(window, messengerReadReceipt),
        "MSG_SEEN",
    );
    assert.strictEqual(
        JSON.stringify(events[0]),
        JSON.stringify(["held", "seen", "fetch", "messenger"]),
    );
    assert.strictEqual(
        websocketOutcome(window, messengerReadReceipt),
        "blocked",
    );
    assert.strictEqual(events[1][2], "websocket");
    await fetchOutcome(window, messengerSendWithWatermark);
    assert.ok(
        events.some((e) => e[0] === "reply"),
        "a passing send emits reply.sent",
    );

    // Default start (no hooks) adds the same page-visible keys as hooks.
    const plain = makeMessengerWith(undefined);
    const hooked = makeMessengerWith(bundleWithHooks(""));
    const keys = (w) =>
        Object.keys(w)
            .filter((k) => k !== "__events")
            .sort();
    assert.deepStrictEqual(keys(hooked), keys(plain));
}

async function testFrameTap() {
    const frames = [];
    const withListener = makeMessengerWith(
        bundleWithHooks(
            `taps.on("frame.received", (e) => window.__frames.push(e.data));`,
        ),
    );
    withListener.__frames = frames;
    const without = makeMessengerWith(bundleWithHooks(""));
    for (const w of [withListener, without]) {
        w.WebSocket.prototype.addEventListener = function (type, fn) {
            (this.handlers = this.handlers || {})[type] = fn;
        };
    }
    const a = new withListener.WebSocket("wss://edge-chat.messenger.com/x");
    a.send("hello");
    assert.strictEqual(typeof a.handlers.message, "function");
    a.handlers.message({ data: "incoming" });
    assert.strictEqual(frames.join(), "incoming");
    const b = new without.WebSocket("wss://edge-chat.messenger.com/x");
    b.send("hello");
    assert.strictEqual(b.handlers, undefined, "no listener, no socket hook");
}

(async () => {
    testTaps();
    testPolicy();
    await testIntegration();
    await testHeldTapAndNoGlobals();
    await testFrameTap();
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
