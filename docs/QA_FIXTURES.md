# Ghostify QA Fixtures

Use these IDs in PRs, release notes, and bug-fix verification when live browser
behavior matters. Keep screenshots, captures, and account-specific details out
of the repository unless they are redacted and intentionally published.

## Evidence Status

| Status | Meaning |
| --- | --- |
| `verified` | The automated command or manual smoke test passed for the stated version/build. |
| `manual-pending` | A live account, browser profile, or platform state is required and has not been checked yet. |
| `gap` | The behavior is important but has no reliable coverage yet. |
| `not applicable` | The check does not apply to the change. |

## Smoke IDs

| ID | Surface | Expected proof |
| --- | --- | --- |
| `GH-POPUP-001` | Extension popup | Popup opens, shows the manifest version, and toggle changes persist after popup close and page refresh. |
| `GH-POPUP-PAUSE-001` | Popup pause | Pause for 15m from the popup: the toolbar shows "II", Seen, Typing, and Story Views reach the other account, and the popup shows Paused with a countdown, a neutral status pill, and "Paused" on both counts (never green). Pausing from the toolbar menu or `Alt+Shift+G` updates an open popup. Resume ends it. Survives the service worker sleeping and a browser restart. The six switches never change. |
| `GH-POPUP-LETSEEN-001` | Popup Let Seen through | The row shows only on an Instagram or Messenger chat tab (not on other tabs, and not while paused). Turning it on lets Seen out for that chat only and shows the note; leaving the chat, reloading, or closing the tab turns it off. Check Messenger with and without end-to-end encryption. |
| `GH-POPUP-PREFS-001` | Popup display options | The footer Options button opens two switches, Warn before replying and Blur chats until hover. They match the toolbar menu both ways. The reply note appears and the blur applies on Instagram, Facebook, and Messenger. |
| `GH-POPUP-I18N-001` | Popup translations | With the browser set to Spanish, Brazilian Portuguese, and Indonesian, the popup, the toolbar menu, and the reply note use that language; other languages show English. `popup.html?lang=es`, `pt_BR`, `id`, or `en` previews a language. A native speaker has read all three. |
| `GH-POPUP-REVIEW-001` | Popup review question | After 5 opens over at least 7 days the question shows once. Rate it opens the store page for that browser (Chrome, Edge, or Firefox) in a new tab; Not now closes it. Either answer ends it for good. It never shows while paused or on a chat tab, and nothing else changes. |
| `GH-POPUP-LAYOUT-001` | Popup layout | At 320 px wide in English, Spanish, Brazilian Portuguese, and Indonesian, nothing wraps or clips, the footer fits (including the Ghostify Pro row), and the popup stays at or under 600 px tall on a chat tab, paused, and with the question shown, in the default theme and one seasonal theme. |
| `GH-IG-TYPING-001` | Instagram | With Hide typing enabled, typing in a DM does not send a typing indicator and normal messaging still works. |
| `GH-IG-SEEN-001` | Instagram | With Hide Seen enabled, opening a DM blocks read-receipt writes while conversation navigation still works. |
| `GH-IG-STORY-001` | Instagram | With Hide story-view signals enabled, viewing a story or reel blocks supported story-view writes and media still plays. |
| `GH-MSG-TYPING-001` | Messenger | With Hide typing enabled, typing does not send a typing indicator and message sending still succeeds. |
| `GH-MSG-E2EE-LOAD-001` | Messenger | With Hide Typing enabled, encrypted history loads on a fresh `/e2ee/t/` navigation and after switching between encrypted and group chats; sender-ID normalization stays native, outgoing typing remains suppressed, and sends still succeed. Repeat with Hide Seen enabled and disabled, including a Firefox-based browser. |
| `GH-MSG-SEEN-001` | Messenger | With Hide Seen enabled, opening a conversation blocks read-receipt writes and normal sends still succeed. |
| `GH-MSG-STORY-001` | Messenger | With Hide Story Views enabled, supported Messenger/Facebook story-view writes are blocked where the web surface exposes them, and normal navigation still works. |
| `GH-MSG-REQUESTS-001` | Messenger | Message requests open, hydrate, and navigate without being blocked by privacy matchers. |
| `GH-FB-SEEN-001` | Facebook | Feed mini-chat or `/messages` blocks Seen-style writes without breaking conversation navigation. |
| `GH-FB-TYPING-001` | Facebook | With Hide Typing enabled on Facebook messaging surfaces, typing does not send a typing indicator and normal messaging still works. |
| `GH-FB-STORY-001` | Facebook | With Hide Story Views enabled, supported Facebook story-view writes are blocked and story media still loads. |
| `GH-FB-LOCAL-READ-001` | Facebook | With Hide Seen enabled, opening an unread conversation preserves its native bold row and blue unread indicator in `/messages` and feed mini-chat, including incoming messages, reloads, and conversation switching. Explicit Mark as read clears the local indicator while the receipt stays suppressed; the next send must leave Sending. With Hide Seen disabled, automatic local reads remain native. Verify sender-side Seen independently; local styling alone does not establish whether a receipt was sent. Normal history loading and unsent drafts must still work without a `Couldn’t load chats` state. The published 2.1.0 status retains its historical local-display limitation until a separately verified release. |
| `GH-FB-GROUP-SEND-001` | Facebook | With privacy controls enabled, a message sent in a Facebook group chat leaves Sending and is delivered normally while bundled typing and Seen metadata remain suppressed. |
| `GH-FB-MEDIA-001` | Facebook | Video and media playback still works on non-message surfaces after focus/visibility changes. |
| `GH-MFB-STORY-001` | m.facebook.com | With Hide Story Views enabled on m.facebook.com (Firefox Android and one other mobile browser), viewing a story leaves no view for the other account while story media and navigation still work. Offline baseline: `test/regression/mfb-story-baseline.test.js`. Live proof needs a redacted capture of the leaking request first. |
| `GH-PAUSE-001` | Pause | Pause for 15 minutes and 1 hour from the toolbar menu: Seen, Typing, and Story Views reach the other account while paused, the toolbar shows "II", and protection returns at the end with no click. Survives the service worker sleeping and a browser restart. Resume ends it early. The six switches never change. |
| `GH-QUICK-001` | Quick toggle | The toolbar right-click menu and `Alt+Shift+G` pause for 1 hour and resume in Chrome and Firefox desktop. Missing menus or shortcuts (Firefox Android) cause no error. |
| `GH-LETSEEN-001` | Let Seen through | On Instagram, Messenger (not encrypted), and Messenger (end-to-end encrypted): Let Seen through for this chat releases Seen for that chat only. Typing and stories stay held. Switching to chat B quickly leaves B unseen; leaving the chat, reloading, or closing the tab ends it. |
| `GH-WARN-001` | Reply warning | With Hide Seen on, the first typing in a chat shows one quiet note per page load and never blocks typing or sending. It stays hidden when paused, when Seen is let through, or when the option is off. Record whether replying actually shows Seen to the other account; if it does not, the wording changes. |
| `GH-BLUR-001` | Blur until hover | With the option on, chat list rows are blurred on Instagram, Facebook, and Messenger and clear on hover or keyboard focus. With it off, nothing changes. |
| `GH-STATUS-001` | Public verification status | `/status`, `/status/history`, and `/status.json` load; `status.json` responds with `Cache-Control: no-store`; website and popup match the latest merged history record regardless of age; popup links to the public status page without changing extension behavior. |
| `GH-PKG-001` | Release package | Chrome Web Store ZIP has `manifest.json` at the root, matches `package.json` version, and has a recorded SHA-256 checksum. |
| `GH-FF-PKG-001` | Firefox release package | AMO upload ZIP has `manifest.json` at the root, the permanent Gecko ID, Firefox background script, the justified Ghostify status host permission, zero `web-ext` lint warnings, matching version and checksum, and a reproducible reviewer source ZIP. |
| `GH-FF-POPUP-001` | Firefox popup | Popup opens in Firefox, shows the manifest version, persists toggles, dynamically matches the latest public `status.json` date, color, and update title, and does not show a Chromium store rating link. |
| `GH-PRIVACY-001` | Privacy review | Manifest permissions and host permissions match the allowlist and remain justified by `PRIVACY.md`. |

## Reporting Format

Use a short evidence table for high-risk fixes and releases:

| Check | Status | Evidence |
| --- | --- | --- |
| `npm run ci` | `verified` | Passed locally on commit/branch. |
| `GH-MSG-SEEN-001` | `manual-pending` | Requires live Messenger account verification. |
| `GH-PRIVACY-001` | `verified` | `npm run validate:extension` passed; no manifest permission drift. |

Do not report a live platform fix as fully verified unless the relevant smoke
ID is `verified`. Automated tests can prove local matching behavior; live
platform behavior still needs a browser smoke test when the change depends on
third-party app behavior.
