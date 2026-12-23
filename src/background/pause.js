// Keeps everything the background owns in step with the stored pause: the
// toolbar badge and the declarativeNetRequest rules. One function does all of
// it (`reconcile`) and it runs on every worker start, browser start, install,
// and storage change, so a sleeping service worker or a browser restart cannot
// leave the rules or the badge out of step.
import {
    PAUSE_STORAGE_KEY,
    createPause,
    isStalePause,
    normalizePause,
} from "../core/pause.js";
import {
    GHOSTIFY_SETTINGS_STORAGE_KEY,
    normalizePrivacySettings,
} from "../settings/storage.js";
import { safe, storageGet, storageRemove, storageSet } from "./api.js";
import { syncDynamicPrivacyRules } from "./rules.js";

export const PAUSE_BADGE_TEXT = "II";
export const PAUSE_BADGE_COLOR = "#6b7280";

// Earlier builds ended timed pauses with this alarm. It is cleared once so an
// old alarm cannot linger after an update.
const LEGACY_PAUSE_ALARM_NAME = "ghostify-pause-end";

export function createPauseController(options = {}) {
    const now = options.now || (() => Date.now());
    let chain = Promise.resolve();

    function syncBadge(pause) {
        if (!chrome.action || !chrome.action.setBadgeText) return;
        safe(() =>
            chrome.action.setBadgeText({ text: pause ? PAUSE_BADGE_TEXT : "" }),
        );
        if (pause && chrome.action.setBadgeBackgroundColor) {
            safe(() =>
                chrome.action.setBadgeBackgroundColor({
                    color: PAUSE_BADGE_COLOR,
                }),
            );
        }
    }

    function clearLegacyAlarm() {
        if (!chrome.alarms || !chrome.alarms.clear) return;
        safe(() => chrome.alarms.clear(LEGACY_PAUSE_ALARM_NAME));
    }

    // Reads the key again and removes it only if it is still not a valid
    // pause, so a Pause written in the meantime is never deleted.
    async function removeIfStillStale() {
        const again = await storageGet([PAUSE_STORAGE_KEY]);
        if (isStalePause(again[PAUSE_STORAGE_KEY])) {
            await storageRemove(PAUSE_STORAGE_KEY);
        }
    }

    async function run(canRetry) {
        let pause = null;
        let settings = normalizePrivacySettings(undefined);
        try {
            const result = await storageGet([
                GHOSTIFY_SETTINGS_STORAGE_KEY,
                PAUSE_STORAGE_KEY,
            ]);
            settings = normalizePrivacySettings(
                result[GHOSTIFY_SETTINGS_STORAGE_KEY],
            );
            const raw = result[PAUSE_STORAGE_KEY];
            pause = normalizePause(raw);
            if (!pause && isStalePause(raw)) {
                await removeIfStillStale();
            }
        } catch (e) {
            // Unreadable storage: treat as not paused (protection on).
            pause = null;
        }
        // Each step is independent: a failing badge call must never stop the
        // rules from coming back.
        try {
            await syncDynamicPrivacyRules(settings, pause !== null);
        } catch (e) {
            // Retry once with fresh storage. A concurrent pause or settings
            // change must supersede the failed request.
            if (canRetry) return run(false);
        }
        try {
            syncBadge(pause);
            clearLegacyAlarm();
        } catch (e) {}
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

    // The keyboard command: paused -> resume, otherwise pause.
    // Serialize the read and write together. Two shortcuts can arrive before
    // the first storage read finishes. Reconciliation has its own queue.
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
