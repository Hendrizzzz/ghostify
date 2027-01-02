const assert = require("assert");
const {
    makeGhostPage,
    fetchOutcomeAt,
    xhrSendAt,
} = require("../helpers/regression-harness");

const FB = "https://www.facebook.com/api/graphql/";
const IG = "https://www.instagram.com/api/graphql";

const facebook = (settings) =>
    makeGhostPage(
        { hostname: "www.facebook.com", pathname: "/groups/1/", FormData },
        settings,
    );
const instagram = () =>
    makeGhostPage({
        hostname: "www.instagram.com",
        pathname: "/direct/t/1/",
        FormData,
    });

function graphql(name, variables) {
    return new URLSearchParams({
        fb_api_req_friendly_name: name,
        variables: JSON.stringify(variables),
        doc_id: "5",
    });
}

const post = (text, name = "ComposerStoryCreateMutation") =>
    graphql(name, {
        input: {
            composer_entry_point: "inline_composer",
            message: { ranges: [], text },
            actor_id: "1",
        },
    });

function toForm(params) {
    const form = new FormData();
    for (const [key, value] of params) form.append(key, value);
    return form;
}

async function testFacebookPostsAreSent() {
    for (const text of [
        "I am composing a song",
        "Is this leaf decomposing?",
        'She said "composing", then left\\',
        "typing_status & chat_state = 100%",
    ]) {
        for (const name of [
            "ComposerStoryCreateMutation",
            "ComposerStoryEditMutation",
        ]) {
            const params = post(text, name);
            for (const body of [params.toString(), params, toForm(params)]) {
                const page = facebook();
                assert.strictEqual(
                    await fetchOutcomeAt(page, FB, body),
                    "allowed",
                    `${name}: ${text}`,
                );
                assert.strictEqual(page.fetchCalls[0].init.body, body);
            }
            const body = params.toString();
            const { xhr } = xhrSendAt(facebook(), FB, body, "POST");
            assert.strictEqual(xhr.sent, body, "the post is sent unchanged");
        }
    }
}

async function testInstagramTextIsSent() {
    for (const text of [
        "call mark_read first",
        "hey, use is_typing here",
        "hey, markasseen",
    ]) {
        const dm = graphql("IGDirectTextSendMutation", {
            thread_id: "2",
            text: { sensitive_string_value: text },
        }).toString();
        assert.strictEqual(
            await fetchOutcomeAt(instagram(), IG, dm),
            "allowed",
            text,
        );
        for (const field of ["comment_text", "caption"]) {
            assert.strictEqual(
                await fetchOutcomeAt(
                    instagram(),
                    "https://www.instagram.com/api/v1/web/comments/1/add/",
                    new URLSearchParams({
                        thread_id: "2",
                        [field]: text,
                        doc_id: "5",
                    }).toString(),
                ),
                "allowed",
                `${field}: ${text}`,
            );
        }
    }
}

// Blanking the user's words must never hide a real signal beside them.
async function testRealSignalsStayHeld() {
    const thread = { thread_id: "2", text: "composing mark_read" };
    for (const [name, variables, expected] of [
        ["MessengerTypingMutation", { ...thread, is_typing: true }],
        ["MessengerTypingMutation", { ...thread, state: "composing" }],
        ["SendChatStateMutation", { ...thread, chat_state: "composing" }],
        ["MarkThreadReadMutation", { ...thread, mark_read: true }],
        [
            "LSMutation",
            {
                thread_id: "2",
                message: JSON.stringify({ chat_state: "composing" }),
            },
        ],
    ]) {
        const params = graphql(name, variables);
        for (const body of [params.toString(), params, toForm(params)]) {
            assert.strictEqual(
                await fetchOutcomeAt(facebook(), FB, body),
                "blocked",
                `${name} ${JSON.stringify(variables)}`,
            );
        }
    }
    for (const [name, variables] of [
        ["IGDSendTypingMutation", { ...thread, is_typing: true }],
        ["useIGDMarkThreadAsReadMutation", thread],
        ["PolarisDirectMarkAsSeenMutation", thread],
    ]) {
        assert.notStrictEqual(
            await fetchOutcomeAt(
                instagram(),
                IG,
                graphql(name, variables).toString(),
            ),
            "allowed",
            name,
        );
    }
    assert.notStrictEqual(
        await fetchOutcomeAt(
            facebook(),
            "https://www.facebook.com/ajax/messaging/typ.php",
            "text=hello&typ=1",
        ),
        "allowed",
    );
}

(async () => {
    await testFacebookPostsAreSent();
    await testInstagramTextIsSent();
    await testRealSignalsStayHeld();
    console.log("authored text regression tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
