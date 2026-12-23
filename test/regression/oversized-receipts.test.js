// A receipt must be held however large its task batch is, and a send must
// never be held or altered because it sits in a large one.
const assert = require("assert");
const {
    makeGhostPage,
    xhrSend,
    messengerReadReceipt,
    messengerBatchedSendWithReadReceipt,
} = require("../helpers/regression-harness");

const URL = "https://www.messenger.com/ls_req";
const PAD = "x".repeat(20000);
const batch = JSON.parse(messengerReadReceipt);
const receipt = batch.tasks[0];
const send = JSON.parse(messengerBatchedSendWithReadReceipt).tasks[0];
const text = (value) => JSON.stringify(value);
const lateReceipts = [
    text({ pad: PAD, ...batch }),
    text({ ...batch, tasks: [{ pad: PAD, ...receipt }] }),
];
const form = (payload) => {
    const body = new FormData();
    body.append("payload", payload);
    return body;
};
const encodings = [
    (value) => value,
    form,
    (value) => new URLSearchParams({ payload: value }).toString(),
];
const post = async (body, settings) => {
    const page = makeGhostPage({ FormData }, settings);
    await page.fetch(URL, { method: "POST", body });
    return { page, calls: page.fetchCalls };
};

async function testLateReceiptsAreHeld() {
    for (const value of lateReceipts) {
        for (const encode of encodings) {
            const body = encode(value);
            const { page, calls } = await post(body);
            assert.strictEqual(calls.length, 0, "fetch");
            assert.strictEqual(
                xhrSend(page, body, URL).xhr.sent === body,
                false,
            );
            page.navigator.sendBeacon(URL, body);
            assert.strictEqual(page.beaconCalls.length, 0, "beacon");
        }
    }
}

async function testSwitchOffStaysNative() {
    for (const value of lateReceipts) {
        const { calls } = await post(value, {
            msgSeen: false,
            msgTyping: false,
        });
        assert.strictEqual(calls[0].init.body, value);
    }
}

async function testSendsSurvive() {
    const long = { ...send, pad: PAD };
    for (const tasks of [
        [long],
        [long, receipt],
        [send, { pad: PAD, ...receipt }],
    ]) {
        const { calls } = await post(text({ ...batch, tasks }));
        assert.strictEqual(calls.length, 1, "the send goes out");
        const kept = JSON.parse(calls[0].init.body).tasks;
        assert.deepStrictEqual(
            kept.map((task) => task.label),
            ["send_message"],
        );
    }
    // A send after the prefix, behind padding, is not mistaken for a receipt.
    const late = text({ pad: PAD, ...batch, tasks: [send] });
    assert.strictEqual((await post(late)).calls[0].init.body, late);
}

async function testOtherContentIsNeverHeld() {
    // A task that is neither a receipt nor typing keeps the whole batch native.
    const other = text({
        pad: PAD,
        tasks: [receipt, { label: "synthetic_other", payload: {} }],
    });
    assert.strictEqual((await post(other)).calls.length, 1);
    // Holding a form with a file would drop the file.
    const body = form(lateReceipts[0]);
    body.append("upload", new Blob(["synthetic"]), "example.txt");
    assert.strictEqual((await post(body)).calls.length, 1);
}

(async () => {
    await testLateReceiptsAreHeld();
    await testSwitchOffStaysNative();
    await testSendsSurvive();
    await testOtherContentIsNeverHeld();
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
