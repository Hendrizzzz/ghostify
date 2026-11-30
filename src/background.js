import { GHOSTIFY_SETTINGS_STORAGE_KEY } from "./settings/storage.js";
import { GHOSTIFY_PREFS_STORAGE_KEY } from "./settings/prefs.js";
import { PAUSE_STORAGE_KEY } from "./core/pause.js";
import { createPauseController } from "./background/pause.js";
import { createLetThrough } from "./background/letthrough.js";
import { createMenus } from "./background/menus.js";
import { safe } from "./background/api.js";

const LEGACY_RUNTIME_CONFIG_STORAGE_KEY = "ghostifyConfig";

// `hooks` is reserved for Ghostify Pro; the free build ignores it.
// eslint-disable-next-line no-unused-vars
export function startCoreBackground({ hooks } = {}) {
    const pause = createPauseController();
    const letThrough = createLetThrough();
    const menus = createMenus({ controller: pause, letThrough });

    // Every worker start re-reads the stored pause: it restores the rules if
    // the pause ended or the key is missing or invalid, and re-arms the alarm
    // and badge if the pause is still running.
    pause.reconcile();

    chrome.runtime.onInstalled.addListener(() => {
        chrome.storage.local.remove(LEGACY_RUNTIME_CONFIG_STORAGE_KEY);
        pause.reconcile();
        menus.rebuild();
    });
    chrome.runtime.onStartup.addListener(() => {
        pause.reconcile();
        menus.rebuild();
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== "local") return;
        if (
            changes[GHOSTIFY_SETTINGS_STORAGE_KEY] ||
            changes[PAUSE_STORAGE_KEY]
        ) {
            pause.reconcile();
        }
        if (changes[PAUSE_STORAGE_KEY] || changes[GHOSTIFY_PREFS_STORAGE_KEY]) {
            menus.rebuild();
        }
    });

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message && message.type === "GHOSTIFY_PING") {
            sendResponse({ status: "alive" });
            return true;
        }
        const pending = letThrough.handleMessage(message, sender);
        if (pending) {
            pending.then(sendResponse, () => sendResponse({}));
        }
        return true;
    });

    // The remaining listeners are for optional APIs. They are registered at
    // the top level of the worker (synchronously) so a sleeping worker wakes
    // for them; a missing API is skipped.
    if (chrome.alarms && chrome.alarms.onAlarm) {
        chrome.alarms.onAlarm.addListener((alarm) => pause.handleAlarm(alarm));
    }
    if (chrome.contextMenus && chrome.contextMenus.onClicked) {
        chrome.contextMenus.onClicked.addListener((info, tab) => {
            menus.handleClick(info, tab);
        });
    }
    if (chrome.commands && chrome.commands.onCommand) {
        chrome.commands.onCommand.addListener((command) => {
            menus.handleCommand(command);
        });
    }
    if (chrome.tabs && chrome.tabs.onRemoved) {
        chrome.tabs.onRemoved.addListener((tabId) => {
            safe(() => letThrough.clear(tabId, false));
        });
    }
}
