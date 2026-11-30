const assert = require("assert");
const { loadSrcModule } = require("../helpers/load-src-module");

const { getThreadKey, isThreadKey } = loadSrcModule("src/core/thread-key.js");

function testRecognizedChats() {
    const cases = [
        [
            "https://www.instagram.com/direct/t/1234567890/",
            "instagram:1234567890",
        ],
        [
            "https://www.instagram.com/direct/t/1234567890",
            "instagram:1234567890",
        ],
        [
            "https://instagram.com/direct/t/abc_DEF-1.2/",
            "instagram:abc_DEF-1.2",
        ],
        [
            "https://www.messenger.com/t/1000000000000002",
            "messenger:1000000000000002",
        ],
        [
            "https://www.messenger.com/t/1000000000000002/",
            "messenger:1000000000000002",
        ],
        [
            "https://www.messenger.com/e2ee/t/9876543210/",
            "messenger:9876543210",
        ],
        ["https://www.facebook.com/messages/t/555/", "facebook:555"],
        ["https://www.facebook.com/messages/e2ee/t/555", "facebook:555"],
        ["https://web.facebook.com/messages/t/555", "facebook:555"],
        ["https://m.facebook.com/messages/t/555", "facebook:555"],
        // Query strings and hashes are not part of the key.
        ["https://www.messenger.com/t/123?folder=inbox#top", "messenger:123"],
        ["https://www.instagram.com/direct/t/123/?hl=en", "instagram:123"],
        ["https://WWW.MESSENGER.COM/t/123", "messenger:123"],
    ];
    for (const [href, expected] of cases) {
        assert.strictEqual(getThreadKey(href), expected, href);
    }
}

function testNotAChat() {
    const nulls = [
        // inbox and other pages
        "https://www.instagram.com/direct/inbox/",
        "https://www.instagram.com/direct/",
        "https://www.instagram.com/",
        "https://www.instagram.com/stories/someone/123/",
        "https://www.messenger.com/",
        "https://www.messenger.com/t/",
        "https://www.messenger.com/t",
        "https://www.messenger.com/requests/t/123",
        "https://www.messenger.com/message_requests/t/123",
        "https://www.facebook.com/",
        "https://www.facebook.com/messages/",
        "https://www.facebook.com/messages/t/",
        "https://www.facebook.com/messages/requests/t/123",
        // paths of another platform on the wrong host
        "https://www.facebook.com/t/123",
        "https://www.facebook.com/direct/t/123",
        "https://www.messenger.com/direct/t/123",
        "https://www.messenger.com/messages/t/123",
        "https://www.instagram.com/t/123",
        "https://www.instagram.com/messages/t/123",
        // extra path depth
        "https://www.messenger.com/t/123/456",
        "https://www.instagram.com/direct/t/123/extra/",
        // look-alike hosts
        "https://evilinstagram.com/direct/t/123",
        "https://instagram.com.evil.test/direct/t/123",
        "https://www.messenger.com.evil.test/t/123",
        "https://notmessenger.com/t/123",
        // other schemes
        "http://www.messenger.com/t/123",
        "ftp://www.messenger.com/t/123",
        "javascript:alert(1)",
        "data:text/html,<b>x</b>",
        // the MAW proxy frame has no thread id in its address
        "https://www.fbsbx.com/maw_proxy_page/",
    ];
    for (const href of nulls) {
        assert.strictEqual(getThreadKey(href), null, href);
    }
}

function testHostileIds() {
    const hostile = [
        "https://www.messenger.com/t/12%2F34",
        "https://www.messenger.com/t/%2e%2e",
        "https://www.messenger.com/t/a%20b",
        "https://www.messenger.com/t/a b",
        "https://www.messenger.com/t/<script>",
        "https://www.messenger.com/t/id:colon",
        "https://www.messenger.com/t/id@at",
        "https://www.messenger.com/t/" + "a".repeat(101),
        "https://www.messenger.com/t/..",
        "https://www.messenger.com/t/.",
        "https://www.messenger.com/t/é",
    ];
    for (const href of hostile) {
        assert.strictEqual(getThreadKey(href), null, href);
    }
    // 100 characters is the longest accepted id.
    assert.strictEqual(
        getThreadKey("https://www.messenger.com/t/" + "a".repeat(100)),
        "messenger:" + "a".repeat(100),
    );
    assert.strictEqual(
        getThreadKey("https://www.messenger.com/t/__proto__"),
        "messenger:__proto__",
    );
}

function testNonStringInput() {
    for (const value of [undefined, null, 42, {}, [], true, "", "not a url"]) {
        assert.strictEqual(getThreadKey(value), null, String(value));
    }
    assert.strictEqual(
        getThreadKey("https://www.messenger.com/t/1?" + "x".repeat(3000)),
        null,
        "very long input is rejected",
    );
}

function testIsThreadKey() {
    for (const good of [
        "instagram:1",
        "messenger:abc-DEF_1.2",
        "facebook:" + "9".repeat(100),
    ]) {
        assert.strictEqual(isThreadKey(good), true, good);
    }
    for (const bad of [
        "",
        null,
        undefined,
        5,
        "instagram:",
        "whatsapp:123",
        "messenger:12 3",
        "messenger:" + "a".repeat(101),
        "messenger:123\n",
        "Messenger:123",
    ]) {
        assert.strictEqual(isThreadKey(bad), false, String(bad));
    }
}

testRecognizedChats();
testNotAChat();
testHostileIds();
testNonStringInput();
testIsThreadKey();
console.log("thread key unit tests passed");
