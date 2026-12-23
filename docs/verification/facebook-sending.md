# Facebook messages stuck on Sending

Investigation on 2026-12-12 against e2f8c59 and the tagged v2.1.1 page bundles.

## Disposition

Unresolved. Two occurrences in an already open tab in about a month, one separate report, recovery after refresh and no repeatable trigger. The affected build, browser, account transition, conversation type and delivery state are unknown. Confidence in attribution is low. This investigation adds fixtures and documentation only. The combined candidate includes separate runtime changes.

A bubble can stay pending if the local task never leaves the page, a transport closes or does not reconnect, the server does not acknowledge it, or the page fails to reconcile an acknowledged message. A refresh replaces the app, its queue consumers, frames, sockets, extension wrappers and focus state. It can also reload a message that already arrived. Recovery alone cannot identify which step failed.

## Previous evidence

- [#27](https://github.com/Hendrizzzz/ghostify/issues/27) involved particular mini-chats. Commit 5bdf273 changed their handling. [#106](https://github.com/Hendrizzzz/ghostify/issues/106) and [#145](https://github.com/Hendrizzzz/ghostify/issues/145) warrant checking group routing. Changes ab05f09 and 81cf556 preserved queue-routed tasks. The UI warning in e91ea89 and later release history matter when comparing older reports.
- [#197](https://github.com/Hendrizzzz/ghostify/issues/197) makes an account switch worth recording. There is no account-switch evidence in this report.
- [#259](https://github.com/Hendrizzzz/ghostify/issues/259) was an encrypted chat loading defect. See [the verification record](issue-259.md). Commit 0a9835c protected a sender identifier helper. Missing history and a pending outbound bubble are distinct observations.
- The public status data tracks 2.1.1. The current manifest is 2.3.0. Neither identifies the installed version in these incidents.

## Inspection and offline results

Reviewed the Facebook platform focus policy, fetch, XHR, beacon and WebSocket interception, network task recognition and sanitization, worker and port bridges, and Messenger module wrappers. A feed-root load gets 15 seconds of native focus grace. Popover loading and request navigation have separate exceptions. Full conversation routes can suppress window focus callbacks. A host reconnect tied to these callbacks deserves live testing. No evidence establishes such a dependency. Broadly disabling this behavior could expose read receipts.

The WebSocket wrapper inspects each send synchronously. It has no retry queue or knowledge of acknowledgments. It can drop a classified privacy signal or forward a sanitized payload. A new Meta task shape, an unexpected mixed batch or a changed module loaded after navigation remains possible. The existing known shapes passed. No evidence justifies forwarding every batch unchanged, changing watermarks or retrying host sends.

Ran send-preservation, facebook-read-state and realtime-bridges against both sets of bundles. All six runs passed. The tagged ghost and messenger_patch files were extracted locally and matched their Git blob IDs. The added case in send-preservation reuses one VM per combination of top or proxy frame and edge-chat or Lightspeed. Each performs 48 sends, with five eight-hour clock jumps, a replacement socket at send 25, and alternating feed, regular and encrypted routes on the top frame. It checks the fresh and aged focus responses, exactly one fake native send, task and offline IDs, text and suppressed receipt metadata. All 192 sends per build passed.

Changing Date.now does not freeze a browser, suspend a worker, simulate a real disconnect, refresh credentials or run Meta's application. A replacement fake socket proves only that a new instance is wrapped. These tests cannot establish acceptance, delivery or rendering. No live account was used.

## If this happens again

1. Avoid pressing Send again. Check whether the existing message appears on another device or is confirmed by a consenting recipient. Record only yes, no or unknown. Note whether a refresh reveals that same message or it remains absent.
2. Before refreshing, record approximate tab age, browser and extension versions, OS, feed mini-chat or full messages, group or direct, encrypted if known, whether other conversations are affected, enabled switches and recent sleep, network, account or extension changes. Use relative times only.
3. If feasible, note whether returning focus alone restores progress and whether a fresh tab shows the existing message. Do not disable privacy in a personal chat as a diagnostic. A refresh is a recovery step, not a controlled comparison.
4. Share only that checklist privately. Do not collect HAR files, request or socket contents, URLs, tokens, cookies, IDs, names, screenshots, chat text or console dumps. No additional logging is needed.
5. For controlled reproduction use consenting test accounts and synthetic messages. Compare matched sessions with Ghostify enabled and a clean profile without it, then isolate Seen and Typing one at a time. Test feed and full chat, direct and group, sleep/wake, offline/online, account switch and background tab return. Keep a fresh control tab. Verify both receiver-side delivery and sender-side privacy separately. Record only elapsed time buckets and outcome categories. A failure limited to one condition across repeated trials would guide the next focused fixture.

## Batch and lifecycle follow-up

Run test/regression/facebook-batch-boundaries.test.js with GHOSTIFY_SHOW_SYNTHETIC_RESULTS=1 for offline observations. The test checks supported sends, privacy filtering, opt-outs and host event delivery. Unsupported inputs are probes, so the test does not require their current failure modes to persist.

The tagged 2.1.1 bundles, current baseline and candidate all preserved the send and removed the receipt in recognized framed batches up to 64,000 padding bytes, in both orders. Unknown framing with an early receipt and a late send could lose the entire batch. Moving the send earlier could instead forward both tasks. Increasing the inspection limit alone could trade delivery loss for a privacy regression. No real Facebook packet was captured or inferred.

With separate typing and send tasks both Worker and MessagePort preserved the send alone. A synthetic outer typing command enclosing a send was held on the full chat and feed without a detected mini-chat, and forwarded unchanged in the detected mini-chat. Removing an outer dispatch command could invalidate the operation. There is no receiver contract to justify that change. Neither failure required elapsed time.

Online and visibility events reached listeners on all three simulated surfaces. Window focus reached feed listeners but was suppressed on the full chat under Hide Seen. The harness does not model Meta's reconnection logic. No production interception, logging or retry changes were made to address this report.
