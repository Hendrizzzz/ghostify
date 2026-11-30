// "<platform>:<id>" for the chat open at `href`, or null when the page is not
// a single chat Ghostify can name. The id comes from the URL path only.
// Contract: Ghostify Pro uses the same function and the same output.
const ID_PATTERN = /^[A-Za-z0-9_.-]{1,100}$/;
const KEY_PATTERN = /^(instagram|messenger|facebook):[A-Za-z0-9_.-]{1,100}$/;

const ROUTES = [
    {
        platform: "instagram",
        domain: "instagram.com",
        path: /^\/direct\/t\/([^/]+)\/?$/,
    },
    {
        platform: "messenger",
        domain: "messenger.com",
        path: /^\/t\/([^/]+)\/?$/,
    },
    {
        platform: "messenger",
        domain: "messenger.com",
        path: /^\/e2ee\/t\/([^/]+)\/?$/,
    },
    {
        platform: "facebook",
        domain: "facebook.com",
        path: /^\/messages\/t\/([^/]+)\/?$/,
    },
    {
        platform: "facebook",
        domain: "facebook.com",
        path: /^\/messages\/e2ee\/t\/([^/]+)\/?$/,
    },
];

function isHost(hostname, domain) {
    return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function getThreadKey(href) {
    try {
        if (typeof href !== "string" || href.length > 2048) return null;
        const url = new URL(href);
        if (url.protocol !== "https:") return null;
        const hostname = url.hostname.toLowerCase();
        for (const route of ROUTES) {
            if (!isHost(hostname, route.domain)) continue;
            const match = route.path.exec(url.pathname);
            if (match && ID_PATTERN.test(match[1])) {
                return `${route.platform}:${match[1]}`;
            }
        }
    } catch (e) {}
    return null;
}

export function isThreadKey(value) {
    return typeof value === "string" && KEY_PATTERN.test(value);
}
