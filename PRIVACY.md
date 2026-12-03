# Privacy Policy for Ghostify

**Last Updated:** December 3, 2026

## 1. Introduction
Ghostify ("we," "our," or "the Extension") is a browser extension designed to enhance user privacy on social media platforms by preventing the transmission of "read receipts," "typing indicators," and "story view" telemetry. We are committed to protecting your personal information and your right to privacy.

For the privacy controls described in this policy, Ghostify's extension runtime does not collect or transmit messages, credentials, social media content, browsing activity, tab URLs, or settings to Ghostify or to Ghostify-operated services. The popup may request Ghostify's public `status.json` feed to display verification summaries; that request is display-only and does not include extension settings, tab URLs, messages, or social media activity. We are not affiliated with Meta Platforms, Inc.

## 2. Data Collection and Usage
**Ghostify's extension runtime does not collect, store, share, or sell your personal data.**

These privacy controls operate locally on your device ("client-side"). Ghostify transiently inspects request URLs, request payloads, and supported page or worker messages inside your browser to identify privacy signals such as read receipts, typing indicators, and story-view writes. Ghostify does not send this inspected data to a Ghostify server and does not store raw messages, credentials, browsing history, or social media content.

The popup in Chrome, Edge, and Firefox can retrieve a public verification-status JSON file from Ghostify's website so it can show whether the latest merged update is verified or needs attention. This status feed is not personalized and is not used to collect your social media activity. The credential-free request has no custom headers, query parameters, or body and does not include extension settings, tab URLs, messages, or social-media activity.

### 2.1. Permissions Justification
To function correctly, the Extension requires specific permissions:
*   **Instagram host permission (`https://*.instagram.com/*`):** Required to inject local privacy controls on Instagram pages and block supported read receipt, typing, and story-view signals before they leave your browser.
*   **Messenger host permission (`https://*.messenger.com/*`):** Required to inject local privacy controls on Messenger pages and block supported read receipt, typing, and story-view signals before they leave your browser.
*   **Facebook host permission (`https://*.facebook.com/*`):** Required to inject local privacy controls on Facebook pages, including Messenger surfaces inside Facebook.
*   **Facebook Messenger proxy frame host permission (`https://www.fbsbx.com/*`):** Required for Messenger proxy frames used by Facebook. The host permission is broader than the proxy path, so Ghostify limits Messenger-specific runtime behavior to supported Messenger proxy pages.
*   **Ghostify status host permission (`https://ghostify-extension.vercel.app/*`):** Used only by the Chrome, Edge, and Firefox popup to fetch the display-only public status JSON. It does not grant Ghostify access to other tabs or send extension settings, tab URLs, messages, or social media activity.
*   **Storage permission (`storage`):** Used to save your preferences (e.g., "Hide Seen: ON") and the optional popup sound setting locally in your browser's `chrome.storage.local`.
*   **Declarative Net Request permission (`declarativeNetRequest`):** Used to register local browser rules that block supported privacy signals without sending your data to a Ghostify server.
*   **Alarms permission (`alarms`):** Used only to end a pause you start. When you pause Ghostify for a set time, the browser wakes Ghostify at that time so protection resumes. The alarm holds only that end time. It reads no page.
*   **Context menus permission (`contextMenus`):** Used only to add Ghostify's right-click menu on the toolbar button (pause, resume, let Seen through for one chat, and two display options). It does not add anything to web pages.

### 2.2. Chrome Web Store Limited Use
Ghostify uses handled data only to provide or improve its single purpose: blocking supported read receipts, typing indicators, and story-view signals in your browser. Ghostify does not transfer, sell, or use user data for advertising, credit, or unrelated purposes. Ghostify's use of information received through Chrome extension APIs and supported website surfaces adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.

### 2.3. Firefox Data Collection Declaration

The Firefox package declares `data_collection_permissions.required: ["none"]`.
It does not collect or transmit messages, browsing activity, website content,
settings, identifiers, or interaction analytics. Its popup receives the same
public, non-personalized status JSON as the Chromium popup through a privileged,
credential-free HTTPS GET with no custom headers, query parameters, or body. Privacy controls, preferences, and
bundled pattern configuration remain local to the browser. Opening an external
Ghostify, GitHub, or status-page link is an explicit user navigation governed
by that site's privacy practices.

### 2.4. Ghostify Pro (optional paid add-on, store edition only)

The free Ghostify in this repository has no account and sends nothing to
Ghostify. The paid Ghostify Pro add-on, available only in the store edition,
works differently and is optional.

*   **What Pro sends:** Pro sends only your license key, a random device ID,
    and a device label (for example, "Chrome on Windows") to Ghostify's license
    service. It uses these to check that your license is valid and to manage
    the number of devices it is used on.
*   **Device secret:** Pro also stores a random per-device secret on your
    device. It is sent with license checks so the license service can tell that
    the request comes from the same device. It is not linked to your name or
    your browsing.
*   **IP address:** Like any web request, each license check and each fix feed
    fetch lets the license service and the feed host see your IP address.
    Ghostify does not store your raw license key or your IP address. To limit
    abuse, the license service keeps short-lived rate-limit counters that use a
    hashed IP prefix only (not the full IP address). These counters are deleted
    after a short time.
*   **What stays on your device:** Message text, unsent-message recovery text,
    stats, follower lists, and downloads stay in your browser. They are not sent
    to Ghostify or anyone else. Unsent-message recovery keeps text for 7 days,
    then deletes it.
*   **Pro fix feed:** Pro users' browsers fetch a small signed "fix feed" from
    Ghostify's server about every 6 hours. The feed holds only short settings
    and on/off switches for Pro features. It contains no code. The request
    carries no license key, account, or personal data. Free users never fetch
    the feed.
*   **Optional site access:** Some Pro modules need access to extra sites, for
    example WhatsApp Web or Telegram Web. Your browser asks for this permission
    only when you turn that module on. You can remove the permission at any time.
*   **Turning on a site:** Turning on WhatsApp Web, Telegram Web, or LinkedIn
    asks your browser for access to that one site only. Nothing else is granted.
*   **Store edition permissions:** The store edition of Pro also uses the
    `scripting` permission. It shows no extra warning. It lets Pro modules run
    only on the sites you have turned on.
*   **Alarms:** In the store edition, the `alarms` permission also runs the
    license check and the fix feed check, besides ending a pause you start (see
    section 2.1). Alarms hold only timing information and read no page.
*   **Your control:** You can export or delete all Pro data from the Pro hub. You
    can also release a device from your license.
*   **Chrome Web Store:** The Pro listing declares the license key as
    authentication information. Personal communications and website content are
    processed only on the device.

## 3. Configuration
The Extension uses configuration files bundled with the installed extension package.
*   **How it works:** Blocking patterns are shipped locally and updated through extension releases.
*   **Data transmitted:** No blocking-pattern configuration fetch is made to a third-party server. The separate public status feed described above is display-only and does not configure privacy blocking behavior.

## 4. Voluntary Feedback and Verification Reports
The extension may link to GitHub issue forms for optional feedback, bug reports, and public verification reports. Those pages open outside the extension runtime and are governed by GitHub's privacy practices. The popup also displays a copyable email address for feedback. Displaying or copying the address does not open a mail app or send a message. If you contact us separately by email, that message is governed by your email provider. Do not submit private messages, credentials, or account-sensitive details in feedback forms or emails.

Popup sounds are optional and off by default. They are synthesized locally with Web Audio; no audio files are downloaded. The sound preference and the local date used to limit the seasonal opening animation to once per day are stored locally in your browser and are not transmitted to Ghostify.

The popup also keeps a small counter in your browser's `chrome.storage.local`: how many times it was opened, the date of the first open, and your answer to its one-time rating question. This is used only so the question appears once and never again after you answer. It stays on your device and is not transmitted to Ghostify.

Verification evidence is reviewed before it can affect public green status. Screenshots or recordings should be redacted before submission, and public contributor credit is used only when the reporter explicitly opts in.

## 5. Third-Party Accounts
This Extension interacts with third-party websites (Instagram, Facebook, Messenger). We are not affiliated with Meta Platforms, Inc. The Extension does not bypass authentication or gain access to your account credentials. You are subject to the Terms of Service and Privacy Policy of the respective platforms while using them.

## 6. Changes to This Policy
We may update our Privacy Policy from time to time. We will notify you of any changes by posting the new Privacy Policy on this page.

## 7. Contact Us
If you have any questions or suggestions about our Privacy Policy, do not hesitate to contact us via our [GitHub Repository](https://github.com/Hendrizzzz/Ghostify).
