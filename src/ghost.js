import {
    KILLED_FEATURES,
    SETTINGS,
    isFacebookDotCom,
    isFacebookMessengerProxy,
    isMessengerDotCom,
    isInstagram,
    markSettingsReady,
} from "./config.js";
import { updatePatterns } from "./utils/network.js";
import { hookWebSocket } from "./core/interceptors/websocket.js";
import { hookFetch } from "./core/interceptors/fetch.js";
import { hookXHR } from "./core/interceptors/xhr.js";
import {
    applyAndReleaseFocus,
    hookVisibility,
} from "./core/interceptors/focus.js";
import { startFacebookProtection } from "./platforms/facebook.js";
import { startInstagramProtection } from "./platforms/instagram.js";
import { startMessengerProtection } from "./platforms/messenger.js";
import { traceMessengerHealth } from "./utils/debug.js";
import { setActiveHooks } from "./core/hooks.js";
import {
    applyRuntimeState,
    runtimePolicyProvider,
} from "./core/runtime-state.js";

export function startCoreGhost(options) {
    "use strict";
    const hooks = options && options.hooks;
    if (!(
        isInstagram ||
        isMessengerDotCom ||
        isFacebookDotCom ||
        isFacebookMessengerProxy
    ))
        return;
    if (window.__GHOSTIFY_GHOST_HOOKED__) return;
    window.__GHOSTIFY_GHOST_HOOKED__ = true;
    setActiveHooks(hooks).policy.add(runtimePolicyProvider);

    traceMessengerHealth("ghost.init", {
        world: "MAIN",
        readyState: document.readyState,
    });

    if (isFacebookDotCom && !isMessengerDotCom && window.top !== window) {
        traceMessengerHealth("facebook.child_frame_reduced", {
            reason: "network_hooks_only",
        });
    }

    window.postMessage(
        {
            type: "GHOSTIFY_SETTINGS_REQUEST",
            source: "GHOSTIFY_PAGE",
        },
        window.location.origin,
    );

    window.addEventListener("message", (event) => {
        if (event.source !== window) return;
        if (!event.data || event.data.source !== "GHOSTIFY_EXTENSION") return;

        if (event.data.type === "GHOSTIFY_CONFIG_UPDATE") {
            const CONFIG = event.data.config;
            updatePatterns(CONFIG?.patterns);
            applyAndReleaseFocus(() => updateKillSwitch(CONFIG?.killSwitch));
        }

        if (event.data.type === "GHOSTIFY_RUNTIME_STATE") {
            applyAndReleaseFocus(() => applyRuntimeState(event.data));
        }

        if (event.data.type === "GHOSTIFY_SETTINGS_UPDATE") {
            const settings = normalizeSettings(event.data.settings);
            if (settings) {
                applyAndReleaseFocus(() => Object.assign(SETTINGS, settings));
                markSettingsReady();
                traceMessengerHealth("settings.update", {
                    msgSeen: SETTINGS.msgSeen,
                    msgTyping: SETTINGS.msgTyping,
                });
            }
        }
    });

    hookWebSocket();
    if (
        isInstagram ||
        isMessengerDotCom ||
        isFacebookDotCom ||
        isFacebookMessengerProxy
    ) {
        hookVisibility();
    }
    hookFetch();
    hookXHR();

    startFacebookProtection();
    startMessengerProtection();
    startInstagramProtection();
}

function normalizeSettings(settings) {
    if (!settings || typeof settings !== "object") return null;

    const normalized = {};
    for (const key of Object.keys(SETTINGS)) {
        if (typeof settings[key] === "boolean") {
            normalized[key] = settings[key];
        }
    }

    return Object.keys(normalized).length ? normalized : null;
}

function updateKillSwitch(killSwitch) {
    KILLED_FEATURES.clear();
    if (!Array.isArray(killSwitch)) return;

    for (const feature of killSwitch) {
        if (
            typeof feature === "string" &&
            Object.prototype.hasOwnProperty.call(SETTINGS, feature)
        ) {
            KILLED_FEATURES.add(feature);
        }
    }
}
