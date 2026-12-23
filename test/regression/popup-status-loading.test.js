// The status pill must not say "Review" before the public feed has answered.
const assert = require("assert");
const { createPopup } = require("../popup/support/popup-harness");

const busy = (popup) => popup.$("public-status-link").getAttribute("aria-busy");

(async () => {
    const waiting = createPopup({ deferStatus: true });
    await waiting.open();
    assert.strictEqual(busy(waiting), "true");

    const answered = createPopup();
    await answered.open();
    assert.strictEqual(busy(answered), "false");
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
