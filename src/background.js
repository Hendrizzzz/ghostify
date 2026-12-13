import { GHOSTIFY_SETTINGS_STORAGE_KEY } from "./settings/storage.js";
import { PAUSE_STORAGE_KEY } from "./core/pause.js";
import { createPauseController } from "./background/pause.js";
import { createMenus } from "./background/menus.js";

const LEGACY_RUNTIME_CONFIG_STORAGE_KEY = "ghostifyConfig";
// Earlier builds stored "Warn before replying" and "Blur chats until hover"
// here. Both options were removed; the key is cleared on install or update.
const LEGACY_PREFS_STORAGE_KEY = "ghostifyPrefs";

// `hooks` is reserved for Ghostify Pro; the free build ignores it.
// eslint-disable-next-line no-unused-vars
export function startCoreBackground({ hooks } = {}) {
    const pause = createPauseController();
    const menus = createMenus({ controller: pause });

    // Every worker start re-reads the stored pause: it restores the rules if
    // the key is missing or invalid, and re-applies the badge if Ghostify is
    // still paused.
    pause.reconcile();

    chrome.runtime.onInstalled.addListener(() => {
        chrome.storage.local.remove([
            LEGACY_RUNTIME_CONFIG_STORAGE_KEY,
            LEGACY_PREFS_STORAGE_KEY,
        ]);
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
        if (changes[PAUSE_STORAGE_KEY]) {
            menus.rebuild();
        }
    });

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message && message.type === "GHOSTIFY_PING") {
            sendResponse({ status: "alive" });
            return true;
        }
        return false;
    });

    // The remaining listeners are for optional APIs. They are registered at
    // the top level of the worker (synchronously) so a sleeping worker wakes
    // for them; a missing API is skipped.
    if (chrome.contextMenus && chrome.contextMenus.onClicked) {
        chrome.contextMenus.onClicked.addListener((info) => {
            menus.handleClick(info);
        });
    }
    if (chrome.commands && chrome.commands.onCommand) {
        chrome.commands.onCommand.addListener((command) => {
            menus.handleCommand(command);
        });
    }
}
