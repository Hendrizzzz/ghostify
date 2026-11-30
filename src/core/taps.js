// Listener list for events the core sees. Lives in a closure: no globals, and
// nothing runs when there are no listeners.
export const TAP_EVENTS = Object.freeze([
    "read.held",
    "reply.sent",
    "frame.received",
]);

export function createTaps() {
    const listeners = new Map(TAP_EVENTS.map((type) => [type, []]));

    function on(type, fn) {
        const list = listeners.get(type);
        if (!list || typeof fn !== "function") return () => {};
        list.push(fn);
        return () => {
            const index = list.indexOf(fn);
            if (index !== -1) list.splice(index, 1);
        };
    }

    function has(type) {
        const list = listeners.get(type);
        return !!list && list.length > 0;
    }

    function emit(type, payload) {
        const list = listeners.get(type);
        if (!list || list.length === 0) return;
        for (const fn of list.slice()) {
            try {
                fn(payload);
            } catch (e) {}
        }
    }

    return { on, emit, has };
}
