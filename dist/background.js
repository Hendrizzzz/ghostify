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
  function isStalePause(raw) {
    return raw !== void 0 && raw !== null && normalizePause(raw) === null;
  }
  function createPause(source, now) {
    return {
      v: PAUSE_VERSION,
      paused: true,
      startedAt: typeof now === "number" && Number.isFinite(now) ? now : Date.now(),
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
  var LEGACY_PAUSE_ALARM_NAME = "ghostify-pause-end";
  function createPauseController(options = {}) {
    const now = options.now || (() => Date.now());
    let chain = Promise.resolve();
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
    function clearLegacyAlarm() {
      if (!chrome.alarms || !chrome.alarms.clear) return;
      safe(() => chrome.alarms.clear(LEGACY_PAUSE_ALARM_NAME));
    }
    async function removeIfStillStale() {
      const again = await storageGet([PAUSE_STORAGE_KEY]);
      if (isStalePause(again[PAUSE_STORAGE_KEY])) {
        await storageRemove(PAUSE_STORAGE_KEY);
      }
    }
    async function run(canRetry) {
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
        pause = normalizePause(raw);
        if (!pause && isStalePause(raw)) {
          await removeIfStillStale();
        }
      } catch (e) {
        pause = null;
      }
      try {
        await syncDynamicPrivacyRules(settings, pause !== null);
      } catch (e) {
        if (canRetry) return run(false);
      }
      try {
        syncBadge(pause);
        clearLegacyAlarm();
      } catch (e) {
      }
      return pause;
    }
    function reconcile() {
      const sync = () => run(true);
      chain = chain.then(sync, sync);
      return chain;
    }
    async function start(source) {
      const pause = createPause(source, now());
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
      return normalizePause(result[PAUSE_STORAGE_KEY]);
    }
    let toggles = Promise.resolve();
    function toggle(source) {
      const apply = () => applyToggle(source);
      toggles = toggles.then(apply, apply);
      return toggles;
    }
    async function applyToggle(source) {
      if (await current()) {
        await resume();
        return null;
      }
      return start(source);
    }
    return { reconcile, start, resume, toggle, current };
  }

  // src/background/menus.js
  var COMMAND_TOGGLE_PAUSE = "toggle-pause";
  var MENU_IDS = Object.freeze({
    pause: "ghostify-pause",
    resume: "ghostify-resume"
  });
  var MENU_TITLES = Object.freeze({
    [MENU_IDS.pause]: "Pause Ghostify",
    [MENU_IDS.resume]: "Resume Ghostify"
  });
  var MENU_MESSAGE_KEYS = Object.freeze({
    [MENU_IDS.pause]: "pauseGhostify",
    [MENU_IDS.resume]: "resumeGhostify"
  });
  function menuTitle(id) {
    try {
      const text = chrome.i18n.getMessage(MENU_MESSAGE_KEYS[id]);
      if (text) return text;
    } catch (e) {
    }
    return MENU_TITLES[id];
  }
  function buildMenuItems({ paused }) {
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
  function createMenus({ controller }) {
    let chain = Promise.resolve();
    async function run() {
      if (!chrome.contextMenus || !chrome.contextMenus.create) return;
      try {
        const result = await storageGet([PAUSE_STORAGE_KEY]);
        const items = buildMenuItems({
          paused: normalizePause(result[PAUSE_STORAGE_KEY]) !== null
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
    async function handleClick(info) {
      try {
        const id = info && info.menuItemId;
        if (id === MENU_IDS.pause) {
          await controller.start("menu");
        } else if (id === MENU_IDS.resume) {
          await controller.resume();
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
  var LEGACY_PREFS_STORAGE_KEY = "ghostifyPrefs";
  function startCoreBackground({ hooks } = {}) {
    const pause = createPauseController();
    const menus = createMenus({ controller: pause });
    pause.reconcile();
    chrome.runtime.onInstalled.addListener(() => {
      chrome.storage.local.remove([
        LEGACY_RUNTIME_CONFIG_STORAGE_KEY,
        LEGACY_PREFS_STORAGE_KEY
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
      if (changes[GHOSTIFY_SETTINGS_STORAGE_KEY] || changes[PAUSE_STORAGE_KEY]) {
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

  // src/entries/background.js
  startCoreBackground({});
})();
