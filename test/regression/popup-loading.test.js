// A switch whose saved value is unread must look neither on nor off, and must
// not be tappable yet.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { createPopup } = require("../popup/support/popup-harness");

const css = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "dist", "css", "popup.css"),
    "utf8",
);
assert.match(
    css,
    /input:disabled \+ \.track::before \{\s*transform: translateX\(7px\);/,
);

(async () => {
    const popup = createPopup();
    const inputs = () =>
        Object.values(popup.read("SETTING_INPUT_IDS")).map((id) => popup.$(id));
    const opening = popup.open();
    assert(inputs().every((input) => input.disabled));
    await opening;
    assert(inputs().every((input) => !input.disabled));
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
