// Page-side pause state. Lives in this module's closure only: no window key,
// nothing a page can read back. The isolated content script feeds it with
// GHOSTIFY_RUNTIME_STATE messages. Anything unclear means "not paused", so a
// malformed or missing message can never turn protection off.
import { FREE_PRIVACY_SETTING_KEYS } from "../settings/defaults.js";

export function createRuntimeState() {
    let paused = false;

    function isPaused() {
        return paused;
    }

    function isSuspended(feature) {
        if (!FREE_PRIVACY_SETTING_KEYS.includes(feature)) return false;
        return isPaused();
    }

    // Used by the policy provider: while paused every signal is released.
    function releases() {
        return isPaused();
    }

    function apply(data) {
        if (!data || typeof data !== "object") return false;
        paused = data.paused === true;
        return true;
    }

    function reset() {
        paused = false;
    }

    return {
        apply,
        reset,
        isPaused,
        isSuspended,
        releases,
    };
}

export const runtimeState = createRuntimeState();

// The isolated script refreshes storage asynchronously after a cache restore.
// Drop the previous document state before host pageshow handlers run.
if (typeof window !== "undefined") {
    window.addEventListener(
        "pageshow",
        (event) => {
            if (event.persisted) runtimeState.reset();
        },
        true,
    );
}

export function applyRuntimeState(data) {
    return runtimeState.apply(data);
}

export function isSuspended(feature) {
    return runtimeState.isSuspended(feature);
}

// Registered on the policy so Pro's resolver sees pause as an ordinary
// provider: `false` releases, `undefined` has no opinion.
export function runtimePolicyProvider(signal) {
    return runtimeState.releases(signal) ? false : undefined;
}
