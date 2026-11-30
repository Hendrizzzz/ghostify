// Toolbar right-click menu and the keyboard command. Both are optional APIs:
// Firefox for Android has neither, and a missing API is a silent no-op.
import { PAUSE_STORAGE_KEY, normalizePause } from "../core/pause.js";
import {
    GHOSTIFY_PREFS_STORAGE_KEY,
    normalizePrefs,
} from "../settings/prefs.js";
import { storageGet, storageSet } from "./api.js";

export const COMMAND_TOGGLE_PAUSE = "toggle-pause";

export const MENU_IDS = Object.freeze({
    pause15m: "ghostify-pause-15m",
    pause1h: "ghostify-pause-1h",
    pause24h: "ghostify-pause-24h",
    resume: "ghostify-resume",
    separator: "ghostify-separator",
    letSeen: "ghostify-letseen",
    warn: "ghostify-warn",
    blur: "ghostify-blur",
});

// One place for every menu title. These are the English fallbacks; the shown
// title is the translation of the matching message in _locales (see below).
export const MENU_TITLES = Object.freeze({
    [MENU_IDS.pause15m]: "Pause for 15 minutes",
    [MENU_IDS.pause1h]: "Pause for 1 hour",
    [MENU_IDS.pause24h]: "Pause for 24 hours",
    [MENU_IDS.resume]: "Resume Ghostify",
    [MENU_IDS.letSeen]: "Let Seen through for this chat",
    [MENU_IDS.warn]: "Warn before replying",
    [MENU_IDS.blur]: "Blur chats until hover",
});

// The _locales message behind each title. The same messages name the popup
// buttons and switches, so one translation serves both.
export const MENU_MESSAGE_KEYS = Object.freeze({
    [MENU_IDS.pause15m]: "pauseFor15m",
    [MENU_IDS.pause1h]: "pauseFor1h",
    [MENU_IDS.pause24h]: "pauseFor24h",
    [MENU_IDS.resume]: "resumeGhostify",
    [MENU_IDS.letSeen]: "letSeenThrough",
    [MENU_IDS.warn]: "prefWarn",
    [MENU_IDS.blur]: "prefBlur",
});

// The translated title, or the English one when chrome.i18n is missing or
// returns nothing, so a menu item can never lose its text.
function menuTitle(id) {
    try {
        const text = chrome.i18n.getMessage(MENU_MESSAGE_KEYS[id]);
        if (text) return text;
    } catch (e) {}
    return MENU_TITLES[id];
}

const PAUSE_MENU_DURATIONS = Object.freeze({
    [MENU_IDS.pause15m]: "15m",
    [MENU_IDS.pause1h]: "1h",
    [MENU_IDS.pause24h]: "24h",
});

export function buildMenuItems({ paused, prefs }) {
    const item = (id, extra = {}) => ({
        id,
        title: menuTitle(id),
        contexts: ["action"],
        ...extra,
    });
    const items = [
        item(MENU_IDS.pause15m),
        item(MENU_IDS.pause1h),
        item(MENU_IDS.pause24h),
    ];
    if (paused) items.push(item(MENU_IDS.resume));
    items.push(
        { id: MENU_IDS.separator, type: "separator", contexts: ["action"] },
        item(MENU_IDS.letSeen),
        item(MENU_IDS.warn, {
            type: "checkbox",
            checked: prefs.warnBeforeReply,
        }),
        item(MENU_IDS.blur, {
            type: "checkbox",
            checked: prefs.blurUntilHover,
        }),
    );
    return items;
}

function callWithCallback(fn) {
    return new Promise((resolve) => {
        try {
            fn(() => {
                void chrome.runtime.lastError;
                resolve();
            });
        } catch (e) {
            resolve();
        }
    });
}

export function createMenus({ controller, letThrough }) {
    let chain = Promise.resolve();

    async function run() {
        if (!chrome.contextMenus || !chrome.contextMenus.create) return;
        try {
            const result = await storageGet([
                PAUSE_STORAGE_KEY,
                GHOSTIFY_PREFS_STORAGE_KEY,
            ]);
            const items = buildMenuItems({
                paused:
                    normalizePause(result[PAUSE_STORAGE_KEY], Date.now()) !==
                    null,
                prefs: normalizePrefs(result[GHOSTIFY_PREFS_STORAGE_KEY]),
            });
            await callWithCallback((done) =>
                chrome.contextMenus.removeAll(done),
            );
            for (const properties of items) {
                await callWithCallback((done) =>
                    chrome.contextMenus.create(properties, done),
                );
            }
        } catch (e) {}
    }

    // Rebuilds from storage. Calls are queued so they never interleave.
    function rebuild() {
        chain = chain.then(run, run);
        return chain;
    }

    async function setPref(name, value) {
        const result = await storageGet([GHOSTIFY_PREFS_STORAGE_KEY]);
        const prefs = normalizePrefs(result[GHOSTIFY_PREFS_STORAGE_KEY]);
        await storageSet({
            [GHOSTIFY_PREFS_STORAGE_KEY]: { ...prefs, [name]: value },
        });
    }

    async function togglePref(name, info) {
        if (info && typeof info.checked === "boolean") {
            return setPref(name, info.checked);
        }
        const result = await storageGet([GHOSTIFY_PREFS_STORAGE_KEY]);
        const prefs = normalizePrefs(result[GHOSTIFY_PREFS_STORAGE_KEY]);
        return setPref(name, !prefs[name]);
    }

    async function handleClick(info, tab) {
        try {
            const id = info && info.menuItemId;
            if (
                Object.prototype.hasOwnProperty.call(PAUSE_MENU_DURATIONS, id)
            ) {
                await controller.start(PAUSE_MENU_DURATIONS[id], "menu");
            } else if (id === MENU_IDS.resume) {
                await controller.resume();
            } else if (id === MENU_IDS.letSeen) {
                if (tab && Number.isInteger(tab.id)) {
                    await letThrough.toggle(tab.id, tab.url);
                }
            } else if (id === MENU_IDS.warn) {
                await togglePref("warnBeforeReply", info);
            } else if (id === MENU_IDS.blur) {
                await togglePref("blurUntilHover", info);
            }
        } catch (e) {}
    }

    async function handleCommand(command) {
        try {
            if (command === COMMAND_TOGGLE_PAUSE) {
                await controller.toggle("command");
            }
        } catch (e) {}
    }

    return { rebuild, handleClick, handleCommand };
}
