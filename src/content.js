import {
    GHOSTIFY_SETTINGS_STORAGE_KEY,
    sanitizePrivacySettingsForPage,
} from "./settings/storage.js";
import {
    GHOSTIFY_PREFS_STORAGE_KEY,
    normalizePrefs,
} from "./settings/prefs.js";
import { normalizePackagedConfig } from "./runtime-config.js";
import { PAUSE_STORAGE_KEY, normalizePause } from "./core/pause.js";
import { getThreadKey, isThreadKey } from "./core/thread-key.js";
import { createBlur } from "./features/blur.js";
import { createReplyWarning } from "./features/reply-warning.js";

const FALLBACK_CONFIG = {
    version: "2.3.0",
    killSwitch: [],
    patterns: {
        igTyping: [
            "indicate_activity",
            "typing_indicator",
            "activity_indicator",
            "is_typing",
            "direct_v2/threads/broadcast/typing",
            "direct_v2/threads/typing",
            "sendtypingindicator",
            "send_typing_indicator",
            "typing_on",
            "is_composing",
        ],
        igSeen: [
            "mark_read",
            "mark_seen",
            "thread_seen",
            "DirectMarkAsSeen",
            "MarkAsSeen",
            "DirectThreadMarkItemsSeen",
            "PolarisDirectMarkAsSeenMutation",
            "DirectSeenMutation",
            "usePolarisMarkThreadSeenMutation",
            "useigdmarkthreadasreadmutation",
        ],
        igStory: [
            "StoriesUpdateSeenMutation",
            "PolarisStoriesSeenMutation",
            "usePolarisStoriesV3SeenMutation",
            "reelMediaSeen",
            "storiesUpdateSeen",
            "SeenStoriesUpdateMutation",
            "PolarisAPIReelSeenMutation",
            "xdt_mark_story_reel_seen",
            "26997980659837802",
            "PolarisAPIForceStorySeenMutation",
            "xdt_api__v1__stories__reel__seen",
            "9647304595318258",
            "api/v1/stories/reel/seen",
            "stories/reel/seen",
            "mark_story_seen",
            "update_seen_for_reel",
            "reel_seen",
            "stories_update_seen",
            "mark_story_read",
        ],
        msgTyping: [
            "indicate_activity",
            "typing_indicator",
            "activity_indicator",
            "is_typing",
            "istyping",
            "sendtypingindicator",
            "send_typing_indicator",
            "sendchatstate",
            "send_chat_state",
            "ajax/messaging/typ.php",
            "ajax/chat/typ.php",
            "ajax/mercury/typ.php",
            "thread_typing",
            "orca_typing_notifications",
            "is_composing",
            "iscomposing",
            "composing",
            "chat_state",
            "chatstate",
            "typing_status",
            "typingstate",
            "securetypingstate",
            "mawsecuretypingstate",
            "typingindicatorstoredprocedure",
            "send_type",
        ],
        msgSeen: [
            "mark_read",
            "mark_seen",
            "thread_seen",
            "DirectMarkAsSeen",
            "MarkAsSeen",
            "DirectThreadMarkItemsSeen",
            "PolarisDirectMarkAsSeenMutation",
            "DirectSeenMutation",
            "seenByViewer",
            "updateLastSeenAt",
            "updateLastReadWatermark",
            "sendReadReceipt",
            "LSSendReadReceipt",
            "readReceipt",
            "read_receipt",
            "readReceiptMutation",
            "LSUpdateThreadReadWatermark",
            "LSUpdateLastReadWatermark",
            "last_read_watermark",
            "lastReadWatermark",
            "read_watermark",
            "readWatermark",
            "shouldSendReadReceipt",
            "should_send_read_receipt",
            "LSMarkThreadRead",
            "MWMarkThreadRead",
            "markAsRead",
            "change_read_status",
        ],
        msgStory: [
            "StoriesUpdateSeenMutation",
            "PolarisStoriesSeenMutation",
            "usePolarisStoriesV3SeenMutation",
            "reelMediaSeen",
            "storiesUpdateSeen",
            "SeenStoriesUpdateMutation",
            "mark_story_seen",
            "update_seen_for_reel",
            "reel_seen",
            "viewer_seen",
            "stories_update_seen",
            "mark_story_read",
        ],
    },
};

// `hooks` is reserved for Ghostify Pro; the free build ignores it.
// eslint-disable-next-line no-unused-vars
export function startCoreContent({ hooks } = {}) {
    (async function init() {
        syncUserSettings();
        const config = (await fetchLocalConfig()) || FALLBACK_CONFIG;
        sendConfigToGhost(config);
    })();
}

async function fetchLocalConfig() {
    try {
        const response = await fetch(
            chrome.runtime.getURL("config/patterns.json"),
        );
        if (response.ok) {
            const localConfig = normalizePackagedConfig(
                await response.json(),
                FALLBACK_CONFIG,
            );
            if (!localConfig) return null;
            return localConfig;
        }
    } catch (e) {}
    return null;
}

function sendConfigToGhost(config) {
    const postConfig = () => {
        window.postMessage(
            {
                type: "GHOSTIFY_CONFIG_UPDATE",
                source: "GHOSTIFY_EXTENSION",
                config: config,
            },
            window.location.origin,
        );
    };

    postConfig();
    setTimeout(postConfig, 500);
    setTimeout(postConfig, 1500);
}

function sendToBackground(message, callback) {
    try {
        chrome.runtime.sendMessage(message, (response) => {
            void chrome.runtime.lastError;
            if (callback) callback(response);
        });
    } catch (e) {}
}

function isTopFrame() {
    try {
        return window.top === window;
    } catch (e) {
        return false;
    }
}

function syncUserSettings() {
    const topFrame = isTopFrame();
    const runtime = {
        settings: sanitizePrivacySettingsForPage(undefined),
        pause: null,
        prefs: normalizePrefs(undefined),
        letThroughKey: null,
    };

    function isPausedNow() {
        return normalizePause(runtime.pause, Date.now()) !== null;
    }

    function sendSettingsToPage(settings) {
        window.postMessage(
            {
                type: "GHOSTIFY_SETTINGS_UPDATE",
                source: "GHOSTIFY_EXTENSION",
                settings: settings,
            },
            window.location.origin,
        );
    }

    // Pause and let-through travel next to every settings message. Same trust
    // level as the settings message: the page can already forge that one, and
    // the engine re-checks the clock and the URL at decision time.
    function sendRuntimeStateToPage() {
        const pause = normalizePause(runtime.pause, Date.now());
        window.postMessage(
            {
                type: "GHOSTIFY_RUNTIME_STATE",
                source: "GHOSTIFY_EXTENSION",
                pauseUntil: pause ? pause.until : 0,
                letThrough: runtime.letThroughKey
                    ? { threadKey: runtime.letThroughKey }
                    : null,
            },
            window.location.origin,
        );
    }

    const blur = topFrame
        ? createBlur({
              document: window.document,
              hostname: window.location.hostname,
          })
        : null;
    const warning = topFrame
        ? createReplyWarning({
              document: window.document,
              getHref: () => window.location.href,
              getState: () => ({
                  prefs: runtime.prefs,
                  paused: isPausedNow(),
                  letThroughKey: runtime.letThroughKey,
                  settings: runtime.settings,
              }),
              getText: () => {
                  try {
                      return chrome.i18n.getMessage("replyWarningNote");
                  } catch (e) {
                      return "";
                  }
              },
              prefersDark: () => {
                  try {
                      return window.matchMedia("(prefers-color-scheme: dark)")
                          .matches;
                  } catch (e) {
                      return false;
                  }
              },
              setTimeout: (fn, ms) => setTimeout(fn, ms),
              clearTimeout: (id) => clearTimeout(id),
              setInterval: (fn, ms) => setInterval(fn, ms),
              clearInterval: (id) => clearInterval(id),
          })
        : null;
    let warningStarted = false;

    function applyPrefs() {
        if (blur) blur.setEnabled(runtime.prefs.blurUntilHover);
        if (warning) {
            if (runtime.prefs.warnBeforeReply && !warningStarted) {
                warningStarted = true;
                warning.start();
            } else if (!runtime.prefs.warnBeforeReply && warningStarted) {
                warningStarted = false;
                warning.stop();
            }
        }
    }

    // Let Seen through: the background owns the state. The top frame also
    // watches the address, so leaving the chat ends it right away.
    let routeWatch = null;
    function checkRoute() {
        if (!runtime.letThroughKey) return;
        if (getThreadKey(window.location.href) !== runtime.letThroughKey) {
            setLetThrough(null);
            sendToBackground({ type: "GHOSTIFY_LETSEEN_END" });
        }
    }

    function setLetThrough(threadKey) {
        const next = isThreadKey(threadKey) ? threadKey : null;
        if (next === runtime.letThroughKey) return;
        runtime.letThroughKey = next;
        sendRuntimeStateToPage();
        if (!topFrame) return;
        if (next && !routeWatch) {
            routeWatch = setInterval(checkRoute, 100);
            window.addEventListener("popstate", checkRoute);
        } else if (!next && routeWatch) {
            clearInterval(routeWatch);
            routeWatch = null;
            window.removeEventListener("popstate", checkRoute);
        }
    }

    function loadAndSend() {
        chrome.storage.local.get(
            [
                GHOSTIFY_SETTINGS_STORAGE_KEY,
                PAUSE_STORAGE_KEY,
                GHOSTIFY_PREFS_STORAGE_KEY,
            ],
            (result) => {
                result = result || {};
                runtime.settings = sanitizePrivacySettingsForPage(
                    result[GHOSTIFY_SETTINGS_STORAGE_KEY],
                );
                runtime.pause = result[PAUSE_STORAGE_KEY] || null;
                runtime.prefs = normalizePrefs(
                    result[GHOSTIFY_PREFS_STORAGE_KEY],
                );
                sendSettingsToPage(runtime.settings);
                sendRuntimeStateToPage();
                applyPrefs();
            },
        );
    }

    window.addEventListener("message", (event) => {
        if (event.source !== window) return;
        if (!event.data || event.data.source !== "GHOSTIFY_PAGE") return;
        if (event.data.type === "GHOSTIFY_SETTINGS_REQUEST") {
            loadAndSend();
        }
    });

    loadAndSend();

    setTimeout(loadAndSend, 500);
    setTimeout(loadAndSend, 1500);

    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== "local") return;
        if (changes[GHOSTIFY_SETTINGS_STORAGE_KEY]) {
            runtime.settings = sanitizePrivacySettingsForPage(
                changes[GHOSTIFY_SETTINGS_STORAGE_KEY].newValue,
            );
            sendSettingsToPage(runtime.settings);
        }
        if (changes[PAUSE_STORAGE_KEY]) {
            runtime.pause = changes[PAUSE_STORAGE_KEY].newValue || null;
            sendRuntimeStateToPage();
        }
        if (changes[GHOSTIFY_PREFS_STORAGE_KEY]) {
            runtime.prefs = normalizePrefs(
                changes[GHOSTIFY_PREFS_STORAGE_KEY].newValue,
            );
            applyPrefs();
        }
    });

    try {
        chrome.runtime.onMessage.addListener((message) => {
            if (message && message.type === "GHOSTIFY_LETSEEN_STATE") {
                setLetThrough(message.threadKey);
            }
        });
    } catch (e) {}

    // A top-frame load ends any let-through for this tab; other frames learn
    // the tab's current state.
    sendToBackground({ type: "GHOSTIFY_FRAME_INIT" }, (response) => {
        setLetThrough(response && response.letThrough);
    });
}
