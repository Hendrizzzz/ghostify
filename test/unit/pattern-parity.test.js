const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..", "..");
const packaged = JSON.parse(
    fs.readFileSync(path.join(root, "dist/config/patterns.json"), "utf8"),
).patterns;
const source = fs.readFileSync(path.join(root, "src/utils/network.js"), "utf8");
const literal = /const DEFAULT_PATTERNS = (\{[\s\S]*?\n\});/.exec(source);
assert.ok(literal, "network.js must declare DEFAULT_PATTERNS");
const defaults = vm.runInNewContext(`(${literal[1]})`);

// The package validator already compares patterns.json with FALLBACK_CONFIG.
const sorted = (list) =>
    Array.from(list, (pattern) => pattern.toLowerCase()).sort();
assert.deepStrictEqual(
    Object.keys(defaults).sort(),
    Object.keys(packaged).sort(),
);
for (const key of Object.keys(packaged)) {
    assert.deepStrictEqual(
        sorted(defaults[key]),
        sorted(packaged[key]),
        `${key} must match in patterns.json and network.js`,
    );
}
console.log("pattern parity tests passed");
