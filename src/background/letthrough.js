// "Let Seen through for this chat": per-tab state kept in the background.
// It holds one thing per tab, the thread key of the chat that was named. It is
// mirrored to chrome.storage.session (memory only, cleared when the browser
// closes) so a sleeping worker does not lose it, and it falls back to plain
// memory when that API is missing. A top-frame page load, leaving the chat,
// and closing the tab all end it.
import { getThreadKey, isThreadKey } from "../core/thread-key.js";
import { safe } from "./api.js";

export const LETSEEN_SESSION_KEY = "ghostifyLetSeen";
export const LETSEEN_MESSAGES = Object.freeze([
    "GHOSTIFY_LETSEEN_GET",
    "GHOSTIFY_LETSEEN_TOGGLE",
    "GHOSTIFY_LETSEEN_END",
    "GHOSTIFY_FRAME_INIT",
]);

const NOT_SUPPORTED = Object.freeze({
    supported: false,
    active: false,
    threadKey: null,
});

export function createLetThrough() {
    const keys = new Map();
    let loaded = null;

    function sessionArea() {
        try {
            return chrome.storage && chrome.storage.session
                ? chrome.storage.session
                : null;
        } catch (e) {
            return null;
        }
    }

    function load() {
        if (loaded) return loaded;
        loaded = new Promise((resolve) => {
            const area = sessionArea();
            if (!area) return resolve();
            try {
                area.get([LETSEEN_SESSION_KEY], (result) => {
                    void chrome.runtime.lastError;
                    const stored = result && result[LETSEEN_SESSION_KEY];
                    if (stored && typeof stored === "object") {
                        for (const [tabId, key] of Object.entries(stored)) {
                            if (isThreadKey(key) && !keys.has(Number(tabId)))
                                keys.set(Number(tabId), key);
                        }
                    }
                    resolve();
                });
            } catch (e) {
                resolve();
            }
        });
        return loaded;
    }

    function persist() {
        const area = sessionArea();
        if (!area) return;
        const snapshot = {};
        for (const [tabId, key] of keys) snapshot[tabId] = key;
        safe(() => area.set({ [LETSEEN_SESSION_KEY]: snapshot }));
    }

    // Tells every frame of the tab. Errors (no receiver) are ignored.
    function push(tabId, threadKey) {
        if (!chrome.tabs || !chrome.tabs.sendMessage) return;
        safe(() =>
            chrome.tabs.sendMessage(
                tabId,
                { type: "GHOSTIFY_LETSEEN_STATE", threadKey },
                () => void chrome.runtime.lastError,
            ),
        );
    }

    function getTabUrl(tabId, hint) {
        if (typeof hint === "string") return Promise.resolve(hint);
        return new Promise((resolve) => {
            try {
                chrome.tabs.get(tabId, (tab) => {
                    void chrome.runtime.lastError;
                    resolve(tab && typeof tab.url === "string" ? tab.url : "");
                });
            } catch (e) {
                resolve("");
            }
        });
    }

    async function clear(tabId, notify = true) {
        await load();
        if (!keys.delete(tabId)) return false;
        persist();
        if (notify) push(tabId, null);
        return true;
    }

    // `urlHint` is the tab URL when the caller already has it (menu click).
    async function status(tabId, urlHint) {
        if (!Number.isInteger(tabId)) return { ...NOT_SUPPORTED };
        await load();
        const key = getThreadKey(await getTabUrl(tabId, urlHint));
        const stored = keys.get(tabId) || null;
        if (stored && stored !== key) {
            await clear(tabId);
        }
        return {
            supported: key !== null,
            active: key !== null && stored === key,
            threadKey: key,
        };
    }

    async function toggle(tabId, urlHint) {
        if (!Number.isInteger(tabId)) return { ...NOT_SUPPORTED };
        await load();
        const key = getThreadKey(await getTabUrl(tabId, urlHint));
        const stored = keys.get(tabId) || null;
        if (key === null) {
            if (stored) await clear(tabId);
            return { ...NOT_SUPPORTED };
        }
        if (stored === key) {
            await clear(tabId);
            return { supported: true, active: false, threadKey: key };
        }
        keys.set(tabId, key);
        persist();
        push(tabId, key);
        return { supported: true, active: true, threadKey: key };
    }

    // A content script announces itself. A top-frame load ends the tab's
    // let-through (a reload always starts protected); other frames learn the
    // tab's current state.
    async function frameInit(tabId, frameId) {
        if (!Number.isInteger(tabId)) return { letThrough: null };
        await load();
        if (frameId === 0) {
            await clear(tabId, false);
            return { letThrough: null };
        }
        return { letThrough: keys.get(tabId) || null };
    }

    async function end(tabId) {
        if (!Number.isInteger(tabId)) return;
        await clear(tabId);
    }

    // Returns a Promise of the response, or null when the message is not ours.
    function handleMessage(message, sender) {
        if (!message || typeof message.type !== "string") return null;
        const senderTab = sender && sender.tab ? sender.tab.id : undefined;
        switch (message.type) {
            // The popup (an extension page, so no sender.tab) asks about a tab.
            case "GHOSTIFY_LETSEEN_GET":
                if (senderTab !== undefined)
                    return Promise.resolve({ ...NOT_SUPPORTED });
                return status(message.tabId);
            case "GHOSTIFY_LETSEEN_TOGGLE":
                if (senderTab !== undefined)
                    return Promise.resolve({ ...NOT_SUPPORTED });
                return toggle(message.tabId);
            case "GHOSTIFY_FRAME_INIT":
                return frameInit(senderTab, sender && sender.frameId);
            case "GHOSTIFY_LETSEEN_END":
                // Only the top frame may end it.
                if (sender && sender.frameId === 0) {
                    return end(senderTab).then(() => ({}));
                }
                return Promise.resolve({});
            default:
                return null;
        }
    }

    return {
        status,
        toggle,
        frameInit,
        end,
        clear,
        handleMessage,
        _keys: keys,
    };
}
