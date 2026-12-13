// Toolbar right-click menu and the keyboard command. Both are optional APIs:
// Firefox for Android has neither, and a missing API is a silent no-op.
import { PAUSE_STORAGE_KEY, normalizePause } from "../core/pause.js";
import { storageGet } from "./api.js";

export const COMMAND_TOGGLE_PAUSE = "toggle-pause";

export const MENU_IDS = Object.freeze({
    pause: "ghostify-pause",
    resume: "ghostify-resume",
});

// One place for every menu title. These are the English fallbacks; the shown
// title is the translation of the matching message in _locales (see below).
export const MENU_TITLES = Object.freeze({
    [MENU_IDS.pause]: "Pause Ghostify",
    [MENU_IDS.resume]: "Resume Ghostify",
});

// The _locales message behind each title. The same messages name the popup
// buttons, so one translation serves both.
export const MENU_MESSAGE_KEYS = Object.freeze({
    [MENU_IDS.pause]: "pauseGhostify",
    [MENU_IDS.resume]: "resumeGhostify",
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

// One item: "Pause Ghostify" while protection is on, "Resume Ghostify" while
// it is paused.
export function buildMenuItems({ paused }) {
    const id = paused ? MENU_IDS.resume : MENU_IDS.pause;
    return [{ id, title: menuTitle(id), contexts: ["action"] }];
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

export function createMenus({ controller }) {
    let chain = Promise.resolve();

    async function run() {
        if (!chrome.contextMenus || !chrome.contextMenus.create) return;
        try {
            const result = await storageGet([PAUSE_STORAGE_KEY]);
            const items = buildMenuItems({
                paused: normalizePause(result[PAUSE_STORAGE_KEY]) !== null,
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

    async function handleClick(info) {
        try {
            const id = info && info.menuItemId;
            if (id === MENU_IDS.pause) {
                await controller.start("menu");
            } else if (id === MENU_IDS.resume) {
                await controller.resume();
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
