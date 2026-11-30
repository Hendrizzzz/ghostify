import { createTaps } from "./taps.js";
import { createPolicy } from "./policy.js";

// Module-scope holder so interceptors and network.js reach the active hooks
// without any page-visible global. Replaced once by startCoreGhost.
let active = { taps: createTaps(), policy: createPolicy() };

export function setActiveHooks(hooks) {
    active = {
        taps: (hooks && hooks.taps) || createTaps(),
        policy: (hooks && hooks.policy) || createPolicy(),
    };
    return active;
}

export function getTaps() {
    return active.taps;
}

export function getPolicy() {
    return active.policy;
}
