import {
    sanitizeMessengerNetworkPayload,
    shouldBlock,
    shouldBypassNativeMessageRequestTransport,
} from "../../utils/network.js";
import {
    markGhostifyHook,
    traceMessengerObservation,
    traceNetwork,
} from "../../utils/debug.js";
import { createBlockedPayload } from "../../utils/responses.js";
import { emitRequestTaps } from "./tap-emit.js";

export function hookFetch() {
    if (window.__GHOSTIFY_FETCH_HOOKED__) return;
    window.__GHOSTIFY_FETCH_HOOKED__ = true;

    const originalFetch = window.fetch;
    markGhostifyHook("fetch.install", {
        hasFetch: typeof originalFetch === "function",
    });

    window.fetch = async function (input, init) {
        const url = getFetchUrl(input);
        const method = getFetchMethod(input, init);
        const earlyBody = init && init.body !== undefined ? init.body : "";
        if (
            shouldBypassNativeMessageRequestTransport(earlyBody, url, {
                method,
            })
        ) {
            return originalFetch.apply(this, arguments);
        }

        const body = await getFetchBody(input, init);
        const sanitized = sanitizeMessengerNetworkPayload(body, url, {
            method,
        });
        const inspectBody = sanitized.changed ? sanitized.data : body;

        const blockType = shouldBlock(inspectBody, url, { method });
        traceNetwork("fetch", url, inspectBody, blockType);
        traceMessengerObservation("fetch", url, inspectBody, blockType);
        emitRequestTaps("fetch", blockType, inspectBody, url, method);
        if (blockType) {
            const signal =
                init?.signal !== undefined ? init.signal : input?.signal;
            if (signal?.aborted) throw signal.reason;
            return createBlockedFetchResponse(blockType, url, inspectBody);
        }

        if (
            sanitized.changed &&
            init?.body == null &&
            typeof FormData !== "undefined" &&
            sanitized.data instanceof FormData
        ) {
            // The original boundary belongs to the old encoded body. Let
            // fetch generate a matching one for the sanitized form.
            const headers = new Headers(init?.headers ?? input.headers);
            headers.delete("content-type");
            headers.delete("content-length");
            const options = { ...init, body: sanitized.data, headers };
            if (init == null) {
                options.referrer = input.referrer;
                options.referrerPolicy = input.referrerPolicy;
                return originalFetch.call(this, input, options);
            }
            return originalFetch.call(
                this,
                input,
                new Proxy(options, {
                    get(target, key) {
                        return key in target ? target[key] : init[key];
                    },
                    has(target, key) {
                        return key in target || key in init;
                    },
                }),
            );
        }

        if (sanitized.changed) {
            let replacement = sanitized.data;
            if (
                init?.body == null &&
                typeof Request !== "undefined" &&
                input instanceof Request
            ) {
                // Text decoding loses the original body type. Bytes preserve
                // the absence of Content-Type on a binary Request.
                if (
                    typeof replacement === "string" &&
                    input.headers?.has &&
                    !input.headers.has("content-type")
                ) {
                    replacement = new TextEncoder().encode(replacement);
                }
                const copy = cloneRequestWithBody(input, replacement);
                if (copy) return originalFetch.call(this, copy, init);
                // If reconstruction failed, still override the original body.
            } else if (
                typeof Blob !== "undefined" &&
                init?.body instanceof Blob
            ) {
                replacement = new Blob([replacement], { type: init.body.type });
            }
            // Preserve enumerable options for other fetch wrappers. Native
            // RequestInit also reads inherited and non-enumerable fields.
            // Read those on the original receiver for class accessors.
            if (init == null)
                return originalFetch.call(this, input, {
                    body: replacement,
                    referrer: input.referrer,
                    referrerPolicy: input.referrerPolicy,
                });
            const options = new Proxy(
                { ...init, body: replacement },
                {
                    get(target, key) {
                        return Object.prototype.hasOwnProperty.call(
                            target,
                            key,
                        ) || !(key in init)
                            ? target[key]
                            : init[key];
                    },
                    has(target, key) {
                        return key in target || key in init;
                    },
                },
            );
            return originalFetch.call(this, input, options);
        }

        return originalFetch.apply(this, arguments);
    };

    const originalBeacon = navigator.sendBeacon;
    if (typeof originalBeacon === "function") {
        navigator.sendBeacon = function (url, data) {
            const fetchUrl = getFetchUrl(url);
            if (
                shouldBypassNativeMessageRequestTransport(data, fetchUrl, {
                    method: "POST",
                })
            ) {
                return originalBeacon.apply(this, arguments);
            }

            const sanitized = sanitizeMessengerNetworkPayload(data, fetchUrl, {
                method: "POST",
            });
            const inspectData = sanitized.changed ? sanitized.data : data;
            const blockType = shouldBlock(inspectData, fetchUrl, {
                method: "POST",
            });
            traceNetwork("beacon", fetchUrl, inspectData, blockType);
            traceMessengerObservation(
                "beacon",
                fetchUrl,
                inspectData,
                blockType,
            );
            emitRequestTaps("beacon", blockType, inspectData, fetchUrl, "POST");
            if (blockType) return true;
            if (sanitized.changed)
                return originalBeacon.call(this, url, sanitized.data);
            return originalBeacon.apply(this, arguments);
        };
    }

    markGhostifyHook("fetch.hooked", {
        hasBeacon: typeof originalBeacon === "function",
    });
}

function getFetchMethod(input, init) {
    if (init && typeof init.method === "string") return init.method;
    if (
        typeof Request !== "undefined" &&
        input instanceof Request &&
        input.method
    )
        return input.method;
    if (input && typeof input.method === "string") return input.method;
    return "GET";
}

function getFetchUrl(input) {
    if (typeof input === "string") return input;
    if (typeof URL !== "undefined" && input instanceof URL) return input.href;
    if (typeof Request !== "undefined" && input instanceof Request)
        return input.url;
    if (input && typeof input.url === "string") return input.url;
    return String(input || "");
}

async function getFetchBody(input, init) {
    if (init && init.body !== undefined && init.body !== null) {
        return readBody(init.body);
    }

    if (typeof Request !== "undefined" && input instanceof Request) {
        try {
            const copy = input.clone();
            if (
                /^multipart\/form-data\s*;/i.test(
                    input.headers?.get?.("content-type") || "",
                ) &&
                typeof copy.formData === "function"
            ) {
                try {
                    return await copy.formData();
                } catch (e) {
                    // Preserve text inspection when the declared boundary is invalid.
                    return await input.clone().text();
                }
            }
            return await copy.text();
        } catch (e) {
            return "";
        }
    }

    return "";
}

async function readBody(body) {
    if (typeof Blob !== "undefined" && body instanceof Blob) {
        try {
            return await body.text();
        } catch (e) {
            return "";
        }
    }

    return body;
}

function cloneRequestWithBody(request, body) {
    try {
        return new Request(request, {
            body,
            referrer: request.referrer,
            referrerPolicy: request.referrerPolicy,
        });
    } catch (e) {
        try {
            return new Request(request.url, {
                method: request.method,
                headers: request.headers,
                body,
                mode: request.mode,
                credentials: request.credentials,
                cache: request.cache,
                redirect: request.redirect,
                referrer: request.referrer,
                referrerPolicy: request.referrerPolicy,
                signal: request.signal,
                integrity: request.integrity,
                keepalive: request.keepalive,
            });
        } catch (err) {
            return null;
        }
    }
}

function createBlockedFetchResponse(blockType, url, body) {
    return createJsonResponse(createBlockedPayload(blockType, url, body));
}

function createJsonResponse(payload) {
    return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
    });
}
