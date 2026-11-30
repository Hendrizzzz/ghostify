import {
    getBlockSignal,
    getCurrentThreadKey,
    getPlatform,
    isMessageSendRequest,
} from "../../utils/network.js";
import { getTaps } from "../hooks.js";

// Called after the core has decided what to do with an outgoing request.
// Does nothing unless someone listens.
export function emitRequestTaps(via, blockType, data, url, method) {
    try {
        const taps = getTaps();
        if (blockType) {
            const signal = getBlockSignal(blockType);
            if (
                (signal === "seen" || signal === "story") &&
                taps.has("read.held")
            ) {
                taps.emit("read.held", {
                    platform: getPlatform(),
                    threadKey: getCurrentThreadKey(),
                    signal,
                    via,
                });
            }
            return;
        }
        if (
            taps.has("reply.sent") &&
            isMessageSendRequest(data, url, { method })
        ) {
            taps.emit("reply.sent", {
                platform: getPlatform(),
                threadKey: getCurrentThreadKey(),
                via,
            });
        }
    } catch (e) {}
}

export function emitFrameTap(via, data) {
    try {
        getTaps().emit("frame.received", {
            platform: getPlatform(),
            via,
            data,
        });
    } catch (e) {}
}
