// Keeps everything the background owns in step with the stored pause:
// the alarm that ends it, the toolbar badge, and the declarativeNetRequest
// rules. One function does all of it (`reconcile`) and it runs on every worker
// start, browser start, install, alarm, and storage change, so a sleeping
// service worker or a browser restart cannot leave rules off.
import {
    PAUSE_ALARM_NAME,
    PAUSE_STORAGE_KEY,
    createPause,
    isExpiredPause,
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
const MAX_TIMER_MS = 2147483647;

export function createPauseController(options = {}) {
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
        // Best effort while the worker is awake. The alarm is the real timer
        // and reconcile on the next worker start is the safety net.
        if (!pause || typeof setTimeout !== "function") return;
        const wait = Math.min(
            Math.max(pause.until - now(), 0) + 50,
            MAX_TIMER_MS,
        );
        timer = setTimeout(() => {
            timer = null;
            reconcile();
        }, wait);
        // Node (tests) must not stay alive for this timer; browsers return a number.
        if (timer && typeof timer.unref === "function") timer.unref();
    }

    function syncAlarm(pause) {
        if (!chrome.alarms) return;
        if (pause) {
            safe(() =>
                chrome.alarms.create(PAUSE_ALARM_NAME, { when: pause.until }),
            );
        } else {
            safe(() => chrome.alarms.clear(PAUSE_ALARM_NAME));
        }
    }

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

    // Removes the key only when it still holds the same, already-past `until`.
    async function removeIfStillExpired(until) {
        const again = await storageGet([PAUSE_STORAGE_KEY]);
        const raw = again[PAUSE_STORAGE_KEY];
        if (raw && raw.until === until && isExpiredPause(raw, now())) {
            await storageRemove(PAUSE_STORAGE_KEY);
        }
    }

    async function run() {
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
            pause = normalizePause(raw, now());
            if (!pause && isExpiredPause(raw, now())) {
                await removeIfStillExpired(raw.until);
            }
        } catch (e) {
            // Unreadable storage: treat as not paused (protection on).
            pause = null;
        }
        // Each step is independent: a failing alarm or badge call must never
        // stop the rules from coming back.
        try {
            await syncDynamicPrivacyRules(settings, pause !== null);
        } catch (e) {}
        try {
            syncAlarm(pause);
            syncBadge(pause);
            scheduleTimer(pause);
        } catch (e) {}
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

    // The keyboard command: paused -> resume, otherwise pause for one hour.
    async function toggle(source) {
        if (await current()) {
            await resume();
            return null;
        }
        return start("1h", source);
    }

    return { reconcile, handleAlarm, start, resume, toggle, current };
}
