/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Gives the "APP" tag next to o2cord's bots their own colour (Callie pink, Marie lime) instead of Discord's blue,
 * wherever the tag shows: messages, the member list, profiles, DMs. Only the colour of a tag changes.
 */

import "./styles.css";

import { Devs } from "@utils/constants";
import definePlugin from "@utils/types";

const BOTS: Record<string, string> = {
    "1538029895601623100": "callie",
    "1567843790868189224": "marie"
};
const TAG = "span[class*='botTag']";
const MARK = "data-o2-bot";

// whose tag it is: React was drawing it for someone, found in the props of the components around it
function ownerOf(tag: Element): string | undefined {
    const key = Object.keys(tag).find(k => k.startsWith("__reactFiber$"));
    let fiber: any = key ? (tag as any)[key] : null;
    for (let depth = 0; fiber && depth < 30; depth++, fiber = fiber.return) {
        const props = fiber.memoizedProps;
        // a quoted message above a reply belongs to the one being answered, not to the reply
        const id = props?.referencedMessage?.message?.author?.id ?? props?.user?.id ?? props?.author?.id ?? props?.message?.author?.id ?? props?.userId;
        if (typeof id === "string") return id;
    }
    return undefined;
}

function paint() {
    for (const tag of document.querySelectorAll(TAG)) {
        const bot = BOTS[ownerOf(tag) ?? ""];
        if (!bot) tag.removeAttribute(MARK); // Discord reuses a tag for somebody else now and then
        else if (tag.getAttribute(MARK) !== bot) tag.setAttribute(MARK, bot);
    }
}

let observer: MutationObserver | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
// Discord redraws all the time: look again at most five times a second
function later() {
    timer ??= setTimeout(() => {
        timer = undefined;
        paint();
    }, 200);
}

export default definePlugin({
    name: "O2BotTags",
    description: "Callie and Marie get their own colour on the APP tag.",
    authors: [Devs.Ryder],
    required: true,
    hidden: true,

    start() {
        observer = new MutationObserver(later);
        observer.observe(document.body, { childList: true, subtree: true });
        paint();
    },

    stop() {
        observer?.disconnect();
        clearTimeout(timer);
        timer = undefined;
        for (const tag of document.querySelectorAll(`[${MARK}]`)) tag.removeAttribute(MARK);
    }
});
