(() => {
  // src/settings/defaults.js
  var FREE_PRIVACY_SETTING_KEYS = Object.freeze([
    "igTyping",
    "igSeen",
    "igStory",
    "msgTyping",
    "msgSeen",
    "msgStory"
  ]);
  var DEFAULT_PRIVACY_SETTINGS = Object.freeze({
    igTyping: true,
    igSeen: true,
    igStory: true,
    msgTyping: true,
    msgSeen: true,
    msgStory: true
  });
  var DEFAULT_MODULE_FLAGS = Object.freeze({
    ghostMode: true
  });

  // src/settings/storage.js
  var GHOSTIFY_SETTINGS_STORAGE_KEY = "ghostifySettings";
  function normalizePrivacySettings(settings) {
    const normalized = { ...DEFAULT_PRIVACY_SETTINGS };
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      return normalized;
    }
    for (const key of FREE_PRIVACY_SETTING_KEYS) {
      if (typeof settings[key] === "boolean") {
        normalized[key] = settings[key];
      }
    }
    return normalized;
  }
  function sanitizePrivacySettingsForPage(settings) {
    return normalizePrivacySettings(settings);
  }

  // src/runtime-config.js
  var MAX_PATTERNS_PER_FEATURE = 50;
  var MAX_PATTERN_LENGTH = 96;
  var UNSUPPORTED_PATTERN_META = /[|^$()[\]{}+?\\]/;
  function normalizePackagedConfig(config, fallbackConfig) {
    if (!config || typeof config !== "object" || Array.isArray(config))
      return null;
    if (!fallbackConfig || config.version !== fallbackConfig.version)
      return null;
    if (!config.patterns || typeof config.patterns !== "object" || Array.isArray(config.patterns))
      return null;
    const patternKeys = Object.keys(fallbackConfig.patterns || {});
    if (!patternKeys.length) return null;
    const patterns = {};
    for (const key of patternKeys) {
      if (!Array.isArray(config.patterns[key])) return null;
      patterns[key] = config.patterns[key].filter((pattern) => typeof pattern === "string").map((pattern) => pattern.trim()).filter(
        (pattern) => pattern && pattern.length <= MAX_PATTERN_LENGTH
      ).filter((pattern) => !UNSUPPORTED_PATTERN_META.test(pattern)).slice(0, MAX_PATTERNS_PER_FEATURE);
    }
    const allowedFeatures = new Set(patternKeys);
    const killSwitch = Array.isArray(config.killSwitch) ? [
      ...new Set(
        config.killSwitch.filter(
          (feature) => allowedFeatures.has(feature)
        )
      )
    ] : [];
    return {
      version: config.version,
      killSwitch,
      patterns
    };
  }

  // src/core/pause.js
  var PAUSE_STORAGE_KEY = "ghostifyPause";
  var PAUSE_VERSION = 2;
  var PAUSE_SOURCES = Object.freeze(["popup", "menu", "command"]);
  function isPlainObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }
  function normalizePause(raw) {
    if (!isPlainObject(raw)) return null;
    if (raw.v !== PAUSE_VERSION || raw.paused !== true) return null;
    return {
      v: PAUSE_VERSION,
      paused: true,
      startedAt: typeof raw.startedAt === "number" && Number.isInteger(raw.startedAt) ? raw.startedAt : null,
      source: PAUSE_SOURCES.includes(raw.source) ? raw.source : null
    };
  }
  function isPaused(raw) {
    return normalizePause(raw) !== null;
  }

  // src/content.js
  var FALLBACK_CONFIG = {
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
        "is_composing"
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
        "useigdmarkthreadasreadmutation"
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
        "mark_story_read"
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
        "send_type"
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
        "change_read_status"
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
        "mark_story_read"
      ]
    }
  };
  function startCoreContent({ hooks } = {}) {
    if (window.location.origin === "null") return;
    (async function init() {
      syncUserSettings();
      const config = await fetchLocalConfig() || FALLBACK_CONFIG;
      sendConfigToGhost(config);
    })();
  }
  async function fetchLocalConfig() {
    try {
      const response = await fetch(
        chrome.runtime.getURL("config/patterns.json")
      );
      if (response.ok) {
        const localConfig = normalizePackagedConfig(
          await response.json(),
          FALLBACK_CONFIG
        );
        if (!localConfig) return null;
        return localConfig;
      }
    } catch (e) {
    }
    return null;
  }
  function sendConfigToGhost(config) {
    const postConfig = () => {
      window.postMessage(
        {
          type: "GHOSTIFY_CONFIG_UPDATE",
          source: "GHOSTIFY_EXTENSION",
          config
        },
        window.location.origin
      );
    };
    postConfig();
    setTimeout(postConfig, 500);
    setTimeout(postConfig, 1500);
  }
  function syncUserSettings() {
    const runtime = {
      settings: sanitizePrivacySettingsForPage(void 0),
      pause: null
    };
    function sendSettingsToPage(settings) {
      window.postMessage(
        {
          type: "GHOSTIFY_SETTINGS_UPDATE",
          source: "GHOSTIFY_EXTENSION",
          settings
        },
        window.location.origin
      );
    }
    function sendRuntimeStateToPage() {
      window.postMessage(
        {
          type: "GHOSTIFY_RUNTIME_STATE",
          source: "GHOSTIFY_EXTENSION",
          paused: isPaused(runtime.pause)
        },
        window.location.origin
      );
    }
    function loadAndSend() {
      chrome.storage.local.get(
        [GHOSTIFY_SETTINGS_STORAGE_KEY, PAUSE_STORAGE_KEY],
        (result) => {
          result = result || {};
          runtime.settings = sanitizePrivacySettingsForPage(
            result[GHOSTIFY_SETTINGS_STORAGE_KEY]
          );
          runtime.pause = result[PAUSE_STORAGE_KEY] || null;
          sendSettingsToPage(runtime.settings);
          sendRuntimeStateToPage();
        }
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
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) loadAndSend();
    });
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      if (changes[GHOSTIFY_SETTINGS_STORAGE_KEY]) {
        runtime.settings = sanitizePrivacySettingsForPage(
          changes[GHOSTIFY_SETTINGS_STORAGE_KEY].newValue
        );
        sendSettingsToPage(runtime.settings);
      }
      if (changes[PAUSE_STORAGE_KEY]) {
        runtime.pause = changes[PAUSE_STORAGE_KEY].newValue || null;
        sendRuntimeStateToPage();
      }
    });
  }

  // src/entries/content.js
  startCoreContent({});
})();
