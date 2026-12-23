// Synthetic transport boundaries. No accounts, live sockets or page data.
// Run directly for the observation matrix. CI asserts only supported contracts.
const assert = require("node:assert/strict");
const {
    makeGhostPage,
    makeMessengerPatchPage,
    messengerBatchedSendWithReadReceipt,
    websocketSend,
    workerOutcome,
    portOutcome,
} = require("../helpers/regression-harness");

const [send, receipt] = JSON.parse(messengerBatchedSendWithReadReceipt).tasks;
const page = { hostname: "www.facebook.com", pathname: "/messages/t/111" };
const socketUrl = "wss://edge-chat.facebook.com/chat";
const observations = [];

for (const supported of [true, false]) {
    for (const padding of [256, 14000, 16000, 64000]) {
        for (const order of ["send-first", "send-last", "send-only"]) {
            const gap = { padding: "x".repeat(padding) };
            const tasks =
                order === "send-first"
                    ? [send, gap, receipt]
                    : order === "send-last"
                      ? [receipt, gap, send]
                      : [gap, send];
            const envelope = JSON.stringify({
                app_id: "2220391788200892",
                payload: JSON.stringify({
                    epoch_id: 123,
                    tasks,
                    version_id: "27029912679952307",
                }),
                request_id: 183,
                type: 3,
            });
            // An arbitrary prefix is a classifier probe, not a captured packet.
            const prefix = supported
                ? Buffer.from("{}\r\0")
                : Buffer.from([50, 128, 1, 0, 3, 97, 98, 99]);
            const input = Buffer.concat([prefix, Buffer.from(envelope)]);
            const { socket } = websocketSend(
                makeGhostPage(page),
                new Uint8Array(input),
                socketUrl,
            );
            assert.ok(socket.sent.length <= 1);
            const out = socket.sent[0];
            const text = out && new TextDecoder().decode(out);
            if (supported || order === "send-only") {
                assert.ok(text);
                const outer = JSON.parse(text.slice(prefix.length));
                const forwarded = JSON.parse(outer.payload).tasks;
                assert.deepEqual(
                    forwarded,
                    tasks.filter((task) => task !== receipt),
                );
                assert.equal(outer.request_id, 183);
            } else {
                observations.push([
                    "unknown-prefix",
                    order,
                    input.indexOf("send_message"),
                    !out
                        ? "held"
                        : text.includes("read_receipt")
                          ? "both"
                          : "rewritten",
                ]);
            }
        }
    }
}

const group = {
    label: "46",
    queue_name: "999",
    task_id: 1,
    payload: JSON.stringify({
        offline_threading_id: "synthetic",
        send_type: 1,
        message: { text: "synthetic" },
        sync_group: 1,
    }),
};
const typing = {
    command: "sendTypingIndicator",
    thread_id: "999",
    is_typing: true,
};
for (const surface of [
    page,
    { ...page, pathname: "/" },
    { ...page, pathname: "/", facebookMiniChatOpen: true },
]) {
    for (const transport of [workerOutcome, portOutcome]) {
        const mixed = { tasks: [group], ...typing };
        const observed = transport(makeMessengerPatchPage({}, surface), mixed);
        observations.push([
            transport.name,
            surface.pathname,
            !!surface.facebookMiniChatOpen,
            observed.postCount,
            observed.sanitized,
        ]);
        const disabled = transport(
            makeMessengerPatchPage({ msgTyping: false }, surface),
            mixed,
        );
        assert.deepEqual(disabled.post.message, mixed);
        const separate = transport(makeMessengerPatchPage({}, surface), {
            tasks: [
                group,
                {
                    label: "sendChatStateFromComposer",
                    queue_name: "999",
                    payload: JSON.stringify({
                        chatstate: "typing_indicator",
                        send_type: "typing",
                    }),
                },
            ],
        });
        assert.equal(separate.postCount, 1);
        assert.deepEqual(
            JSON.parse(JSON.stringify(separate.post.message.tasks)),
            [group],
        );
    }
    const w = makeGhostPage(surface);
    w.__GHOSTIFY_FACEBOOK_ROOT_NATIVE_UNTIL__ = Date.now() - 1;
    assert.strictEqual(w.document.hasFocus(), false);
    const events = [];
    for (const type of ["focus", "online", "visibilitychange"]) {
        const target = type === "visibilitychange" ? w.document : w;
        target.addEventListener(type, () => events.push(type));
        target.dispatchEvent({ type, target });
    }
    assert.ok(events.includes("online") && events.includes("visibilitychange"));
    observations.push([surface.pathname, events]);
}
if (process.env.GHOSTIFY_SHOW_SYNTHETIC_RESULTS === "1")
    console.log(JSON.stringify(observations));
