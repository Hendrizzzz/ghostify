// GH-MFB-STORY-001 baseline. Pins what the engine does today on
// m.facebook.com story pages so a later, capture-based fix cannot change
// anything else. No new matcher is added here: the leaking request shape from
// the Firefox review has not been captured yet (status: NEEDS OWNER).
const assert = require("assert");

const {
    makeGhostPage,
    fetchOutcomeAt,
    messengerSendWithWatermark,
    websocketSend,
} = require("../helpers/regression-harness");

const ENDPOINT = "wss://kaios-d.facebook.com/ws/redacted-channel";
const STORY_PAGE = {
    hostname: "m.facebook.com",
    pathname: "/stories/redacted-owner/redacted-story/",
    href: "https://m.facebook.com/stories/redacted-owner/redacted-story/",
};

// Redacted WebLite frame layout, as captured from Firefox Android.
function makeWebLiteFrame({ byteLength, opcode, actionFlags = 0 }) {
    const bytes = new Uint8Array(byteLength);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, byteLength - 2);
    bytes[2] = opcode;
    bytes.set([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08], 3);
    view.setUint32(11, 1);
    if (opcode === 83 && byteLength >= 32) {
        view.setUint32(15, 66000);
        view.setUint32(19, 66001);
        view.setUint32(23, 0);
        view.setUint16(27, 0);
        view.setUint16(29, 0);
        let offset = 31;
        let value = actionFlags;
        do {
            let digit = value & 0x7f;
            value >>>= 7;
            if (value) digit |= 0x80;
            bytes[offset++] = digit;
        } while (value && offset < byteLength);
        if (byteLength === 54 && actionFlags === 66) {
            bytes.fill(0xff, 36, 40);
            bytes[48] = 12;
        }
    }
    return bytes;
}

const storySeenFrame = makeWebLiteFrame({
    byteLength: 54,
    opcode: 83,
    actionFlags: 66,
});

function sentCount(window, body, url = ENDPOINT) {
    return websocketSend(window, body, url).socket.sent.length;
}

const storySeenGraphQL = JSON.stringify({
    operationName: "StoriesUpdateSeenMutation",
    doc_id: "redacted-doc",
    variables: { reel_seen: true, mark_story_seen: true, reel_id: "redacted" },
});

async function testTodaysBehaviorOnTheStoryViewer() {
    const window = makeGhostPage(STORY_PAGE);

    // Held: the exact captured WebLite seen frame...
    assert.strictEqual(sentCount(window, storySeenFrame), 0);
    // ...and a story-seen request that names the operation explicitly.
    assert.notStrictEqual(
        await fetchOutcomeAt(window, "/api/graphql/", storySeenGraphQL),
        "allowed",
        "explicit story-seen operation names are held on m.facebook.com",
    );

    // Native: other WebLite action frames on the same socket, whatever their
    // opcode. Typing-like, send-like, navigation, media and visibility frames
    // are not the seen frame and must go through untouched.
    for (let opcode = 0; opcode < 128; opcode += 1) {
        if (opcode === 83) continue;
        const frame = makeWebLiteFrame({ byteLength: 54, opcode });
        assert.strictEqual(sentCount(window, frame), 1, `opcode ${opcode}`);
    }
    for (const [label, frame] of [
        [
            "navigation",
            makeWebLiteFrame({ byteLength: 58, opcode: 83, actionFlags: 64 }),
        ],
        [
            "navigation with payload",
            makeWebLiteFrame({ byteLength: 74, opcode: 83, actionFlags: 194 }),
        ],
        ["media telemetry", makeWebLiteFrame({ byteLength: 669, opcode: 4 })],
        ["visibility", makeWebLiteFrame({ byteLength: 36, opcode: 111 })],
        ["tiny frame", new Uint8Array(3)],
        ["empty frame", new Uint8Array(0)],
    ]) {
        assert.strictEqual(sentCount(window, frame), 1, label);
    }
    assert.strictEqual(sentCount(window, "ping"), 1, "text frames are native");

    // Native: story media and ordinary messaging requests.
    assert.strictEqual(
        await fetchOutcomeAt(
            window,
            "https://video.xx.fbcdn.net/redacted/story.mp4",
            "",
            "GET",
        ),
        "allowed",
        "story media loads",
    );
    assert.strictEqual(
        await fetchOutcomeAt(window, "/ls_req", messengerSendWithWatermark),
        "allowed",
        "a message send is never held",
    );
    assert.strictEqual(
        await fetchOutcomeAt(
            window,
            "/stories/redacted-owner/redacted-story/",
            "",
            "GET",
        ),
        "allowed",
        "story navigation loads",
    );

    // Scope: the same frame is native on other transports, hosts and paths.
    assert.strictEqual(
        sentCount(window, storySeenFrame, "wss://kaios-z.facebook.com/ws/x"),
        1,
    );
    assert.strictEqual(
        sentCount(window, storySeenFrame, "wss://edge-chat.facebook.com/chat"),
        1,
    );
    const feed = makeGhostPage({
        hostname: "m.facebook.com",
        pathname: "/",
        href: "https://m.facebook.com/",
    });
    assert.strictEqual(sentCount(feed, storySeenFrame), 1);
    const desktop = makeGhostPage({
        hostname: "www.facebook.com",
        pathname: STORY_PAGE.pathname,
        href: "https://www.facebook.com" + STORY_PAGE.pathname,
    });
    assert.strictEqual(sentCount(desktop, storySeenFrame), 1);

    // Switch off: the user's Hide Story Views setting still applies.
    const off = makeGhostPage(STORY_PAGE, { msgStory: false });
    assert.strictEqual(sentCount(off, storySeenFrame), 1);
    assert.strictEqual(
        await fetchOutcomeAt(off, "/api/graphql/", storySeenGraphQL),
        "allowed",
    );
}

async function testPauseReleasesTheStoryFrameAndEndsByTheClock() {
    const T0 = 1_800_000_000_000;
    const source =
        "window.__fakeNow = " +
        T0 +
        ";\nDate.now = function () { return window.__fakeNow; };\n" +
        require("fs").readFileSync(
            require("path").join(
                process.env.GHOSTIFY_DIST_DIR || "dist",
                "js",
                "ghost.js",
            ),
            "utf8",
        );
    const window = makeGhostPage({ ...STORY_PAGE, ghostSource: source });
    assert.strictEqual(sentCount(window, storySeenFrame), 0);
    window.postMessage({
        type: "GHOSTIFY_RUNTIME_STATE",
        source: "GHOSTIFY_EXTENSION",
        pauseUntil: T0 + 15 * 60 * 1000,
    });
    assert.strictEqual(sentCount(window, storySeenFrame), 1, "paused");
    window.__fakeNow = T0 + 15 * 60 * 1000;
    assert.strictEqual(sentCount(window, storySeenFrame), 0, "ended");
}

(async () => {
    await testTodaysBehaviorOnTheStoryViewer();
    await testPauseReleasesTheStoryFrameAndEndsByTheClock();
    console.log("m.facebook story baseline regression tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
