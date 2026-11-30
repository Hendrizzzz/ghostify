// "Replying may show Seen in this chat." One quiet note above the composer the
// first time you type in a chat on this page load. It never blocks typing or
// sending, never reads message text, and stores nothing (the "already warned"
// list is memory only). If anything is unclear, it shows nothing.
import { getThreadKey } from "../core/thread-key.js";

export const DEFAULT_REPLY_WARNING_TEXT =
    "Replying may show Seen in this chat.";
export const REPLY_WARNING_MS = 7000;
const COMPOSER_SELECTOR = '[contenteditable="true"][role="textbox"]';
const ROUTE_CHECK_MS = 250;

// env: { document, getHref, getState, getText, prefersDark,
//        setTimeout, clearTimeout, setInterval, clearInterval }
// getState() returns { prefs, paused, letThroughKey, settings }.
export function createReplyWarning(env) {
    const warned = new Set();
    let note = null;

    function shouldWarn() {
        const state = env.getState();
        if (!state || !state.prefs || state.prefs.warnBeforeReply !== true)
            return null;
        if (state.paused) return null;
        const key = getThreadKey(env.getHref());
        if (!key) return null;
        const settings = state.settings || {};
        const seenProtected = key.startsWith("instagram:")
            ? settings.igSeen === true
            : settings.msgSeen === true;
        if (!seenProtected) return null;
        if (state.letThroughKey === key) return null;
        if (warned.has(key)) return null;
        return key;
    }

    function findComposer(target) {
        if (!target || typeof target.closest !== "function") return null;
        return target.closest(COMPOSER_SELECTOR);
    }

    function hide() {
        if (!note) return;
        const current = note;
        note = null;
        try {
            env.clearTimeout(current.timer);
            env.clearInterval(current.watch);
            if (current.composer && current.onBlur)
                current.composer.removeEventListener(
                    "focusout",
                    current.onBlur,
                );
            if (current.host && typeof current.host.remove === "function")
                current.host.remove();
        } catch (e) {}
    }

    function show(key, composer) {
        const rect = composer.getBoundingClientRect();
        if (!rect || !(rect.width > 0)) return;
        const doc = env.document;
        const dark = !!env.prefersDark();
        const host = doc.createElement("div");
        const shadow = host.attachShadow({ mode: "closed" });
        const bubble = doc.createElement("div");
        bubble.setAttribute("role", "status");
        bubble.setAttribute("aria-live", "polite");
        bubble.textContent = env.getText() || DEFAULT_REPLY_WARNING_TEXT;
        bubble.style.cssText =
            "font:13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;" +
            "padding:6px 10px;border-radius:8px;border:1px solid " +
            (dark ? "#4b5563" : "#d1d5db") +
            ";background:" +
            (dark ? "#1f2937" : "#f3f4f6") +
            ";color:" +
            (dark ? "#e5e7eb" : "#374151") +
            ";box-shadow:0 1px 4px rgba(0,0,0,0.18);max-width:320px;";
        shadow.appendChild(bubble);
        host.style.cssText =
            "position:fixed;z-index:2147483647;pointer-events:none;" +
            `left:${Math.max(8, Math.round(rect.left))}px;` +
            `top:${Math.max(8, Math.round(rect.top) - 8)}px;` +
            "transform:translateY(-100%);";
        (doc.documentElement || doc.body).appendChild(host);

        const onBlur = () => hide();
        composer.addEventListener("focusout", onBlur);
        note = {
            host,
            composer,
            onBlur,
            key,
            timer: env.setTimeout(hide, REPLY_WARNING_MS),
            watch: env.setInterval(() => {
                if (getThreadKey(env.getHref()) !== key) hide();
            }, ROUTE_CHECK_MS),
        };
        warned.add(key);
    }

    function isPrintableKey(event) {
        return (
            typeof event.key === "string" &&
            event.key.length === 1 &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey
        );
    }

    function onEdit(event) {
        try {
            if (note) {
                // Sending (Enter without Shift) ends the note.
                if (
                    event.type === "keydown" &&
                    event.key === "Enter" &&
                    !event.shiftKey
                )
                    hide();
                return;
            }
            if (event.type === "keydown" && !isPrintableKey(event)) return;
            const composer = findComposer(event.target);
            if (!composer) return;
            const key = shouldWarn();
            if (!key) return;
            show(key, composer);
        } catch (e) {}
    }

    function start() {
        try {
            env.document.addEventListener("input", onEdit, true);
            env.document.addEventListener("keydown", onEdit, true);
        } catch (e) {}
    }

    function stop() {
        hide();
        try {
            env.document.removeEventListener("input", onEdit, true);
            env.document.removeEventListener("keydown", onEdit, true);
        } catch (e) {}
    }

    return { start, stop, hide, onEdit, isVisible: () => note !== null };
}
