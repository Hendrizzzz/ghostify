// Page-side pause and let-through state. Lives in this module's closure only:
// no window key, nothing a page can read back. The isolated content script
// feeds it with GHOSTIFY_RUNTIME_STATE messages; every decision re-checks the
// clock and the current URL, so a late message or a missed timer cannot keep
// protection off.
import { FREE_PRIVACY_SETTING_KEYS } from "../settings/defaults.js";
import { clampPauseUntil } from "./pause.js";
import { getThreadKey, isThreadKey } from "./thread-key.js";

const SEEN_FEATURES = Object.freeze(["igSeen", "msgSeen"]);

// `env` is injected so unit tests can drive the clock and the URL.
export function createRuntimeState(env) {
    let pauseUntil = 0;
    let letThrough = null;

    function now() {
        return env.now();
    }

    function isPaused() {
        return pauseUntil > 0 && now() < pauseUntil;
    }

    // Seen is released only for the chat that was named, or, inside the
    // Messenger proxy frame (no thread id in its URL), while the tab-level
    // state is on. Anything unclear holds.
    function isLetThroughActive() {
        if (!letThrough) return false;
        try {
            if (env.isProxyFrame()) return true;
            const key = getThreadKey(env.getHref());
            return key !== null && key === letThrough.threadKey;
        } catch (e) {
            return false;
        }
    }

    function isSuspended(feature) {
        if (!FREE_PRIVACY_SETTING_KEYS.includes(feature)) return false;
        if (isPaused()) return true;
        return SEEN_FEATURES.includes(feature) && isLetThroughActive();
    }

    // Used by the policy provider; `ctx` is { platform, threadKey }.
    function releases(signal) {
        if (isPaused()) return true;
        return signal === "seen" && isLetThroughActive();
    }

    function apply(data) {
        if (!data || typeof data !== "object") return false;
        pauseUntil = clampPauseUntil(data.pauseUntil, now());
        const key = data.letThrough && data.letThrough.threadKey;
        letThrough = isThreadKey(key) ? { threadKey: key } : null;
        return true;
    }

    function reset() {
        pauseUntil = 0;
        letThrough = null;
    }

    return {
        apply,
        reset,
        isPaused,
        isLetThroughActive,
        isSuspended,
        releases,
    };
}

function isProxyFrameNow() {
    const hostname = String(window.location.hostname || "").toLowerCase();
    const pathname = String(window.location.pathname || "").toLowerCase();
    return (
        hostname === "www.fbsbx.com" && pathname.startsWith("/maw_proxy_page")
    );
}

export const runtimeState = createRuntimeState({
    now: () => Date.now(),
    getHref: () => window.location.href,
    isProxyFrame: isProxyFrameNow,
});

export function applyRuntimeState(data) {
    return runtimeState.apply(data);
}

export function isSuspended(feature) {
    return runtimeState.isSuspended(feature);
}

// Registered on the policy so Pro's resolver sees pause and let-through as
// ordinary providers: `false` releases, `undefined` has no opinion.
export function runtimePolicyProvider(signal) {
    return runtimeState.releases(signal) ? false : undefined;
}
