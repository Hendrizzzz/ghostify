import {
    isFacebookDotCom,
    isFacebookMessengerProxy,
    isMessengerDotCom,
    isMessenger,
    isInstagram,
    isKilled,
    SETTINGS,
} from "../config.js";
import {
    sanitizeFramedJsonTaskBatchBinary,
    sanitizeJsonTaskBatchStringSource,
    sanitizeWholeJsonArrayBinary,
} from "./binary-json.js";
import { getPolicy } from "../core/hooks.js";
import { getThreadKey } from "../core/thread-key.js";

const DEFAULT_PATTERNS = {
    igTyping: [
        "indicate_activity",
        "typing_indicator",
        "activity_indicator",
        "is_typing",
        "direct_v2/threads/broadcast/typing",
        "direct_v2/threads/typing",
        "sendtypingindicator",
        "send_typing_indicator",
        "typing_on",
        "is_composing",
    ],
    igSeen: [
        "mark_read",
        "mark_seen",
        "thread_seen",
        "directmarkasseen",
        "markasseen",
        "directthreadmarkitemsseen",
        "polarisdirectmarkasseenmutation",
        "directseenmutation",
        "usepolarismarkthreadseenmutation",
        "useigdmarkthreadasreadmutation",
    ],
    igStory: [
        "storiesupdateseenmutation",
        "polarisstoriesseenmutation",
        "usepolarisstoriesv3seenmutation",
        "reelmediaseen",
        "storiesupdateseen",
        "seenstoriesupdatemutation",
        "polarisapireelseenmutation",
        "xdt_mark_story_reel_seen",
        "26997980659837802",
        "polarisapiforcestoryseenmutation",
        "xdt_api__v1__stories__reel__seen",
        "9647304595318258",
        "api/v1/stories/reel/seen",
        "stories/reel/seen",
        "mark_story_seen",
        "update_seen_for_reel",
        "reel_seen",
        "stories_update_seen",
        "mark_story_read",
    ],
    msgTyping: [
        "indicate_activity",
        "typing_indicator",
        "activity_indicator",
        "is_typing",
        "sendtypingindicator",
        "send_typing_indicator",
        "sendchatstate",
        "send_chat_state",
        "ajax/messaging/typ.php",
        "ajax/chat/typ.php",
        "ajax/mercury/typ.php",
        "thread_typing",
        "orca_typing_notifications",
        "is_composing",
        "iscomposing",
        "composing",
        "chat_state",
        "chatstate",
        "typing_status",
        "typingstate",
        "securetypingstate",
        "mawsecuretypingstate",
        "typingindicatorstoredprocedure",
        "istyping",
        "send_type",
    ],
    msgSeen: [
        "mark_read",
        "mark_seen",
        "thread_seen",
        "directmarkasseen",
        "markasseen",
        "directthreadmarkitemsseen",
        "polarisdirectmarkasseenmutation",
        "directseenmutation",
        "seenbyviewer",
        "updatelastseenat",
        "updatelastreadwatermark",
        "update_last_read_watermark",
        "sendreadreceipt",
        "lssendreadreceipt",
        "readreceipt",
        "read_receipt",
        "readreceiptmutation",
        "lsupdatethreadreadwatermark",
        "lsupdatelastreadwatermark",
        "last_read_watermark",
        "lastreadwatermark",
        "read_watermark",
        "readwatermark",
        "shouldsendreadreceipt",
        "should_send_read_receipt",
        "lsmarkthreadread",
        "mwmarkthreadread",
        "markasread",
        "change_read_status",
    ],
    msgStory: [
        "storiesupdateseenmutation",
        "polarisstoriesseenmutation",
        "usepolarisstoriesv3seenmutation",
        "reelmediaseen",
        "storiesupdateseen",
        "seenstoriesupdatemutation",
        "mark_story_seen",
        "update_seen_for_reel",
        "reel_seen",
        "viewer_seen",
        "stories_update_seen",
        "mark_story_read",
    ],
};

const PATTERN_KEYS = Object.keys(DEFAULT_PATTERNS);
const MAX_PATTERNS_PER_FEATURE = 50;
const MAX_PATTERN_LENGTH = 96;

export let PATTERNS = clonePatterns(DEFAULT_PATTERNS);

export function updatePatterns(newPatterns) {
    PATTERNS = mergePatterns(DEFAULT_PATTERNS, newPatterns);
}

function clonePatterns(patterns) {
    return Object.fromEntries(
        PATTERN_KEYS.map((key) => [key, [...patterns[key]]]),
    );
}

function mergePatterns(defaults, incoming) {
    const merged = clonePatterns(defaults);
    if (!incoming || typeof incoming !== "object") return merged;

    for (const key of PATTERN_KEYS) {
        const remotePatterns = sanitizePatternList(incoming[key]);
        if (!remotePatterns.length) continue;

        const existing = new Set(merged[key]);
        for (const pattern of remotePatterns) existing.add(pattern);
        merged[key] = [...existing].slice(0, MAX_PATTERNS_PER_FEATURE);
    }

    return merged;
}

function sanitizePatternList(patterns) {
    if (!Array.isArray(patterns)) return [];

    return patterns
        .filter((pattern) => typeof pattern === "string")
        .map((pattern) => pattern.trim().toLowerCase())
        .filter((pattern) => pattern && pattern.length <= MAX_PATTERN_LENGTH)
        .filter((pattern) => !/[|^$()[\]{}+?\\]/.test(pattern))
        .slice(0, MAX_PATTERNS_PER_FEATURE);
}

const DEFAULT_DECODE_LIMIT = 15000;
// Task batches are read in full up to this size, the same bound as binary JSON.
const TASK_INSPECT_LIMIT = 1024 * 1024;

export function decode(data, limit = DEFAULT_DECODE_LIMIT) {
    if (!data) return "";
    try {
        if (typeof data === "string") return withDecodedText(data, limit);
        if (data instanceof ArrayBuffer) {
            return withDecodedText(
                new TextDecoder().decode(data.slice(0, limit)),
                limit,
            );
        }
        if (ArrayBuffer.isView(data)) {
            const view = new Uint8Array(
                data.buffer,
                data.byteOffset,
                Math.min(data.byteLength, limit),
            );
            return withDecodedText(new TextDecoder().decode(view), limit);
        }
        if (
            typeof URLSearchParams !== "undefined" &&
            data instanceof URLSearchParams
        ) {
            return withDecodedText(data.toString(), limit);
        }
        if (typeof FormData !== "undefined" && data instanceof FormData) {
            let text = "";
            for (const pair of data.entries()) {
                if (typeof pair[1] === "string") {
                    text += `${pair[0]}=${pair[1]}&`;
                    if (text.length >= limit) return text.slice(0, limit);
                }
            }
            return withDecodedText(text, limit);
        }
        if (typeof data === "object")
            return withDecodedText(JSON.stringify(data), limit);
    } catch (e) {
        return "";
    }
    return "";
}

function withDecodedText(text, limit) {
    const raw = String(text || "").slice(0, limit);
    try {
        const decoded = decodeURIComponent(raw.replace(/\+/g, " "));
        if (decoded && decoded !== raw) {
            return `${raw} ${decoded}`.slice(0, limit * 2);
        }
    } catch (e) {}
    return raw;
}

export function matchesPattern(str, patternList) {
    if (!patternList || !Array.isArray(patternList)) return false;
    return patternList.some((pattern) => str.includes(pattern));
}

function includesAny(str, terms) {
    return terms.some((term) => str.includes(term));
}

function escapeRegExp(str) {
    return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasTruthyField(str, fields) {
    const text = String(str || "");
    return fields.some((field) => {
        const escaped = escapeRegExp(field);
        return new RegExp(
            `(?:^|[&\\s"{,])${escaped}"?\\s*[:=]\\s*(?:"?(?:true|1)"?)`,
        ).test(text);
    });
}

function hasFieldValue(str, fields, values) {
    const text = String(str || "");
    return fields.some((field) => {
        const escapedField = escapeRegExp(field);
        return values.some((value) => {
            const escapedValue = escapeRegExp(value);
            return new RegExp(
                `(?:^|[&\\s"{,])${escapedField}"?\\s*[:=]\\s*"?(?:${escapedValue})"?`,
            ).test(text);
        });
    });
}

function includesStandaloneTerm(str, terms) {
    const text = String(str || "");
    return terms.some((term) => {
        const escaped = escapeRegExp(term);
        return new RegExp(`(?:^|[^a-z0-9_])${escaped}(?:$|[^a-z0-9_])`).test(
            text,
        );
    });
}

function stripFalseyPrivacyFields(str) {
    const text = String(str || "");
    let decoded = "";
    try {
        decoded = decodeURIComponent(text.replace(/\+/g, " "));
    } catch (e) {}

    return `${stripFalseyPrivacyFieldsOnce(text)} ${stripFalseyPrivacyFieldsOnce(decoded)}`;
}

function stripFalseyPrivacyFieldsOnce(str) {
    return String(str || "")
        .replace(
            /"?(?:shouldsendreadreceipt|should_send_read_receipt|sendreadreceipt|send_read_receipt|readreceipt|read_receipt|markread|mark_read|markseen|mark_seen|markasread|mark_as_read|threadseen|thread_seen|seenbyviewer|seen_by_viewer|istyping|is_typing|iscomposing|is_composing|typingindicator|typing_indicator)"?\s*[:=]\s*"?(?:false|0|null)"?/g,
            "",
        )
        .replace(
            /(?:%22)?(?:shouldsendreadreceipt|should_send_read_receipt|sendreadreceipt|send_read_receipt|readreceipt|read_receipt|markread|mark_read|markseen|mark_seen|markasread|mark_as_read|threadseen|thread_seen|seenbyviewer|seen_by_viewer|istyping|is_typing|iscomposing|is_composing|typingindicator|typing_indicator)(?:%22)?\s*(?:%3a|%3d)\s*(?:false|0|null)/g,
            "",
        );
}

function hasExplicitStorySeenSignal(str) {
    return includesAny(str, [
        "storiesupdateseenmutation",
        "polarisstoriesseenmutation",
        "usepolarisstoriesv3seenmutation",
        "reelmediaseen",
        "storiesupdateseen",
        "seenstoriesupdatemutation",
        "mark_story_seen",
        "update_seen_for_reel",
        "reel_seen",
        "stories_update_seen",
        "mark_story_read",
    ]);
}

function isFacebookMobileStorySeenWebLiteFrame(data, urlString) {
    if (!isFacebookMobileStoryViewer()) return false;
    if (!isFacebookWebLiteSocket(urlString)) return false;

    const bytes = getBinaryFrameBytes(data);
    if (!bytes || bytes.byteLength !== 54) return false;

    // Firefox Android's m.facebook.com story viewer sends WebLite messages as:
    // uint16 frame length, varint message code, 12-byte session/message header,
    // then the action body. The captured seen action is code 83 with the exact
    // zero-field/flag/QPL shape below. Navigation, visibility, and media frames
    // use different lengths, codes, or action flags and must stay native.
    const declaredLength = (bytes[0] << 8) | bytes[1];
    if (declaredLength !== bytes.byteLength - 2 || bytes[2] !== 83)
        return false;
    if (!bytesAreZero(bytes, 23, 31)) return false;
    if (bytes[31] !== 66) return false;
    if (!bytesAre(bytes, 36, 40, 0xff)) return false;
    return bytes[48] === 12;
}

function isFacebookMobileStoryViewer() {
    try {
        return (
            window.location.hostname.toLowerCase() === "m.facebook.com" &&
            String(window.location.pathname || "")
                .toLowerCase()
                .startsWith("/stories/")
        );
    } catch (e) {
        return false;
    }
}

function isFacebookWebLiteSocket(urlString) {
    try {
        const url = new URL(String(urlString || ""), window.location.href);
        return (
            url.protocol === "wss:" &&
            url.hostname === "kaios-d.facebook.com" &&
            url.pathname.startsWith("/ws/")
        );
    } catch (e) {
        return false;
    }
}

function getBinaryFrameBytes(data) {
    try {
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (ArrayBuffer.isView(data)) {
            return new Uint8Array(
                data.buffer,
                data.byteOffset,
                data.byteLength,
            );
        }
    } catch (e) {}
    return null;
}

function bytesAreZero(bytes, start, end) {
    return bytesAre(bytes, start, end, 0);
}

function bytesAre(bytes, start, end, expected) {
    for (let index = start; index < end; index += 1) {
        if (bytes[index] !== expected) return false;
    }
    return true;
}

function isInstagramStoryViewerLookup(str) {
    if (hasExplicitStorySeenSignal(str)) return false;

    return includesAny(str, [
        "stories_viewer",
        "story_viewer",
        "story_viewers",
        "reel_media_viewers",
        "reel_viewers",
        "viewer_list",
        "viewers_list",
        "seen_by",
        "seenby",
    ]);
}

function hasFacebookMessengerContext(str) {
    return includesAny(str, [
        "messenger",
        "message",
        "messages",
        "messaging",
        "cometmessenger",
        "mwchat",
        "mailbox",
        "inbox",
        "maw",
        "lsplatform",
        "thread_key",
        "threadkey",
        "thread_fbid",
        "threadfbid",
        "thread_id",
        "threadid",
        "recipient_id",
        "message_thread",
        "act_thread_id",
        "parent_thread_key",
        "parentthreadkey",
        "open_message_thread_key",
        "openmessagethreadkey",
        "armadillo_thread_key",
        "armadillothreadkey",
        "other_user_fbid",
        "otheruserfbid",
        "other_user_id",
        "otheruserid",
        "target_id",
        "targetid",
    ]);
}

function hasMessengerReadReceiptSignal(str) {
    const text = stripFalseyPrivacyFields(str);
    return (
        hasMessengerReadReceiptWriteSignal(text) ||
        includesAny(text, [
            "last_read_watermark",
            "lastreadwatermark",
            "last_read_watermark_ts",
            "lastreadwatermarkts",
            "read_watermark",
            "readwatermark",
            "watermarktimestamp",
            "watermark_timestamp",
            "seenbyviewer",
            "seen_by_viewer",
        ])
    );
}

function hasMessengerReadReceiptWriteSignal(str) {
    const text = stripFalseyPrivacyFields(str);
    return (
        includesAny(text, [
            "markthreadasread",
            "mark_thread_read",
            "markthreadreadmutation",
            "markthreadread",
            "markread",
            "mark_read",
            "markseen",
            "mark_seen",
            "threadseen",
            "thread_seen",
            "change_read_status",
            "updatelastseenat",
            "updatelastreadwatermark",
            "update_last_read_watermark",
            "sendreadreceipt",
            "lssendreadreceipt",
            "readreceiptmutation",
            "readreceipt",
            "read_receipt",
            "lsupdatethreadreadwatermark",
            "lsmarkthreadread",
            "mwmarkthreadread",
            "lsupdatelastreadwatermark",
            "markasread",
            "mark_as_read",
            "shouldsendreadreceipt",
            "should_send_read_receipt",
        ]) ||
        hasTruthyField(str, [
            "shouldsendreadreceipt",
            "should_send_read_receipt",
            "sendreadreceipt",
            "send_read_receipt",
            "readreceipt",
            "read_receipt",
            "markread",
            "mark_read",
            "markseen",
            "mark_seen",
            "markasread",
            "mark_as_read",
            "threadseen",
            "thread_seen",
            "seenbyviewer",
            "seen_by_viewer",
        ])
    );
}

function hasReadReceiptWriteContext(str) {
    return (
        hasReadReceiptOperationContext(str) &&
        (hasMessengerThreadContext(str) || hasReadReceiptWatermarkContext(str))
    );
}

function hasReadReceiptOperationContext(str) {
    return includesAny(str, [
        "mutation",
        "procedure",
        "storedprocedure",
        "ls_req",
        "/ls_req",
        "issue_new_task",
        "issuenewtask",
    ]);
}

function hasMessengerThreadContext(str) {
    return includesAny(str, [
        "thread_key",
        "threadkey",
        "thread_fbid",
        "threadfbid",
        "thread_id",
        "threadid",
        "recipient_id",
        "message_thread",
        "act_thread_id",
        "parent_thread_key",
        "parentthreadkey",
        "open_message_thread_key",
        "openmessagethreadkey",
        "armadillo_thread_key",
        "armadillothreadkey",
        "other_user_fbid",
        "otheruserfbid",
        "other_user_id",
        "otheruserid",
        "target_id",
        "targetid",
    ]);
}

function hasReadReceiptWatermarkContext(str) {
    return includesAny(str, [
        "last_read_watermark",
        "lastreadwatermark",
        "last_read_watermark_ts",
        "lastreadwatermarkts",
        "read_watermark",
        "readwatermark",
        "last_seen_time_ms",
        "lastseentimems",
        "watermarktimestamp",
        "watermark_timestamp",
        "shouldsendreadreceipt",
        "should_send_read_receipt",
    ]);
}

function hasFacebookMessengerTypingWriteIntent(str) {
    return (
        includesAny(str, [
            "sendtypingindicator",
            "lssendtypingindicator",
            "lssendtypingindicatorstoredprocedure",
            "send_typing_indicator",
            "send_typing",
            "sendchatstatefromcomposer",
            "sendchatstate",
            "send_chat_state",
            "typingindicatorstoredprocedure",
            "mawsecuretypingstate",
            "securetypingstate",
        ]) ||
        hasTruthyField(str, [
            "istyping",
            "is_typing",
            "iscomposing",
            "is_composing",
            "typingindicator",
            "typing_indicator",
        ]) ||
        hasFieldValue(
            str,
            [
                "chatstate",
                "chat_state",
                "typingstate",
                "typing_status",
                "send_type",
            ],
            ["typing", "composing", "typing_indicator"],
        )
    );
}

function hasMessageRequestContext(str, urlString = "") {
    const text = `${str} ${urlString}`;
    return includesAny(text, [
        "message_requests",
        "message request",
        "message_request",
        "messagerequests",
        "message-requests",
        "/requests",
        "pending_threads",
        "pendingthreads",
        "filtered_threads",
        "filteredthreads",
        "spam_threads",
        "spamthreads",
    ]);
}

function hasExplicitMessengerReadWriteCommand(str) {
    const text = stripFalseyPrivacyFields(str);
    const hasOperationValuedReadWrite = hasFieldValue(
        text,
        ["operation", "procedure", "command", "task_name"],
        [
            "mark_read",
            "mark_seen",
            "mark_as_read",
            "thread_seen",
            "read_receipt",
            "updatelastseenat",
            "updatelastreadwatermark",
            "update_last_read_watermark",
        ],
    );
    return (
        hasOperationValuedReadWrite ||
        includesAny(text, [
            "markthreadasread",
            "mark_thread_read",
            "markthreadreadmutation",
            "markthreadread",
            "lsmarkthreadread",
            "mwmarkthreadread",
            "lssendreadreceipt",
            "readreceiptmutation",
            "lsupdatethreadreadwatermark",
            "lsupdatelastreadwatermark",
            "updatelastreadwatermark",
            "update_last_read_watermark",
            "change_read_status",
        ]) ||
        includesStandaloneTerm(text, [
            "sendreadreceipt",
            "send_read_receipt",
        ]) ||
        hasTruthyField(text, [
            "shouldsendreadreceipt",
            "should_send_read_receipt",
            "sendreadreceipt",
            "send_read_receipt",
            "readreceipt",
            "read_receipt",
            "markread",
            "mark_read",
            "markseen",
            "mark_seen",
            "markasread",
            "mark_as_read",
            "threadseen",
            "thread_seen",
            "seenbyviewer",
            "seen_by_viewer",
        ])
    );
}

function isMessageRequestHydrationRequest(str, urlString, method) {
    if (!hasMessageRequestContext(str, urlString)) return false;
    if (hasExplicitMessengerReadWriteCommand(str)) return false;
    if (isMessengerTypingWrite(str, urlString)) return false;

    return (
        isGraphQLRequest(str, urlString) ||
        isMessengerRealtimeTransport(urlString) ||
        includesAny(str, [
            "ls_req",
            "/ls_req",
            "issue_new_task",
            "issuenewtask",
            "threadlist",
            "thread_list",
            "messagerequestsquery",
            "routepreload",
            "route_preload",
            "fetch_thread_list",
            "mwchat_fetch_thread_list",
            "folder",
            "pagination",
            "cursor",
        ]) ||
        method === "GET" ||
        method === "HEAD"
    );
}

function isMessengerReadReceiptWrite(str, urlString) {
    if (isLegacyMessengerReadEndpoint(urlString)) return true;

    if (hasMessengerMessageSendIntent(str)) return false;

    if (isMessengerRealtimeReadBridgeWrite(str, urlString)) return true;

    if (isMessengerSendWithBundledReadWatermark(str)) return false;
    if (isMessageRequestHydrationRequest(str, urlString, "")) return false;

    if (hasMessengerReadReceiptSignal(str)) {
        return hasReadReceiptWriteContext(str);
    }

    if (!hasReadReceiptWriteContext(str)) return false;

    const hasReceiptField = includesAny(str, [
        "last_read_watermark",
        "lastreadwatermark",
        "last_read_watermark_ts",
        "lastreadwatermarkts",
        "read_watermark",
        "readwatermark",
        "watermarktimestamp",
        "watermark_timestamp",
        "read_receipt",
        "readreceipt",
        "seenbyviewer",
        "seen_by_viewer",
        "shouldsendreadreceipt",
        "should_send_read_receipt",
    ]);

    if (!hasReceiptField) return false;

    return includesAny(str, [
        "mark_read",
        "markread",
        "mark_seen",
        "markseen",
        "thread_seen",
        "threadseen",
        "change_read_status",
        "ids[",
    ]);
}

function isLegacyMessengerReadEndpoint(urlString) {
    return includesAny(urlString, [
        "/ajax/mercury/change_read_status.php",
        "/ajax/mercury/mark_read.php",
        "/ajax/mercury/mark_seen.php",
        "/ajax/mercury/mark_thread_read.php",
        "/ajax/mercury/read_receipts.php",
        "/ajax/messaging/read_receipts.php",
        "/ajax/chat/read_receipts.php",
    ]);
}

function isMessengerRealtimeReadBridgeWrite(str, urlString) {
    str = stripFalseyPrivacyFields(str);
    if (!isMessengerRealtimeTransport(urlString)) return false;
    if (
        str.includes("delivery_receipt") &&
        !hasMessengerReadReceiptWriteSignal(str)
    )
        return false;
    if (
        !hasMessengerReadReceiptWriteSignal(str) &&
        !hasRealtimeReadWatermarkWriteSignal(str)
    )
        return false;

    return includesAny(str, [
        "markthread",
        "markread",
        "mark_read",
        "markseen",
        "mark_seen",
        "markasread",
        "mark_as_read",
        "readreceipt",
        "read_receipt",
        "lastreadwatermark",
        "last_read_watermark",
        "last_read_watermark_ts",
        "lastreadwatermarkts",
        "read_watermark",
        "readwatermark",
        "last_seen_time_ms",
        "lastseentimems",
        "watermarktimestamp",
        "watermark_timestamp",
        "shouldsendreadreceipt",
        "should_send_read_receipt",
        "sendreadreceipt",
        "lsmarkthreadread",
        "lsupdatethreadreadwatermark",
        "updatelastreadwatermark",
        "update_last_read_watermark",
        "mwmarkthreadread",
        "change_read_status",
    ]);
}

function hasRealtimeReadWatermarkWriteSignal(str) {
    str = stripFalseyPrivacyFields(str);
    if (str.includes("send_type") && !hasMessengerReadReceiptWriteSignal(str))
        return false;

    const hasWatermark = includesAny(str, [
        "last_read_watermark",
        "lastreadwatermark",
        "last_read_watermark_ts",
        "lastreadwatermarkts",
        "read_watermark",
        "readwatermark",
        "last_seen_time_ms",
        "lastseentimems",
        "watermarktimestamp",
        "watermark_timestamp",
        "shouldsendreadreceipt",
        "should_send_read_receipt",
    ]);

    if (!hasWatermark) return false;
    if (isRealtimeReadReceiptLabelTask(str)) return true;

    return includesAny(str, [
        "markthread",
        "markread",
        "mark_read",
        "markasread",
        "sendreadreceipt",
        "readreceipt",
        "read_receipt",
        "lsupdatethreadreadwatermark",
        "lsupdatelastreadwatermark",
        "updatelastreadwatermark",
        "update_last_read_watermark",
        "shouldsendreadreceipt",
        "should_send_read_receipt",
        "storedprocedure",
    ]);
}

function isRealtimeReadReceiptLabelTask(str) {
    return (
        isRealtimeReadWatermarkLabelTask(str) ||
        isRealtimeLastSeenLabelTask(str)
    );
}

function isRealtimeReadWatermarkLabelTask(str) {
    return (
        hasSerializedFieldValue(str, "label", "21") &&
        includesAny(str, ["last_read_watermark_ts", "lastreadwatermarkts"]) &&
        hasMessengerThreadContext(str)
    );
}

function isRealtimeLastSeenLabelTask(str) {
    return (
        hasSerializedFieldValue(str, "label", "6") &&
        includesAny(str, ["last_seen_time_ms", "lastseentimems"]) &&
        includesAny(str, ["parent_thread_key", "parentthreadkey"])
    );
}

function hasSerializedFieldValue(str, field, value) {
    const unescaped = String(str || "").replace(/\\/g, "");
    return (
        includesAny(str, [
            `"${field}":"${value}"`,
            `"${field}": "${value}"`,
            `\\"${field}\\":\\"${value}\\"`,
            `\\"${field}\\": \\"${value}\\"`,
            `%22${field}%22%3a%22${value}%22`,
            `%22${field}%22%3A%22${value}%22`,
        ]) ||
        includesAny(unescaped, [
            `"${field}":"${value}"`,
            `"${field}": "${value}"`,
        ])
    );
}

function normalizeMessengerPayloadKey(key) {
    return String(key || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

function normalizedMessengerPayloadFields(value) {
    const fields = {};
    try {
        for (const key of Object.keys(value || {})) {
            fields[normalizeMessengerPayloadKey(key)] = value[key];
        }
    } catch (e) {}
    return fields;
}

function parseMessengerPayloadObject(value) {
    if (value && typeof value === "object" && !Array.isArray(value))
        return value;
    if (typeof value !== "string") return null;
    try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed
            : null;
    } catch (e) {
        return null;
    }
}

function isPositiveMessengerSendType(value) {
    if (typeof value === "number") return Number.isFinite(value) && value > 0;
    if (typeof value !== "string") return false;
    const normalized = value.trim();
    return /^\d+$/.test(normalized) && Number(normalized) > 0;
}

function getQueueRoutedMessengerSendTask(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return null;
    const fields = normalizedMessengerPayloadFields(value);
    if (String(fields.label || "") !== "46") return null;
    if (typeof fields.queuename !== "string" || !fields.queuename.trim())
        return null;

    const payloadKey = Object.keys(value).find(
        (key) => normalizeMessengerPayloadKey(key) === "payload",
    );
    if (!payloadKey) return null;
    const rawPayload = value[payloadKey];
    const payload = parseMessengerPayloadObject(rawPayload);
    if (!payload) return null;

    const payloadFields = normalizedMessengerPayloadFields(payload);
    const sendType = payloadFields.sendtype;
    if (!isPositiveMessengerSendType(sendType)) return null;

    const hasClientMessageId = [
        "offlinethreadingid",
        "clientmessageid",
        "clientmutationid",
        "otid",
    ].some(
        (key) =>
            payloadFields[key] != null && String(payloadFields[key]).length > 0,
    );
    const hasMessagePayload = [
        "message",
        "text",
        "body",
        "attachment",
        "sticker",
        "media",
        "encryptedmessage",
        "encryptedpayload",
        "encryptedblob",
        "encryptedcontent",
        "ciphertext",
        "reaction",
        "messagereaction",
        "emoji",
        "quicklike",
    ].some((key) => payloadFields[key] != null);

    return hasClientMessageId && hasMessagePayload
        ? { payloadKey, rawPayload, payload }
        : null;
}

function isNetworkReadReceiptSendFlagKey(key) {
    return (
        key === "shouldsendreadreceipt" ||
        key === "sendreadreceipt" ||
        key === "sendreadreceipts" ||
        key === "sendreadreceiptflag" ||
        key === "readreceiptenabled"
    );
}

function isNetworkReadReceiptMutationKey(key) {
    return (
        key === "lssendreadreceipt" ||
        key === "readreceiptmutation" ||
        key === "sendreadreceiptmutation"
    );
}

function isNetworkReadWatermarkKey(key) {
    return (
        key === "lastreadwatermark" ||
        key === "lastreadwatermarkts" ||
        key === "lastseentimems" ||
        key === "readwatermark" ||
        key === "watermarktimestamp"
    );
}

const NETWORK_MESSAGE_CONTENT_KEYS = new Set([
    "text",
    "body",
    "attachment",
    "sticker",
    "media",
    "encryptedmessage",
    "encryptedpayload",
    "encryptedblob",
    "encryptedcontent",
    "ciphertext",
    "reaction",
    "messagereaction",
    "emoji",
    "quicklike",
]);

function isNetworkMessageContentKey(key) {
    return NETWORK_MESSAGE_CONTENT_KEYS.has(key);
}

function isLikelyNetworkReadWatermarkValue(value) {
    if (typeof value === "number")
        return Number.isFinite(value) && value >= 1000000000;
    if (typeof value === "string") return /^\d{10,}$/.test(value.trim());
    return false;
}

function safeNetworkReadWatermarkValue(value) {
    const text = String(value).trim();
    const safe = `1${"0".repeat(Math.max(0, text.length - 1))}`;
    return typeof value === "number" ? Number(safe) : safe;
}

function isTruthyNetworkPrivacyValue(value) {
    if (value === true || value === 1) return true;
    if (typeof value === "string") {
        const normalized = value.trim().toLowerCase();
        return normalized === "true" || normalized === "1";
    }
    return !!(value && typeof value === "object");
}

function sanitizeQueueSendPayloadReadMetadata(value, depth = 0) {
    if (!value || depth > 6 || typeof value !== "object") {
        return { value, changed: false };
    }
    if (Array.isArray(value)) {
        let changed = false;
        const next = value.map((item) => {
            const sanitized = sanitizeQueueSendPayloadReadMetadata(
                item,
                depth + 1,
            );
            changed = changed || sanitized.changed;
            return sanitized.value;
        });
        return { value: changed ? next : value, changed };
    }

    let changed = false;
    const clone = {};
    for (const key of Object.keys(value)) {
        const child = value[key];
        const normalizedKey = normalizeMessengerPayloadKey(key);
        if (isNetworkMessageContentKey(normalizedKey)) {
            clone[key] = child;
            continue;
        }
        if (isNetworkReadReceiptSendFlagKey(normalizedKey)) {
            const truthy = isTruthyNetworkPrivacyValue(child);
            clone[key] = truthy ? false : child;
            changed = changed || truthy;
            continue;
        }
        if (isNetworkReadReceiptMutationKey(normalizedKey)) {
            const truthy = isTruthyNetworkPrivacyValue(child);
            clone[key] = truthy ? null : child;
            changed = changed || truthy;
            continue;
        }
        if (
            isNetworkReadWatermarkKey(normalizedKey) &&
            isLikelyNetworkReadWatermarkValue(child)
        ) {
            clone[key] = safeNetworkReadWatermarkValue(child);
            changed = changed || clone[key] !== child;
            continue;
        }

        const sanitized = sanitizeQueueSendPayloadReadMetadata(
            child,
            depth + 1,
        );
        clone[key] = sanitized.value;
        changed = changed || sanitized.changed;
    }
    return { value: changed ? clone : value, changed };
}

function sanitizeQueueRoutedMessengerSendTask(value) {
    const task = getQueueRoutedMessengerSendTask(value);
    if (!task || !SETTINGS.msgSeen || isKilled("msgSeen")) {
        return { value, changed: false, blockedAll: false };
    }

    let clone = Object.assign({}, value);
    let changed = false;
    if (typeof task.rawPayload === "string") {
        const sanitizedSource = sanitizeJsonTaskBatchStringSource(
            task.rawPayload,
            (candidate) => {
                const sanitized =
                    sanitizeQueueSendPayloadReadMetadata(candidate);
                return {
                    value: sanitized.value,
                    changed: sanitized.changed,
                    blockedAll: false,
                };
            },
        );
        if (
            sanitizedSource.changed &&
            !sanitizedSource.blockedAll &&
            typeof sanitizedSource.value === "string"
        ) {
            clone[task.payloadKey] = sanitizedSource.value;
            changed = true;
        }
    } else {
        const sanitized = sanitizeQueueSendPayloadReadMetadata(task.payload);
        if (sanitized.changed) {
            clone[task.payloadKey] = sanitized.value;
            changed = true;
        }
    }

    const envelope = {};
    for (const key of Object.keys(clone)) {
        if (key !== task.payloadKey) envelope[key] = clone[key];
    }
    const sanitizedEnvelope = sanitizeQueueSendPayloadReadMetadata(envelope);
    if (sanitizedEnvelope.changed) {
        clone = Object.assign({}, sanitizedEnvelope.value, {
            [task.payloadKey]: clone[task.payloadKey],
        });
        changed = true;
    }

    return { value: changed ? clone : value, changed, blockedAll: false };
}

function parseMessengerStructuredText(value) {
    const source = String(value || "").trim();
    if (!source) return null;
    const candidates = [source];
    const nullIndex = source.lastIndexOf("\u0000");
    if (nullIndex >= 0) candidates.unshift(source.slice(nullIndex + 1).trim());

    for (const candidate of candidates) {
        if (!candidate || (candidate[0] !== "{" && candidate[0] !== "["))
            continue;
        try {
            return JSON.parse(candidate);
        } catch (e) {
            const isolated = isolateFirstMessengerJsonValue(candidate);
            if (!isolated) continue;
            try {
                return JSON.parse(isolated);
            } catch (parseError) {}
        }
    }
    return null;
}

function isolateFirstMessengerJsonValue(source) {
    const first = source[0];
    if (first !== "{" && first !== "[") return null;
    const stack = [first];
    let inString = false;
    let escaped = false;

    for (let index = 1; index < source.length; index += 1) {
        const char = source[index];
        if (inString) {
            if (escaped) escaped = false;
            else if (char === "\\") escaped = true;
            else if (char === '"') inString = false;
            continue;
        }
        if (char === '"') {
            inString = true;
            continue;
        }
        if (char === "{" || char === "[") stack.push(char);
        else if (char === "}" || char === "]") {
            const open = stack.pop();
            if (
                (open === "{" && char !== "}") ||
                (open === "[" && char !== "]")
            )
                return null;
            if (stack.length === 0) return source.slice(0, index + 1);
        }
    }
    return null;
}

function hasUnsafeNetworkPrivacyMetadata(value, depth = 0) {
    if (!value || depth > 8) return false;
    if (typeof value === "string") {
        const parsed = parseMessengerStructuredText(value);
        return parsed
            ? hasUnsafeNetworkPrivacyMetadata(parsed, depth + 1)
            : false;
    }
    if (Array.isArray(value)) {
        return value.some((item) =>
            hasUnsafeNetworkPrivacyMetadata(item, depth + 1),
        );
    }
    if (typeof value !== "object") return false;

    const fields = normalizedMessengerPayloadFields(value);
    const label = normalizeMessengerPayloadKey(fields.label);
    if (label === "6" || label === "21") return true;

    for (const key of Object.keys(value)) {
        const child = value[key];
        const normalizedKey = normalizeMessengerPayloadKey(key);
        if (isNetworkMessageContentKey(normalizedKey)) continue;
        if (
            (isNetworkReadReceiptSendFlagKey(normalizedKey) ||
                isNetworkReadReceiptMutationKey(normalizedKey)) &&
            isTruthyNetworkPrivacyValue(child)
        ) {
            return true;
        }
        if (
            isNetworkReadWatermarkKey(normalizedKey) &&
            isLikelyNetworkReadWatermarkValue(child) &&
            safeNetworkReadWatermarkValue(child) !== child
        ) {
            return true;
        }
        if (hasUnsafeNetworkPrivacyMetadata(child, depth + 1)) return true;
    }
    return false;
}

function inspectQueueRoutedMessengerEnvelope(
    value,
    depth = 0,
    state = { send: false, unsafe: false },
) {
    if (!value || depth > 8 || state.unsafe) return state;
    if (typeof value === "string") {
        const parsed = parseMessengerStructuredText(value);
        if (parsed)
            inspectQueueRoutedMessengerEnvelope(parsed, depth + 1, state);
        return state;
    }
    if (Array.isArray(value)) {
        for (const item of value)
            inspectQueueRoutedMessengerEnvelope(item, depth + 1, state);
        return state;
    }
    if (typeof value !== "object") return state;

    const task = getQueueRoutedMessengerSendTask(value);
    if (task) {
        state.send = true;
        state.unsafe = hasUnsafeNetworkPrivacyMetadata(value, depth + 1);
        return state;
    }

    if (hasUnsafeNetworkPrivacyMetadata(value, depth)) {
        state.unsafe = true;
        return state;
    }
    for (const child of Object.values(value)) {
        inspectQueueRoutedMessengerEnvelope(child, depth + 1, state);
    }
    return state;
}

function hasSafeQueueRoutedMessengerSendIntent(str) {
    const parsed = parseMessengerStructuredText(str);
    if (!parsed) return false;
    const state = inspectQueueRoutedMessengerEnvelope(parsed);
    return state.send && !state.unsafe;
}

function isMessengerSendWithBundledReadWatermark(str) {
    if (!str.includes("send_type")) return false;
    if (!hasReadReceiptWatermarkContext(str)) return false;
    if (hasMessengerReadReceiptWriteSignal(str)) return false;

    return (
        hasReadReceiptOperationContext(str) && hasMessengerThreadContext(str)
    );
}

function hasMessengerMessageSendIntent(str) {
    const text = String(str || "");
    const matchText = text.includes("\\")
        ? `${text} ${text.replace(/\\/g, "")}`
        : text;
    const hasQueueRoutedSend = hasSafeQueueRoutedMessengerSendIntent(text);
    if (!hasMessengerThreadContext(matchText) && !hasQueueRoutedSend)
        return false;
    if (hasQueueRoutedSend) return true;

    const hasSendOperationName = includesAny(matchText, [
        "send_message",
        "sendmessage",
        "message_send",
        "messagesend",
        "messenger_send_message",
        "messengersendmessage",
        "sendmessagemutation",
        "messengersendmessagemutation",
    ]);
    const hasClientMessageId = includesAny(matchText, [
        "offline_threading_id",
        "offlinethreadingid",
        "client_message_id",
        "clientmessageid",
        "client_mutation_id",
        "clientmutationid",
        "otid",
    ]);
    const hasMessagePayload = includesAny(matchText, [
        '"message"',
        "%22message%22",
        "message:",
        "message=",
        '"text"',
        "%22text%22",
        "text:",
        "text=",
        "body",
        "attachment",
        "sticker",
        "media",
        "encrypted_message",
        "encryptedmessage",
        "encrypted_payload",
        "encryptedpayload",
        "encrypted_blob",
        "encryptedblob",
        "encrypted_content",
        "encryptedcontent",
        "ciphertext",
        "reaction",
        "message_reaction",
        "messagereaction",
        "emoji",
        "quick_like",
        "quicklike",
        "like",
    ]);

    if (
        hasSendOperationName &&
        (hasMessagePayload ||
            hasClientMessageId ||
            matchText.includes("send_type"))
    )
        return true;
    return (
        matchText.includes("send_type") &&
        hasClientMessageId &&
        hasMessagePayload
    );
}

function hasMessengerDeliveryAckIntent(str) {
    if (!hasMessengerThreadContext(str)) return false;
    if (hasMessengerMessageSendIntent(str)) return true;
    if (hasMessengerReadReceiptWriteSignal(str)) return false;

    return includesAny(str, [
        "delivery_receipt",
        "deliveryreceipt",
        "delivery_receipts",
        "message_delivered",
        "messagedelivered",
        "markdelivered",
        "mark_delivered",
    ]);
}

export function sanitizeMessengerNetworkPayload(data, url = "", options = {}) {
    if (!isMessenger) return { data, changed: false };
    if (!shouldSanitizeMessengerNetworkPayload())
        return { data, changed: false };
    if (shouldBypassNativeMessageRequestTransport(data, url, options))
        return { data, changed: false };
    const urlString = String(url || "").toLowerCase();
    if (
        (isFacebookDotCom || isFacebookMessengerProxy) &&
        isMessengerRealtimeTransport(urlString)
    ) {
        const sanitizer = (value) =>
            sanitizeMessengerNetworkValue(
                value,
                urlString,
                options,
                0,
                isMessengerReadReceiptOnlyNetworkWrite,
            );
        const structuredBinary = sanitizeWholeJsonArrayBinary(data, sanitizer);
        if (structuredBinary.changed) {
            recordMessengerNetworkSanitization();
            return { data: structuredBinary.value, changed: true };
        }

        const framedBinary = sanitizeFramedJsonTaskBatchBinary(data, sanitizer);
        if (framedBinary.changed) {
            recordMessengerNetworkSanitization();
            return { data: framedBinary.value, changed: true };
        }
    }
    if (
        typeof URLSearchParams !== "undefined" &&
        data instanceof URLSearchParams
    ) {
        return sanitizeMessengerUrlSearchParams(data, urlString, options);
    }
    if (typeof FormData !== "undefined" && data instanceof FormData) {
        return sanitizeMessengerMultipart(data, urlString, options);
    }
    if (typeof data !== "string") return { data, changed: false };

    const trimmed = data.trim();
    if (!trimmed) {
        return { data, changed: false };
    }

    if (trimmed[0] !== "{" && trimmed[0] !== "[") {
        return sanitizeMessengerUrlEncodedPayload(data, urlString, options);
    }

    try {
        let sanitized = sanitizeJsonTaskBatchStringSource(
            data,
            (value, depth = 0) =>
                sanitizeMessengerNetworkValue(value, urlString, options, depth),
        );
        if (!sanitized.changed) {
            const parsed = JSON.parse(trimmed);
            const fallback = sanitizeMessengerNetworkValue(
                parsed,
                urlString,
                options,
            );
            sanitized = fallback.changed
                ? {
                      value: fallback.blockedAll
                          ? undefined
                          : JSON.stringify(fallback.value),
                      changed: true,
                      blockedAll: fallback.blockedAll,
                  }
                : fallback;
        }
        if (!sanitized.changed || sanitized.blockedAll)
            return { data, changed: false };

        try {
            if (typeof window !== "undefined") {
                window.__GHOSTIFY_SANITIZED_NETWORK_MESSAGES__ =
                    (window.__GHOSTIFY_SANITIZED_NETWORK_MESSAGES__ || 0) + 1;
            }
        } catch (e) {}

        return { data: sanitized.value, changed: true };
    } catch (e) {
        return { data, changed: false };
    }
}

function sanitizeMessengerMultipart(data, urlString, options) {
    try {
        if (!data.has("payload")) return { data, changed: false };
        const copy = new FormData();
        for (const [key, value] of data.entries()) copy.append(key, value);
        if (sanitizeMessengerFieldsInPlace(copy, urlString, options, true)) {
            return { data: copy, changed: true };
        }
    } catch (e) {}
    return { data, changed: false };
}

function sanitizeMessengerUrlSearchParams(params, urlString, options = {}) {
    try {
        const next = new URLSearchParams(params.toString());
        const changed = sanitizeMessengerFieldsInPlace(
            next,
            urlString,
            options,
        );
        return changed
            ? { data: next, changed: true }
            : { data: params, changed: false };
    } catch (e) {
        return { data: params, changed: false };
    }
}

function sanitizeMessengerUrlEncodedPayload(data, urlString, options = {}) {
    if (typeof URLSearchParams === "undefined") return { data, changed: false };

    try {
        const params = new URLSearchParams(data);
        const changed = sanitizeMessengerFieldsInPlace(
            params,
            urlString,
            options,
        );

        if (!changed) return { data, changed: false };

        return { data: params.toString(), changed: true };
    } catch (e) {
        return { data, changed: false };
    }
}

function sanitizeMessengerFieldsInPlace(
    params,
    urlString,
    options = {},
    multipart = false,
) {
    let changed = false;
    let removedPrivacyOnlyEntry = false;
    const entries = [...params.entries()];
    const nextEntries = [];

    for (const [key, value] of entries) {
        // Never parse uploaded files or user-authored multipart fields.
        if (multipart && (key !== "payload" || typeof value !== "string")) {
            nextEntries.push([key, value]);
            continue;
        }
        const trimmedValue = String(value || "").trim();
        if (
            !trimmedValue ||
            (trimmedValue[0] !== "{" && trimmedValue[0] !== "[")
        ) {
            nextEntries.push([key, value]);
            continue;
        }

        try {
            let sanitized = sanitizeJsonTaskBatchStringSource(
                value,
                (candidate, depth = 0) =>
                    sanitizeMessengerNetworkValue(
                        candidate,
                        urlString,
                        options,
                        depth,
                    ),
            );
            if (!sanitized.changed) {
                const parsed = JSON.parse(trimmedValue);
                const fallback = sanitizeMessengerNetworkValue(
                    parsed,
                    urlString,
                    options,
                );
                sanitized = fallback.changed
                    ? {
                          value: fallback.blockedAll
                              ? undefined
                              : JSON.stringify(fallback.value),
                          changed: true,
                          blockedAll: fallback.blockedAll,
                      }
                    : fallback;
            }
            if (!sanitized.changed) {
                nextEntries.push([key, value]);
                continue;
            }

            if (sanitized.blockedAll) {
                removedPrivacyOnlyEntry = true;
                changed = true;
                continue;
            }

            nextEntries.push([key, sanitized.value]);
            changed = true;
        } catch (e) {
            nextEntries.push([key, value]);
        }
    }

    if (removedPrivacyOnlyEntry) {
        const retainedText = nextEntries
            .filter(
                ([key, value]) =>
                    !multipart ||
                    (key === "payload" && typeof value === "string"),
            )
            .map(([, value]) => decode(value, TASK_INSPECT_LIMIT))
            .join(" ")
            .toLowerCase();
        const hasSafeRetainedTask =
            isMessengerNormalThreadListPaginationTask(retainedText) ||
            isMessageRequestHydrationRequest(retainedText, urlString, "");
        if (
            !hasMessengerMessageSendIntent(retainedText) &&
            !hasMessengerDeliveryAckIntent(retainedText) &&
            !hasSafeRetainedTask
        ) {
            return false;
        }
    }

    if (changed) {
        for (const key of new Set(entries.map(([entryKey]) => entryKey))) {
            params.delete(key);
        }
        for (const [key, value] of nextEntries) {
            params.append(key, value);
        }
    }

    if (changed) recordMessengerNetworkSanitization();
    return changed;
}

function recordMessengerNetworkSanitization() {
    try {
        if (typeof window !== "undefined") {
            window.__GHOSTIFY_SANITIZED_NETWORK_MESSAGES__ =
                (window.__GHOSTIFY_SANITIZED_NETWORK_MESSAGES__ || 0) + 1;
        }
    } catch (e) {}
}

function shouldSanitizeMessengerNetworkPayload() {
    return (
        (SETTINGS.msgSeen && !isKilled("msgSeen")) ||
        (SETTINGS.msgTyping && !isKilled("msgTyping"))
    );
}

function sanitizeMessengerNetworkValue(
    value,
    urlString,
    options,
    depth = 0,
    privacyOnlyPredicate = isMessengerPrivacyOnlyNetworkWrite,
) {
    if (!value || depth > 8) {
        return { value, changed: false, blockedAll: false };
    }

    if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed[0] !== "{" && trimmed[0] !== "[") {
            return { value, changed: false, blockedAll: false };
        }
        try {
            let sanitized = sanitizeJsonTaskBatchStringSource(
                value,
                (candidate, nestedDepth = 0) =>
                    sanitizeMessengerNetworkValue(
                        candidate,
                        urlString,
                        options,
                        depth + 1 + nestedDepth,
                        privacyOnlyPredicate,
                    ),
            );
            if (!sanitized.changed) {
                const parsed = JSON.parse(trimmed);
                const fallback = sanitizeMessengerNetworkValue(
                    parsed,
                    urlString,
                    options,
                    depth + 1,
                    privacyOnlyPredicate,
                );
                sanitized = fallback.changed
                    ? {
                          value: fallback.blockedAll
                              ? undefined
                              : JSON.stringify(fallback.value),
                          changed: true,
                          blockedAll: fallback.blockedAll,
                      }
                    : fallback;
            }
            if (!sanitized.changed)
                return { value, changed: false, blockedAll: false };
            return {
                value: sanitized.blockedAll ? undefined : sanitized.value,
                changed: true,
                blockedAll: sanitized.blockedAll,
            };
        } catch (e) {
            return { value, changed: false, blockedAll: false };
        }
    }

    if (Array.isArray(value)) {
        let changed = false;
        const next = [];

        for (const item of value) {
            const sanitizedItem = sanitizeMessengerNetworkValue(
                item,
                urlString,
                options,
                depth + 1,
                privacyOnlyPredicate,
            );
            if (sanitizedItem.blockedAll) {
                changed = true;
                continue;
            }

            const itemText = decode(
                sanitizedItem.value,
                TASK_INSPECT_LIMIT,
            ).toLowerCase();
            if (privacyOnlyPredicate(itemText, urlString, options)) {
                changed = true;
                continue;
            }

            changed = changed || sanitizedItem.changed;
            next.push(sanitizedItem.value);
        }

        return {
            value: changed ? next : value,
            changed,
            blockedAll: changed && next.length === 0,
        };
    }

    if (typeof value === "object") {
        const queueRoutedSend = sanitizeQueueRoutedMessengerSendTask(value);
        if (queueRoutedSend.changed) return queueRoutedSend;

        const ownText = decode(value, TASK_INSPECT_LIMIT).toLowerCase();
        if (isMessengerNormalThreadListPaginationTask(ownText)) {
            return { value, changed: false, blockedAll: false };
        }
        const structuredBatch = hasMessengerStructuredBatch(value);
        if (
            !structuredBatch &&
            (hasMessengerMessageSendIntent(ownText) ||
                hasMessengerDeliveryAckIntent(ownText))
        ) {
            return { value, changed: false, blockedAll: false };
        }
        if (
            !structuredBatch &&
            privacyOnlyPredicate(ownText, urlString, options)
        ) {
            return { value: undefined, changed: true, blockedAll: true };
        }

        let changed = false;
        const clone = {};

        for (const key of Object.keys(value)) {
            const child = value[key];
            const sanitizedChild = sanitizeMessengerNetworkValue(
                child,
                urlString,
                options,
                depth + 1,
                privacyOnlyPredicate,
            );
            if (sanitizedChild.blockedAll) {
                changed = true;
                continue;
            }

            changed = changed || sanitizedChild.changed;
            clone[key] = sanitizedChild.value;
        }

        return {
            value: changed ? clone : value,
            changed,
            blockedAll:
                changed &&
                (Object.keys(clone).length === 0 ||
                    (structuredBatch &&
                        !hasMessengerStructuredBatchItems(clone))),
        };
    }

    return { value, changed: false, blockedAll: false };
}

function isMessengerPrivacyOnlyNetworkWrite(str, urlString, options) {
    if (!str) return false;
    if (
        hasMessengerMessageSendIntent(str) ||
        hasMessengerDeliveryAckIntent(str)
    )
        return false;

    if (
        SETTINGS.msgSeen &&
        !isKilled("msgSeen") &&
        isMessengerReadReceiptNetworkTask(str, urlString, options)
    ) {
        return true;
    }

    if (
        SETTINGS.msgTyping &&
        !isKilled("msgTyping") &&
        isMessengerTypingNetworkTask(str, urlString)
    ) {
        return true;
    }

    return false;
}

function hasMessengerStructuredBatch(value) {
    if (!value || Array.isArray(value) || typeof value !== "object")
        return false;

    for (const [key, child] of Object.entries(value)) {
        const normalized = String(key || "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
        if (
            ["tasks", "tasklist", "batch"].includes(normalized) &&
            Array.isArray(child)
        )
            return true;
        if (normalized !== "payload" || typeof child !== "string") continue;

        const trimmed = child.trim();
        if (trimmed[0] !== "{") continue;
        try {
            const parsed = JSON.parse(trimmed);
            if (hasMessengerStructuredBatch(parsed)) return true;
        } catch (e) {}
    }

    return false;
}

function hasMessengerStructuredBatchItems(value) {
    if (!value || Array.isArray(value) || typeof value !== "object")
        return false;

    for (const [key, child] of Object.entries(value)) {
        const normalized = String(key || "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
        if (
            ["tasks", "tasklist", "batch"].includes(normalized) &&
            Array.isArray(child)
        ) {
            if (child.length > 0) return true;
            continue;
        }
        if (normalized !== "payload" || typeof child !== "string") continue;
        try {
            const parsed = JSON.parse(child.trim());
            if (hasMessengerStructuredBatchItems(parsed)) return true;
        } catch (e) {}
    }

    return false;
}

function isMessengerReadReceiptOnlyNetworkWrite(str, urlString, options) {
    if (
        !str ||
        hasMessengerMessageSendIntent(str) ||
        hasMessengerDeliveryAckIntent(str)
    )
        return false;
    if (isMessengerNormalThreadListPaginationTask(str)) return false;
    return (
        SETTINGS.msgSeen &&
        !isKilled("msgSeen") &&
        isMessengerReadReceiptNetworkTask(str, urlString, options)
    );
}

function isMessengerReadReceiptNetworkTask(str, urlString, _options) {
    if (isMessengerNormalThreadListPaginationTask(str)) return false;
    if (isMessengerReadReceiptWrite(str, urlString)) return true;
    if (!hasMessengerThreadContext(str)) return false;

    const hasTaskEnvelope = includesAny(str, [
        "label",
        "queue_name",
        "queuename",
        "payload",
        "tasks",
    ]);

    if (!hasTaskEnvelope && !hasReadReceiptOperationContext(str)) return false;

    return hasMessengerReadReceiptWriteSignal(str);
}

function isMessengerNormalThreadListPaginationTask(str) {
    const text = String(str || "").toLowerCase();
    if (
        !includesAny(text, [
            "mwchatthreadlistpaginationquery",
            "mwchatthreadlistquery",
            "messengerthreadlistpaginationquery",
            "messengerthreadlistquery",
            "threadlistpaginationquery",
        ])
    )
        return false;

    if (
        !includesAny(text, [
            "cursor",
            "pagination",
            "mwchat_fetch_thread_list",
            "fetch_thread_list",
            "thread_list",
            "threadlist",
        ])
    )
        return false;

    if (
        includesAny(text, [
            "markthreadasread",
            "mark_thread_as_read",
            "markthreadread",
            "mark_thread_read",
            "markasread",
            "mark_as_read",
            "markseen",
            "mark_seen",
            "threadseen",
            "thread_seen",
            "change_read_status",
            "lssendreadreceipt",
            "readreceiptmutation",
            "sendreadreceiptmutation",
            "sendreadreceiptstoredprocedure",
            "optimisticmarkthreadread",
            "updatethreadreadwatermark",
            "updatelastseenat",
            "updatelastreadwatermark",
            "update_last_read_watermark",
        ]) ||
        includesStandaloneTerm(text, ["sendreadreceipt", "send_read_receipt"])
    )
        return false;

    if (
        hasFieldValue(
            text,
            ["operation", "procedure", "command", "task_name"],
            [
                "thread_seen",
                "threadseen",
                "read_receipt",
                "readreceipt",
                "updatelastseenat",
                "updatelastreadwatermark",
                "update_last_read_watermark",
            ],
        )
    )
        return false;

    return !hasTruthyField(text, [
        "should_send_read_receipt",
        "shouldsendreadreceipt",
        "send_read_receipt",
        "sendreadreceipt",
        "read_receipt",
        "readreceipt",
        "mark_read",
        "markread",
        "mark_seen",
        "markseen",
        "thread_seen",
        "threadseen",
        "seen_by_viewer",
        "seenbyviewer",
    ]);
}

function isMessengerTypingNetworkTask(str, urlString) {
    if (isMessengerTypingWrite(str, urlString)) return true;
    if (!hasMessengerThreadContext(str)) return false;

    const hasTaskEnvelope = includesAny(str, [
        "label",
        "queue_name",
        "queuename",
        "payload",
        "tasks",
    ]);

    if (!hasTaskEnvelope && !hasReadReceiptOperationContext(str)) return false;

    return includesAny(str, [
        "sendchatstate",
        "send_chat_state",
        "sendchatstatefromcomposer",
        "typingindicatorstoredprocedure",
        "sendtypingindicator",
        "send_typing_indicator",
        "typing_indicator",
        "chatstate",
        "is_typing",
        "istyping",
    ]);
}

function isMessengerRealtimeTransport(urlString) {
    return (
        urlString.includes("/ws/realtime") ||
        urlString.includes("/ws/lightspeed") ||
        urlString.includes("/ws/streamcontroller") ||
        urlString.includes("/ws/rpsignaling") ||
        urlString.includes("edge-chat.messenger.com/chat") ||
        urlString.includes("edge-chat.facebook.com/chat")
    );
}

function isMessengerTypingWrite(str, urlString) {
    if (
        urlString.includes("/ajax/messaging/typ.php") ||
        urlString.includes("/ajax/chat/typ.php") ||
        urlString.includes("/ajax/mercury/typ.php")
    ) {
        return true;
    }

    if (!matchesPattern(str, PATTERNS.msgTyping)) return false;

    if (
        includesAny(str, [
            "sendtypingindicator",
            "send_typing_indicator",
            "send_typing",
            "sendchatstatefromcomposer",
            "sendchatstate",
            "send_chat_state",
            "chat_state",
            "chatstate",
            "typing_status",
            "typingindicatorstoredprocedure",
            "securetypingstate",
            "mawsecuretypingstate",
            "typingstate",
            "thread_typing",
            "orca_typing_notifications",
            "indicate_activity",
            "activity_indicator",
        ])
    ) {
        return hasMessengerTypingContext(str);
    }

    return (
        hasMessengerTypingContext(str) &&
        includesAny(str, [
            "is_typing",
            "istyping",
            "typing_on",
            "typing_indicator",
            "typing_status",
            "typingstate",
            "securetypingstate",
            "mawsecuretypingstate",
            "is_composing",
            "iscomposing",
            "composing",
            "chatstate",
            "send_typing",
            "send_typing_indicator",
            "send_chat_state",
            "sendchatstate",
        ])
    );
}

function hasMessengerTypingContext(str) {
    return (
        hasMessengerThreadContext(str) ||
        includesAny(str, [
            "composer",
            "ls_req",
            "/ls_req",
            "issue_new_task",
            "issuenewtask",
        ])
    );
}

function isInstagramStorySeenWrite(str) {
    if (
        includesAny(str, [
            "polarisapireelseenmutation",
            "xdt_mark_story_reel_seen",
            "26997980659837802",
            "polarisapiforcestoryseenmutation",
            "xdt_api__v1__stories__reel__seen",
            "9647304595318258",
            "api/v1/stories/reel/seen",
            "stories/reel/seen",
            "forceseenstoryid",
        ])
    ) {
        return true;
    }

    return (
        includesAny(str, ["viewseenat"]) &&
        includesAny(str, [
            "reelmediaid",
            "reelmediaownerid",
            "reelmediatakenat",
            "reelid",
        ])
    );
}

function hasInstagramStorySeenWriteIntent(str) {
    return (
        isInstagramStorySeenWrite(str) ||
        includesAny(str, [
            "storiesupdateseenmutation",
            "polarisstoriesseenmutation",
            "usepolarisstoriesv3seenmutation",
            "reelmediaseen",
            "storiesupdateseen",
            "seenstoriesupdatemutation",
            "xdt_mark_story_reel_seen",
            "api/v1/stories/reel/seen",
            "stories/reel/seen",
        ]) ||
        hasTruthyField(str, [
            "mark_story_seen",
            "markstoryseen",
            "update_seen_for_reel",
            "updateseenforreel",
            "reel_seen",
            "reelseen",
            "stories_update_seen",
            "storiesupdateseen",
            "mark_story_read",
            "markstoryread",
        ])
    );
}

function isStaticAsset(url, method = "") {
    const safeMethod = !method || method === "GET" || method === "HEAD";
    if (!safeMethod) return false;

    return (
        /\.(mp4|m4v|mov|webm|m3u8|mpd|m4s|ts|jpg|jpeg|png|webp|gif|mp3|wav|m4a|aac|css|js|mjs|woff2?)($|\?)/i.test(
            url,
        ) ||
        url.includes("static.xx.fbcdn.net/") ||
        url.includes("video.xx.fbcdn.net/") ||
        url.includes("/rsrc.php") ||
        url.includes("/ajax/bootloader-endpoint/")
    );
}

function isMediaAdOrPlayerRequest(str, urlString, method = "") {
    const text = `${str} ${urlString}`;
    if (isExplicitPrivacyWriteText(text, urlString)) return false;

    if (isStaticAsset(urlString, method)) return true;
    if (
        !["GET", "HEAD"].includes(String(method || "").toUpperCase()) &&
        isMediaCdnUrl(urlString)
    )
        return false;
    if (isMediaCdnUrl(urlString)) return true;

    const hasMediaContext = includesAny(text, [
        "video",
        "reel",
        "reels",
        "watch",
        "player",
        "playback",
        "playable",
        "playable_url",
        "dash",
        "dash_info",
        "manifest",
        "m3u8",
        "mpd",
        "m4s",
        "fbcdn",
        "scontent",
        "cdninstagram",
        "audio",
        "media",
    ]);

    const hasAdContext = includesAny(text, [
        "adbreak",
        "ad_break",
        "instream_ad",
        "instreamads",
        "commercial_break",
        "sponsored_video",
        "video_ad",
        "ad_client_token",
        "ad_creative",
        "ad_pod",
        "adsmanager",
        "adinterface",
    ]);

    if (!hasMediaContext && !hasAdContext) return false;

    if (isGraphQLRequest(text, urlString)) {
        const friendlyName = getFacebookGraphQLFriendlyName(text);
        if (
            friendlyName &&
            includesAny(friendlyName, [
                "video",
                "watch",
                "player",
                "reel",
                "media",
                "adbreak",
                "ad_break",
                "instream",
                "ads",
                "cometufi",
            ])
        ) {
            return true;
        }

        return (
            hasAdContext ||
            includesAny(text, [
                "playable_url",
                "dash_info",
                "video_versions",
                "video_dash_manifest",
                "browser_native_sd_url",
                "browser_native_hd_url",
                "ad_break",
                "adbreak",
                "watch_time",
                "player_state",
                "stream_type",
                "media_id",
                "video_id",
                "reel_media_id",
            ])
        );
    }

    return (
        hasAdContext ||
        includesAny(urlString, [
            "/video/",
            "/videos/",
            "/reel/",
            "/reels/",
            "/watch/",
            "/media/",
            "/ads/",
        ])
    );
}

function isMediaCdnUrl(urlString) {
    return (
        urlString.includes("video.xx.fbcdn.net/") ||
        urlString.includes("/video/") ||
        urlString.includes("/videos/") ||
        /\.(mp4|m4v|mov|webm|m3u8|mpd|m4s|ts)($|\?)/i.test(urlString)
    );
}

function isExplicitPrivacyWriteText(str, urlString) {
    return (
        isLegacyMessengerReadEndpoint(urlString) ||
        hasInstagramStorySeenWriteIntent(str) ||
        isInstagramDirectTypingWrite(str, urlString) ||
        isInstagramDirectSeenWrite(str, urlString) ||
        hasServerReadReceiptOrTypingCommand(str) ||
        hasMessengerReadReceiptWriteSignal(str) ||
        hasReadReceiptWatermarkContext(str)
    );
}

function hasServerReadReceiptOrTypingCommand(str) {
    const text = stripFalseyPrivacyFields(str);
    return includesAny(text, [
        "sendreadreceipt",
        "lssendreadreceipt",
        "readreceiptmutation",
        "send_read_receipt",
        "markthreadasread",
        "mark_thread_read",
        "markthreadreadmutation",
        "lsmarkthreadread",
        "mwmarkthreadread",
        "lsupdatethreadreadwatermark",
        "lsupdatelastreadwatermark",
        "sendtypingindicator",
        "lssendtypingindicator",
        "lssendtypingindicatorstoredprocedure",
        "send_typing_indicator",
        "sendchatstatefromcomposer",
        "sendchatstate",
        "send_chat_state",
        "typingindicatorstoredprocedure",
    ]);
}

function isFacebookExplicitMessengerSeenWrite(str, urlString) {
    if (urlString.includes("/ajax/mercury/change_read_status.php")) return true;
    if (isMessengerRealtimeReadBridgeWrite(str, urlString)) return true;
    if (isGraphQLRequest(str, urlString)) return false;

    if (
        !hasStrictFacebookMessengerWriteContext(str) &&
        !isMessengerRealtimeTransport(urlString)
    )
        return false;

    const hasExplicitWrite = hasMessengerReadReceiptWriteSignal(str);

    if (!hasExplicitWrite) return false;

    return (
        includesAny(str, [
            "mutation",
            "procedure",
            "storedprocedure",
            "ls_req",
            "/ls_req",
            "issue_new_task",
            "issuenewtask",
            "fb_api_req_friendly_name",
        ]) || isMessengerRealtimeTransport(urlString)
    );
}

function isFacebookExplicitMessengerTypingWrite(str, urlString) {
    if (
        urlString.includes("/ajax/messaging/typ.php") ||
        urlString.includes("/ajax/chat/typ.php") ||
        urlString.includes("/ajax/mercury/typ.php")
    ) {
        return true;
    }

    if (isGraphQLRequest(str, urlString)) return false;

    const hasExplicitWrite = includesAny(str, [
        "sendtypingindicator",
        "lssendtypingindicator",
        "lssendtypingindicatorstoredprocedure",
        "send_typing_indicator",
        "send_typing",
        "sendchatstatefromcomposer",
        "sendchatstate",
        "send_chat_state",
        "chat_state",
        "is_composing",
        "iscomposing",
        "composing",
        "typing_status",
        "typingindicatorstoredprocedure",
        "mawsecuretypingstate",
        "securetypingstate",
        "typingstate",
    ]);

    if (!hasExplicitWrite) return false;

    return (
        hasStrictFacebookMessengerWriteContext(str) ||
        hasMessengerThreadContext(str) ||
        isMessengerRealtimeTransport(urlString) ||
        includesAny(str, [
            "composer",
            "ls_req",
            "/ls_req",
            "issue_new_task",
            "issuenewtask",
        ])
    );
}

function isGraphQLRequest(str, urlString) {
    return (
        urlString.includes("/api/graphql") ||
        str.includes("fb_api_req_friendly_name") ||
        str.includes("doc_id")
    );
}

function isFacebookGraphQLMessengerSeenWrite(str) {
    const text = stripFalseyPrivacyFields(str);
    const hasNamedWrite =
        includesAny(text, [
            "markthreadasread",
            "mark_thread_read",
            "markthreadreadmutation",
            "markthreadread",
            "markread",
            "mark_read",
            "markseen",
            "mark_seen",
            "markasread",
            "mark_as_read",
            "lsmarkthreadread",
            "mwmarkthreadread",
            "lssendreadreceipt",
            "sendreadreceipt",
            "send_read_receipt",
            "readreceiptmutation",
            "readreceipt",
            "read_receipt",
            "lsupdatethreadreadwatermark",
            "lsupdatelastreadwatermark",
            "updatelastreadwatermark",
            "shouldsendreadreceipt",
            "should_send_read_receipt",
        ]) ||
        hasTruthyField(str, [
            "shouldsendreadreceipt",
            "should_send_read_receipt",
            "sendreadreceipt",
            "send_read_receipt",
            "readreceipt",
            "read_receipt",
            "markread",
            "mark_read",
            "markseen",
            "mark_seen",
            "markasread",
            "mark_as_read",
        ]);

    const hasWatermarkWrite =
        includesAny(str, [
            "last_read_watermark",
            "read_watermark",
            "watermarktimestamp",
            "watermark_timestamp",
        ]) &&
        includesAny(str, [
            "mutation",
            "ls_req",
            "/ls_req",
            "issue_new_task",
            "issuenewtask",
            "sendreadreceipt",
            "readreceipt",
            "markthread",
        ]);

    if (!hasNamedWrite && !hasWatermarkWrite) return false;
    if (
        isFacebookGraphQLMessengerQuery(str) &&
        !hasExplicitMessengerReadWriteCommand(str)
    )
        return false;

    return (
        hasStrictFacebookMessengerWriteContext(str) ||
        hasMessengerThreadContext(str) ||
        hasReadReceiptWatermarkContext(str)
    );
}

function isFacebookGraphQLMessengerTypingWrite(str) {
    const text = stripFalseyPrivacyFields(str);
    const hasExplicitWrite =
        includesAny(text, [
            "sendtypingindicator",
            "lssendtypingindicator",
            "lssendtypingindicatorstoredprocedure",
            "send_typing_indicator",
            "send_typing",
            "sendchatstatefromcomposer",
            "sendchatstate",
            "send_chat_state",
            "chat_state",
            "is_composing",
            "iscomposing",
            "composing",
            "typing_status",
            "typingindicatorstoredprocedure",
            "mawsecuretypingstate",
            "securetypingstate",
            "typingstate",
        ]) ||
        hasTruthyField(str, [
            "istyping",
            "is_typing",
            "iscomposing",
            "is_composing",
            "typingindicator",
            "typing_indicator",
        ]);

    if (!hasExplicitWrite) return false;
    if (
        isFacebookGraphQLMessengerQuery(text) &&
        !hasFacebookMessengerTypingWriteIntent(text)
    )
        return false;

    return (
        hasStrictFacebookMessengerWriteContext(text) ||
        hasMessengerThreadContext(text) ||
        includesAny(text, [
            "composer",
            "typing_indicator",
            "chatstate",
            "typingstate",
            "typing_status",
            "maw",
        ])
    );
}

function isFacebookGraphQLMessengerQuery(str) {
    const friendlyName = getFacebookGraphQLFriendlyName(str);
    const operationName = getFacebookGraphQLOperationName(str);
    if (
        (friendlyName && friendlyName.includes("mutation")) ||
        (operationName && operationName.includes("mutation"))
    )
        return false;
    if (
        friendlyName &&
        friendlyName.includes("query") &&
        !friendlyName.includes("mutation")
    )
        return true;
    if (
        operationName &&
        operationName.includes("query") &&
        !operationName.includes("mutation")
    )
        return true;

    return includesAny(str, [
        "ebmessagemetadataquery",
        "messagehistoryquery",
        "threadlistquery",
        "messagelistquery",
        "searchmessengerquery",
        "messengerthreadquery",
        "messengerthreadlistquery",
        "messengerinboxquery",
        "messagerequestsquery",
        "messagerequestquery",
        "message_requests",
        "message request",
        "messagerequests",
        "filteredthreads",
        "filtered_threads",
        "pendingthreads",
        "pending_threads",
        "spamthreads",
        "spam_threads",
    ]);
}

function getFacebookGraphQLFriendlyName(str) {
    const match =
        String(str || "").match(/fb_api_req_friendly_name=([^&\s]+)/) ||
        String(str || "").match(/"fb_api_req_friendly_name"\s*:\s*"([^"]+)/);
    return match ? String(match[1] || "").toLowerCase() : "";
}

function getFacebookGraphQLOperationName(str) {
    const match =
        String(str || "").match(/operationname=([^&\s]+)/) ||
        String(str || "").match(/"operationname"\s*:\s*"([^"]+)/) ||
        String(str || "").match(/"operation_name"\s*:\s*"([^"]+)/);
    return match ? String(match[1] || "").toLowerCase() : "";
}

function hasStrictFacebookMessengerWriteContext(str) {
    return includesAny(str, [
        "cometmessenger",
        "mwchat",
        "maw",
        "lsplatform",
        "thread_key",
        "threadkey",
        "thread_fbid",
        "threadfbid",
        "thread_id",
        "recipient_id",
        "message_thread",
        "act_thread_id",
    ]);
}

function stripInstagramUserAuthoredText(text) {
    return String(text || "")
        .replace(
            /((?:^|[&\s"{,])(?:text|message|item_text|client_context_message|reply_text|comment_text)\s*[=:]\s*)("[^"]*"|[^&\s,}]+)/gi,
            "$1<user_text>",
        )
        .replace(
            /((?:^|[&\s"{,])(?:text|message|item_text|client_context_message|reply_text|comment_text)"\s*:\s*)("[^"]*"|[^,}]+)/gi,
            "$1<user_text>",
        );
}

function hasInstagramDirectContext(str, urlString) {
    return includesAny(`${str} ${urlString}`, [
        "direct_v2",
        "/direct/",
        "directthread",
        "direct_thread",
        "polarisdirect",
        "xdt_direct",
        "instagramdirect",
        "thread_id",
        "threadid",
        "thread_pk",
        "inbox",
    ]);
}

function isInstagramDirectTypingWrite(str, urlString) {
    if (
        includesAny(urlString, [
            "/direct_v2/threads/broadcast/typing",
            "/direct_v2/threads/typing",
        ]) ||
        (urlString.includes("/direct_v2/threads/") &&
            urlString.includes("/typing"))
    ) {
        return true;
    }

    if (!hasInstagramDirectContext(str, urlString)) return false;

    const hasWriteContext = includesAny(str, [
        "mutation",
        "fb_api_req_friendly_name",
        "direct_v2",
        "thread_id",
        "threadid",
        "thread_pk",
        "recipient_id",
        "recipientid",
    ]);

    return (
        hasWriteContext &&
        includesAny(str, [
            "sendtypingindicator",
            "send_typing_indicator",
            "typingindicatorstoredprocedure",
            "directsendtyping",
            "direct_send_typing",
            "igdsendtyping",
            "typing_indicator",
            "is_typing",
            "typing_on",
            "is_composing",
        ])
    );
}

function isInstagramDirectMessageSendEndpoint(urlString) {
    return includesAny(urlString, [
        "/direct_v2/threads/broadcast/text",
        "/direct_v2/threads/broadcast/link",
        "/direct_v2/threads/broadcast/media",
        "/direct_v2/threads/broadcast/photo",
        "/direct_v2/threads/broadcast/video",
        "/direct_v2/threads/broadcast/voice",
        "/direct_v2/threads/broadcast/reel_share",
        "/direct_v2/threads/broadcast/story_share",
        "/direct_v2/threads/broadcast/profile",
        "/direct_v2/threads/broadcast/hashtag",
        "/direct_v2/threads/broadcast/location",
    ]);
}

function isInstagramDirectSeenWrite(str, urlString) {
    if (
        includesAny(urlString, [
            "/direct_v2/threads/seen",
            "/direct_v2/threads/mark_seen",
            "/direct_v2/threads/mark_read",
        ]) ||
        (urlString.includes("/direct_v2/threads/") &&
            includesAny(urlString, ["/seen", "mark_seen", "mark_read"]))
    ) {
        return true;
    }

    if (!hasInstagramDirectContext(str, urlString)) return false;

    const hasWriteContext = includesAny(str, [
        "mutation",
        "fb_api_req_friendly_name",
        "direct_v2",
        "thread_id",
        "threadid",
        "thread_pk",
        "item_id",
        "itemid",
        "watermark",
        "timestamp",
    ]);

    return (
        hasWriteContext &&
        includesAny(str, [
            "directmarkasseen",
            "directthreadmarkitemsseen",
            "polarisdirectmarkasseenmutation",
            "directseenmutation",
            "usepolarismarkthreadseenmutation",
            "useigdmarkthreadasreadmutation",
            "markthreadseenmutation",
            "markthreadasreadmutation",
            "markdirectthreadseen",
            "mark_direct_thread_seen",
            "mark_seen",
            "mark_read",
            "thread_seen",
            "markasseen",
        ])
    );
}

function isInstagramDirectSafeRequest(str, urlString, method) {
    if (!hasInstagramDirectContext(str, urlString)) return false;
    if (isInstagramDirectMessageSendEndpoint(urlString)) return true;

    if (
        isInstagramDirectTypingWrite(str, urlString) ||
        isInstagramDirectSeenWrite(str, urlString) ||
        isInstagramStorySeenWrite(str)
    ) {
        return false;
    }

    if (
        includesAny(urlString, [
            "/direct_v2/inbox",
            "/direct_v2/threads/",
            "/direct_v2/threads/broadcast/",
        ])
    ) {
        return true;
    }

    if (
        (method === "GET" || method === "HEAD") &&
        includesAny(urlString, ["/api/graphql", "/direct_v2/"])
    ) {
        return true;
    }

    if (
        isGraphQLRequest(str, urlString) &&
        includesAny(str, ["direct", "inbox", "thread"])
    ) {
        return true;
    }

    return (
        (str.includes("cursor") ||
            urlString.includes("cursor") ||
            str.includes("query_hash") ||
            str.includes("doc_id")) &&
        includesAny(str, ["direct", "inbox", "thread"])
    );
}

function isMessengerReadOnlyNavigationRequest(str, urlString, method) {
    if (isExplicitPrivacyWriteText(str, urlString)) return false;

    if (
        (method === "GET" || method === "HEAD") &&
        isGraphQLRequest(str, urlString)
    )
        return true;

    const friendlyName = getFacebookGraphQLFriendlyName(str);
    const operationName = getFacebookGraphQLOperationName(str);
    if (
        (friendlyName && friendlyName.includes("mutation")) ||
        (operationName && operationName.includes("mutation"))
    )
        return false;
    if (isFacebookGraphQLMessengerQuery(str)) return true;

    return (
        isGraphQLRequest(str, urlString) &&
        includesAny(str, [
            "message_requests",
            "message request",
            "messagerequests",
            "message_request",
            "inbox",
            "mailbox",
            "threadlist",
            "thread_list",
            "messagehistory",
            "message_history",
            "messagelist",
            "message_list",
            "filteredthreads",
            "filtered_threads",
            "pendingthreads",
            "pending_threads",
            "spamthreads",
            "spam_threads",
            "folder",
            "pagination",
            "cursor",
        ])
    );
}

// The JSON task batch a request carries, or "" when there is no single one.
// A form with a file is left alone: holding it would drop the file too.
function getTaskBatchSource(data) {
    let params = null;
    if (typeof data === "string") {
        if (data.trimStart()[0] === "{") return data;
        params = new URLSearchParams(data);
    } else if (
        typeof URLSearchParams !== "undefined" &&
        data instanceof URLSearchParams
    ) {
        params = data;
    } else if (typeof FormData !== "undefined" && data instanceof FormData) {
        for (const [, value] of data.entries()) {
            if (typeof value !== "string") return "";
        }
        params = data;
    }
    const payloads = params ? params.getAll("payload") : [];
    return payloads.length === 1 ? String(payloads[0]) : "";
}

// decode() reads only the start of a request, so a large receipt can name itself
// too late to be seen. Judge a complete batch task by task instead, and hold it
// only when every task is a receipt or typing write. A send is never held.
function classifyLargeTaskBatch(data, urlString, options) {
    try {
        const source = getTaskBatchSource(data);
        if (
            source.length < DEFAULT_DECODE_LIMIT ||
            source.length > TASK_INSPECT_LIMIT
        )
            return null;
        const batch = JSON.parse(source);
        if (!hasMessengerStructuredBatch(batch)) return null;
        const whole = decode(data, TASK_INSPECT_LIMIT).toLowerCase();
        if (
            hasMessengerMessageSendIntent(whole) ||
            hasMessengerDeliveryAckIntent(whole)
        )
            return null;
        const judge = (predicate) =>
            sanitizeMessengerNetworkValue(
                batch,
                urlString,
                options,
                0,
                predicate,
            );
        if (!judge(isMessengerPrivacyOnlyNetworkWrite).blockedAll) return null;
        return judge(isMessengerReadReceiptOnlyNetworkWrite).changed
            ? "MSG_SEEN"
            : "MSG_TYPING";
    } catch (e) {
        return null;
    }
}

// Fields whose string value is something the user wrote.
const AUTHORED_TEXT_KEYS = new Set([
    "text",
    "message",
    "itemtext",
    "replytext",
    "commenttext",
    "sensitivestringvalue",
    "caption",
    "biography",
]);

function parseJsonContainer(text) {
    const trimmed = text.trim();
    if (trimmed[0] !== "{" && trimmed[0] !== "[") return null;
    try {
        return JSON.parse(trimmed);
    } catch (e) {
        return null;
    }
}

// Returns a copy with the user's own words blanked, or the same value when
// there are none. Nested JSON strings are searched, never blanked whole, so a
// command inside one stays visible.
function redactAuthoredValue(value, key = "", depth = 0) {
    if (depth > 12) return value;
    if (typeof value === "string") {
        const parsed = parseJsonContainer(value);
        if (parsed) {
            const redacted = redactAuthoredValue(parsed, "", depth + 1);
            return redacted === parsed ? value : JSON.stringify(redacted);
        }
        const authored = AUTHORED_TEXT_KEYS.has(
            normalizeMessengerPayloadKey(key),
        );
        return authored ? "" : value;
    }
    if (!value || typeof value !== "object") return value;

    let changed = false;
    const copy = Array.isArray(value) ? [] : {};
    for (const childKey of Object.keys(value)) {
        const child = value[childKey];
        copy[childKey] = redactAuthoredValue(child, childKey, depth + 1);
        changed = changed || copy[childKey] !== child;
    }
    return changed ? copy : value;
}

// The request body without the user's own words, or null when nothing could be
// removed. Used for classification only; it is never sent.
function redactAuthoredBody(data) {
    try {
        if (typeof data === "string" && parseJsonContainer(data)) {
            const redacted = redactAuthoredValue(data);
            return redacted === data ? null : redacted;
        }

        const isForm =
            typeof FormData !== "undefined" && data instanceof FormData;
        const isParams =
            typeof URLSearchParams !== "undefined" &&
            data instanceof URLSearchParams;
        const isEncoded =
            typeof data === "string" && /^[\w.%[\]-]+=/.test(data);
        if (!isForm && !isParams && !isEncoded) return null;

        const source = isEncoded ? new URLSearchParams(data) : data;
        const copy = isForm ? new FormData() : new URLSearchParams();
        let changed = false;
        for (const [key, value] of source.entries()) {
            const redacted = redactAuthoredValue(value, key);
            changed = changed || redacted !== value;
            copy.append(key, redacted);
        }
        if (!changed) return null;
        if (!isEncoded) return copy;
        // Re-encoding must not push later fields past the decode limit.
        const text = copy.toString();
        return text.length > data.length && text.length > DEFAULT_DECODE_LIMIT
            ? null
            : text;
    } catch (e) {
        return null;
    }
}

// A post, comment, or message can contain the same words as a privacy signal.
// Hold a request only if it still looks like one without the user's own words.
function classifyBlock(data, url = "", options = {}) {
    const blockType = classifyRequest(data, url, options);
    if (!blockType || !(isFacebookDotCom || isInstagram)) return blockType;
    const redacted = redactAuthoredBody(data);
    return redacted === null
        ? blockType
        : classifyRequest(redacted, url, options);
}

function classifyRequest(data, url = "", options = {}) {
    const urlString = String(url || "");
    const method = String(options.method || "").toUpperCase();
    if (isStaticAsset(urlString, method)) return null;
    if (shouldBypassNativeMessageRequestTransport(data, urlString, { method }))
        return null;

    let decodedBody = decode(data).toLowerCase();
    // A long caption can exhaust the prefix before the Messenger task field.
    // Keep the original prefix and only supplement it with a complete, bounded
    // task batch. Never classify a partial batch or one of several in isolation.
    if (
        isMessenger &&
        decodedBody.length >= DEFAULT_DECODE_LIMIT &&
        typeof FormData !== "undefined" &&
        data instanceof FormData
    ) {
        const payloads = data.getAll("payload");
        const payload = payloads[0];
        if (
            payloads.length === 1 &&
            typeof payload === "string" &&
            payload.length <= DEFAULT_DECODE_LIMIT
        ) {
            try {
                if (Array.isArray(JSON.parse(payload)?.tasks))
                    decodedBody += " " + payload.toLowerCase();
            } catch (e) {}
        }
    }
    const str = `${decodedBody} ${urlString}`.toLowerCase();
    const isFacebookPage = isFacebookDotCom && !isMessengerDotCom;

    if (isMessenger && decodedBody.length >= DEFAULT_DECODE_LIMIT) {
        const large = classifyLargeTaskBatch(
            data,
            urlString.toLowerCase(),
            options,
        );
        if (large) return large;
    }

    if (isFacebookPage) {
        if (isMessageRequestHydrationRequest(str, urlString, method))
            return null;
        if (hasMessengerMessageSendIntent(str)) return null;
        if (hasMessengerDeliveryAckIntent(str)) return null;

        if (
            SETTINGS.msgSeen &&
            !isKilled("msgSeen") &&
            isGraphQLRequest(str, urlString) &&
            isFacebookGraphQLMessengerSeenWrite(str)
        ) {
            return "MSG_SEEN";
        }

        if (
            SETTINGS.msgSeen &&
            !isKilled("msgSeen") &&
            isFacebookExplicitMessengerSeenWrite(str, urlString)
        ) {
            return "MSG_SEEN";
        }

        if (isMessengerNormalThreadListPaginationTask(str)) return null;

        if (
            SETTINGS.msgTyping &&
            !isKilled("msgTyping") &&
            isGraphQLRequest(str, urlString) &&
            isFacebookGraphQLMessengerTypingWrite(str)
        ) {
            return "MSG_TYPING";
        }

        if (
            SETTINGS.msgTyping &&
            !isKilled("msgTyping") &&
            isFacebookExplicitMessengerTypingWrite(str, urlString)
        ) {
            return "MSG_TYPING";
        }

        if (
            SETTINGS.msgStory &&
            !isKilled("msgStory") &&
            isFacebookMobileStorySeenWebLiteFrame(data, urlString)
        ) {
            return "MSG_STORY";
        }

        if (
            SETTINGS.msgStory &&
            !isKilled("msgStory") &&
            hasExplicitStorySeenSignal(str) &&
            matchesPattern(str, PATTERNS.msgStory)
        ) {
            return "MSG_STORY";
        }

        if (isMediaAdOrPlayerRequest(str, urlString, method)) return null;
        if (isMessengerReadOnlyNavigationRequest(str, urlString, method))
            return null;

        return null;
    }

    if (isMessenger) {
        if (hasMessengerMessageSendIntent(str)) return null;
        if (hasMessengerDeliveryAckIntent(str)) return null;
        if (isMessageRequestHydrationRequest(str, urlString, method))
            return null;

        if (SETTINGS.msgSeen && !isKilled("msgSeen")) {
            if (isMessengerReadReceiptWrite(str, urlString)) {
                return "MSG_SEEN";
            }
        }

        if (
            str.includes("delivery_receipt") &&
            !hasMessengerReadReceiptSignal(str)
        )
            return null;

        if (
            SETTINGS.msgTyping &&
            !isKilled("msgTyping") &&
            (!isFacebookPage || hasFacebookMessengerContext(str)) &&
            isMessengerTypingWrite(str, urlString)
        ) {
            return "MSG_TYPING";
        }

        if (
            SETTINGS.msgStory &&
            !isKilled("msgStory") &&
            (!isFacebookPage || hasExplicitStorySeenSignal(str)) &&
            matchesPattern(str, PATTERNS.msgStory)
        ) {
            return "MSG_STORY";
        }

        if (isMediaAdOrPlayerRequest(str, urlString, method)) return null;
        if (isMessengerReadOnlyNavigationRequest(str, urlString, method))
            return null;

        return null;
    }

    if (isInstagram) {
        const instagramMatchText =
            `${stripInstagramUserAuthoredText(decodedBody)} ${urlString}`.toLowerCase();
        const storyViewerLookup =
            isInstagramStoryViewerLookup(instagramMatchText);

        if (isInstagramDirectMessageSendEndpoint(urlString)) return null;

        if (
            SETTINGS.igTyping &&
            !isKilled("igTyping") &&
            isInstagramDirectTypingWrite(instagramMatchText, urlString)
        ) {
            return "IG_TYPING";
        }

        if (
            SETTINGS.igStory &&
            !isKilled("igStory") &&
            isInstagramStorySeenWrite(instagramMatchText)
        ) {
            return "IG_STORY";
        }

        if (
            SETTINGS.igSeen &&
            !isKilled("igSeen") &&
            isInstagramDirectSeenWrite(instagramMatchText, urlString)
        ) {
            return "IG_SEEN";
        }

        if (isMediaAdOrPlayerRequest(instagramMatchText, urlString, method))
            return null;
        if (
            instagramMatchText.includes("cursor") ||
            urlString.includes("cursor") ||
            instagramMatchText.includes("query_hash") ||
            instagramMatchText.includes("doc_id")
        ) {
            const hasFallbackPrivacyPattern =
                (SETTINGS.igStory &&
                    !isKilled("igStory") &&
                    !storyViewerLookup &&
                    matchesPattern(instagramMatchText, PATTERNS.igStory)) ||
                (SETTINGS.igTyping &&
                    !isKilled("igTyping") &&
                    matchesPattern(instagramMatchText, PATTERNS.igTyping)) ||
                (SETTINGS.igSeen &&
                    !isKilled("igSeen") &&
                    matchesPattern(instagramMatchText, PATTERNS.igSeen));
            if (!hasFallbackPrivacyPattern) return null;
        }

        if (isInstagramDirectSafeRequest(instagramMatchText, urlString, method))
            return null;

        if (
            SETTINGS.igStory &&
            !isKilled("igStory") &&
            !storyViewerLookup &&
            matchesPattern(instagramMatchText, PATTERNS.igStory)
        ) {
            return "IG_STORY";
        }

        if (
            SETTINGS.igTyping &&
            !isKilled("igTyping") &&
            matchesPattern(instagramMatchText, PATTERNS.igTyping)
        ) {
            return "IG_TYPING";
        }

        if (
            SETTINGS.igSeen &&
            !isKilled("igSeen") &&
            matchesPattern(instagramMatchText, PATTERNS.igSeen)
        ) {
            return "IG_SEEN";
        }

        if (
            instagramMatchText.includes("cursor") ||
            urlString.includes("cursor")
        )
            return null;
        if (instagramMatchText.includes("query_hash")) return null;
        if (instagramMatchText.includes("doc_id")) return null;

        return null;
    }

    return null;
}

const BLOCK_TYPE_SIGNALS = {
    MSG_SEEN: "seen",
    IG_SEEN: "seen",
    MSG_TYPING: "typing",
    IG_TYPING: "typing",
    MSG_STORY: "story",
    IG_STORY: "story",
};

export function getPlatform() {
    if (isInstagram) return "instagram";
    if (isFacebookDotCom && !isMessengerDotCom) return "facebook";
    return "messenger";
}

export function getBlockSignal(blockType) {
    return BLOCK_TYPE_SIGNALS[blockType] || null;
}

// "<platform>:<id>" for the chat open in this frame, or null.
export function getCurrentThreadKey() {
    try {
        return getThreadKey(window.location.href);
    } catch (e) {
        return null;
    }
}

export function shouldBlock(data, url = "", options = {}) {
    const blockType = classifyBlock(data, url, options);
    if (!blockType) return blockType;
    const signal = BLOCK_TYPE_SIGNALS[blockType];
    if (
        signal &&
        !getPolicy().shouldHold(signal, {
            platform: getPlatform(),
            threadKey: getCurrentThreadKey(),
        })
    ) {
        return null;
    }
    return blockType;
}

// True when the request looks like the user sending a message. Used only by the
// reply.sent tap; it never inspects or exposes message content.
export function isMessageSendRequest(data, url = "", options = {}) {
    const urlString = String(url || "");
    const method = String(options.method || "").toUpperCase();
    if (isInstagram) return isInstagramDirectMessageSendEndpoint(urlString);
    if (!isMessenger) return false;
    if (isStaticAsset(urlString, method)) return false;
    const str = `${decode(data)} ${urlString}`.toLowerCase();
    return hasMessengerMessageSendIntent(str);
}

export function isNativeMessageRequestBypassActive() {
    try {
        if (typeof window === "undefined") return false;
        return (
            Number(window.__GHOSTIFY_MESSAGE_REQUEST_NATIVE_UNTIL__ || 0) >
            Date.now()
        );
    } catch (e) {
        return false;
    }
}

export function shouldBypassNativeMessageRequestTransport(
    data,
    url = "",
    options = {},
) {
    if (!isNativeMessageRequestBypassActive()) return false;

    const urlString = String(url || "").toLowerCase();
    const method = String(options.method || "").toUpperCase();
    const decodedBody = decode(data).toLowerCase();
    const str = `${decodedBody} ${urlString}`;

    return isMessageRequestHydrationRequest(str, urlString, method);
}
