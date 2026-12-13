// Pause state shared by every world (background, isolated, main).
// A pause has no end time: it lasts until the user resumes. Pure functions
// only, so the same rules apply at decision time and in tests.
export const PAUSE_STORAGE_KEY = "ghostifyPause";

// Version 2 is the open-ended pause. Version 1 (timed 15m / 1h / 24h pauses
// from earlier builds) is not honored: a leftover timed pause reads as "not
// paused", so an update can never turn a short pause into an endless one.
export const PAUSE_VERSION = 2;

export const PAUSE_SOURCES = Object.freeze(["popup", "menu", "command"]);

function isPlainObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

// Returns a clean { v, startedAt, source } while Ghostify is paused, otherwise
// null. Missing, wrong type, or an older format = null (protection on).
export function normalizePause(raw) {
    if (!isPlainObject(raw)) return null;
    if (raw.v !== PAUSE_VERSION || raw.paused !== true) return null;
    return {
        v: PAUSE_VERSION,
        paused: true,
        startedAt:
            typeof raw.startedAt === "number" && Number.isInteger(raw.startedAt)
                ? raw.startedAt
                : null,
        source: PAUSE_SOURCES.includes(raw.source) ? raw.source : null,
    };
}

export function isPaused(raw) {
    return normalizePause(raw) !== null;
}

// True when the stored value is something other than a valid pause, such as
// a leftover timed pause. The background removes such a key.
export function isStalePause(raw) {
    return raw !== undefined && raw !== null && normalizePause(raw) === null;
}

export function createPause(source, now) {
    return {
        v: PAUSE_VERSION,
        paused: true,
        startedAt:
            typeof now === "number" && Number.isFinite(now) ? now : Date.now(),
        source: PAUSE_SOURCES.includes(source) ? source : "popup",
    };
}
