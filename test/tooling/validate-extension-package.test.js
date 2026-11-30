const assert = require("assert");
const childProcess = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const repoRoot = path.resolve(__dirname, "..", "..");
const pkg = require("../../package.json");
const { prepareStatusUpdate } = require("../../scripts/prepare-status-update");

function copyFixture() {
    const fixtureRoot = fs.mkdtempSync(
        path.join(os.tmpdir(), "ghostify-validate-"),
    );
    fs.mkdirSync(path.join(fixtureRoot, "scripts"), { recursive: true });

    for (const file of ["package.json", "package-lock.json", "PRIVACY.md"]) {
        fs.copyFileSync(
            path.join(repoRoot, file),
            path.join(fixtureRoot, file),
        );
    }
    fs.copyFileSync(
        path.join(repoRoot, "CHANGELOG.md"),
        path.join(fixtureRoot, "CHANGELOG.md"),
    );

    fs.cpSync(path.join(repoRoot, "dist"), path.join(fixtureRoot, "dist"), {
        recursive: true,
    });
    fs.cpSync(path.join(repoRoot, "src"), path.join(fixtureRoot, "src"), {
        recursive: true,
    });
    fs.mkdirSync(path.join(fixtureRoot, "site", "src", "app"), {
        recursive: true,
    });
    fs.copyFileSync(
        path.join(repoRoot, "site", "src", "app", "statusData.json"),
        path.join(fixtureRoot, "site", "src", "app", "statusData.json"),
    );
    for (const file of ["vercel.json", "vite.config.ts"]) {
        fs.copyFileSync(
            path.join(repoRoot, "site", file),
            path.join(fixtureRoot, "site", file),
        );
    }
    fs.copyFileSync(
        path.join(repoRoot, "scripts", "validate-extension-package.js"),
        path.join(fixtureRoot, "scripts", "validate-extension-package.js"),
    );
    fs.cpSync(
        path.join(repoRoot, "scripts", "lib", "validation"),
        path.join(fixtureRoot, "scripts", "lib", "validation"),
        { recursive: true },
    );

    return fixtureRoot;
}

function runValidator(cwd) {
    return childProcess.spawnSync(
        process.execPath,
        ["scripts/validate-extension-package.js"],
        {
            cwd,
            encoding: "utf8",
        },
    );
}

function runValidatorFrom(cwd, scriptPath) {
    return childProcess.spawnSync(process.execPath, [scriptPath], {
        cwd,
        encoding: "utf8",
    });
}

function readManifest(fixtureRoot) {
    const manifestPath = path.join(fixtureRoot, "dist", "manifest.json");
    return {
        manifestPath,
        manifest: JSON.parse(fs.readFileSync(manifestPath, "utf8")),
    };
}

function writeManifest(manifestPath, manifest) {
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 4)}\n`);
}

function readStatusJson(fixtureRoot) {
    const statusPath = path.join(
        fixtureRoot,
        "site",
        "src",
        "app",
        "statusData.json",
    );
    return {
        statusPath,
        statusJson: JSON.parse(fs.readFileSync(statusPath, "utf8")),
    };
}

function writeStatusJson(statusPath, statusJson) {
    fs.writeFileSync(statusPath, `${JSON.stringify(statusJson, null, 2)}\n`);
}

function writeStatusJsonPair(fixtureRoot, statusJson) {
    writeStatusJson(
        path.join(fixtureRoot, "site", "src", "app", "statusData.json"),
        statusJson,
    );
}

function proposalTiming(statusJson, hoursAfterLatestStatus = 1) {
    const date = statusJson.history[0].date;
    const baseline = [
        statusJson.generatedAt,
        statusJson.release.checkedAt,
        `${date}T00:00:00Z`,
    ]
        .map((value) => Date.parse(value))
        .filter(Number.isFinite);
    const generatedAt = new Date(
        Math.max(...baseline) + hoursAfterLatestStatus * 60 * 60 * 1000,
    )
        .toISOString()
        .replace(".000Z", "Z");
    return {
        date,
        generatedAt,
    };
}

function withFixture(testFn) {
    const fixtureRoot = copyFixture();
    try {
        testFn(fixtureRoot);
    } finally {
        fs.rmSync(fixtureRoot, { recursive: true, force: true });
    }
}

withFixture((fixtureRoot) => {
    const result = runValidator(fixtureRoot);
    assert.strictEqual(result.status, 0, result.stderr || result.stdout);
});

withFixture((fixtureRoot) => {
    const publicDir = path.join(fixtureRoot, "site", "public");
    fs.mkdirSync(publicDir, { recursive: true });
    fs.copyFileSync(
        path.join(fixtureRoot, "site", "src", "app", "statusData.json"),
        path.join(publicDir, "status.json"),
    );
    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject a duplicate public status source",
    );
    assert.match(
        result.stderr,
        /must not exist/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusJson } = readStatusJson(fixtureRoot);
    statusJson.release.verificationVersion =
        statusJson.release.publishedVersion;
    statusJson.release.matchesVerificationBuild = true;
    const preparedDate = new Date(
        Date.parse(`${statusJson.history[0].date}T00:00:00Z`) +
            24 * 60 * 60 * 1000,
    )
        .toISOString()
        .slice(0, 10);
    const workflowProposal = prepareStatusUpdate(statusJson, {
        mode: "verified",
        date: preparedDate,
        generatedAt: `${preparedDate}T01:00:00Z`,
    });
    const proposal = prepareStatusUpdate(workflowProposal, {
        mode: "verified",
        ...proposalTiming(workflowProposal),
    });
    writeStatusJsonPair(fixtureRoot, proposal);

    const result = runValidator(fixtureRoot);
    assert.strictEqual(result.status, 0, result.stderr || result.stdout);
});

withFixture((fixtureRoot) => {
    const { statusJson } = readStatusJson(fixtureRoot);
    statusJson.release.publishedVersion = "2.0.3";
    statusJson.release.matchesVerificationBuild = false;
    statusJson.summary.publicStatus = "maintainer_verified";
    statusJson.history[0].publicStatus = "maintainer_verified";
    writeStatusJsonPair(fixtureRoot, statusJson);
    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject green summary for a different Store build",
    );
    assert.match(
        result.stderr,
        /summary cannot be verified/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusJson } = readStatusJson(fixtureRoot);
    statusJson.release.publishedVersion = "2.0.3";
    statusJson.release.matchesVerificationBuild = false;
    statusJson.summary.publicStatus = "under_review";
    statusJson.history[0].publicStatus = "under_review";
    for (const entry of statusJson.entries) entry.publicStatus = "under_review";
    statusJson.entries[0].publicStatus = "maintainer_verified";
    writeStatusJsonPair(fixtureRoot, statusJson);
    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject green feature status for a different Store build",
    );
    assert.match(
        result.stderr,
        /publicStatus cannot be verified/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusJson } = readStatusJson(fixtureRoot);
    const proposal = prepareStatusUpdate(statusJson, {
        mode: "known-issue",
        ...proposalTiming(statusJson),
        featureIds: ["messenger-hide-typing"],
        note: "Messenger Hide Typing has a confirmed issue.",
    });
    writeStatusJsonPair(fixtureRoot, proposal);

    const result = runValidator(fixtureRoot);
    assert.strictEqual(result.status, 0, result.stderr || result.stdout);
});

withFixture((fixtureRoot) => {
    const { statusJson } = readStatusJson(fixtureRoot);
    statusJson.generatedAt = new Date(
        Date.parse(statusJson.release.checkedAt) - 60 * 60 * 1000,
    )
        .toISOString()
        .replace(".000Z", "Z");
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject a feed generated before its Store check",
    );
    assert.match(
        result.stderr,
        /generatedAt must not predate release\.checkedAt/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const contentPath = path.join(fixtureRoot, "src", "content.js");
    const source = fs.readFileSync(contentPath, "utf8");
    assert(
        !source.includes("const DEFAULT_SETTINGS"),
        "validator fixture should cover the moved DEFAULT_SETTINGS layout",
    );
    fs.writeFileSync(
        contentPath,
        source.replace(`version: "${pkg.version}"`, 'version: "0.0.0"'),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should still parse moved FALLBACK_CONFIG layout",
    );
    assert(
        result.stderr.includes(
            `src/content.js fallback config version 0.0.0 does not match package.json ${pkg.version}`,
        ),
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const result = runValidatorFrom(
        path.dirname(fixtureRoot),
        path.join(fixtureRoot, "scripts", "validate-extension-package.js"),
    );
    assert.strictEqual(result.status, 0, result.stderr || result.stdout);
});

withFixture((fixtureRoot) => {
    const { manifestPath, manifest } = readManifest(fixtureRoot);
    manifest.permissions.push("tabs");
    writeManifest(manifestPath, manifest);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject unexpected manifest permissions",
    );
    assert.match(
        result.stderr,
        /Unexpected dist\/manifest\.json permissions: tabs/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { manifestPath, manifest } = readManifest(fixtureRoot);
    manifest.permissions.push("storage");
    writeManifest(manifestPath, manifest);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject duplicate manifest permissions",
    );
    assert.match(
        result.stderr,
        /Duplicate dist\/manifest\.json permissions: storage/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { manifestPath, manifest } = readManifest(fixtureRoot);
    manifest.host_permissions.push("https://example.com/*");
    writeManifest(manifestPath, manifest);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject unexpected host permissions",
    );
    assert.match(
        result.stderr,
        /Unexpected dist\/manifest\.json host_permissions: https:\/\/example\.com\/\*/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
    fs.writeFileSync(
        privacyPath,
        fs
            .readFileSync(privacyPath, "utf8")
            .replace(
                "`https://www.fbsbx.com/*`",
                "`https://www.example.com/*`",
            ),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing privacy-policy host permission coverage",
    );
    assert.match(
        result.stderr,
        /PRIVACY\.md must justify https:\/\/www\.fbsbx\.com\/\* host permission/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
    fs.writeFileSync(
        privacyPath,
        fs
            .readFileSync(privacyPath, "utf8")
            .replace(
                "fetch the display-only public status JSON",
                "show status information",
            ),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing public status host disclosure",
    );
    assert.match(
        result.stderr,
        /public status feed host disclosure/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
    fs.writeFileSync(
        privacyPath,
        fs
            .readFileSync(privacyPath, "utf8")
            .replace("`storage`", "`localStorage`"),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing privacy-policy permission coverage",
    );
    assert.match(
        result.stderr,
        /PRIVACY\.md must justify storage permission/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
    fs.writeFileSync(
        privacyPath,
        fs
            .readFileSync(privacyPath, "utf8")
            .replace(
                "*   **Declarative Net Request permission (`declarativeNetRequest`):",
                "*   **Tabs permission (`tabs`):** Not used.\n*   **Declarative Net Request permission (`declarativeNetRequest`):",
            ),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject stale extra privacy-policy permission entries",
    );
    assert.match(
        result.stderr,
        /Unexpected PRIVACY\.md permission justification: tabs/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
    fs.writeFileSync(
        privacyPath,
        fs
            .readFileSync(privacyPath, "utf8")
            .replace(
                "Ghostify's extension runtime does not collect, store, share, or sell your personal data.",
                "Ghostify does not collect personal data.",
            ),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject collection claims that are not scoped to the extension runtime",
    );
    assert.match(
        result.stderr,
        /PRIVACY\.md must include runtime-scoped collection statement/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
    fs.writeFileSync(
        privacyPath,
        fs
            .readFileSync(privacyPath, "utf8")
            .replace(
                "Ghostify transiently inspects request URLs, request payloads, and supported page or worker messages inside your browser",
                "Ghostify works inside your browser",
            ),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing local inspection disclosure",
    );
    assert.match(
        result.stderr,
        /PRIVACY\.md must include local transient inspection disclosure/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
    fs.writeFileSync(
        privacyPath,
        fs
            .readFileSync(privacyPath, "utf8")
            .replace(
                "Ghostify limits Messenger-specific runtime behavior to supported Messenger proxy pages",
                "Ghostify uses this host permission for Messenger support",
            ),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing fbsbx runtime-narrowing disclosure",
    );
    assert.match(
        result.stderr,
        /PRIVACY\.md must include fbsbx proxy narrowing disclosure/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
    fs.writeFileSync(
        privacyPath,
        fs
            .readFileSync(privacyPath, "utf8")
            .replace(
                "Chrome Web Store User Data Policy",
                "Chrome extension policy",
            ),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing Chrome Web Store Limited Use disclosure",
    );
    assert.match(
        result.stderr,
        /PRIVACY\.md must include Chrome Web Store Limited Use disclosure/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
    fs.writeFileSync(
        privacyPath,
        fs
            .readFileSync(privacyPath, "utf8")
            .replace("GitHub issue forms", "feedback links"),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing voluntary feedback disclosure",
    );
    assert.match(
        result.stderr,
        /PRIVACY\.md must include voluntary feedback disclosure/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const popupPath = path.join(fixtureRoot, "dist", "popup.html");
    fs.writeFileSync(
        popupPath,
        fs
            .readFileSync(popupPath, "utf8")
            .replace(
                "</main>",
                '<a href="https://tally.so/r/test">Feature survey</a></main>',
            ),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject restored popup survey UI",
    );
    assert.match(
        result.stderr,
        /dist\/popup\.html must not include Labs or feature-survey UI/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const popupPath = path.join(fixtureRoot, "dist", "popup.html");
    fs.writeFileSync(
        popupPath,
        fs
            .readFileSync(popupPath, "utf8")
            .replace("https://facebook.com/", "https://example.com/"),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing popup Facebook link",
    );
    assert.match(
        result.stderr,
        new RegExp(
            "dist/popup.html must link Facebook to https://facebook.com/",
        ),
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const changelogPath = path.join(fixtureRoot, "CHANGELOG.md");
    fs.writeFileSync(
        changelogPath,
        fs
            .readFileSync(changelogPath, "utf8")
            .replace(`## [${pkg.version}]`, "## [0.0.0]"),
    );

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing package-version changelog heading",
    );
    assert.match(
        result.stderr,
        new RegExp(
            `CHANGELOG\\.md must include a release heading for ${pkg.version.replace(/\./g, "\\.")}`,
        ),
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const vercelPath = path.join(fixtureRoot, "site", "vercel.json");
    const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, "utf8"));
    const statusRoute = vercelConfig.headers.find(
        (route) => route.source === "/status.json",
    );
    statusRoute.headers.find((header) => header.key === "Cache-Control").value =
        "public, max-age=300";
    fs.writeFileSync(vercelPath, `${JSON.stringify(vercelConfig, null, 2)}\n`);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject a cacheable deployed status feed",
    );
    assert.match(
        result.stderr,
        /site\/vercel\.json must serve \/status\.json with Cache-Control: no-store/,
    );
});

withFixture((fixtureRoot) => {
    const vitePath = path.join(fixtureRoot, "site", "vite.config.ts");
    const viteConfig = fs
        .readFileSync(vitePath, "utf8")
        .replace(
            "response.setHeader('Cache-Control', 'no-store')",
            "response.setHeader('Cache-Control', 'public, max-age=300')",
        );
    fs.writeFileSync(vitePath, viteConfig);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject a cacheable development status feed",
    );
    assert.match(
        result.stderr,
        /site\/vite\.config\.ts must serve \/status\.json with Cache-Control: no-store/,
    );
});

withFixture((fixtureRoot) => {
    const vercelPath = path.join(fixtureRoot, "site", "vercel.json");
    const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, "utf8"));
    const siteRoute = vercelConfig.headers.find(
        (route) => route.source === "/(.*)",
    );
    siteRoute.headers = siteRoute.headers.filter(
        (header) => header.key !== "Content-Security-Policy",
    );
    fs.writeFileSync(vercelPath, `${JSON.stringify(vercelConfig, null, 2)}\n`);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing site security headers",
    );
    assert.match(
        result.stderr,
        /site\/vercel\.json must set content-security-policy/,
    );
});

withFixture((fixtureRoot) => {
    const vercelPath = path.join(fixtureRoot, "site", "vercel.json");
    const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, "utf8"));
    const siteRoute = vercelConfig.headers.find(
        (route) => route.source === "/(.*)",
    );
    siteRoute.headers.find(
        (header) => header.key === "Content-Security-Policy",
    ).value = "default-src 'self'; script-src *";
    fs.writeFileSync(vercelPath, `${JSON.stringify(vercelConfig, null, 2)}\n`);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject weakened site security headers",
    );
    assert.match(
        result.stderr,
        /site\/vercel\.json must set content-security-policy to the approved value/,
    );
});

withFixture((fixtureRoot) => {
    const { statusPath, statusJson } = readStatusJson(fixtureRoot);
    statusJson.productVersion = "0.0.0";
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject stale public status version",
    );
    assert.match(
        result.stderr,
        new RegExp(
            `site/src/app/statusData\\.json productVersion must be "${pkg.version.replace(/\./g, "\\.")}"`,
        ),
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusJson } = readStatusJson(fixtureRoot);
    statusJson.summary.publicStatus = "under_review";
    statusJson.history[0].publicStatus = "under_review";
    for (const entry of statusJson.entries) entry.publicStatus = "under_review";
    statusJson.history[0].date = new Date(
        Date.parse(`${statusJson.history[1].date}T00:00:00Z`) - 86_400_000,
    )
        .toISOString()
        .slice(0, 10);
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject history that is not newest-first",
    );
    assert.match(
        result.stderr,
        /history must be newest-first/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusJson } = readStatusJson(fixtureRoot);
    statusJson.summary.publicStatus = "under_review";
    statusJson.history[0].publicStatus = "under_review";
    for (const entry of statusJson.entries) entry.publicStatus = "under_review";
    statusJson.history[0].date = "2026-02-31";
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject impossible calendar dates",
    );
    assert.match(
        result.stderr,
        /must be an ISO date string/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusPath, statusJson } = readStatusJson(fixtureRoot);
    statusJson.automationPolicy.canMarkVerified = true;
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject auto-green public status policy",
    );
    assert.match(
        result.stderr,
        /site\/src\/app\/statusData\.json automationPolicy\.canMarkVerified must be false/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusPath, statusJson } = readStatusJson(fixtureRoot);
    statusJson.communityVerification.privateMessagesAllowed = true;
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject private messages in verification proof",
    );
    assert.match(
        result.stderr,
        /site\/src\/app\/statusData\.json communityVerification\.privateMessagesAllowed must be false/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusPath, statusJson } = readStatusJson(fixtureRoot);
    statusJson.release.verificationVersion =
        statusJson.release.publishedVersion;
    statusJson.release.matchesVerificationBuild = true;
    statusJson.entries[0].publicStatus = "maintainer_verified";
    statusJson.entries[0].verifiedAt = "2026-06-20T00:00:00Z";
    statusJson.entries[0].localEvidenceStatus = "manual_pending";
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject verified public status with manual-pending local evidence",
    );
    assert.match(
        result.stderr,
        /site\/src\/app\/statusData\.json entries\[0\]\.localEvidenceStatus must be verified for verified public status/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusPath, statusJson } = readStatusJson(fixtureRoot);
    statusJson.release.verificationVersion =
        statusJson.release.publishedVersion;
    statusJson.release.matchesVerificationBuild = true;
    statusJson.entries[0].publicStatus = "community_verified_reviewed";
    statusJson.entries[0].verifiedAt = "2026-06-20T00:00:00Z";
    statusJson.entries[0].localEvidenceStatus = "verified";
    statusJson.entries[0].sourceType = "maintainer";
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject community verified status without reviewed community source",
    );
    assert.match(
        result.stderr,
        /site\/src\/app\/statusData\.json entries\[0\]\.sourceType must be reviewed_community for community_verified_reviewed/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusPath, statusJson } = readStatusJson(fixtureRoot);
    statusJson.entries[0].relatedIssueUrl = "javascript:alert(1)";
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject non-HTTPS public status issue URLs",
    );
    assert.match(
        result.stderr,
        /site\/src\/app\/statusData\.json entries\[0\]\.relatedIssueUrl must be an HTTPS URL/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusPath, statusJson } = readStatusJson(fixtureRoot);
    statusJson.entries.push({
        ...statusJson.entries[0],
        id: "duplicate-instagram-hide-seen",
    });
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject duplicate platform/feature public status rows",
    );
    assert.match(
        result.stderr,
        /site\/src\/app\/statusData\.json has duplicate public verification entry for Instagram:Hide Seen/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusPath, statusJson } = readStatusJson(fixtureRoot);
    statusJson.rawSubmissions = [];
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject unexpected raw public status fields",
    );
    assert.match(
        result.stderr,
        /Unexpected site\/src\/app\/statusData\.json field: rawSubmissions/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { statusPath, statusJson } = readStatusJson(fixtureRoot);
    statusJson.entries = statusJson.entries.filter(
        (entry) =>
            !(entry.platform === "Facebook" && entry.feature === "Hide Seen"),
    );
    writeStatusJsonPair(fixtureRoot, statusJson);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject missing platform/feature public status rows",
    );
    assert.match(
        result.stderr,
        /site\/src\/app\/statusData\.json is missing public verification entry for Facebook:Hide Seen/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { manifestPath, manifest } = readManifest(fixtureRoot);
    manifest.optional_permissions = ["tabs"];
    writeManifest(manifestPath, manifest);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject optional permissions",
    );
    assert.match(
        result.stderr,
        /dist\/manifest\.json optional_permissions must not be declared/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { manifestPath, manifest } = readManifest(fixtureRoot);
    manifest.optional_host_permissions = ["https://example.com/*"];
    writeManifest(manifestPath, manifest);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject optional host permissions",
    );
    assert.match(
        result.stderr,
        /dist\/manifest\.json optional_host_permissions must not be declared/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { manifestPath, manifest } = readManifest(fixtureRoot);
    manifest.content_scripts[0].matches.push("https://example.com/*");
    writeManifest(manifestPath, manifest);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject unexpected content-script matches",
    );
    assert.match(
        result.stderr,
        /Unexpected content_scripts entry for js\/content\.js matches: https:\/\/example\.com\/\*/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { manifestPath, manifest } = readManifest(fixtureRoot);
    manifest.content_scripts[0].exclude_matches = ["https://*.facebook.com/*"];
    writeManifest(manifestPath, manifest);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject unexpected content-script fields",
    );
    assert.match(
        result.stderr,
        /Unexpected content_scripts entry for js\/content\.js field: exclude_matches/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { manifestPath, manifest } = readManifest(fixtureRoot);
    manifest.web_accessible_resources[0].matches.push("https://example.com/*");
    writeManifest(manifestPath, manifest);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject unexpected web-accessible resource matches",
    );
    assert.match(
        result.stderr,
        /Unexpected web_accessible_resources\[0\]\.matches: https:\/\/example\.com\/\*/,
        result.stderr || result.stdout,
    );
});

withFixture((fixtureRoot) => {
    const { manifest } = readManifest(fixtureRoot);
    assert.deepStrictEqual(
        [...manifest.permissions].sort(),
        ["alarms", "contextMenus", "declarativeNetRequest", "storage"],
        "the 2.3.0 permission set is exactly these four",
    );
});

for (const permission of ["alarms", "contextMenus"]) {
    withFixture((fixtureRoot) => {
        const { manifestPath, manifest } = readManifest(fixtureRoot);
        manifest.permissions = manifest.permissions.filter(
            (name) => name !== permission,
        );
        writeManifest(manifestPath, manifest);

        const result = runValidator(fixtureRoot);
        assert.notStrictEqual(
            result.status,
            0,
            `validator should reject a manifest without ${permission}`,
        );
        assert.match(
            result.stderr,
            new RegExp(
                `Missing dist/manifest\\.json permissions: ${permission}`,
            ),
            result.stderr || result.stdout,
        );
    });

    withFixture((fixtureRoot) => {
        const privacyPath = path.join(fixtureRoot, "PRIVACY.md");
        fs.writeFileSync(
            privacyPath,
            fs
                .readFileSync(privacyPath, "utf8")
                .split(/\r?\n/)
                .filter((line) => !line.includes(`(\`${permission}\`)`))
                .join("\n"),
        );

        const result = runValidator(fixtureRoot);
        assert.notStrictEqual(
            result.status,
            0,
            `validator should require PRIVACY.md to justify ${permission}`,
        );
        assert.match(
            result.stderr,
            new RegExp(`PRIVACY\\.md must justify ${permission} permission`),
            result.stderr || result.stdout,
        );
    });
}

const COMMAND_TAMPERING = [
    [
        "a missing commands block",
        (manifest) => delete manifest.commands,
        /commands must be declared/,
    ],
    [
        "an extra command",
        (manifest) => {
            manifest.commands["run-something"] = { description: "x" };
        },
        /Unexpected dist\/manifest\.json commands: run-something/,
    ],
    [
        "an action-opening command",
        (manifest) => {
            manifest.commands._execute_action = {
                suggested_key: { default: "Ctrl+Shift+Y" },
            };
        },
        /Unexpected dist\/manifest\.json commands: _execute_action/,
    ],
    [
        "a different shortcut",
        (manifest) => {
            manifest.commands["toggle-pause"].suggested_key.default =
                "Ctrl+Shift+Y";
        },
        /commands\.toggle-pause\.suggested_key\.default must be "Alt\+Shift\+G"/,
    ],
    [
        "an extra command field",
        (manifest) => {
            manifest.commands["toggle-pause"].global = true;
        },
        /Unexpected commands\.toggle-pause field: global/,
    ],
];

for (const [label, tamper, pattern] of COMMAND_TAMPERING) {
    withFixture((fixtureRoot) => {
        const { manifestPath, manifest } = readManifest(fixtureRoot);
        tamper(manifest);
        writeManifest(manifestPath, manifest);

        const result = runValidator(fixtureRoot);
        assert.notStrictEqual(
            result.status,
            0,
            `validator should reject ${label}`,
        );
        assert.match(result.stderr, pattern, result.stderr || result.stdout);
    });
}

withFixture((fixtureRoot) => {
    const { manifestPath, manifest } = readManifest(fixtureRoot);
    manifest.icons["48"] = "icons/icon32.png";
    writeManifest(manifestPath, manifest);

    const result = runValidator(fixtureRoot);
    assert.notStrictEqual(
        result.status,
        0,
        "validator should reject manifest icon dimension mismatches",
    );
    assert.match(
        result.stderr,
        /Manifest icon icons[\\/]icon32\.png is declared as 48x48 but is 32x32/,
        result.stderr || result.stdout,
    );
});

// Translations: the popup ships _locales, and a locale that lacks a key would
// silently fall back to English for that string.
const LOCALE_TAMPERING = [
    [
        "a manifest without default_locale",
        (root) => {
            const { manifestPath, manifest } = readManifest(root);
            delete manifest.default_locale;
            writeManifest(manifestPath, manifest);
        },
        /dist\/manifest\.json must declare default_locale/,
    ],
    [
        "a missing default locale folder",
        (root) =>
            fs.rmSync(path.join(root, "dist", "_locales", "en"), {
                recursive: true,
            }),
        /Missing default locale file/,
    ],
    [
        "a locale that is missing a key",
        (root) => {
            const file = path.join(
                root,
                "dist",
                "_locales",
                "es",
                "messages.json",
            );
            const messages = JSON.parse(fs.readFileSync(file, "utf8"));
            delete messages.resumeButton;
            fs.writeFileSync(file, JSON.stringify(messages, null, 4));
        },
        /Locale es is missing message keys: resumeButton/,
    ],
    [
        "a locale with a key the default locale lacks",
        (root) => {
            const file = path.join(
                root,
                "dist",
                "_locales",
                "id",
                "messages.json",
            );
            const messages = JSON.parse(fs.readFileSync(file, "utf8"));
            messages.surprise = { message: "extra" };
            fs.writeFileSync(file, JSON.stringify(messages, null, 4));
        },
        /Locale id has keys the default locale lacks: surprise/,
    ],
    [
        "a locale with an empty message",
        (root) => {
            const file = path.join(
                root,
                "dist",
                "_locales",
                "pt_BR",
                "messages.json",
            );
            const messages = JSON.parse(fs.readFileSync(file, "utf8"));
            messages.resumeButton.message = "  ";
            fs.writeFileSync(file, JSON.stringify(messages, null, 4));
        },
        /Locale pt_BR message resumeButton must not be empty/,
    ],
    [
        "a locale folder without messages.json",
        (root) => {
            fs.mkdirSync(path.join(root, "dist", "_locales", "fr"));
        },
        /Locale fr has no messages\.json/,
    ],
    [
        "a locale file that is not JSON",
        (root) =>
            fs.writeFileSync(
                path.join(root, "dist", "_locales", "es", "messages.json"),
                "{ not json",
            ),
        /messages\.json is not valid JSON/,
    ],
];

for (const [label, tamper, pattern] of LOCALE_TAMPERING) {
    withFixture((fixtureRoot) => {
        tamper(fixtureRoot);
        const result = runValidator(fixtureRoot);
        assert.notStrictEqual(
            result.status,
            0,
            `validator should reject ${label}`,
        );
        assert.match(result.stderr, pattern, result.stderr || result.stdout);
    });
}

console.log("validate-extension-package permission drift tests passed");
