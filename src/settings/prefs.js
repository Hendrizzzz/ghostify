// Small extras that are not one of the six privacy toggles. They live under
// their own key so the popup's settings object stays exactly six keys.
export const GHOSTIFY_PREFS_STORAGE_KEY = "ghostifyPrefs";

export const DEFAULT_PREFS = Object.freeze({
    v: 1,
    warnBeforeReply: true,
    blurUntilHover: false,
});

export function normalizePrefs(raw) {
    const prefs = { ...DEFAULT_PREFS };
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return prefs;
    if (typeof raw.warnBeforeReply === "boolean")
        prefs.warnBeforeReply = raw.warnBeforeReply;
    if (typeof raw.blurUntilHover === "boolean")
        prefs.blurUntilHover = raw.blurUntilHover;
    return prefs;
}
