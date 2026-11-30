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

  // src/settings/prefs.js
  var GHOSTIFY_PREFS_STORAGE_KEY = "ghostifyPrefs";
  var DEFAULT_PREFS = Object.freeze({
    v: 1,
    warnBeforeReply: true,
    blurUntilHover: false
  });
  function normalizePrefs(raw) {
    const prefs = { ...DEFAULT_PREFS };
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return prefs;
    if (typeof raw.warnBeforeReply === "boolean")
      prefs.warnBeforeReply = raw.warnBeforeReply;
    if (typeof raw.blurUntilHover === "boolean")
      prefs.blurUntilHover = raw.blurUntilHover;
    return prefs;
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
  var PAUSE_DURATIONS = Object.freeze({
    "15m": 15 * 60 * 1e3,
    "1h": 60 * 60 * 1e3,
    "24h": 24 * 60 * 60 * 1e3
  });
  var PAUSE_SOURCES = Object.freeze(["popup", "menu", "command"]);
  var PAUSE_MAX_AHEAD_MS = PAUSE_DURATIONS["24h"] + 5 * 60 * 1e3;
  function clock(now) {
    return typeof now === "number" && Number.isFinite(now) ? now : Date.now();
  }
  function isPlainObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }
  function normalizePause(raw, now) {
    if (!isPlainObject(raw)) return null;
    const current = clock(now);
    const until = raw.until;
    if (typeof until !== "number" || !Number.isInteger(until)) return null;
    if (!(current < until)) return null;
    if (until > current + PAUSE_MAX_AHEAD_MS) return null;
    return {
      v: 1,
      until,
      startedAt: typeof raw.startedAt === "number" && Number.isInteger(raw.startedAt) ? raw.startedAt : null,
      duration: Object.prototype.hasOwnProperty.call(
        PAUSE_DURATIONS,
        raw.duration
      ) ? raw.duration : null,
      source: PAUSE_SOURCES.includes(raw.source) ? raw.source : null
    };
  }

  // src/core/thread-key.js
  var ID_PATTERN = /^[A-Za-z0-9_.-]{1,100}$/;
  var KEY_PATTERN = /^(instagram|messenger|facebook):[A-Za-z0-9_.-]{1,100}$/;
  var ROUTES = [
    {
      platform: "instagram",
      domain: "instagram.com",
      path: /^\/direct\/t\/([^/]+)\/?$/
    },
    {
      platform: "messenger",
      domain: "messenger.com",
      path: /^\/t\/([^/]+)\/?$/
    },
    {
      platform: "messenger",
      domain: "messenger.com",
      path: /^\/e2ee\/t\/([^/]+)\/?$/
    },
    {
      platform: "facebook",
      domain: "facebook.com",
      path: /^\/messages\/t\/([^/]+)\/?$/
    },
    {
      platform: "facebook",
      domain: "facebook.com",
      path: /^\/messages\/e2ee\/t\/([^/]+)\/?$/
    }
  ];
  function isHost(hostname, domain) {
    return hostname === domain || hostname.endsWith(`.${domain}`);
  }
  function getThreadKey(href) {
    try {
      if (typeof href !== "string" || href.length > 2048) return null;
      const url = new URL(href);
      if (url.protocol !== "https:") return null;
      const hostname = url.hostname.toLowerCase();
      for (const route of ROUTES) {
        if (!isHost(hostname, route.domain)) continue;
        const match = route.path.exec(url.pathname);
        if (match && ID_PATTERN.test(match[1])) {
          return `${route.platform}:${match[1]}`;
        }
      }
    } catch (e) {
    }
    return null;
  }
  function isThreadKey(value) {
    return typeof value === "string" && KEY_PATTERN.test(value);
  }

  // src/features/blur.js
  var STYLE_ATTRIBUTE = "data-ghostify-blur";
  var HOST_SELECTORS = [
    {
      domain: "instagram.com",
      selectors: ['a[href*="/direct/t/"]']
    },
    {
      domain: "facebook.com",
      selectors: ['a[href*="/messages/t/"]', 'a[href*="/messages/e2ee/t/"]']
    },
    {
      domain: "messenger.com",
      selectors: ['a[href^="/t/"]', 'a[href^="/e2ee/t/"]']
    }
  ];
  function isHost2(hostname, domain) {
    return hostname === domain || hostname.endsWith(`.${domain}`);
  }
  function getBlurSelectors(hostname) {
    const host = String(hostname || "").toLowerCase();
    const entry = HOST_SELECTORS.find((item) => isHost2(host, item.domain));
    return entry ? entry.selectors.slice() : [];
  }
  function buildBlurCss(hostname) {
    const selectors = getBlurSelectors(hostname);
    if (!selectors.length) return "";
    const resting = selectors.join(",\n");
    const revealed = selectors.flatMap((selector) => [
      `${selector}:hover`,
      `${selector}:focus-visible`,
      `${selector}:focus-within`
    ]).join(",\n");
    return `${resting} {
    filter: blur(6px);
    transition: filter 120ms ease;
}
${revealed} {
    filter: none;
}
`;
  }
  function createBlur(env) {
    let style = null;
    let waiting = false;
    function mount() {
      const css = buildBlurCss(env.hostname);
      if (!css) return;
      const doc = env.document;
      const parent = doc.documentElement || doc.head;
      if (!parent) {
        if (!waiting && typeof doc.addEventListener === "function") {
          waiting = true;
          doc.addEventListener("DOMContentLoaded", () => {
            waiting = false;
            if (enabled) mount();
          });
        }
        return;
      }
      style = doc.createElement("style");
      style.setAttribute(STYLE_ATTRIBUTE, "1");
      style.textContent = css;
      parent.appendChild(style);
    }
    let enabled = false;
    function setEnabled(value) {
      try {
        const next = value === true;
        if (next === enabled && (!next || style)) return;
        enabled = next;
        if (!enabled) {
          if (style && typeof style.remove === "function") style.remove();
          style = null;
          return;
        }
        if (!style) mount();
      } catch (e) {
      }
    }
    return { setEnabled, isMounted: () => style !== null };
  }

  // src/features/reply-warning.js
  var DEFAULT_REPLY_WARNING_TEXT = "Replying may show Seen in this chat.";
  var REPLY_WARNING_MS = 7e3;
  var COMPOSER_SELECTOR = '[contenteditable="true"][role="textbox"]';
  var ROUTE_CHECK_MS = 250;
  function createReplyWarning(env) {
    const warned = /* @__PURE__ */ new Set();
    let note = null;
    function shouldWarn() {
      const state = env.getState();
      if (!state || !state.prefs || state.prefs.warnBeforeReply !== true)
        return null;
      if (state.paused) return null;
      const key = getThreadKey(env.getHref());
      if (!key) return null;
      const settings = state.settings || {};
      const seenProtected = key.startsWith("instagram:") ? settings.igSeen === true : settings.msgSeen === true;
      if (!seenProtected) return null;
      if (state.letThroughKey === key) return null;
      if (warned.has(key)) return null;
      return key;
    }
    function findComposer(target) {
      if (!target || typeof target.closest !== "function") return null;
      return target.closest(COMPOSER_SELECTOR);
    }
    function hide() {
      if (!note) return;
      const current = note;
      note = null;
      try {
        env.clearTimeout(current.timer);
        env.clearInterval(current.watch);
        if (current.composer && current.onBlur)
          current.composer.removeEventListener(
            "focusout",
            current.onBlur
          );
        if (current.host && typeof current.host.remove === "function")
          current.host.remove();
      } catch (e) {
      }
    }
    function show(key, composer) {
      const rect = composer.getBoundingClientRect();
      if (!rect || !(rect.width > 0)) return;
      const doc = env.document;
      const dark = !!env.prefersDark();
      const host = doc.createElement("div");
      const shadow = host.attachShadow({ mode: "closed" });
      const bubble = doc.createElement("div");
      bubble.setAttribute("role", "status");
      bubble.setAttribute("aria-live", "polite");
      bubble.textContent = env.getText() || DEFAULT_REPLY_WARNING_TEXT;
      bubble.style.cssText = "font:13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:6px 10px;border-radius:8px;border:1px solid " + (dark ? "#4b5563" : "#d1d5db") + ";background:" + (dark ? "#1f2937" : "#f3f4f6") + ";color:" + (dark ? "#e5e7eb" : "#374151") + ";box-shadow:0 1px 4px rgba(0,0,0,0.18);max-width:320px;";
      shadow.appendChild(bubble);
      host.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;left:${Math.max(8, Math.round(rect.left))}px;top:${Math.max(8, Math.round(rect.top) - 8)}px;transform:translateY(-100%);`;
      (doc.documentElement || doc.body).appendChild(host);
      const onBlur = () => hide();
      composer.addEventListener("focusout", onBlur);
      note = {
        host,
        composer,
        onBlur,
        key,
        timer: env.setTimeout(hide, REPLY_WARNING_MS),
        watch: env.setInterval(() => {
          if (getThreadKey(env.getHref()) !== key) hide();
        }, ROUTE_CHECK_MS)
      };
      warned.add(key);
    }
    function isPrintableKey(event) {
      return typeof event.key === "string" && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
    }
    function onEdit(event) {
      try {
        if (note) {
          if (event.type === "keydown" && event.key === "Enter" && !event.shiftKey)
            hide();
          return;
        }
        if (event.type === "keydown" && !isPrintableKey(event)) return;
        const composer = findComposer(event.target);
        if (!composer) return;
        const key = shouldWarn();
        if (!key) return;
        show(key, composer);
      } catch (e) {
      }
    }
    function start() {
      try {
        env.document.addEventListener("input", onEdit, true);
        env.document.addEventListener("keydown", onEdit, true);
      } catch (e) {
      }
    }
    function stop() {
      hide();
      try {
        env.document.removeEventListener("input", onEdit, true);
        env.document.removeEventListener("keydown", onEdit, true);
      } catch (e) {
      }
    }
    return { start, stop, hide, onEdit, isVisible: () => note !== null };
  }

  // src/content.js
  var FALLBACK_CONFIG = {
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
  function sendToBackground(message, callback) {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        void chrome.runtime.lastError;
        if (callback) callback(response);
      });
    } catch (e) {
    }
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
      settings: sanitizePrivacySettingsForPage(void 0),
      pause: null,
      prefs: normalizePrefs(void 0),
      letThroughKey: null
    };
    function isPausedNow() {
      return normalizePause(runtime.pause, Date.now()) !== null;
    }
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
      const pause = normalizePause(runtime.pause, Date.now());
      window.postMessage(
        {
          type: "GHOSTIFY_RUNTIME_STATE",
          source: "GHOSTIFY_EXTENSION",
          pauseUntil: pause ? pause.until : 0,
          letThrough: runtime.letThroughKey ? { threadKey: runtime.letThroughKey } : null
        },
        window.location.origin
      );
    }
    const blur = topFrame ? createBlur({
      document: window.document,
      hostname: window.location.hostname
    }) : null;
    const warning = topFrame ? createReplyWarning({
      document: window.document,
      getHref: () => window.location.href,
      getState: () => ({
        prefs: runtime.prefs,
        paused: isPausedNow(),
        letThroughKey: runtime.letThroughKey,
        settings: runtime.settings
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
          return window.matchMedia("(prefers-color-scheme: dark)").matches;
        } catch (e) {
          return false;
        }
      },
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id),
      setInterval: (fn, ms) => setInterval(fn, ms),
      clearInterval: (id) => clearInterval(id)
    }) : null;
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
          GHOSTIFY_PREFS_STORAGE_KEY
        ],
        (result) => {
          result = result || {};
          runtime.settings = sanitizePrivacySettingsForPage(
            result[GHOSTIFY_SETTINGS_STORAGE_KEY]
          );
          runtime.pause = result[PAUSE_STORAGE_KEY] || null;
          runtime.prefs = normalizePrefs(
            result[GHOSTIFY_PREFS_STORAGE_KEY]
          );
          sendSettingsToPage(runtime.settings);
          sendRuntimeStateToPage();
          applyPrefs();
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
      if (changes[GHOSTIFY_PREFS_STORAGE_KEY]) {
        runtime.prefs = normalizePrefs(
          changes[GHOSTIFY_PREFS_STORAGE_KEY].newValue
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
    } catch (e) {
    }
    sendToBackground({ type: "GHOSTIFY_FRAME_INIT" }, (response) => {
      setLetThrough(response && response.letThrough);
    });
  }

  // src/entries/content.js
  startCoreContent({});
})();
