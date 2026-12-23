// Loads dist/js/popup.js into a VM with a fake DOM (built from the real
// dist/popup.html), a fake chrome.* surface, a controllable clock, and fake
// timers. Used by the popup-* tests.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const { FakeEvent, createDocument } = require("./fake-dom");

const repoRoot = path.resolve(__dirname, "..", "..", "..");
const pkg = require("../../../package.json");

const DEFAULT_NOW = Date.UTC(2027, 5, 15, 12, 0, 0);
const CHROME_REVIEW_URL =
    "https://chromewebstore.google.com/detail/ghostify-hide-seen-typing/flpnibonbhdmnpgflnbemgghghhblmpm/reviews";
const EDGE_URL =
    "https://microsoftedge.microsoft.com/addons/detail/mgbppdkolkeelimnemlbpmfdddhoeeal";
const AMO_REVIEW_URL =
    "https://addons.mozilla.org/en-US/firefox/addon/ghostify-privacy-controls/reviews/";

function readLocale(name) {
    return JSON.parse(
        fs.readFileSync(
            path.join(repoRoot, "dist", "_locales", name, "messages.json"),
            "utf8",
        ),
    );
}

// Chrome's getMessage rules for named placeholders and $1-style content.
function formatChromeMessage(entry, subs) {
    if (!entry) return "";
    const list = [].concat(subs === undefined ? [] : subs).map(String);
    let text = entry.message.replace(/\$([A-Za-z0-9_@]+)\$/g, (m, name) => {
        const key = Object.keys(entry.placeholders || {}).find(
            (k) => k.toLowerCase() === name.toLowerCase(),
        );
        return key ? entry.placeholders[key].content : "";
    });
    text = text.replace(/\$(\d)/g, (m, n) => list[Number(n) - 1] ?? "");
    return text;
}

function createFakeI18n(localeName) {
    const messages = readLocale(localeName);
    return {
        calls: [],
        getMessage(key, subs) {
            this.calls.push(key);
            return formatChromeMessage(messages[key], subs);
        },
        getUILanguage: () => localeName.replace("_", "-"),
    };
}

function createPopup(options = {}) {
    const html = fs.readFileSync(
        path.join(repoRoot, "dist", "popup.html"),
        "utf8",
    );
    const popupSource = fs.readFileSync(
        path.join(repoRoot, "dist", "js", "popup.js"),
        "utf8",
    );
    const document = createDocument(html);
    const clock = { now: options.now ?? DEFAULT_NOW };

    // ── timers ────────────────────────────────────────────────────────
    const timers = [];
    let nextTimerId = 1;
    const addTimer = (fn, ms, every) => {
        const id = nextTimerId++;
        timers.push({
            id,
            fn,
            at: clock.now + (ms || 0),
            every: every ? ms : 0,
        });
        return id;
    };
    const removeTimer = (id) => {
        const index = timers.findIndex((t) => t.id === id);
        if (index >= 0) timers.splice(index, 1);
    };

    class FakeDate extends Date {
        constructor(...args) {
            if (args.length === 0) super(clock.now);
            else super(...args);
        }
        static now() {
            return clock.now;
        }
    }

    // ── chrome.* ──────────────────────────────────────────────────────
    const storageData = { ...(options.storage || {}) };
    const log = {
        sets: [],
        removes: [],
        gets: [],
        messages: [],
        tabsCreated: [],
        opened: [],
    };
    const onChangedListeners = [];
    const chrome = {
        runtime: {
            lastError: null,
            getManifest: () =>
                options.firefox
                    ? {
                          version: pkg.version,
                          browser_specific_settings: {
                              gecko: { id: "ghostify@example.test" },
                          },
                      }
                    : { version: pkg.version },
            getURL: (path) => "chrome-extension://test-id/" + path,
            sendMessage(message, callback) {
                log.messages.push(JSON.parse(JSON.stringify(message)));
                const respond = options.onMessage
                    ? options.onMessage(message)
                    : undefined;
                Promise.resolve(respond).then(
                    (response) => {
                        if (!callback) return;
                        if (response === undefined) {
                            chrome.runtime.lastError = {
                                message: "Could not establish connection.",
                            };
                        }
                        callback(response);
                        chrome.runtime.lastError = null;
                    },
                    () => {
                        if (!callback) return;
                        chrome.runtime.lastError = { message: "failed" };
                        callback(undefined);
                        chrome.runtime.lastError = null;
                    },
                );
            },
        },
        storage: {
            local: {
                data: storageData,
                get(keys, callback) {
                    log.gets.push(keys);
                    const list = Array.isArray(keys)
                        ? keys
                        : typeof keys === "string"
                          ? [keys]
                          : Object.keys(keys || storageData);
                    const result = {};
                    for (const key of list) {
                        if (
                            Object.prototype.hasOwnProperty.call(
                                storageData,
                                key,
                            )
                        ) {
                            result[key] = JSON.parse(
                                JSON.stringify(storageData[key]),
                            );
                        }
                    }
                    Promise.resolve().then(() => {
                        if (
                            options.failGet ||
                            (options.failPauseGet &&
                                [].concat(keys).includes("ghostifyPause"))
                        ) {
                            chrome.runtime.lastError = {
                                message: "read failed",
                            };
                            callback({});
                        } else callback(result);
                        chrome.runtime.lastError = null;
                    });
                },
                set(values, callback) {
                    log.sets.push(JSON.parse(JSON.stringify(values)));
                    if (options.hangSet) return;
                    const changes = {};
                    Promise.resolve().then(() => {
                        if (options.failSet) {
                            chrome.runtime.lastError = {
                                message: "write failed",
                            };
                            if (callback) callback();
                            chrome.runtime.lastError = null;
                            return;
                        }
                        for (const [key, value] of Object.entries(values)) {
                            changes[key] = {
                                oldValue: storageData[key],
                                newValue: JSON.parse(JSON.stringify(value)),
                            };
                            storageData[key] = JSON.parse(
                                JSON.stringify(value),
                            );
                        }
                        if (callback) callback();
                        for (const fn of onChangedListeners)
                            fn(changes, "local");
                    });
                },
                remove(keys, callback) {
                    const list = [].concat(keys);
                    log.removes.push(list);
                    Promise.resolve().then(() => {
                        if (options.failSet) {
                            chrome.runtime.lastError = {
                                message: "write failed",
                            };
                            if (callback) callback();
                            chrome.runtime.lastError = null;
                            return;
                        }
                        const changes = {};
                        for (const key of list) {
                            if (
                                Object.prototype.hasOwnProperty.call(
                                    storageData,
                                    key,
                                )
                            ) {
                                changes[key] = { oldValue: storageData[key] };
                                delete storageData[key];
                            }
                        }
                        if (callback) callback();
                        if (Object.keys(changes).length) {
                            for (const fn of onChangedListeners)
                                fn(changes, "local");
                        }
                    });
                },
            },
            onChanged: {
                addListener: (fn) => onChangedListeners.push(fn),
            },
        },
        tabs: {
            query(_info, callback) {
                const tabs =
                    options.tabs === undefined ? [{ id: 7 }] : options.tabs;
                Promise.resolve().then(() => callback(tabs));
            },
            create(info, callback) {
                log.tabsCreated.push(JSON.parse(JSON.stringify(info)));
                if (callback) Promise.resolve().then(() => callback({}));
            },
        },
    };
    if (options.noOnChanged) delete chrome.storage.onChanged;
    if (options.noTabs) delete chrome.tabs;
    if (options.i18n) chrome.i18n = options.i18n;

    // ── status feed ───────────────────────────────────────────────────
    const statusRequests = [];
    const statusData = options.statusData || {
        schemaVersion: 1,
        release: { matchesVerificationBuild: true },
        entries: [],
        history: [
            {
                date: "2026-07-18",
                eventType: "verification",
                publicStatus: "maintainer_verified",
                title: "Supported controls passed review",
            },
        ],
    };
    class FakeXhr {
        constructor() {
            this.response = statusData;
            this.status = 200;
            statusRequests.push(this);
        }
        open(method, url) {
            this.method = method;
            this.url = url;
        }
        send() {
            if (options.deferStatus) return;
            this.onload();
        }
    }

    // ── window ────────────────────────────────────────────────────────
    const windowListeners = {};
    const context = {
        console,
        Date: FakeDate,
        Intl,
        Promise,
        URLSearchParams,
        document,
        chrome,
        navigator: {
            userAgent:
                options.userAgent ||
                "Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36",
            clipboard: { writeText: () => Promise.resolve() },
        },
        XMLHttpRequest: FakeXhr,
        setTimeout: (fn, ms) => addTimer(fn, ms, false),
        clearTimeout: removeTimer,
        setInterval: (fn, ms) => addTimer(fn, ms, true),
        clearInterval: removeTimer,
        fetch: options.fetch,
        window: null,
        location: { search: options.search || "" },
        open: (...args) => {
            log.opened.push(args);
            return null;
        },
        addEventListener(type, fn) {
            (windowListeners[type] = windowListeners[type] || []).push(fn);
        },
        removeEventListener(type, fn) {
            windowListeners[type] = (windowListeners[type] || []).filter(
                (f) => f !== fn,
            );
        },
    };
    context.window = context;
    if (options.noChrome) delete context.chrome;
    if (options.edition) context.GHOSTIFY_EDITION = options.edition;
    vm.runInNewContext(popupSource, context, { filename: "popup.js" });

    async function flush() {
        for (let i = 0; i < 6; i += 1) {
            await new Promise((resolve) => setImmediate(resolve));
        }
    }

    async function advance(ms) {
        const end = clock.now + ms;
        for (;;) {
            const due = timers
                .filter((t) => t.at <= end)
                .sort((a, b) => a.at - b.at || a.id - b.id)[0];
            if (!due) break;
            clock.now = Math.max(clock.now, due.at);
            if (due.every) due.at += due.every;
            else removeTimer(due.id);
            due.fn();
            await flush();
        }
        clock.now = end;
        await flush();
    }

    async function open() {
        for (const fn of document.listeners.DOMContentLoaded || []) fn();
        await flush();
    }

    function $(id) {
        return document.getElementById(id);
    }

    function fireWindow(type) {
        for (const fn of windowListeners[type] || []) fn(new FakeEvent(type));
    }

    return {
        context,
        document,
        chrome,
        storage: storageData,
        log,
        // Writes other than the review open count, which every open makes.
        writes: () =>
            log.sets.filter((values) => !("ghostifyReview" in values)),
        clock,
        timers,
        statusRequests,
        windowListeners,
        flush,
        advance,
        open,
        fireWindow,
        $,
        pressKey(key) {
            document.dispatchEvent(new FakeEvent("keydown", { key }));
        },
        clickOutside() {
            document.documentElement.dispatchEvent(new FakeEvent("click"));
        },
        // Reads a top-level const/let from popup.js.
        read: (name) => vm.runInContext(name, context),
    };
}

module.exports = {
    AMO_REVIEW_URL,
    CHROME_REVIEW_URL,
    DEFAULT_NOW,
    EDGE_URL,
    FakeEvent,
    createFakeI18n,
    createPopup,
    formatChromeMessage,
    readLocale,
};
