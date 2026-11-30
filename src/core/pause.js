// Pause state shared by every world (background, isolated, main).
// Pure functions only: callers pass the clock, so the same rules apply
// at decision time and in tests.
export const PAUSE_STORAGE_KEY = "ghostifyPause";
export const PAUSE_ALARM_NAME = "ghostify-pause-end";

export const PAUSE_DURATIONS = Object.freeze({
    "15m": 15 * 60 * 1000,
    "1h": 60 * 60 * 1000,
    "24h": 24 * 60 * 60 * 1000,
});

export const PAUSE_SOURCES = Object.freeze(["popup", "menu", "command"]);

// A stored `until` further away than the longest pause plus this slack is
// treated as invalid, so a bad write can never pause Ghostify "forever".
export const PAUSE_MAX_AHEAD_MS = PAUSE_DURATIONS["24h"] + 5 * 60 * 1000;

function clock(now) {
    return typeof now === "number" && Number.isFinite(now) ? now : Date.now();
}

function isPlainObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

// Returns a clean { v, until, startedAt, duration, source } while the pause is
// active, otherwise null. Missing, wrong type, expired, or too far away = null.
export function normalizePause(raw, now) {
    if (!isPlainObject(raw)) return null;
    const current = clock(now);
    const until = raw.until;
    if (typeof until !== "number" || !Number.isInteger(until)) return null;
    if (!(current < until)) return null;
    if (until > current + PAUSE_MAX_AHEAD_MS) return null;
    return {
        v: 1,
        until,
        startedAt:
            typeof raw.startedAt === "number" && Number.isInteger(raw.startedAt)
                ? raw.startedAt
                : null,
        duration: Object.prototype.hasOwnProperty.call(
            PAUSE_DURATIONS,
            raw.duration,
        )
            ? raw.duration
            : null,
        source: PAUSE_SOURCES.includes(raw.source) ? raw.source : null,
    };
}

export function isPausedAt(raw, now) {
    return normalizePause(raw, now) !== null;
}

// True when the stored value has a usable `until` that is already past.
// The background removes such a key; readers never have to wait for that.
export function isExpiredPause(raw, now) {
    if (!isPlainObject(raw)) return false;
    const until = raw.until;
    if (typeof until !== "number" || !Number.isInteger(until)) return false;
    return !(clock(now) < until);
}

// Accepts an `until` for the engine only inside (now, now + max]. Else 0.
export function clampPauseUntil(until, now) {
    return normalizePause({ until }, now) ? until : 0;
}

export function createPause(duration, source, now) {
    if (!Object.prototype.hasOwnProperty.call(PAUSE_DURATIONS, duration))
        return null;
    const startedAt = clock(now);
    return {
        v: 1,
        until: startedAt + PAUSE_DURATIONS[duration],
        startedAt,
        duration,
        source: PAUSE_SOURCES.includes(source) ? source : "popup",
    };
}
