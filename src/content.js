import {
    GHOSTIFY_SETTINGS_STORAGE_KEY,
    sanitizePrivacySettingsForPage,
} from "./settings/storage.js";
import { normalizePackagedConfig } from "./runtime-config.js";
import { PAUSE_STORAGE_KEY, isPaused } from "./core/pause.js";

const FALLBACK_CONFIG = {
    version: "2.3.1",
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
            "update_last_read_watermark",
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
    // Fallback injection may reach about:blank and srcdoc. Both main-world
    // entries exit early there and "null" is not a postMessage target origin.
    if (window.location.origin === "null") return;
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

function syncUserSettings() {
    const runtime = {
        settings: sanitizePrivacySettingsForPage(undefined),
        pause: null,
    };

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

    // The pause travels next to every settings message, at the same trust
    // level: the page can already forge that one.
    function sendRuntimeStateToPage() {
        window.postMessage(
            {
                type: "GHOSTIFY_RUNTIME_STATE",
                source: "GHOSTIFY_EXTENSION",
                paused: isPaused(runtime.pause),
            },
            window.location.origin,
        );
    }

    function loadAndSend() {
        chrome.storage.local.get(
            [GHOSTIFY_SETTINGS_STORAGE_KEY, PAUSE_STORAGE_KEY],
            (result) => {
                result = result || {};
                runtime.settings = sanitizePrivacySettingsForPage(
                    result[GHOSTIFY_SETTINGS_STORAGE_KEY],
                );
                runtime.pause = result[PAUSE_STORAGE_KEY] || null;
                sendSettingsToPage(runtime.settings);
                sendRuntimeStateToPage();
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

    // The page drops its pause state when it returns from the back/forward
    // cache, so send the saved state again.
    window.addEventListener("pageshow", (event) => {
        if (event.persisted) loadAndSend();
    });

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
    });
}
