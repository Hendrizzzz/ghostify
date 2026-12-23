// The isolated script skips opaque frames and sends the saved pause again when
// a page returns from the back/forward cache.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const source = fs.readFileSync(
    path.join(process.env.GHOSTIFY_DIST_DIR || "dist", "js/content.js"),
    "utf8",
);

function initialize(origin = "https://www.messenger.com", storage = {}) {
    const listeners = {};
    const states = [];
    const window = {
        location: { origin, href: `${origin}/t/111` },
        addEventListener(type, fn) {
            listeners[type] = fn;
        },
        postMessage(message) {
            if (message.type === "GHOSTIFY_RUNTIME_STATE")
                states.push(message.paused);
        },
    };
    const chrome = {
        runtime: { getURL: (file) => file },
        storage: {
            local: {
                get(keys, callback) {
                    callback(storage);
                },
            },
            onChanged: { addListener() {} },
        },
    };
    vm.runInNewContext(source, { window, chrome, setTimeout() {} });
    return {
        states,
        pageshow: (persisted) => listeners.pageshow?.({ persisted }),
    };
}

const paused = {
    ghostifyPause: { v: 2, paused: true, startedAt: 1, source: "popup" },
};

assert.strictEqual(initialize("null").states.length, 0, "opaque frames skip");

const page = initialize("https://www.messenger.com", paused);
assert.deepStrictEqual(page.states, [true]);
page.pageshow(false);
assert.strictEqual(page.states.length, 1, "a normal load sends once");
page.pageshow(true);
assert.deepStrictEqual(page.states, [true, true], "a cache restore resends");

const active = initialize();
active.pageshow(true);
assert.deepStrictEqual(active.states, [false, false]);
