// Basic "blur chats until hover". Off by default. One <style> element, only
// while the preference is on. Selectors are href-based, never class-based, so
// they survive Meta's frequent class renames. It only touches chat list rows.
const STYLE_ATTRIBUTE = "data-ghostify-blur";

const HOST_SELECTORS = [
    {
        domain: "instagram.com",
        selectors: ['a[href*="/direct/t/"]'],
    },
    {
        domain: "facebook.com",
        selectors: ['a[href*="/messages/t/"]', 'a[href*="/messages/e2ee/t/"]'],
    },
    {
        domain: "messenger.com",
        selectors: ['a[href^="/t/"]', 'a[href^="/e2ee/t/"]'],
    },
];

function isHost(hostname, domain) {
    return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function getBlurSelectors(hostname) {
    const host = String(hostname || "").toLowerCase();
    const entry = HOST_SELECTORS.find((item) => isHost(host, item.domain));
    return entry ? entry.selectors.slice() : [];
}

// "" when the host has no known chat list.
export function buildBlurCss(hostname) {
    const selectors = getBlurSelectors(hostname);
    if (!selectors.length) return "";
    const resting = selectors.join(",\n");
    const revealed = selectors
        .flatMap((selector) => [
            `${selector}:hover`,
            `${selector}:focus-visible`,
            `${selector}:focus-within`,
        ])
        .join(",\n");
    return (
        `${resting} {\n    filter: blur(6px);\n    transition: filter 120ms ease;\n}\n` +
        `${revealed} {\n    filter: none;\n}\n`
    );
}

export function createBlur(env) {
    let style = null;
    let waiting = false;

    function mount() {
        const css = buildBlurCss(env.hostname);
        if (!css) return;
        const doc = env.document;
        const parent = doc.documentElement || doc.head;
        if (!parent) {
            if (!waiting && typeof doc.addEventListener === "function") {
                waiting = true;
                doc.addEventListener("DOMContentLoaded", () => {
                    waiting = false;
                    if (enabled) mount();
                });
            }
            return;
        }
        style = doc.createElement("style");
        style.setAttribute(STYLE_ATTRIBUTE, "1");
        style.textContent = css;
        parent.appendChild(style);
    }

    let enabled = false;

    function setEnabled(value) {
        try {
            const next = value === true;
            if (next === enabled && (!next || style)) return;
            enabled = next;
            if (!enabled) {
                if (style && typeof style.remove === "function") style.remove();
                style = null;
                return;
            }
            if (!style) mount();
        } catch (e) {}
    }

    return { setEnabled, isMounted: () => style !== null };
}
