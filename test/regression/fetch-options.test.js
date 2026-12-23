const assert = require("assert");
const {
    makeMessengerPage,
    makeGhostPage,
    messengerBatchedSendWithReadReceipt,
    messengerReadReceipt,
} = require("../helpers/regression-harness");

async function testRequestOverrides() {
    const page = makeMessengerPage();
    const request = new page.Request("/ls_req", {
        method: "POST",
        body: messengerBatchedSendWithReadReceipt,
    });
    const controller = new AbortController();
    const options = Object.freeze({
        signal: controller.signal,
        credentials: "omit",
        headers: { "X-Test": "synthetic" },
        redirect: "error",
    });
    await page.fetch(request, options);
    assert.strictEqual(page.fetchCalls.length, 1);
    const { input, init } = page.fetchCalls[0];
    assert.deepStrictEqual(
        JSON.parse(input.body).tasks.map((task) => task.label),
        ["send_message"],
    );
    assert.strictEqual(request.body, messengerBatchedSendWithReadReceipt);
    assert.deepStrictEqual(init, options);
    controller.abort();
    assert.strictEqual(init.signal.aborted, true);
}

async function testNativeRequestOptions() {
    const page = makeGhostPage({ Request });
    const body = messengerBatchedSendWithReadReceipt;
    const request = new Request("https://www.messenger.com/ls_req", {
        method: "POST",
        body,
    });
    for (const explicitBody of [false, true]) {
        const controller = new AbortController();
        class Options {
            #credentials = "omit";
            get credentials() {
                return this.#credentials;
            }
            redirect = "error";
            headers = { "X-Test": "synthetic" };
        }
        const options = new Options();
        Object.defineProperty(options, "signal", { value: controller.signal });
        if (explicitBody) options.body = body;
        Object.freeze(options);
        await page.fetch(request, options);
        const { input, init } = page.fetchCalls.at(-1);
        assert.ok("signal" in init);
        assert.ok("credentials" in init);
        const forwarded = new Request(input, init);
        assert.strictEqual(forwarded.credentials, "omit");
        assert.strictEqual(forwarded.redirect, "error");
        assert.strictEqual(forwarded.headers.get("X-Test"), "synthetic");
        assert.deepStrictEqual(
            (await forwarded.json()).tasks.map((task) => task.label),
            ["send_message"],
        );
        controller.abort();
        assert.strictEqual(forwarded.signal.aborted, true);
    }
    assert.strictEqual(page.fetchCalls.length, 2);
}

async function testRequestMetadata() {
    const url = "https://www.messenger.com/ls_req";
    const page = makeGhostPage({ Request, Blob });
    const body = messengerBatchedSendWithReadReceipt;
    const make = (value) =>
        new Request(url, {
            method: "POST",
            body: value,
            referrerPolicy: "no-referrer",
            referrer: "",
        });
    const differences = [];
    for (const [label, input, init] of [
        ["null", make(body), { body: null, headers: { "X-Test": "1" } }],
        [
            "blob",
            url,
            {
                method: "POST",
                body: new Blob([body], { type: "application/json" }),
            },
        ],
        ["binary", make(new TextEncoder().encode(body)), undefined],
        ["request", make(body), undefined],
    ]) {
        const expected = new Request(
            input instanceof Request ? input.clone() : input,
            init,
        );
        await page.fetch(input, init);
        const call = page.fetchCalls.at(-1);
        const actual = new Request(call.input, call.init);
        for (const key of ["referrerPolicy", "referrer"]) {
            if (expected[key] !== actual[key])
                differences.push([label, key, expected[key], actual[key]]);
        }
        const type = (r) => r.headers.get("content-type");
        if (type(expected) !== type(actual))
            differences.push([label, "type", type(expected), type(actual)]);
        assert.deepStrictEqual(
            (await actual.json()).tasks.map((t) => t.label),
            ["send_message"],
        );
    }
    const signal = AbortSignal.abort();
    try {
        await page.fetch(url, {
            method: "POST",
            body: messengerReadReceipt,
            signal,
        });
        differences.push("aborted receipt resolved");
    } catch (error) {
        assert.strictEqual(error, signal.reason);
    }
    assert.strictEqual(page.fetchCalls.length, 4);
    assert.deepStrictEqual(differences, []);
}

async function testFailedReconstruction() {
    class RejectCopy extends Request {
        constructor(input, options) {
            if (options?.body !== messengerBatchedSendWithReadReceipt)
                throw new Error("simulated reconstruction failure");
            super(input, options);
        }
    }
    const page = makeGhostPage({ Request: RejectCopy });
    const request = new RejectCopy("https://www.messenger.com/ls_req", {
        method: "POST",
        referrer: "",
        referrerPolicy: "no-referrer",
        body: messengerBatchedSendWithReadReceipt,
    });
    await page.fetch(request);
    assert.strictEqual(page.fetchCalls.length, 1);
    const { input, init } = page.fetchCalls[0];
    assert.strictEqual(String(init), "[object Object]");
    assert.strictEqual(typeof init.hasOwnProperty, "function");
    const forwarded = new Request(input, init);
    assert.strictEqual(forwarded.referrer, "");
    assert.strictEqual(forwarded.referrerPolicy, "no-referrer");
    assert.deepStrictEqual(
        (await forwarded.json()).tasks.map((task) => task.label),
        ["send_message"],
    );
}

testRequestOverrides()
    .then(testFailedReconstruction)
    .then(testRequestMetadata)
    .then(testNativeRequestOptions)
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    });
