/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * One place that finds profile cards on screen for o2cord's own extras, so they
 * don't fight over the same spot: ProfileSong's player and the profile frames.
 */

import "./styles.css";

import { getCallieDm } from "@plugins/callieRequests";
import { hasSong, SongTrigger } from "@plugins/profileSong";
import { Devs } from "@utils/constants";
import { getOwnProfileFrame, getPersonalFrame, getPublishedProfileFrame, loadOwnProfileFrame, loadPersonalFrame, type PersonalFrame, PROFILE_FRAME_CHANGED_EVENT, PROFILE_FRAME_OWNER_ID, type ProfileFrameId, setPersonalFrame, startPublishedFrames, stopPublishedFrames, SWITCHABLE_FRAME_ID } from "@utils/o2ProfileFrame";
import definePlugin from "@utils/types";
import { User } from "@vencord/discord-types";
import { createRoot, RestAPI, showToast, Toasts, useEffect, UserStore, useState } from "@webpack/common";

import { ALOSH_PEEK, CHIBI_ART } from "./art";

// who wears which frame (only Ryder for now): on his own client it is what he just picked in the
// debug o2 tab, everywhere else what Callie published for him (the default until then)
// "checker": the purple checkered edge with their character on top, made for aloshsaudi (it never shows in the debug
// o2 tab's list). They can switch it with the Splatoon one (see FrameSwitch).

export function frameFor(userId: string): Exclude<ProfileFrameId, "none"> | "checker" | undefined {
    if (userId === SWITCHABLE_FRAME_ID) return getPersonalFrame(UserStore.getCurrentUser()?.id === userId);
    if (userId !== PROFILE_FRAME_OWNER_ID) return undefined;
    const choice = UserStore.getCurrentUser()?.id === userId ? getOwnProfileFrame() : getPublishedProfileFrame(userId) ?? "terminal";
    return choice === "none" ? undefined : choice;
}

function useCardSize(host: HTMLElement) {
    const [size, setSize] = useState({ w: host.offsetWidth, h: host.offsetHeight });
    useEffect(() => {
        const ro = new ResizeObserver(() => setSize({ w: host.offsetWidth, h: host.offsetHeight }));
        ro.observe(host);
        return () => ro.disconnect();
    }, [host]);
    return size;
}

const boxStyle = (h: number) => ({ position: "absolute", inset: -5, zIndex: 5, pointerEvents: "none", "--o2-frame-h": `${h}px` } as React.CSSProperties);

// Chibi: an orange-to-pink glowing edge with a light running round it, twinkling
// sparkles in the corners, and the little headphones girl peeking over the top.
export function ChibiFrame({ host }: { host: HTMLElement; }) {
    const size = useCardSize(host);
    const w = size.w + 10, h = size.h + 10;
    return (
        <div className="o2-frame o2-frame-chibi" aria-hidden="true" style={boxStyle(size.h)}>
            <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
                <defs>
                    <linearGradient id="o2-chibi-edge" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#ff9a2e" />
                        <stop offset="0.5" stopColor="#ff4f9a" />
                        <stop offset="1" stopColor="#ff9a2e" />
                    </linearGradient>
                </defs>
                <rect className="o2-chibi-edge" x="2" y="2" width={w - 4} height={h - 4} rx="12" fill="none" stroke="url(#o2-chibi-edge)" strokeWidth="3.5" />
                <rect className="o2-chibi-run" x="2" y="2" width={w - 4} height={h - 4} rx="12" fill="none" stroke="#fff3df" strokeWidth="2.5" pathLength={1000} strokeDasharray="60 940" />
            </svg>
            <span className="o2-chibi-spark o2-chibi-s1">✦</span>
            <span className="o2-chibi-spark o2-chibi-s2">✦</span>
            <span className="o2-chibi-spark o2-chibi-s3">✦</span>
            <span className="o2-chibi-spark o2-chibi-s4">✦</span>
            <img className="o2-chibi-girl" src={CHIBI_ART} alt="" draggable={false} />
        </div>
    );
}

// Smoke: a heavy black edge with silver corner caps, white smoke rising from the
// bottom, and the name on top.
export function SmokeFrame({ host }: { host: HTMLElement; }) {
    const size = useCardSize(host);
    const w = size.w + 10, h = size.h + 10;
    return (
        <div className="o2-frame o2-frame-smoke" aria-hidden="true" style={boxStyle(size.h)}>
            <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
                <rect x="2.5" y="2.5" width={w - 5} height={h - 5} rx="11" fill="none" stroke="#050505" strokeWidth="5" />
                <rect x="5" y="5" width={w - 10} height={h - 10} rx="9" fill="none" stroke="#9a9a9a" strokeWidth="1" />
            </svg>
            <span className="o2-smoke-cap o2-smoke-tl" />
            <span className="o2-smoke-cap o2-smoke-tr" />
            <span className="o2-smoke-cap o2-smoke-bl" />
            <span className="o2-smoke-cap o2-smoke-br" />
            <span className="o2-smoke-puff o2-smoke-p1" />
            <span className="o2-smoke-puff o2-smoke-p2" />
            <span className="o2-smoke-puff o2-smoke-p3" />
            <span className="o2-smoke-puff o2-smoke-p4" />
            <span className="o2-smoke-tag">RYDER</span>
        </div>
    );
}

// Terminal: white corner brackets, a light running round the edge, a slow scan
// line, and "> O2 _" on top - same look as RetroTerminal.
export function TerminalFrame({ host, tag = "O2" }: { host: HTMLElement; tag?: string; }) {
    const size = useCardSize(host);

    const pad = 5;
    const w = size.w + pad * 2, h = size.h + pad * 2;
    return (
        <div className="o2-frame o2-frame-terminal" aria-hidden="true" style={boxStyle(size.h)}>
            <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
                <rect x="1.5" y="1.5" width={w - 3} height={h - 3} rx="11" fill="none" stroke="#e8e8e8" strokeWidth="2" />
                <rect className="o2-frame-run" x="1.5" y="1.5" width={w - 3} height={h - 3} rx="11" fill="none" stroke="#fff" strokeWidth="3" pathLength={1000} strokeDasharray="70 930" />
            </svg>
            <span className="o2-frame-corner o2-frame-tl" />
            <span className="o2-frame-corner o2-frame-tr" />
            <span className="o2-frame-corner o2-frame-bl" />
            <span className="o2-frame-corner o2-frame-br" />
            <span className="o2-frame-scan" />
            <span className="o2-frame-tag">&gt; {tag} <span className="o2-frame-caret">_</span></span>
        </div>
    );
}

// Checker (aloshsaudi): a purple checkered edge with a white outline round the whole card, a light running
// round it, twinkling marks in the corners, "JCJENSON IN SPAAAACE!!" on the bottom edge, and her character with
// the white sticker outline sitting on the top edge. The character is drawn first so the edge covers the line
// where her picture ends.
export function CheckerFrame({ host }: { host: HTMLElement; }) {
    const size = useCardSize(host);
    const pad = 5;
    const w = size.w + pad * 2, h = size.h + pad * 2;
    return (
        <div className="o2-frame o2-frame-checker" aria-hidden="true" style={boxStyle(size.h)}>
            <img className="o2-checker-peek" src={ALOSH_PEEK} alt="" draggable={false} />
            <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
                <defs>
                    <pattern id="o2-checker-pattern" width="12" height="12" patternUnits="userSpaceOnUse">
                        <rect width="12" height="12" fill="#2b1a66" />
                        <rect width="6" height="6" fill="#7a4dff" />
                        <rect x="6" y="6" width="6" height="6" fill="#7a4dff" />
                    </pattern>
                </defs>
                <rect x="4" y="4" width={w - 8} height={h - 8} rx="12" fill="none" stroke="url(#o2-checker-pattern)" strokeWidth="8" />
                <rect x="1" y="1" width={w - 2} height={h - 2} rx="14" fill="none" stroke="#fff" strokeWidth="2.5" />
                <rect x="8" y="8" width={w - 16} height={h - 16} rx="9" fill="none" stroke="#fff" strokeWidth="1.5" />
                <rect className="o2-checker-run" x="1" y="1" width={w - 2} height={h - 2} rx="14" fill="none" stroke="#d9c8ff" strokeWidth="3" pathLength={1000} strokeDasharray="60 940" />
            </svg>
            <span className="o2-checker-spark o2-checker-s1">&#10022;</span>
            <span className="o2-checker-spark o2-checker-s2">&#10022;</span>
            <span className="o2-checker-spark o2-checker-s3">&#10022;</span>
            <span className="o2-checker-tag">JCJENSON IN SPAAAACE!!</span>
        </div>
    );
}

// A blob of ink with fingers around (0,0), as an SVG path. The fingers' lengths come from a fixed list so a splat
// never changes between renders; `turn` rotates the list so no two look the same.
const FINGERS = [1, 1.55, 0.95, 1.2, 1.05, 1.8, 0.9, 1.3, 1, 1.65, 0.92, 1.15];
function splatPath(r: number, turn: number) {
    const n = FINGERS.length * 2;
    const points = Array.from({ length: n }, (_, i) => {
        const reach = i % 2 ? 0.7 : FINGERS[(i / 2 + turn) % FINGERS.length];
        const a = i / n * Math.PI * 2;
        return [Math.cos(a) * r * reach, Math.sin(a) * r * reach];
    });
    // each point only pulls the line towards itself, which keeps the tips round
    const between = (i: number) => points[i].map((v, axis) => ((v + points[(i + 1) % n][axis]) / 2).toFixed(1)).join(" ");
    const curves = points.map((p, i) => `Q ${p[0].toFixed(1)} ${p[1].toFixed(1)} ${between(i)}`);
    return `M ${between(n - 1)} ${curves.join(" ")} Z`;
}

// where the splats of the entrance land (fractions of the card), their size, colour and delay
const BURST = [
    { x: 0.12, y: 0.1, r: 62, color: "#ff2d95", delay: 0, turn: 0 },
    { x: 0.92, y: 0.3, r: 70, color: "#a8f20a", delay: 0.12, turn: 3 },
    { x: 0.2, y: 0.62, r: 56, color: "#a8f20a", delay: 0.24, turn: 5 },
    { x: 0.82, y: 0.82, r: 74, color: "#ff2d95", delay: 0.34, turn: 7 },
    { x: 0.5, y: 0.4, r: 96, color: "#7a3cff", delay: 0.42, turn: 2 }
];
const DRIPS = [{ x: 9, h: 26, d: 0 }, { x: 17, h: 14, d: 1.1 }, { x: 71, h: 18, d: 0.5 }, { x: 80, h: 34, d: 1.7 }, { x: 90, h: 12, d: 0.9 }];

// Ink: when the card opens, ink bursts over it and slides away; what stays is a pink-to-lime edge with a light
// running round it, drips from the top and a splat in two corners.
export function InkFrame({ host, tag = "RYDER" }: { host: HTMLElement; tag?: string; }) {
    const size = useCardSize(host);
    const w = size.w + 10, h = size.h + 10;
    return (
        <div className="o2-frame o2-frame-ink" aria-hidden="true" style={boxStyle(size.h)}>
            <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
                <defs>
                    <linearGradient id="o2-ink-gradient" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#ff2d95" />
                        <stop offset="0.5" stopColor="#7a3cff" />
                        <stop offset="1" stopColor="#a8f20a" />
                    </linearGradient>
                </defs>
                <rect x="2.5" y="2.5" width={w - 5} height={h - 5} rx="13" fill="none" stroke="url(#o2-ink-gradient)" strokeWidth="5" />
                <rect className="o2-ink-run" x="2.5" y="2.5" width={w - 5} height={h - 5} rx="13" fill="none" stroke="#fff" strokeWidth="2" pathLength={1000} strokeDasharray="50 950" />
                <path transform="translate(8 8)" d={splatPath(13, 4)} fill="#ff2d95" />
                <path transform={`translate(${w - 8} ${h - 8})`} d={splatPath(15, 9)} fill="#a8f20a" />
            </svg>
            {DRIPS.map(drip => (
                <span key={drip.x} className="o2-ink-drip" style={{ left: `${drip.x}%`, height: drip.h, animationDelay: `${drip.d}s`, background: drip.x < 50 ? "#ff2d95" : "#a8f20a" }} />
            ))}
            <div className="o2-ink-burst">
                <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
                    {BURST.map(s => (
                        <g key={s.turn} transform={`translate(${s.x * w} ${s.y * h})`}>
                            <path className="o2-ink-splat" style={{ animationDelay: `${s.delay}s` }} d={splatPath(s.r, s.turn)} fill={s.color} />
                        </g>
                    ))}
                </svg>
            </div>
            <span className="o2-ink-tag">{tag}</span>
        </div>
    );
}

// Only on ALU's own card, on their own client: one button between their frame and the Splatoon one. It changes here at
// once, and Callie publishes it so everyone else sees the same.
function FrameSwitch({ current }: { current: PersonalFrame; }) {
    const next: PersonalFrame = current === "ink" ? "checker" : "ink";
    async function change(e: React.MouseEvent) {
        e.stopPropagation();
        setPersonalFrame(next);
        // in a private message to Callie, the way requests go: they don't need any channel permission for that
        try {
            const channelId = await getCallieDm();
            if (!channelId) throw new Error("no DM with Callie");
            await RestAPI.post({ url: `/channels/${channelId}/messages`, body: { content: `-profile-frame ${next}` } });
            showToast("Frame changed. Everyone else sees it within a few minutes.", Toasts.Type.SUCCESS);
        } catch (err: any) {
            const why = err?.body?.code === 50278 ? "allow direct messages from the o2cord server, then press again."
                : "couldn't message Callie. Are your DMs open?";
            showToast(`Changed for you only: ${why}`, Toasts.Type.FAILURE);
        }
    }
    return (
        <button type="button" className="o2-frame-switch" onClick={change}>
            {next === "ink" ? "🦑 Splatoon frame" : "▦ Checker frame"}
        </button>
    );
}

// Frames are found on screen rather than through one component: Discord shows
// a profile card in several places (the popout when you click someone, your own
// account popout bottom-left, ...), and every one of them is a .user-profile-popout
// with the user's avatar inside. A card for someone with a frame gets one.
const AVATAR_ID = /\/(?:avatars|users)\/(\d{17,20})\//;
const mounted = new Map<HTMLElement, { root: ReturnType<typeof createRoot>; holder: HTMLElement; }>();
const retries = new WeakMap<HTMLElement, number>();
let observer: MutationObserver | undefined;
let scanQueued = false;

// Some cards show a picture that carries no id (a data: link from CustomProfile / ProfileImages), so the
// avatar can't tell whose card it is. React knows: the card is rendered for a user, found in the props of
// the components around it.
const SNOWFLAKE = /^\d{17,20}$/;
function userIdFromReact(card: HTMLElement): string | undefined {
    const key = Object.keys(card).find(k => k.startsWith("__reactFiber$"));
    let fiber: any = key ? (card as any)[key] : null;
    for (let depth = 0; fiber && depth < 40; depth++, fiber = fiber.return) {
        const props = fiber.memoizedProps;
        const id = props?.displayProfile?.userId ?? props?.user?.id ?? props?.userId;
        if (typeof id === "string" && SNOWFLAKE.test(id)) return id;
    }
    return undefined;
}

function cardUserId(card: HTMLElement) {
    // your own account popout (bottom-left): always you - and its avatar is often a
    // picture CustomProfile swapped in, which carries no id to read
    if (card.closest("[class*='accountPopout']")) return UserStore.getCurrentUser()?.id;

    // React first: it knows whose card this is. Reading the avatar pictures instead picked the FIRST picture with
    // an id - and on a card whose own picture has none, that is a mutual friend's avatar further down.
    const fromReact = userIdFromReact(card);
    if (fromReact) return fromReact;

    for (const img of card.querySelectorAll<HTMLImageElement>("img[class*='avatar'], [class*='avatar'] img")) {
        const id = img.src.match(AVATAR_ID)?.[1];
        if (id) return id;
    }
    return undefined;
}

function scan() {
    scanQueued = false;
    for (const [card, { root, holder }] of mounted) {
        // Discord re-renders a card now and then and drops the layer we added to it: draw it again
        if (!card.isConnected) { root.unmount(); holder.remove(); mounted.delete(card); } else if (!holder.isConnected) card.append(holder);
    }
    let waiting = false;
    for (const card of document.querySelectorAll<HTMLElement>(".user-profile-popout")) {
        if (mounted.has(card)) continue;
        const id = cardUserId(card);
        if (!id) {
            // the avatar comes in a moment after the card - look again shortly
            const tries = (retries.get(card) ?? 0) + 1;
            retries.set(card, tries);
            if (tries < 12) waiting = true;
            continue;
        }
        const frame = frameFor(id);
        // songs play on a card opened from someone's name, not on your own account popout (bottom-left)
        const song = !card.closest("[class*='accountPopout']") && hasSong(id);
        if (!frame && !song) continue;
        // the frame is laid out against the card; some cards (your own account
        // popout) aren't positioned, which would throw it off somewhere else
        if (getComputedStyle(card).position === "static") card.style.position = "relative";
        const holder = document.createElement("div");
        holder.className = "o2-frame-holder";
        // covers the card exactly (Discord makes the card's children position:relative)
        holder.style.cssText = "position:absolute !important;inset:0;z-index:5;pointer-events:none;";
        card.append(holder);
        const root = createRoot(holder);
        const Frame = !frame ? null : frame === "checker" ? CheckerFrame : frame === "ink" ? InkFrame : frame === "chibi" ? ChibiFrame : frame === "smoke" ? SmokeFrame : TerminalFrame;
        const theirs = id === SWITCHABLE_FRAME_ID;
        root.render(<>
            {theirs && frame === "ink" ? <InkFrame host={card} tag="ALU" /> : Frame && <Frame host={card} />}
            {theirs && UserStore.getCurrentUser()?.id === id && <FrameSwitch current={frame as PersonalFrame} />}
            {song && <SongTrigger user={{ id } as User} />}
        </>);
        mounted.set(card, { root, holder });
    }
    if (waiting) setTimeout(queueScan, 250);
}

// the debug o2 tab switched the frame: take every drawn frame down and draw the chosen one
function redraw() {
    for (const { root, holder } of mounted.values()) { root.unmount(); holder.remove(); }
    mounted.clear();
    queueScan();
}

function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(scan);
}

export default definePlugin({
    name: "O2ProfilePopout",
    description: "o2cord's extras in the profile popout (profile songs, profile frames).",
    authors: [Devs.Ryder],
    required: true,
    hidden: true,

    start() {
        observer = new MutationObserver(queueScan);
        observer.observe(document.body, { childList: true, subtree: true });
        window.addEventListener(PROFILE_FRAME_CHANGED_EVENT, redraw);
        void loadOwnProfileFrame();
        void loadPersonalFrame();
        startPublishedFrames();
        queueScan();
    },

    stop() {
        observer?.disconnect();
        window.removeEventListener(PROFILE_FRAME_CHANGED_EVENT, redraw);
        stopPublishedFrames();
        for (const { root, holder } of mounted.values()) { root.unmount(); holder.remove(); }
        mounted.clear();
    }
});
