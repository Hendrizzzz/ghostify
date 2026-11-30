import { DEFAULT_PRIVACY_SETTINGS } from "./settings/defaults.js";
import { isSuspended } from "./core/runtime-state.js";

export const SETTINGS = { ...DEFAULT_PRIVACY_SETTINGS };

export const KILLED_FEATURES = new Set();
export let SETTINGS_READY = false;

const hostname = window.location.hostname.toLowerCase();
const pathname = window.location.pathname.toLowerCase();

function isHost(domain) {
    return hostname === domain || hostname.endsWith(`.${domain}`);
}

export const isFacebookDotCom = isHost("facebook.com");
export const isMessengerDotCom = isHost("messenger.com");
export const isFacebookMessengerProxy =
    hostname === "www.fbsbx.com" && pathname.startsWith("/maw_proxy_page");
export const isMessenger =
    isFacebookDotCom || isMessengerDotCom || isFacebookMessengerProxy;
export const isInstagram = isHost("instagram.com");

// Pause and let-through share this choke point with the kill switch, so every
// guard that asks isKilled() honors them without per-site edits.
export function isKilled(feature) {
    return KILLED_FEATURES.has(feature) || isSuspended(feature);
}

export function markSettingsReady() {
    SETTINGS_READY = true;
}
