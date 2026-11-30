// Decides whether a privacy signal the core would hold is still held.
// Default: hold. A provider returning exactly `false` lets the signal through.
// A provider that throws is ignored (the signal stays held).
export const POLICY_SIGNALS = Object.freeze(["seen", "typing", "story"]);

export function createPolicy() {
    const providers = [];

    function add(fn) {
        if (typeof fn !== "function") return () => {};
        providers.push(fn);
        return () => {
            const index = providers.indexOf(fn);
            if (index !== -1) providers.splice(index, 1);
        };
    }

    function shouldHold(signal, ctx) {
        if (providers.length === 0) return true;
        const safeCtx = {
            platform: (ctx && ctx.platform) || null,
            threadKey: (ctx && ctx.threadKey) || null,
        };
        for (const fn of providers.slice()) {
            try {
                if (fn(signal, safeCtx) === false) return false;
            } catch (e) {}
        }
        return true;
    }

    return { add, shouldHold };
}
