// GH-POPUP-I18N-001: ES, PT-BR and ID translations, the English fallback, the
// ?lang= preview, and the guards that keep the four message files in step.
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const {
    createFakeI18n,
    createPopup,
    readLocale,
} = require("../popup/support/popup-harness");
const { createDocument } = require("../popup/support/fake-dom");

const LOCALES = ["en", "es", "pt_BR", "id"];
const messages = Object.fromEntries(LOCALES.map((l) => [l, readLocale(l)]));
const en = messages.en;
const popupHtml = fs.readFileSync("dist/popup.html", "utf8");
const popupJs = fs.readFileSync("dist/js/popup.js", "utf8");
const manifest = JSON.parse(fs.readFileSync("dist/manifest.json", "utf8"));

const MAX_LENGTH = {
    resumeButton: 12,
    reviewNotNow: 14,
    reviewRate: 12,
    // The footer is one 288 px row; these two must never be longer than English.
    rateLink: 13,
    helpFeedbackLink: 15,
};

function placeholderNames(entry) {
    return Object.keys(entry.placeholders || {})
        .map((n) => n.toLowerCase())
        .sort();
}

// The hint under the idle Pause button.
function hintText(popup) {
    return popup.document.querySelector('[data-i18n="pauseUntilResume"]')
        .textContent;
}

function tokensIn(text) {
    return [...text.matchAll(/\$([A-Za-z0-9_@]+)\$/g)]
        .map((m) => m[1].toLowerCase())
        .sort();
}

function testManifestAndFiles() {
    assert.strictEqual(manifest.default_locale, "en");
    for (const locale of LOCALES) {
        assert(
            fs.existsSync(
                path.join("dist", "_locales", locale, "messages.json"),
            ),
            `${locale} messages.json exists`,
        );
    }
    assert.deepStrictEqual(
        fs.readdirSync("dist/_locales").sort(),
        [...LOCALES].sort(),
        "exactly en, es, pt_BR and id",
    );
}

function testSameKeysAndShape() {
    const keys = Object.keys(en).sort();
    for (const locale of LOCALES) {
        assert.deepStrictEqual(
            Object.keys(messages[locale]).sort(),
            keys,
            `${locale} must have exactly the English key set`,
        );
        for (const key of keys) {
            const entry = messages[locale][key];
            assert(
                typeof entry.message === "string" && entry.message.trim(),
                `${locale}.${key} must be a non-empty message`,
            );
            assert(
                /^[A-Za-z0-9_]+$/.test(key),
                `${key} must be a legal message name`,
            );
            assert.deepStrictEqual(
                tokensIn(entry.message),
                placeholderNames(entry),
                `${locale}.${key}: every placeholder is used and every token is defined`,
            );
            assert.deepStrictEqual(
                placeholderNames(entry),
                placeholderNames(en[key]),
                `${locale}.${key} must use the same placeholder names as English`,
            );
            for (const [name, placeholder] of Object.entries(
                entry.placeholders || {},
            )) {
                assert.strictEqual(
                    placeholder.content,
                    en[key].placeholders[name].content,
                    `${locale}.${key}.${name} content must match English`,
                );
            }
            assert(
                !/[<>]/.test(entry.message) &&
                    !/title\s*=/i.test(entry.message),
                `${locale}.${key} must hold plain text only`,
            );
            assert(
                !entry.message.replace(/\$[A-Za-z0-9_@]+\$/g, "").includes("$"),
                `${locale}.${key} must not contain a stray $`,
            );
            assert.strictEqual(
                entry.message,
                entry.message.trim(),
                `${locale}.${key} must not have edge spaces`,
            );
        }
    }
    for (const key of keys) {
        assert(
            typeof en[key].description === "string" &&
                en[key].description.trim().length > 10,
            `en.${key} needs a description for translators`,
        );
    }
}

function testButtonLengthCaps() {
    for (const [key, cap] of Object.entries(MAX_LENGTH)) {
        for (const locale of LOCALES) {
            assert(
                messages[locale][key].message.length <= cap,
                `${locale}.${key} ("${messages[locale][key].message}") must be at most ${cap} characters so 320 px never clips`,
            );
        }
    }
}

function testBrandNamesAreNeverTranslated() {
    const brands = [
        "Ghostify",
        "Instagram",
        "Facebook",
        "Messenger",
        "GitHub",
        "Chrome Web Store",
        "Microsoft Edge Add-ons",
        "Firefox Add-ons",
    ];
    // The footer link label is shortened to fit one row; its tooltip and screen
    // reader label (rateTooltipChrome, rateAriaChrome) keep the brand name.
    const shortened = new Set(["rateLink"]);
    for (const key of Object.keys(en)) {
        if (shortened.has(key)) continue;
        for (const brand of brands) {
            if (!en[key].message.includes(brand)) continue;
            for (const locale of LOCALES) {
                assert(
                    messages[locale][key].message.includes(brand),
                    `${locale}.${key} must keep "${brand}" untranslated`,
                );
            }
        }
    }
    for (const locale of LOCALES) {
        for (const key of Object.keys(en)) {
            assert(
                !/Ghostify Pro/.test(messages[locale][key].message),
                "Ghostify Pro is a brand name with no message key",
            );
        }
    }
}

function testGlossary() {
    const expect = {
        es: {
            rowHideSeen: /Visto/,
            rowHideTyping: /Escribiendo/,
            rowHideStory: /[Vv]istas de historias/,
            pauseLabel: /Pausar/,
            resumeButton: /Reanudar/,
        },
        pt_BR: {
            rowHideSeen: /Visto/,
            rowHideTyping: /Digitando/,
            rowHideStory: /[Vv]isualizações de stories/,
            pauseLabel: /Pausar/,
            resumeButton: /Retomar/,
        },
        id: {
            rowHideSeen: /Dilihat/,
            rowHideTyping: /Mengetik/,
            rowHideStory: /[Pp]enonton cerita/,
            pauseLabel: /Jeda/,
            resumeButton: /Lanjutkan/,
        },
    };
    for (const [locale, table] of Object.entries(expect)) {
        for (const [key, pattern] of Object.entries(table)) {
            assert(
                pattern.test(messages[locale][key].message),
                `${locale}.${key} must use the glossary word`,
            );
        }
    }
    // The paused hint is the same short promise in every language.
    assert.deepStrictEqual(
        Object.fromEntries(
            LOCALES.map((l) => [l, messages[l].pausedHint.message]),
        ),
        {
            en: "Nothing is hidden",
            es: "Nada está oculto",
            pt_BR: "Nada está oculto",
            id: "Tidak ada yang disembunyikan",
        },
    );
    assert.strictEqual(en.pauseUntilResume.message, "Until you resume");
    assert.strictEqual(
        en.pauseStartAria.message,
        "Pause Ghostify until you resume",
    );
}

function testRemovedKeysStayRemoved() {
    for (const key of [
        "optionsAria",
        "optionsMenuAria",
        "pauseFor15m",
        "pauseFor1h",
        "pauseFor24h",
        "letSeenThrough",
        "prefWarn",
        "prefBlur",
        "pauseButton15m",
        "pauseButton1h",
        "pauseButton24h",
        "pauseTimeLeft",
        "timeHoursMinutes",
        "pausedFor",
        "duration15m",
        "duration1h",
        "duration24h",
        "letSeenNote",
        "replyWarningNote",
    ]) {
        for (const locale of LOCALES) {
            assert.strictEqual(
                messages[locale][key],
                undefined,
                `${locale}.${key} was removed with its feature`,
            );
        }
    }
}

function testMenuKeysMatchTheMenuStrings() {
    const menus = fs.readFileSync("src/background/menus.js", "utf8");
    const expected = {
        pauseGhostify: "Pause Ghostify",
        resumeGhostify: "Resume Ghostify",
    };
    for (const [key, english] of Object.entries(expected)) {
        assert.strictEqual(en[key].message, english);
        assert(
            menus.includes(`"${english}"`),
            `menus.js still has "${english}"`,
        );
        assert(menus.includes(key), `menus.js reads the ${key} message`);
    }
    const content = fs.readFileSync("src/content.js", "utf8");
    assert(
        !content.includes("replyWarningNote"),
        "the reply warning was removed from the content script",
    );
}

function testHtmlKeysExistAndMatchEnglish() {
    const document = createDocument(popupHtml);
    const checks = [
        ["data-i18n", (el) => el.textContent.trim()],
        ["data-i18n-aria", (el) => el.getAttribute("aria-label")],
        ["data-i18n-tooltip", (el) => el.getAttribute("data-tooltip")],
    ];
    let seen = 0;
    for (const [attr, read] of checks) {
        for (const el of document.querySelectorAll(`[${attr}]`)) {
            const key = el.getAttribute(attr);
            assert(en[key], `${attr}="${key}" must exist in the English file`);
            assert(
                !en[key].placeholders,
                `${attr}="${key}" is static text and cannot take placeholders`,
            );
            assert.strictEqual(
                read(el),
                en[key].message,
                `${attr}="${key}": popup.html English must equal the English message`,
            );
            seen += 1;
        }
    }
    assert(seen >= 40, `expected many translated elements, saw ${seen}`);
    assert(!/\stitle\s*=/.test(popupHtml), "no native title attributes");
    assert(
        !/setAttribute\(\s*['"]title['"]/.test(popupJs),
        "popup.js never sets a native title",
    );
}

function testJsFallbacksMatchEnglish() {
    const calls = [
        ...popupJs.matchAll(
            /\bt\(\s*'([A-Za-z0-9_]+)'\s*,\s*'((?:[^'\\]|\\.)*)'/g,
        ),
    ];
    assert(calls.length >= 25, `expected many t() calls, saw ${calls.length}`);
    for (const [, key, fallback] of calls) {
        assert(en[key], `popup.js calls t('${key}') but the key is missing`);
        const expected = en[key].message.replace(
            /\$([A-Za-z0-9_@]+)\$/g,
            (_, name) => {
                const entry = Object.entries(en[key].placeholders).find(
                    ([n]) => n.toLowerCase() === name.toLowerCase(),
                );
                return entry[1].content;
            },
        );
        assert.strictEqual(
            fallback.replace(/\\'/g, "'"),
            expected,
            `t('${key}') English fallback must equal the English message`,
        );
    }
}

function testNoDeadKeys() {
    const haystack = [
        popupHtml,
        popupJs,
        fs.readFileSync("src/content.js", "utf8"),
        fs.readFileSync("src/background/menus.js", "utf8"),
    ].join("\n");
    for (const key of Object.keys(en)) {
        assert(haystack.includes(key), `message ${key} is not used anywhere`);
    }
}

async function testEnglishFallbackWithoutI18n() {
    const popup = createPopup();
    await popup.open();
    assert.strictEqual(
        popup.$("pause-start").getAttribute("aria-label"),
        "Pause Ghostify until you resume",
    );
    assert.strictEqual(hintText(popup), "Until you resume");
    assert.deepStrictEqual(
        popup.document
            .querySelectorAll(".platform-count")
            .map((c) => c.dataset.label),
        ["3 of 3 on", "3 of 3 on"],
    );
    assert.strictEqual(
        popup.$("public-status-link").getAttribute("aria-label"),
        "Open Ghostify status page. Verified Jul 18.",
    );
    assert.strictEqual(popup.document.documentElement.lang, "en");
}

async function testEnglishFallbackWhenI18nReturnsNothing() {
    const i18n = createFakeI18n("es");
    const real = i18n.getMessage.bind(i18n);
    i18n.getMessage = (key, subs) =>
        key === "pauseUntilResume" ? "" : real(key, subs);
    const popup = createPopup({ i18n });
    await popup.open();
    assert.strictEqual(
        hintText(popup),
        "Until you resume",
        "an empty translation falls back to the English text",
    );
    assert.strictEqual(
        popup.document.querySelector(".pause-label-text").textContent,
        "Pausar",
    );

    const throwing = createPopup({
        i18n: {
            getMessage() {
                throw new Error("i18n broke");
            },
            getUILanguage() {
                throw new Error("i18n broke");
            },
        },
    });
    await throwing.open();
    assert.strictEqual(hintText(throwing), "Until you resume");
    throwing.$("ig-seen").click();
    await throwing.flush();
    assert(throwing.log.sets.some((v) => "ghostifySettings" in v));
}

async function testEachLocaleRendersItsOwnText() {
    const expected = {
        es: {
            pauseLabel: "Pausar",
            pauseHint: "Hasta que lo reanudes",
            rowFirst: "Ocultar Visto",
            count: "3 de 3 activos",
            lang: "es",
            resume: "Reanudar",
        },
        pt_BR: {
            pauseLabel: "Pausar",
            pauseHint: "Até você retomar",
            rowFirst: "Ocultar Visto",
            count: "3 de 3 ativos",
            lang: "pt-BR",
            resume: "Retomar",
        },
        id: {
            pauseLabel: "Jeda",
            pauseHint: "Sampai kamu lanjutkan",
            rowFirst: "Sembunyikan Dilihat",
            count: "3 dari 3 aktif",
            lang: "id",
            resume: "Lanjutkan",
        },
    };
    for (const [locale, want] of Object.entries(expected)) {
        const popup = createPopup({ i18n: createFakeI18n(locale) });
        await popup.open();
        assert.strictEqual(
            popup.document.querySelector(".pause-label-text").textContent,
            want.pauseLabel,
        );
        assert.strictEqual(hintText(popup), want.pauseHint);
        assert.strictEqual(
            popup.$("pause-start").getAttribute("aria-label"),
            messages[locale].pauseStartAria.message,
        );
        assert.strictEqual(
            popup.document.querySelector('[data-i18n="rowHideSeen"]')
                .textContent,
            want.rowFirst,
        );
        assert.strictEqual(
            popup.document.querySelector(".platform-count").dataset.label,
            want.count,
        );
        assert.strictEqual(popup.$("pause-resume").textContent, want.resume);
        assert.strictEqual(popup.document.documentElement.lang, want.lang);
        assert.strictEqual(
            popup.$("help-copy").getAttribute("aria-label"),
            popup.context.t("helpCopyAria", "x", ["hendrizzzz.dev@gmail.com"]),
        );
        assert(
            popup
                .$("help-copy")
                .getAttribute("aria-label")
                .includes("hendrizzzz.dev@gmail.com"),
        );

        // Never-translated names survive.
        for (const id of ["ig-seen", "msg-seen"]) {
            assert(
                /Instagram|Messenger/.test(
                    popup.$(id).getAttribute("aria-label"),
                ),
            );
        }
        assert.strictEqual(
            popup.document.querySelector("#instagram-heading span").textContent,
            "Instagram",
        );
        assert.strictEqual(
            popup.document.querySelector(".header h1").textContent,
            "Ghostify",
        );
        assert.strictEqual(
            popup.document.querySelector(".help-item--email .help-item-note")
                .textContent,
            "hendrizzzz.dev@gmail.com",
        );

        // Dynamic strings use the language too: pause strip and pill.
        popup.$("pause-start").click();
        await popup.flush();
        assert.strictEqual(
            popup.$("public-status-summary").textContent,
            messages[locale].pausedLabel.message,
        );
        assert.strictEqual(
            popup.document.querySelector("#pause-active .pause-state-label")
                .textContent,
            messages[locale].pausedLabel.message,
        );
        assert.strictEqual(
            popup.document.querySelector('[data-i18n="pausedHint"]')
                .textContent,
            messages[locale].pausedHint.message,
        );
        assert.strictEqual(
            popup.$("pause-announce").textContent,
            messages[locale].pausedLabel.message,
        );
        assert.strictEqual(
            popup.$("public-status-link").getAttribute("aria-label"),
            messages[locale].statusAriaPaused.message,
        );
    }
}

async function testLangPreviewParameter() {
    const requested = [];
    const fetchStub = async (url) => {
        requested.push(url);
        const match = /_locales\/([A-Za-z_]+)\/messages\.json$/.exec(url);
        if (!match || !messages[match[1]]) return { ok: false };
        return { ok: true, json: async () => messages[match[1]] };
    };

    const es = createPopup({ search: "?lang=es", fetch: fetchStub });
    await es.open();
    assert.deepStrictEqual(requested, ["_locales/es/messages.json"]);
    assert.strictEqual(
        es.document.querySelector(".pause-label-text").textContent,
        "Pausar",
    );
    assert.strictEqual(hintText(es), "Hasta que lo reanudes");
    assert.strictEqual(
        es.document.querySelector(".platform-count").dataset.label,
        "3 de 3 activos",
    );
    assert.strictEqual(es.document.documentElement.lang, "es");

    // A browser UI language does not beat an explicit preview.
    const both = createPopup({
        search: "?lang=id",
        fetch: fetchStub,
        i18n: createFakeI18n("es"),
    });
    await both.open();
    assert.strictEqual(
        both.document.querySelector(".pause-label-text").textContent,
        "Jeda",
    );

    const pt = createPopup({ search: "?lang=pt_BR", fetch: fetchStub });
    await pt.open();
    assert.strictEqual(pt.$("pause-resume").textContent, "Retomar");

    // Unknown or unsafe values do nothing and fetch nothing.
    for (const search of [
        "?lang=xx",
        "?lang=../../manifest",
        "?lang=",
        "?theme=default",
    ]) {
        requested.length = 0;
        const popup = createPopup({ search, fetch: fetchStub });
        await popup.open();
        assert.deepStrictEqual(requested, [], `${search} must not fetch`);
        assert.strictEqual(hintText(popup), "Until you resume");
    }

    // A failing fetch falls back to English and the popup still works.
    const failing = createPopup({
        search: "?lang=es",
        fetch: async () => {
            throw new Error("offline");
        },
    });
    await failing.open();
    assert.strictEqual(hintText(failing), "Until you resume");
    failing.$("ig-seen").click();
    await failing.flush();
    assert(failing.log.sets.some((v) => "ghostifySettings" in v));

    // No fetch function at all.
    const none = createPopup({ search: "?lang=es" });
    await none.open();
    assert.strictEqual(hintText(none), "Until you resume");
}

async function testPlaceholderFormattingInPreview() {
    const popup = createPopup({
        search: "?lang=es",
        fetch: async () => ({ ok: true, json: async () => messages.es }),
    });
    await popup.open();
    assert.strictEqual(
        popup.context.t("countOn", "$1 of $2 on", [2, 3]),
        "2 de 3 activos",
    );
    assert.strictEqual(
        popup.context.t("helpCopyAria", "Copy email address $1", ["a@b.c"]),
        "Copiar la dirección de correo a@b.c",
    );
    assert.strictEqual(
        popup.context.t("missingKey", "Fallback $1", ["x"]),
        "Fallback x",
    );
}

async function testEdgeRatingUsesTranslations() {
    const popup = createPopup({
        i18n: createFakeI18n("es"),
        userAgent: "Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0",
    });
    await popup.open();
    const link = popup.document.querySelector(".rate-link");
    assert.strictEqual(
        link.getAttribute("aria-label"),
        messages.es.rateAriaEdge.message,
    );
    assert.strictEqual(
        link.dataset.tooltip,
        messages.es.rateTooltipEdge.message,
    );
}

(async () => {
    testManifestAndFiles();
    testSameKeysAndShape();
    testButtonLengthCaps();
    testBrandNamesAreNeverTranslated();
    testGlossary();
    testRemovedKeysStayRemoved();
    testMenuKeysMatchTheMenuStrings();
    testHtmlKeysExistAndMatchEnglish();
    testJsFallbacksMatchEnglish();
    testNoDeadKeys();
    await testEnglishFallbackWithoutI18n();
    await testEnglishFallbackWhenI18nReturnsNothing();
    await testEachLocaleRendersItsOwnText();
    await testLangPreviewParameter();
    await testPlaceholderFormattingInPreview();
    await testEdgeRatingUsesTranslations();
    console.log("popup i18n tests passed");
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
