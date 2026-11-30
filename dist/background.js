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

  // src/core/pause.js
  var PAUSE_STORAGE_KEY = "ghostifyPause";
  var PAUSE_ALARM_NAME = "ghostify-pause-end";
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
  function isExpiredPause(raw, now) {
    if (!isPlainObject(raw)) return false;
    const until = raw.until;
    if (typeof until !== "number" || !Number.isInteger(until)) return false;
    return !(clock(now) < until);
  }
  function createPause(duration, source, now) {
    if (!Object.prototype.hasOwnProperty.call(PAUSE_DURATIONS, duration))
      return null;
    const startedAt = clock(now);
    return {
      v: 1,
      until: startedAt + PAUSE_DURATIONS[duration],
      startedAt,
      duration,
      source: PAUSE_SOURCES.includes(source) ? source : "popup"
    };
  }

  // src/background/api.js
  function safe(fn) {
    try {
      const result = fn();
      if (result && typeof result.catch === "function") {
        result.catch(() => {
        });
      }
    } catch (e) {
    }
  }
  function storageGet(keys) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(keys, (result) => {
          void chrome.runtime.lastError;
          resolve(result || {});
        });
      } catch (e) {
        resolve({});
      }
    });
  }
  function storageSet(values) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set(values, () => {
          void chrome.runtime.lastError;
          resolve();
        });
      } catch (e) {
        resolve();
      }
    });
  }
  function storageRemove(key) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.remove(key, () => {
          void chrome.runtime.lastError;
          resolve();
        });
      } catch (e) {
        resolve();
      }
    });
  }

  // src/background/rules.js
  var DYNAMIC_RULE_IDS = {
    instagramStorySeen: 1001,
    instagramBanzai: 1002,
    instagramFalco: 1003,
    instagramDirectTyping: 1004,
    facebookTypingMessaging: 1101,
    facebookTypingChat: 1102,
    facebookTypingMercury: 1103,
    messengerTypingMessaging: 1104,
    messengerTypingChat: 1105,
    messengerTypingMercury: 1106,
    facebookChangeReadStatus: 1107,
    messengerChangeReadStatus: 1108
  };
  var LEGACY_DYNAMIC_RULE_IDS = [1, 2, 1002, 1003, 1004];
  var CURRENT_DYNAMIC_RULE_IDS = [
    DYNAMIC_RULE_IDS.instagramStorySeen,
    DYNAMIC_RULE_IDS.facebookTypingMessaging,
    DYNAMIC_RULE_IDS.facebookTypingChat,
    DYNAMIC_RULE_IDS.facebookTypingMercury,
    DYNAMIC_RULE_IDS.messengerTypingMessaging,
    DYNAMIC_RULE_IDS.messengerTypingChat,
    DYNAMIC_RULE_IDS.messengerTypingMercury,
    DYNAMIC_RULE_IDS.facebookChangeReadStatus,
    DYNAMIC_RULE_IDS.messengerChangeReadStatus
  ];
  var INSTAGRAM_STORY_SEEN_RULE = {
    id: DYNAMIC_RULE_IDS.instagramStorySeen,
    priority: 1,
    action: { type: "block" },
    condition: {
      urlFilter: "||instagram.com/api/v1/stories/reel/seen",
      resourceTypes: ["xmlhttprequest", "ping", "other"]
    }
  };
  var MESSENGER_TYPING_RULES = [
    createBlockRule(
      DYNAMIC_RULE_IDS.facebookTypingMessaging,
      "||facebook.com/ajax/messaging/typ.php"
    ),
    createBlockRule(
      DYNAMIC_RULE_IDS.facebookTypingChat,
      "||facebook.com/ajax/chat/typ.php"
    ),
    createBlockRule(
      DYNAMIC_RULE_IDS.facebookTypingMercury,
      "||facebook.com/ajax/mercury/typ.php"
    ),
    createBlockRule(
      DYNAMIC_RULE_IDS.messengerTypingMessaging,
      "||messenger.com/ajax/messaging/typ.php"
    ),
    createBlockRule(
      DYNAMIC_RULE_IDS.messengerTypingChat,
      "||messenger.com/ajax/chat/typ.php"
    ),
    createBlockRule(
      DYNAMIC_RULE_IDS.messengerTypingMercury,
      "||messenger.com/ajax/mercury/typ.php"
    )
  ];
  async function syncDynamicPrivacyRules(settings, paused = false) {
    var _a;
    if (!((_a = chrome.declarativeNetRequest) == null ? void 0 : _a.updateDynamicRules)) return;
    const addRules = [];
    if (!paused) {
      if (settings.igStory !== false) {
        addRules.push(INSTAGRAM_STORY_SEEN_RULE);
      }
      if (settings.msgTyping !== false) {
        addRules.push(...MESSENGER_TYPING_RULES);
      }
    }
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [
        .../* @__PURE__ */ new Set([
          ...LEGACY_DYNAMIC_RULE_IDS,
          ...CURRENT_DYNAMIC_RULE_IDS
        ])
      ],
      addRules
    });
  }
  function createBlockRule(id, urlFilter) {
    return {
      id,
      priority: 1,
      action: { type: "block" },
      condition: {
        urlFilter,
        resourceTypes: ["xmlhttprequest", "ping", "other"]
      }
    };
  }

  // src/background/pause.js
  var PAUSE_BADGE_TEXT = "II";
  var PAUSE_BADGE_COLOR = "#6b7280";
  var MAX_TIMER_MS = 2147483647;
  function createPauseController(options = {}) {
    const now = options.now || (() => Date.now());
    let chain = Promise.resolve();
    let timer = null;
    function clearTimer() {
      if (timer !== null && typeof clearTimeout === "function") {
        clearTimeout(timer);
      }
      timer = null;
    }
    function scheduleTimer(pause) {
      clearTimer();
      if (!pause || typeof setTimeout !== "function") return;
      const wait = Math.min(
        Math.max(pause.until - now(), 0) + 50,
        MAX_TIMER_MS
      );
      timer = setTimeout(() => {
        timer = null;
        reconcile();
      }, wait);
      if (timer && typeof timer.unref === "function") timer.unref();
    }
    function syncAlarm(pause) {
      if (!chrome.alarms) return;
      if (pause) {
        safe(
          () => chrome.alarms.create(PAUSE_ALARM_NAME, { when: pause.until })
        );
      } else {
        safe(() => chrome.alarms.clear(PAUSE_ALARM_NAME));
      }
    }
    function syncBadge(pause) {
      if (!chrome.action || !chrome.action.setBadgeText) return;
      safe(
        () => chrome.action.setBadgeText({ text: pause ? PAUSE_BADGE_TEXT : "" })
      );
      if (pause && chrome.action.setBadgeBackgroundColor) {
        safe(
          () => chrome.action.setBadgeBackgroundColor({
            color: PAUSE_BADGE_COLOR
          })
        );
      }
    }
    async function removeIfStillExpired(until) {
      const again = await storageGet([PAUSE_STORAGE_KEY]);
      const raw = again[PAUSE_STORAGE_KEY];
      if (raw && raw.until === until && isExpiredPause(raw, now())) {
        await storageRemove(PAUSE_STORAGE_KEY);
      }
    }
    async function run() {
      let pause = null;
      let settings = normalizePrivacySettings(void 0);
      try {
        const result = await storageGet([
          GHOSTIFY_SETTINGS_STORAGE_KEY,
          PAUSE_STORAGE_KEY
        ]);
        settings = normalizePrivacySettings(
          result[GHOSTIFY_SETTINGS_STORAGE_KEY]
        );
        const raw = result[PAUSE_STORAGE_KEY];
        pause = normalizePause(raw, now());
        if (!pause && isExpiredPause(raw, now())) {
          await removeIfStillExpired(raw.until);
        }
      } catch (e) {
        pause = null;
      }
      try {
        await syncDynamicPrivacyRules(settings, pause !== null);
      } catch (e) {
      }
      try {
        syncAlarm(pause);
        syncBadge(pause);
        scheduleTimer(pause);
      } catch (e) {
      }
      return pause;
    }
    function reconcile() {
      chain = chain.then(run, run);
      return chain;
    }
    function handleAlarm(alarm) {
      if (alarm && alarm.name === PAUSE_ALARM_NAME) reconcile();
    }
    async function start(duration, source) {
      const pause = createPause(duration, source, now());
      if (!pause) return null;
      await storageSet({ [PAUSE_STORAGE_KEY]: pause });
      await reconcile();
      return pause;
    }
    async function resume() {
      await storageRemove(PAUSE_STORAGE_KEY);
      await reconcile();
    }
    async function current() {
      const result = await storageGet([PAUSE_STORAGE_KEY]);
      return normalizePause(result[PAUSE_STORAGE_KEY], now());
    }
    async function toggle(source) {
      if (await current()) {
        await resume();
        return null;
      }
      return start("1h", source);
    }
    return { reconcile, handleAlarm, start, resume, toggle, current };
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

  // src/background/letthrough.js
  var LETSEEN_SESSION_KEY = "ghostifyLetSeen";
  var LETSEEN_MESSAGES = Object.freeze([
    "GHOSTIFY_LETSEEN_GET",
    "GHOSTIFY_LETSEEN_TOGGLE",
    "GHOSTIFY_LETSEEN_END",
    "GHOSTIFY_FRAME_INIT"
  ]);
  var NOT_SUPPORTED = Object.freeze({
    supported: false,
    active: false,
    threadKey: null
  });
  function createLetThrough() {
    const keys = /* @__PURE__ */ new Map();
    let loaded = null;
    function sessionArea() {
      try {
        return chrome.storage && chrome.storage.session ? chrome.storage.session : null;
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
    function push(tabId, threadKey) {
      if (!chrome.tabs || !chrome.tabs.sendMessage) return;
      safe(
        () => chrome.tabs.sendMessage(
          tabId,
          { type: "GHOSTIFY_LETSEEN_STATE", threadKey },
          () => void chrome.runtime.lastError
        )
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
        threadKey: key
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
    function handleMessage(message, sender) {
      if (!message || typeof message.type !== "string") return null;
      const senderTab = sender && sender.tab ? sender.tab.id : void 0;
      switch (message.type) {
        // The popup (an extension page, so no sender.tab) asks about a tab.
        case "GHOSTIFY_LETSEEN_GET":
          if (senderTab !== void 0)
            return Promise.resolve({ ...NOT_SUPPORTED });
          return status(message.tabId);
        case "GHOSTIFY_LETSEEN_TOGGLE":
          if (senderTab !== void 0)
            return Promise.resolve({ ...NOT_SUPPORTED });
          return toggle(message.tabId);
        case "GHOSTIFY_FRAME_INIT":
          return frameInit(senderTab, sender && sender.frameId);
        case "GHOSTIFY_LETSEEN_END":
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
      _keys: keys
    };
  }

  // src/background/menus.js
  var COMMAND_TOGGLE_PAUSE = "toggle-pause";
  var MENU_IDS = Object.freeze({
    pause15m: "ghostify-pause-15m",
    pause1h: "ghostify-pause-1h",
    pause24h: "ghostify-pause-24h",
    resume: "ghostify-resume",
    separator: "ghostify-separator",
    letSeen: "ghostify-letseen",
    warn: "ghostify-warn",
    blur: "ghostify-blur"
  });
  var MENU_TITLES = Object.freeze({
    [MENU_IDS.pause15m]: "Pause for 15 minutes",
    [MENU_IDS.pause1h]: "Pause for 1 hour",
    [MENU_IDS.pause24h]: "Pause for 24 hours",
    [MENU_IDS.resume]: "Resume Ghostify",
    [MENU_IDS.letSeen]: "Let Seen through for this chat",
    [MENU_IDS.warn]: "Warn before replying",
    [MENU_IDS.blur]: "Blur chats until hover"
  });
  var MENU_MESSAGE_KEYS = Object.freeze({
    [MENU_IDS.pause15m]: "pauseFor15m",
    [MENU_IDS.pause1h]: "pauseFor1h",
    [MENU_IDS.pause24h]: "pauseFor24h",
    [MENU_IDS.resume]: "resumeGhostify",
    [MENU_IDS.letSeen]: "letSeenThrough",
    [MENU_IDS.warn]: "prefWarn",
    [MENU_IDS.blur]: "prefBlur"
  });
  function menuTitle(id) {
    try {
      const text = chrome.i18n.getMessage(MENU_MESSAGE_KEYS[id]);
      if (text) return text;
    } catch (e) {
    }
    return MENU_TITLES[id];
  }
  var PAUSE_MENU_DURATIONS = Object.freeze({
    [MENU_IDS.pause15m]: "15m",
    [MENU_IDS.pause1h]: "1h",
    [MENU_IDS.pause24h]: "24h"
  });
  function buildMenuItems({ paused, prefs }) {
    const item = (id, extra = {}) => ({
      id,
      title: menuTitle(id),
      contexts: ["action"],
      ...extra
    });
    const items = [
      item(MENU_IDS.pause15m),
      item(MENU_IDS.pause1h),
      item(MENU_IDS.pause24h)
    ];
    if (paused) items.push(item(MENU_IDS.resume));
    items.push(
      { id: MENU_IDS.separator, type: "separator", contexts: ["action"] },
      item(MENU_IDS.letSeen),
      item(MENU_IDS.warn, {
        type: "checkbox",
        checked: prefs.warnBeforeReply
      }),
      item(MENU_IDS.blur, {
        type: "checkbox",
        checked: prefs.blurUntilHover
      })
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
  function createMenus({ controller, letThrough }) {
    let chain = Promise.resolve();
    async function run() {
      if (!chrome.contextMenus || !chrome.contextMenus.create) return;
      try {
        const result = await storageGet([
          PAUSE_STORAGE_KEY,
          GHOSTIFY_PREFS_STORAGE_KEY
        ]);
        const items = buildMenuItems({
          paused: normalizePause(result[PAUSE_STORAGE_KEY], Date.now()) !== null,
          prefs: normalizePrefs(result[GHOSTIFY_PREFS_STORAGE_KEY])
        });
        await callWithCallback(
          (done) => chrome.contextMenus.removeAll(done)
        );
        for (const properties of items) {
          await callWithCallback(
            (done) => chrome.contextMenus.create(properties, done)
          );
        }
      } catch (e) {
      }
    }
    function rebuild() {
      chain = chain.then(run, run);
      return chain;
    }
    async function setPref(name, value) {
      const result = await storageGet([GHOSTIFY_PREFS_STORAGE_KEY]);
      const prefs = normalizePrefs(result[GHOSTIFY_PREFS_STORAGE_KEY]);
      await storageSet({
        [GHOSTIFY_PREFS_STORAGE_KEY]: { ...prefs, [name]: value }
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
        if (Object.prototype.hasOwnProperty.call(PAUSE_MENU_DURATIONS, id)) {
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
      } catch (e) {
      }
    }
    async function handleCommand(command) {
      try {
        if (command === COMMAND_TOGGLE_PAUSE) {
          await controller.toggle("command");
        }
      } catch (e) {
      }
    }
    return { rebuild, handleClick, handleCommand };
  }

  // src/background.js
  var LEGACY_RUNTIME_CONFIG_STORAGE_KEY = "ghostifyConfig";
  function startCoreBackground({ hooks } = {}) {
    const pause = createPauseController();
    const letThrough = createLetThrough();
    const menus = createMenus({ controller: pause, letThrough });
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
      if (changes[GHOSTIFY_SETTINGS_STORAGE_KEY] || changes[PAUSE_STORAGE_KEY]) {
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

  // src/entries/background.js
  startCoreBackground({});
})();
