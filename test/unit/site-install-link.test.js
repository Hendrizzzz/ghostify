const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const { buildSync } = require("esbuild");

// The site's install button: each visitor is sent to a store that works for
// them, or to the end card when Ghostify cannot run in their browser.
const root = path.resolve(__dirname, "..", "..");
const result = buildSync({
    entryPoints: [path.join(root, "site/src/lib/links.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
});
const compiled = new Module(__filename, module);
compiled._compile(result.outputFiles[0].text, __filename);
const { deviceOf, installLink } = compiled.exports;

const WEBKIT = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
const BLINK = "AppleWebKit/537.36 (KHTML, like Gecko)";
const CASES = [
    [
        `Mozilla/5.0 (Windows NT 10.0) ${BLINK} Chrome/150.0.0.0 Safari/537.36`,
        0,
        "desktop",
        "Add to Chrome",
    ],
    [
        `Mozilla/5.0 (Windows NT 10.0) ${BLINK} Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0`,
        10,
        "desktop",
        "Add to Edge",
    ],
    [
        "Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0",
        0,
        "desktop",
        "Add to Firefox",
    ],
    [
        `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${BLINK} Chrome/150.0.0.0 Safari/537.36`,
        0,
        "desktop",
        "Add to Chrome",
    ],
    [
        `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/19.0 Safari/605.1.15`,
        0,
        "safari",
        "Get Ghostify",
    ],
    [
        `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/19.0 Safari/605.1.15`,
        5,
        "ios",
        "Get Ghostify",
    ],
    [
        `Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) ${WEBKIT} CriOS/150 Mobile Safari/604.1`,
        5,
        "ios",
        "Get Ghostify",
    ],
    [
        `Mozilla/5.0 (Linux; Android 16) ${BLINK} Chrome/150.0.0.0 Mobile Safari/537.36`,
        5,
        "android",
        "Add to Firefox",
    ],
];

for (const [ua, touchPoints, device, label] of CASES) {
    assert.equal(deviceOf(ua, touchPoints), device, ua);
    assert.equal(installLink("", ua, touchPoints).label, label, ua);
}
assert.equal(installLink("", CASES[4][0], 0).href, "/#install");
