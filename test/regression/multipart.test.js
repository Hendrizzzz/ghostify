const assert = require("assert");
const {
    makeGhostPage,
    xhrSend,
    messengerBatchedSendWithReadReceipt,
    messengerReadReceipt,
} = require("../helpers/regression-harness");

async function testMultipart() {
    const page = makeGhostPage({ FormData });
    const url = "https://www.messenger.com/ls_req";
    const body = new FormData();
    body.append("tag", "a");
    body.append("payload", messengerBatchedSendWithReadReceipt);
    body.append("upload", new Blob(["synthetic"]), "example.txt");
    body.append("tag", "b");
    body.append("caption", messengerBatchedSendWithReadReceipt);
    await page.fetch(url, { method: "POST", body });
    assert.strictEqual(page.fetchCalls.length, 1);
    const sent = page.fetchCalls[0].init.body;
    assert.ok(sent instanceof FormData);
    assert.deepStrictEqual(
        JSON.parse(sent.get("payload")).tasks.map((task) => task.label),
        ["send_message"],
    );
    assert.deepStrictEqual([...sent.keys()], [...body.keys()]);
    assert.deepStrictEqual(sent.getAll("tag"), ["a", "b"]);
    assert.strictEqual(sent.get("upload"), body.get("upload"));
    assert.strictEqual(
        sent.get("caption"),
        messengerBatchedSendWithReadReceipt,
    );
    assert.strictEqual(
        body.get("payload"),
        messengerBatchedSendWithReadReceipt,
    );
    const xhr = xhrSend(page, body, url);
    page.navigator.sendBeacon(url, body);
    for (const data of [xhr.xhr.sent, page.beaconCalls[0].data]) {
        assert.strictEqual(data.get("payload"), sent.get("payload"));
        assert.strictEqual(data.get("upload"), body.get("upload"));
    }
    const native = makeGhostPage({ FormData, Request });
    const req = new Request(url, {
        method: "POST",
        body,
        headers: { "X-Test": "original" },
    });
    for (const init of [
        undefined,
        { headers: { "X-Test": "override" }, credentials: "omit" },
    ]) {
        await native.fetch(req, init);
        const call = native.fetchCalls.at(-1);
        const result = new Request(call.input, call.init);
        assert.strictEqual(
            result.headers.get("x-test"),
            init ? "override" : "original",
        );
        if (init) {
            assert.strictEqual(result.credentials, "omit");
            assert.strictEqual({ ...call.init }.credentials, "omit");
        }
        const form = await result.formData();
        assert.strictEqual(form.get("payload"), sent.get("payload"));
        assert.deepStrictEqual([...form.keys()], [...body.keys()]);
        assert.strictEqual(form.get("upload").name, "example.txt");
        assert.strictEqual(await form.get("upload").text(), "synthetic");
        assert.strictEqual(
            form.get("caption"),
            messengerBatchedSendWithReadReceipt,
        );
    }
    assert.strictEqual(req.bodyUsed, false);
    const malformed = new Request(url, {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=absent" },
        body: messengerReadReceipt,
    });
    await native.fetch(malformed);
    assert.strictEqual(
        native.fetchCalls.length,
        2,
        "malformed multipart still receives text inspection",
    );
    const split = new FormData();
    split.append("payload", messengerReadReceipt);
    split.append("payload", messengerBatchedSendWithReadReceipt);
    await native.fetch(url, { method: "POST", body: split });
    assert.deepStrictEqual(
        native.fetchCalls.at(-1).init.body.getAll("payload"),
        [sent.get("payload")],
    );
    const disabled = makeGhostPage(
        { FormData },
        { msgSeen: false, msgTyping: false },
    );
    await disabled.fetch(url, { method: "POST", body });
    assert.strictEqual(disabled.fetchCalls[0].init.body, body);
    const receipt = new FormData();
    receipt.append("payload", messengerReadReceipt);
    await page.fetch(url, { method: "POST", body: receipt });
    assert.strictEqual(page.fetchCalls.length, 1, "standalone receipt held");
    const large = new FormData();
    large.append("caption", "x".repeat(16000));
    large.append("payload", messengerReadReceipt);
    await page.fetch(url, { method: "POST", body: large });
    assert.strictEqual(
        page.fetchCalls.length,
        1,
        "receipt after a long caption held",
    );
    await disabled.fetch(url, { method: "POST", body: large });
    assert.strictEqual(disabled.fetchCalls.at(-1).init.body, large);
    large.set("payload", messengerBatchedSendWithReadReceipt);
    await native.fetch(url, { method: "POST", body: large });
    const forwarded = native.fetchCalls.at(-1).init.body;
    assert.strictEqual(forwarded.get("caption"), large.get("caption"));
    assert.strictEqual(forwarded.get("payload"), sent.get("payload"));
    const plain = new FormData();
    plain.append("caption", "synthetic");
    await page.fetch(url, { method: "POST", body: plain });
    assert.strictEqual(page.fetchCalls[1].init.body, plain);
}

testMultipart().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
