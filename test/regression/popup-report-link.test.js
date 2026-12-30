"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const popupSource = fs.readFileSync("dist/js/popup.js", "utf8");
const popupHtml = fs.readFileSync("dist/popup.html", "utf8");
const form = fs.readFileSync(
    ".github/ISSUE_TEMPLATE/help_feedback.yml",
    "utf8",
);
const formUrl =
    "https://github.com/Hendrizzzz/Ghostify/issues/new?template=help_feedback.yml";
const chromeUa = "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0.0.0 Safari/537.36";

function createPopup(navigator, link) {
    const context = {
        console,
        URL,
        navigator,
        setTimeout,
        clearTimeout,
        chrome: { runtime: { getManifest: () => ({ version: "9.8.7" }) } },
        document: {
            addEventListener() {},
            querySelectorAll: () => [],
            querySelector: () => null,
            getElementById: (id) => (id === "help-report" ? link : null),
        },
    };
    context.window = context;
    vm.runInNewContext(popupSource, context, { filename: "popup.js" });
    return context;
}

function createLink() {
    let href = formUrl;
    return {
        getAttribute: () => href,
        setAttribute: (name, value) => {
            if (name === "href") href = value;
        },
    };
}

test("names the browser from its user agent", () => {
    const { getBrowserLabel } = createPopup({ userAgent: "" }, null);
    assert.strictEqual(getBrowserLabel(chromeUa, false), "Chrome 140");
    assert.strictEqual(getBrowserLabel(chromeUa, true), "Brave 140");
    assert.strictEqual(
        getBrowserLabel(`${chromeUa} Edg/141.0.0.0`, false),
        "Edge 141",
    );
    assert.strictEqual(
        getBrowserLabel(`${chromeUa} OPR/120.0.0.0`, false),
        "Opera 120",
    );
    assert.strictEqual(
        getBrowserLabel(
            "Mozilla/5.0 (Android 15; Mobile; rv:142.0) Gecko/142.0 Firefox/142.0",
            false,
        ),
        "Firefox 142 on Android",
    );
    assert.strictEqual(getBrowserLabel(undefined, false), "");
});

test("fills the form's browser and version box", () => {
    const link = createLink();
    createPopup({ userAgent: chromeUa }, link).prefillReportLink();
    const url = new URL(link.getAttribute("href"));
    assert.deepStrictEqual(
        [...url.searchParams.entries()],
        [
            ["template", "help_feedback.yml"],
            ["browser-and-version", "Chrome 140, v9.8.7"],
        ],
        "only the browser and version are added",
    );
    assert.match(form, /type: input\r?\n\s+id: browser-and-version\b/);
    assert.ok(popupHtml.includes(`id="help-report" href="${formUrl}"`));
});

test("still gives the version when the browser is unknown", () => {
    const link = createLink();
    createPopup({ userAgent: "Something else" }, link).prefillReportLink();
    assert.strictEqual(
        new URL(link.getAttribute("href")).searchParams.get(
            "browser-and-version",
        ),
        "v9.8.7",
    );
});
