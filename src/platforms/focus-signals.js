// Tells the page it is focused and visible again after a focus spoof ends.
export function emitNativeFocusSignals() {
    dispatchEventSafe(window, "focus");
    dispatchEventSafe(document, "visibilitychange");
    dispatchEventSafe(document, "webkitvisibilitychange");
    dispatchEventSafe(document, "focusin");
}

function dispatchEventSafe(target, type) {
    try {
        if (!target || typeof target.dispatchEvent !== "function") return;
        const event =
            typeof Event === "function"
                ? new Event(type, {
                      bubbles: type === "focusin",
                      cancelable: false,
                  })
                : { type, target };
        target.dispatchEvent(event);
    } catch (e) {}
}
