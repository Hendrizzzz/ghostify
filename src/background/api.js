// Small wrappers so every optional extension API is feature-checked and every
// failure is quiet. Firefox for Android has no commands or menus: calling
// into a missing API must be a silent no-op.

// Runs fn; swallows a throw or a rejected promise. Returns nothing.
export function safe(fn) {
    try {
        const result = fn();
        if (result && typeof result.catch === "function") {
            result.catch(() => {});
        }
    } catch (e) {}
}

export function storageGet(keys) {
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

export function storageSet(values) {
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

export function storageRemove(key) {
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
