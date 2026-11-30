const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");

const { createReplyWarning, DEFAULT_REPLY_WARNING_TEXT, REPLY_WARNING_MS } =
    loadSrcModule("src/features/reply-warning.js");
const { buildBlurCss, createBlur, getBlurSelectors } = loadSrcModule(
    "src/features/blur.js",
);

// ---- tiny fake DOM ----

class FakeElement {
    constructor(tag) {
        this.tag = tag;
        this.attributes = {};
        this.children = [];
        this.listeners = {};
        this.style = { cssText: "" };
        this.textContent = "";
        this.removed = false;
        this.parent = null;
    }
    setAttribute(name, value) {
        this.attributes[name] = String(value);
    }
    appendChild(child) {
        child.parent = this;
        this.children.push(child);
        return child;
    }
    remove() {
        this.removed = true;
        if (this.parent) {
            this.parent.children = this.parent.children.filter(
                (c) => c !== this,
            );
        }
    }
    attachShadow(init) {
        assert.strictEqual(init.mode, "closed", "shadow root must be closed");
        this.shadow = new FakeElement("#shadow");
        return this.shadow;
    }
    addEventListener(type, fn) {
        (this.listeners[type] = this.listeners[type] || []).push(fn);
    }
    removeEventListener(type, fn) {
        this.listeners[type] = (this.listeners[type] || []).filter(
            (f) => f !== fn,
        );
    }
    fire(type, event = {}) {
        for (const fn of (this.listeners[type] || []).slice()) fn(event);
    }
    getBoundingClientRect() {
        return this.rect || { left: 100, top: 500, width: 300, height: 40 };
    }
    closest(selector) {
        return this.matchesComposer && selector.includes("textbox")
            ? this
            : null;
    }
}

function makeDom() {
    const documentElement = new FakeElement("html");
    const document = new FakeElement("#document");
    document.documentElement = documentElement;
    document.createElement = (tag) => new FakeElement(tag);
    return { document, documentElement };
}

function makeComposer() {
    const composer = new FakeElement("div");
    composer.matchesComposer = true;
    return composer;
}

function makeHarness(overrides = {}) {
    const { document, documentElement } = makeDom();
    const timers = [];
    const intervals = [];
    const state = {
        prefs: { warnBeforeReply: true, blurUntilHover: false },
        paused: false,
        letThroughKey: null,
        settings: { igSeen: true, msgSeen: true },
    };
    const env = {
        document,
        href: "https://www.messenger.com/t/111",
        getHref: () => env.href,
        getState: () => state,
        getText: () => env.text || "",
        prefersDark: () => !!env.dark,
        setTimeout: (fn, ms) => {
            timers.push({ fn, ms, cleared: false });
            return timers.length - 1;
        },
        clearTimeout: (id) => {
            if (timers[id]) timers[id].cleared = true;
        },
        setInterval: (fn, ms) => {
            intervals.push({ fn, ms, cleared: false });
            return intervals.length - 1;
        },
        clearInterval: (id) => {
            if (intervals[id]) intervals[id].cleared = true;
        },
        ...overrides,
    };
    const warning = createReplyWarning(env);
    warning.start();
    return {
        env,
        state,
        warning,
        document,
        documentElement,
        timers,
        intervals,
    };
}

function typeInto(h, composer, event = { type: "input" }) {
    h.document.fire(event.type, { target: composer, ...event });
}

function notes(h) {
    return h.documentElement.children.filter((c) => !c.removed);
}

function testWarningShowsOncePerChat() {
    const h = makeHarness();
    const composer = makeComposer();
    typeInto(h, composer);
    assert.strictEqual(notes(h).length, 1, "shown on the first input");
    const host = notes(h)[0];
    const bubble = host.shadow.children[0];
    assert.strictEqual(bubble.attributes.role, "status");
    assert.strictEqual(bubble.textContent, DEFAULT_REPLY_WARNING_TEXT);
    assert.strictEqual(
        DEFAULT_REPLY_WARNING_TEXT,
        "Replying may show Seen in this chat.",
    );
    assert.ok(host.style.cssText.includes("pointer-events:none"));
    assert.ok(host.style.cssText.includes("position:fixed"));
    assert.ok(
        !/red|#f00|#ff0000|#dc2626|#ef4444/i.test(
            host.style.cssText + bubble.style.cssText,
        ),
    );
    assert.ok(h.warning.isVisible());

    // Typing more or leaving and returning does not repeat it.
    typeInto(h, composer);
    typeInto(h, composer, { type: "keydown", key: "a" });
    assert.strictEqual(notes(h).length, 1);
    h.warning.hide();
    assert.strictEqual(notes(h).length, 0);
    typeInto(h, composer);
    typeInto(h, composer, { type: "keydown", key: "b" });
    assert.strictEqual(notes(h).length, 0, "once per chat per page load");

    // A different chat warns again, once.
    h.env.href = "https://www.messenger.com/t/222";
    typeInto(h, composer, { type: "keydown", key: "c" });
    assert.strictEqual(notes(h).length, 1);
    h.warning.hide();
    typeInto(h, composer);
    assert.strictEqual(notes(h).length, 0);
}

function testWarningNeedsEveryCondition() {
    const cases = [
        ["pref off", (h) => (h.state.prefs.warnBeforeReply = false)],
        ["paused", (h) => (h.state.paused = true)],
        [
            "let through for this chat",
            (h) => (h.state.letThroughKey = "messenger:111"),
        ],
        [
            "Seen protection off (messenger)",
            (h) => (h.state.settings.msgSeen = false),
        ],
        [
            "no thread (inbox)",
            (h) => (h.env.href = "https://www.messenger.com/"),
        ],
        [
            "no thread (feed mini chat)",
            (h) => (h.env.href = "https://www.facebook.com/"),
        ],
        [
            "not a recognised host",
            (h) => (h.env.href = "https://example.com/t/1"),
        ],
    ];
    for (const [label, arrange] of cases) {
        const h = makeHarness();
        arrange(h);
        typeInto(h, makeComposer());
        typeInto(h, makeComposer(), { type: "keydown", key: "a" });
        assert.strictEqual(notes(h).length, 0, label);
    }

    // Instagram follows igSeen, not msgSeen.
    const ig = makeHarness({ href: "https://www.instagram.com/direct/t/9/" });
    ig.state.settings.igSeen = false;
    typeInto(ig, makeComposer());
    assert.strictEqual(notes(ig).length, 0, "igSeen off");
    ig.state.settings.igSeen = true;
    ig.state.settings.msgSeen = false;
    typeInto(ig, makeComposer());
    assert.strictEqual(notes(ig).length, 1, "Instagram ignores msgSeen");

    // A let-through for a different chat does not silence this one.
    const other = makeHarness();
    other.state.letThroughKey = "messenger:999";
    typeInto(other, makeComposer());
    assert.strictEqual(notes(other).length, 1);
}

function testWarningOnlyForTheComposer() {
    const h = makeHarness();
    // Not inside a contenteditable textbox.
    typeInto(h, new FakeElement("input"));
    typeInto(h, null);
    typeInto(h, undefined);
    typeInto(h, { closest: null });
    // Non-printable and modified keys do not count.
    const composer = makeComposer();
    for (const key of [
        "Shift",
        "ArrowLeft",
        "Tab",
        "Escape",
        "Backspace",
        "Enter",
    ]) {
        typeInto(h, composer, { type: "keydown", key });
    }
    typeInto(h, composer, { type: "keydown", key: "a", ctrlKey: true });
    typeInto(h, composer, { type: "keydown", key: "a", metaKey: true });
    assert.strictEqual(notes(h).length, 0);
    typeInto(h, composer, { type: "keydown", key: "a" });
    assert.strictEqual(notes(h).length, 1);
}

function testWarningHidesOnTimerBlurSendAndRoute() {
    // Timer.
    let h = makeHarness();
    let composer = makeComposer();
    typeInto(h, composer);
    assert.strictEqual(h.timers[0].ms, REPLY_WARNING_MS);
    assert.strictEqual(REPLY_WARNING_MS, 7000);
    h.timers[0].fn();
    assert.strictEqual(notes(h).length, 0, "hides after 7 seconds");
    assert.ok(h.intervals[0].cleared, "route watch stops");

    // Blur.
    h = makeHarness();
    composer = makeComposer();
    typeInto(h, composer);
    composer.fire("focusout");
    assert.strictEqual(notes(h).length, 0, "hides on blur");
    assert.ok(h.timers[0].cleared);

    // Send (Enter), but Shift+Enter is only a new line.
    h = makeHarness();
    composer = makeComposer();
    typeInto(h, composer, { type: "keydown", key: "h" });
    typeInto(h, composer, { type: "keydown", key: "Enter", shiftKey: true });
    assert.strictEqual(notes(h).length, 1);
    typeInto(h, composer, { type: "keydown", key: "Enter" });
    assert.strictEqual(notes(h).length, 0, "hides on send");

    // Route change.
    h = makeHarness();
    composer = makeComposer();
    typeInto(h, composer);
    h.intervals[0].fn();
    assert.strictEqual(notes(h).length, 1, "same chat: stays");
    h.env.href = "https://www.messenger.com/t/222";
    h.intervals[0].fn();
    assert.strictEqual(notes(h).length, 0, "hides on route change");
}

function testWarningUsesLocalizedTextAndDarkColors() {
    const h = makeHarness({ text: "Localized note" });
    h.env.dark = true;
    typeInto(h, makeComposer());
    const bubble = notes(h)[0].shadow.children[0];
    assert.strictEqual(bubble.textContent, "Localized note");
    assert.ok(bubble.style.cssText.includes("#1f2937"), "dark palette");

    const light = makeHarness();
    typeInto(light, makeComposer());
    assert.ok(
        notes(light)[0].shadow.children[0].style.cssText.includes("#f3f4f6"),
    );
}

function testWarningFailsOpen() {
    // Composer has no size: nothing is shown.
    let h = makeHarness();
    const hidden = makeComposer();
    hidden.rect = { left: 0, top: 0, width: 0, height: 0 };
    typeInto(h, hidden);
    assert.strictEqual(notes(h).length, 0);

    // A broken DOM never throws out of the handler.
    h = makeHarness();
    const broken = makeComposer();
    broken.getBoundingClientRect = () => {
        throw new Error("layout exploded");
    };
    assert.doesNotThrow(() => typeInto(h, broken));
    assert.doesNotThrow(() =>
        h.warning.onEdit({
            type: "input",
            get target() {
                throw new Error("hostile event");
            },
        }),
    );
    h.env.getState = () => {
        throw new Error("state exploded");
    };
    assert.doesNotThrow(() => typeInto(h, makeComposer()));

    // A failing attach never reaches the page.
    const { document } = makeDom();
    document.addEventListener = () => {
        throw new Error("no listeners");
    };
    const warning = createReplyWarning({ document });
    assert.doesNotThrow(() => warning.start());
    assert.doesNotThrow(() => warning.stop());
}

function testStopRemovesListenersAndNote() {
    const h = makeHarness();
    typeInto(h, makeComposer());
    h.warning.stop();
    assert.strictEqual(notes(h).length, 0);
    assert.strictEqual((h.document.listeners.input || []).length, 0);
    assert.strictEqual((h.document.listeners.keydown || []).length, 0);
}

// ---- blur ----

function testBlurCssPerHost() {
    assert.deepStrictEqual(getBlurSelectors("www.instagram.com"), [
        'a[href*="/direct/t/"]',
    ]);
    assert.deepStrictEqual(getBlurSelectors("www.facebook.com"), [
        'a[href*="/messages/t/"]',
        'a[href*="/messages/e2ee/t/"]',
    ]);
    assert.deepStrictEqual(getBlurSelectors("www.messenger.com"), [
        'a[href^="/t/"]',
        'a[href^="/e2ee/t/"]',
    ]);
    assert.deepStrictEqual(getBlurSelectors("www.fbsbx.com"), []);
    assert.deepStrictEqual(getBlurSelectors("evilinstagram.com"), []);
    assert.deepStrictEqual(getBlurSelectors(undefined), []);
    assert.strictEqual(buildBlurCss("www.fbsbx.com"), "");
    assert.strictEqual(buildBlurCss("example.com"), "");

    const instagram = buildBlurCss("www.instagram.com");
    assert.ok(instagram.includes('a[href*="/direct/t/"] {'));
    assert.ok(instagram.includes("filter: blur(6px)"));
    for (const state of [":hover", ":focus-visible", ":focus-within"]) {
        assert.ok(instagram.includes(`a[href*="/direct/t/"]${state}`), state);
    }
    assert.ok(instagram.includes("filter: none"));
    // Selectors are href-based, never class names; other hosts' selectors
    // never leak in.
    for (const host of [
        "www.instagram.com",
        "www.facebook.com",
        "www.messenger.com",
    ]) {
        const css = buildBlurCss(host);
        assert.ok(
            !/\.[A-Za-z_][\w-]*\s*[{,:]/.test(css.replace(/\d+\.\d+/g, "")),
            host,
        );
        assert.ok(!css.includes("class"), host);
    }
    assert.ok(!buildBlurCss("www.messenger.com").includes("/direct/t/"));
    assert.ok(!buildBlurCss("www.instagram.com").includes('href^="/t/"'));
    assert.ok(
        buildBlurCss("www.messenger.com").includes('a[href^="/e2ee/t/"]'),
    );
    assert.ok(buildBlurCss("www.facebook.com").includes("/messages/e2ee/t/"));
}

function testBlurFollowsThePreference() {
    const { document, documentElement } = makeDom();
    document.addEventListener = () => {};
    const blur = createBlur({ document, hostname: "www.messenger.com" });
    const styles = () =>
        documentElement.children.filter((c) => c.tag === "style");
    assert.strictEqual(styles().length, 0, "off by default");

    blur.setEnabled(true);
    assert.strictEqual(styles().length, 1);
    assert.strictEqual(
        styles()[0].textContent,
        buildBlurCss("www.messenger.com"),
    );
    blur.setEnabled(true);
    assert.strictEqual(styles().length, 1, "never added twice");
    assert.ok(blur.isMounted());

    blur.setEnabled(false);
    assert.strictEqual(styles().length, 0, "removed when turned off");
    assert.ok(!blur.isMounted());
    blur.setEnabled(false);
    blur.setEnabled(true);
    assert.strictEqual(styles().length, 1);

    // Anything that is not exactly `true` means off.
    blur.setEnabled("yes");
    assert.strictEqual(styles().length, 0);

    // A host without a known chat list adds nothing.
    const other = createBlur({ document, hostname: "www.fbsbx.com" });
    other.setEnabled(true);
    assert.strictEqual(styles().length, 0);

    // Broken DOM never throws.
    const broken = createBlur({
        document: {
            documentElement: {
                appendChild() {
                    throw new Error("nope");
                },
            },
            createElement: () => new FakeElement("style"),
        },
        hostname: "www.instagram.com",
    });
    assert.doesNotThrow(() => broken.setEnabled(true));
}

function testBlurWaitsForTheDocumentRoot() {
    const document = new FakeElement("#document");
    document.createElement = (tag) => new FakeElement(tag);
    document.documentElement = null;
    document.head = null;
    const blur = createBlur({ document, hostname: "www.instagram.com" });
    blur.setEnabled(true);
    assert.strictEqual(blur.isMounted(), false);
    assert.strictEqual((document.listeners.DOMContentLoaded || []).length, 1);
    const root = new FakeElement("html");
    document.documentElement = root;
    document.fire("DOMContentLoaded");
    assert.strictEqual(root.children.length, 1);
    assert.strictEqual(blur.isMounted(), true);
}

testWarningShowsOncePerChat();
testWarningNeedsEveryCondition();
testWarningOnlyForTheComposer();
testWarningHidesOnTimerBlurSendAndRoute();
testWarningUsesLocalizedTextAndDarkColors();
testWarningFailsOpen();
testStopRemovesListenersAndNote();
testBlurCssPerHost();
testBlurFollowsThePreference();
testBlurWaitsForTheDocumentRoot();
console.log("reply warning and blur unit tests passed");
