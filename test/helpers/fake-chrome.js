// A small fake of the chrome.* surface the background uses. Every optional API
// can be left out to prove the background tolerates its absence.
function makeEvent() {
    const listeners = [];
    return {
        listeners,
        addListener(fn) {
            listeners.push(fn);
        },
        fire(...args) {
            for (const fn of listeners.slice()) fn(...args);
        },
    };
}

function makeArea(initial, onChangedEvent, areaName) {
    const data = { ...initial };
    const area = {
        data,
        getCalls: 0,
        get(keys, callback) {
            area.getCalls += 1;
            if (area.beforeGetCallback) area.beforeGetCallback(area.getCalls);
            const list = Array.isArray(keys) ? keys : [keys];
            const result = {};
            for (const key of list) {
                if (Object.prototype.hasOwnProperty.call(data, key)) {
                    result[key] = JSON.parse(JSON.stringify(data[key]));
                }
            }
            Promise.resolve().then(() => callback(result));
        },
        set(values, callback) {
            const changes = {};
            for (const [key, value] of Object.entries(values)) {
                changes[key] = {
                    oldValue: data[key],
                    newValue: JSON.parse(JSON.stringify(value)),
                };
                data[key] = JSON.parse(JSON.stringify(value));
            }
            Promise.resolve().then(() => {
                if (callback) callback();
                if (onChangedEvent) onChangedEvent.fire(changes, areaName);
            });
        },
        remove(key, callback) {
            const keys = Array.isArray(key) ? key : [key];
            const changes = {};
            for (const k of keys) {
                if (Object.prototype.hasOwnProperty.call(data, k)) {
                    changes[k] = { oldValue: data[k] };
                    delete data[k];
                }
            }
            Promise.resolve().then(() => {
                if (callback) callback();
                if (Object.keys(changes).length && onChangedEvent)
                    onChangedEvent.fire(changes, areaName);
            });
        },
    };
    return area;
}

function makeChrome(options = {}) {
    const {
        storage = {},
        session = undefined,
        alarms = true,
        action = true,
        contextMenus = true,
        commands = true,
        tabs = true,
        declarativeNetRequest = true,
        tabUrls = {},
    } = options;

    const log = {
        rules: [],
        dnrCalls: [],
        alarms: new Map(),
        alarmCalls: [],
        badge: { text: "", color: null, calls: [] },
        menuCalls: [],
        menus: [],
        tabMessages: [],
        removedStorageKeys: [],
    };

    const onChanged = makeEvent();
    const chrome = {
        runtime: {
            lastError: undefined,
            onInstalled: makeEvent(),
            onStartup: makeEvent(),
            onMessage: makeEvent(),
        },
        storage: {
            local: makeArea(storage, onChanged, "local"),
            onChanged,
        },
        log,
    };
    if (session !== undefined) {
        chrome.storage.session = makeArea(session || {}, null, "session");
    }
    if (declarativeNetRequest) {
        chrome.declarativeNetRequest = {
            updateDynamicRules(update) {
                log.dnrCalls.push(update);
                if (chrome.declarativeNetRequest.fail)
                    return Promise.reject(new Error("dnr failed"));
                const removed = new Set(update.removeRuleIds || []);
                log.rules = log.rules.filter((rule) => !removed.has(rule.id));
                log.rules.push(...(update.addRules || []));
                return Promise.resolve();
            },
        };
    }
    if (alarms) {
        chrome.alarms = {
            onAlarm: makeEvent(),
            create(name, info) {
                log.alarmCalls.push(["create", name, info]);
                log.alarms.set(name, info);
                return Promise.resolve();
            },
            clear(name) {
                log.alarmCalls.push(["clear", name]);
                const had = log.alarms.delete(name);
                return Promise.resolve(had);
            },
        };
    }
    if (action) {
        chrome.action = {
            setBadgeText(details) {
                log.badge.text = details.text;
                log.badge.calls.push(details.text);
                return Promise.resolve();
            },
            setBadgeBackgroundColor(details) {
                log.badge.color = details.color;
                return Promise.resolve();
            },
        };
    }
    if (contextMenus) {
        chrome.contextMenus = {
            onClicked: makeEvent(),
            removeAll(callback) {
                log.menuCalls.push("removeAll");
                log.menus = [];
                Promise.resolve().then(callback);
            },
            create(properties, callback) {
                log.menuCalls.push(`create:${properties.id}`);
                log.menus.push(properties);
                Promise.resolve().then(callback);
            },
        };
    }
    if (commands) {
        chrome.commands = { onCommand: makeEvent() };
    }
    if (tabs) {
        chrome.tabs = {
            onRemoved: makeEvent(),
            get(tabId, callback) {
                Promise.resolve().then(() =>
                    callback(
                        tabUrls[tabId] === undefined
                            ? undefined
                            : { id: tabId, url: tabUrls[tabId] },
                    ),
                );
            },
            sendMessage(tabId, message, callback) {
                log.tabMessages.push({ tabId, message });
                if (callback) Promise.resolve().then(callback);
                return Promise.resolve();
            },
        };
    }
    return chrome;
}

// Lets queued promise callbacks run.
async function settle(rounds = 12) {
    for (let i = 0; i < rounds; i += 1) {
        await new Promise((resolve) => setImmediate(resolve));
    }
}

module.exports = { makeChrome, settle };
