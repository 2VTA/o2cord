/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "Review o2cord": the button under Marie's message opens a form with Ryder's questions (stars and written ones, plus pictures and
// videos). Submit sends it to the Marie bot as an ordinary DM from the person's own account:
//     o2cord-review: v1 <nonce>      + review.json + the pictures/videos
// Marie answers with the same nonce. If she is off, the message waits in the DM and, once she is online, one short
// "o2cord-review-check: <nonce>" asks her to pick it up. The questions come from review-form.json, which Ryder edits
// on Marie's website. Nothing here touches any token.

import "./styles.css";

import * as DataStore from "@api/DataStore";
import { addHeaderBarButton, HeaderBarButton, removeHeaderBarButton } from "@api/HeaderBar";
import { Button } from "@components/Button";
import { allowDmsFromO2cord, joinO2cord, O2CORD_GUILD_ID } from "@plugins/callieRequests";
import { Devs } from "@utils/constants";
import { fetchWithGithubFallback } from "@utils/githubFallbackFetch";
import { classes } from "@utils/misc";
import definePlugin from "@utils/types";
import { chooseFile } from "@utils/web";
import { RenderModalProps } from "@vencord/discord-types";
import { ChannelActionCreators, ChannelStore, FluxDispatcher, GuildStore, IconUtils, MessageStore, Modal, openModal, PresenceStore, RestAPI, showToast, SnowflakeUtils, Toasts, useEffect, UserStore, UserUtils, useState, useStateFromStores } from "@webpack/common";

const MARIE_ID = "1567843790868189224";
const PENDING = "o2cord-review-pending"; // { [my id]: { nonce, channelId, at } }
const REPLY_TIMEOUT_MS = 25_000;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 5;
const ACCEPT = "image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime";

interface Item { id: string; type: "stars" | "text"; label: string; required: boolean; }
interface ReviewForm { title: string; text: string; items: Item[]; }

// the same list Marie starts with, for when the published one can't be read
const DEFAULT_FORM: ReviewForm = {
    title: "قيّم o2cord · Rate o2cord",
    text: "رأيك يهمنا. Tell us what you think.",
    items: [
        { id: "usage1", type: "stars", label: "استخدامك لـ o2cord · Using o2cord", required: true },
        { id: "instal", type: "stars", label: "طريقة التحميل · Installing it", required: true },
        { id: "plugin", type: "stars", label: "البلقنات · Plugins", required: true },
        { id: "look01", type: "stars", label: "شكل o2cord · The look", required: true },
        { id: "themes", type: "stars", label: "الثيمات · Themes", required: true },
        { id: "liked1", type: "text", label: "وش أكثر شي عجبك؟ · What do you like?", required: false },
        { id: "change", type: "text", label: "وش نصلح أو نضيف؟ · Fix or add?", required: false }
    ]
};

function readForm(raw: any): ReviewForm | null {
    const items: Item[] = (Array.isArray(raw?.items) ? raw.items : [])
        .filter((i: any) => typeof i?.id === "string" && /^[a-z0-9]{6}$/.test(i.id) && typeof i.label === "string" && i.label)
        .slice(0, 15)
        .map((i: any) => ({ id: i.id, type: i.type === "text" ? "text" : "stars", label: i.label.slice(0, 45), required: !!i.required }));
    if (!items.length) return null;
    return { title: String(raw.title || DEFAULT_FORM.title).slice(0, 45), text: String(raw.text ?? "").slice(0, 300), items };
}

async function loadForm(): Promise<ReviewForm> {
    try {
        const url = new URL("review-form.json", O2CORD_UPDATE_MANIFEST.trim()).href;
        const res = await fetchWithGithubFallback(`${url}?t=${Date.now()}`, { cache: "no-store" });
        if (res.ok) return readForm(await res.json()) ?? DEFAULT_FORM;
    } catch { /* offline, or nothing published yet */ }
    return DEFAULT_FORM;
}

// ---------------------------------------------------------------- sending
const plain = (text: string) => text.replace(/\n?-# [a-f0-9]{8}$/, "").trim();

async function marieDm(): Promise<string> {
    const existing = ChannelStore.getDMFromUserId(MARIE_ID);
    if (existing) return existing;
    const id = await ChannelActionCreators.openPrivateChannel({ recipientIds: [MARIE_ID], navigateToChannel: false });
    const channelId = typeof id === "string" ? id : ChannelStore.getDMFromUserId(MARIE_ID);
    if (!channelId) throw new Error("no DM");
    return channelId;
}

// Marie's answer carrying this number, or null when none comes
function waitForReply(channelId: string, nonce: string) {
    return new Promise<string | null>(resolve => {
        let done = false;
        const finish = (text: string | null) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            FluxDispatcher.unsubscribe("MESSAGE_CREATE", onCreate);
            resolve(text);
        };
        const onCreate = ({ channelId: cid, message }: any) => {
            if (cid === channelId && message?.author?.id === MARIE_ID && String(message.content).includes(nonce)) finish(message.content);
        };
        const timer = setTimeout(() => finish(null), REPLY_TIMEOUT_MS);
        FluxDispatcher.subscribe("MESSAGE_CREATE", onCreate);
    });
}

function post(channelId: string, content: string, attachments?: object[]) {
    return RestAPI.post({
        url: `/channels/${channelId}/messages`,
        body: { content, nonce: SnowflakeUtils.fromTimestamp(Date.now()), tts: false, flags: 0, ...(attachments ? { attachments } : {}) }
    });
}

// Discord's own upload steps: ask for slots, PUT the bytes, attach by uploaded_filename
async function upload(channelId: string, files: File[]) {
    const { body } = await RestAPI.post({
        url: `/channels/${channelId}/attachments`,
        body: { files: files.map((f, i) => ({ filename: f.name, file_size: f.size, id: String(i) })) }
    });
    return Promise.all(files.map(async (file, i) => {
        const slot = body?.attachments?.find((a: any) => String(a.id) === String(i)) ?? body?.attachments?.[i];
        if (!slot?.upload_url) throw new Error("no upload slot");
        const res = await fetch(slot.upload_url, { method: "PUT", body: file });
        if (!res.ok) throw new Error(`upload failed (${res.status})`);
        return { id: String(i), filename: file.name, uploaded_filename: slot.upload_filename as string };
    }));
}

type Result = { state: "sent" | "waiting" | "failed"; text: string; join?: boolean; fixDms?: boolean; };

async function setPending(value: { nonce: string; channelId: string; at: number; } | null) {
    const me = UserStore.getCurrentUser()?.id;
    if (!me) return;
    await DataStore.update<Record<string, unknown>>(PENDING, all => {
        const next = { ...all };
        if (value) next[me] = value;
        else delete next[me];
        return next;
    });
}

async function sendReview(answers: Record<string, number | string>, media: File[]): Promise<Result> {
    try {
        const channelId = await marieDm();
        const nonce = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, "0")).join("");
        const sheet = new File([JSON.stringify({ answers, version: typeof O2CORD_VERSION === "string" ? O2CORD_VERSION : "" })], "review.json", { type: "application/json" });
        const attachments = await upload(channelId, [sheet, ...media]);
        const reply = waitForReply(channelId, nonce);
        await post(channelId, `o2cord-review: v1 ${nonce}`, attachments);
        const answer = await reply;
        if (answer == null) {
            await setPending({ nonce, channelId, at: Date.now() });
            return { state: "waiting", text: "Marie is offline right now. Your review is saved in your chat with her and she'll get it when she's back. · ماري طافية، بيوصلها لما ترجع." };
        }
        if (answer.startsWith("⚠️")) return { state: "failed", text: plain(answer) };
        await setPending(null);
        return { state: "sent", text: plain(answer) };
    } catch (err: any) {
        const code = err?.body?.code ?? err?.status;
        if (code === 50278) return { state: "failed", text: "Your privacy settings block messages from o2cord server members. Allow them (only for that server), then submit again.", fixDms: true };
        if (code === 50007 || code === 10013) return { state: "failed", text: "Join the o2cord server first, so you can send to Marie.", join: true };
        return { state: "failed", text: `Couldn't send${code ? ` (${code})` : ""}. Try again in a bit.` };
    }
}

// Discord only sends the presence of members it watches, so Marie is asked for by name
function watchMarie(on: boolean) {
    FluxDispatcher.dispatch({ type: on ? "GUILD_SUBSCRIPTIONS_MEMBERS_ADD" : "GUILD_SUBSCRIPTIONS_MEMBERS_REMOVE", guildId: O2CORD_GUILD_ID, userIds: [MARIE_ID] });
}

// a review sent while Marie was off: once she is online, one short message asks her to pick it up
let checking = false;
async function checkPending() {
    const me = UserStore.getCurrentUser()?.id;
    if (!me || checking) return;
    const waiting = (await DataStore.get<Record<string, { nonce: string; channelId: string; at: number; }>>(PENDING))?.[me];
    if (!waiting) return;
    if (Date.now() - waiting.at > 30 * 86400_000) return void setPending(null);
    checking = true;
    try {
        watchMarie(true);
        await new Promise(r => setTimeout(r, 4000));
        const status = PresenceStore.getStatus(MARIE_ID) as string;
        watchMarie(false);
        if (status === "offline" || status === "invisible") return;
        const reply = waitForReply(waiting.channelId, waiting.nonce);
        const { body } = await post(waiting.channelId, `o2cord-review-check: ${waiting.nonce}`);
        const answer = await reply;
        await RestAPI.del({ url: `/channels/${waiting.channelId}/messages/${body.id}` }).catch(() => { });
        if (answer == null) return;
        await setPending(null);
        showToast(plain(answer), answer.startsWith("⚠️") ? Toasts.Type.FAILURE : Toasts.Type.SUCCESS);
    } catch { /* next time */ } finally {
        checking = false;
    }
}

// ---------------------------------------------------------------- the window
// kept while Discord runs, so closing the window doesn't lose what was filled in
let draft: { answers: Record<string, number | string>; media: File[]; } = { answers: {}, media: [] };

function StarIcon(props: { width?: number; height?: number; color?: string; filled?: boolean; }) {
    return (
        <svg width={props.width ?? 18} height={props.height ?? 18} viewBox="0 0 24 24" fill={props.filled ? "currentColor" : "none"} aria-hidden="true">
            <path stroke={props.color ?? "currentColor"} strokeWidth="1.8" strokeLinejoin="round" d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1-5.4-3-5.4 3 1.1-6.1-4.5-4.3 6.1-.8L12 3Z" />
        </svg>
    );
}

function Stars({ value, onChange, disabled }: { value: number; onChange(n: number): void; disabled: boolean; }) {
    const [over, setOver] = useState(0);
    return (
        <div className="o2-review-stars" dir="ltr" onMouseLeave={() => setOver(0)}>
            {[1, 2, 3, 4, 5].map(n => (
                <button
                    key={n}
                    type="button"
                    disabled={disabled}
                    className={classes("o2-review-star", n <= (over || value) && "o2-review-star-on")}
                    aria-label={`${n} of 5`}
                    aria-pressed={value === n}
                    onMouseEnter={() => setOver(n)}
                    onClick={() => onChange(value === n ? 0 : n)}
                >
                    <StarIcon width={30} height={30} filled={n <= (over || value)} />
                </button>
            ))}
        </div>
    );
}

function Attachment({ file, onRemove, disabled }: { file: File; onRemove(): void; disabled: boolean; }) {
    const [url, setUrl] = useState("");
    useEffect(() => {
        const made = URL.createObjectURL(file);
        setUrl(made);
        return () => URL.revokeObjectURL(made);
    }, [file]);
    return (
        <div className="o2-review-file" title={file.name}>
            {file.type.startsWith("video/") ? <video src={url} muted preload="metadata" /> : <img src={url} alt="" />}
            <button type="button" aria-label={`Remove ${file.name}`} disabled={disabled} onClick={onRemove}>✕</button>
        </div>
    );
}

function ReviewModal({ transitionState, onClose }: RenderModalProps) {
    const [form, setForm] = useState<ReviewForm | null>(null);
    const [answers, setAnswers] = useState(draft.answers);
    const [media, setMedia] = useState(draft.media);
    const [sending, setSending] = useState(false);
    const [result, setResult] = useState<Result | null>(null);
    const [note, setNote] = useState("");
    const inServer = useStateFromStores([GuildStore], () => !!GuildStore.getGuild(O2CORD_GUILD_ID));
    const marie = useStateFromStores([UserStore], () => UserStore.getUser(MARIE_ID));

    useEffect(() => {
        void loadForm().then(setForm);
        if (!UserStore.getUser(MARIE_ID)) UserUtils.getUser(MARIE_ID).catch(() => { });
        void checkPending();
    }, []);
    useEffect(() => { draft = { answers, media }; }, [answers, media]);

    const done = result?.state === "sent" || result?.state === "waiting";
    const missing = form?.items.filter(i => i.required && !String(answers[i.id] || "").trim()) ?? [];
    const filled = !!form?.items.some(i => String(answers[i.id] || "").trim());
    const set = (id: string, value: number | string) => {
        setAnswers(a => ({ ...a, [id]: value }));
        setNote("");
    };

    async function addFile() {
        const file = await chooseFile(ACCEPT);
        if (!file) return;
        if (file.size > MAX_BYTES) return setNote(`${file.name} is over 10MB.`);
        setMedia(list => list.length < MAX_FILES ? [...list, file] : list);
        setNote("");
    }

    async function submit() {
        if (!form) return;
        if (missing.length) return setNote(`Still missing: ${missing[0].label}`);
        if (!filled) return setNote("Fill in at least one answer.");
        setSending(true);
        setResult(null);
        setNote("");
        const given = Object.fromEntries(form.items
            .map(i => [i.id, i.type === "stars" ? Number(answers[i.id]) || 0 : String(answers[i.id] ?? "").trim()])
            .filter(([, v]) => v));
        const sent = await sendReview(given, media);
        setSending(false);
        setResult(sent);
        if (sent.state !== "failed") {
            draft = { answers: {}, media: [] };
            setAnswers({});
            setMedia([]);
        }
    }

    return (
        <Modal
            transitionState={transitionState}
            onClose={onClose}
            size="sm"
            title={
                <div className="o2-review-title">
                    {marie && <img src={IconUtils.getUserAvatarURL(marie, false, 64)} alt="" />}
                    <span dir="auto">{form?.title ?? DEFAULT_FORM.title}</span>
                </div>
            }
        >
            <div className="o2-review">
                <div className="o2-review-warning">
                    <span aria-hidden="true">⚠️</span>
                    <span>This form will be sent to <b>Marie</b>, the o2cord bot. Do not share passwords or other sensitive information.</span>
                </div>

                {!inServer ? (
                    <div className="o2-review-gate">
                        <span>Join the o2cord server first, so your review can reach Marie.</span>
                        <Button variant="primary" onClick={joinO2cord}>Join o2cord</Button>
                    </div>
                ) : !form ? <div className="o2-review-hint">Loading...</div> : done ? (
                    <div className="o2-review-done" dir="auto">{result!.text}</div>
                ) : (
                    <>
                        {form.text && <div className="o2-review-hint" dir="auto">{form.text}</div>}
                        {form.items.map(item => (
                            <div className="o2-review-item" key={item.id}>
                                <label dir="auto">{item.label}{item.required && <span className="o2-review-required"> *</span>}</label>
                                {item.type === "stars"
                                    ? <Stars value={Number(answers[item.id]) || 0} disabled={sending} onChange={n => set(item.id, n)} />
                                    : <textarea
                                        dir="auto"
                                        rows={3}
                                        maxLength={1000}
                                        disabled={sending}
                                        placeholder="Your answer..."
                                        value={String(answers[item.id] ?? "")}
                                        onChange={e => set(item.id, e.currentTarget.value)}
                                    />}
                            </div>
                        ))}
                        <div className="o2-review-item">
                            <label>صور أو فيديو · Pictures or videos</label>
                            <div className="o2-review-files">
                                {media.map((file, i) => <Attachment key={`${file.name}-${i}`} file={file} disabled={sending} onRemove={() => setMedia(list => list.filter((_, x) => x !== i))} />)}
                                {media.length < MAX_FILES && <button type="button" className="o2-review-add" disabled={sending} onClick={addFile}>+</button>}
                            </div>
                            <div className="o2-review-hint">Optional, up to {MAX_FILES}, 10MB each.</div>
                        </div>
                    </>
                )}

                {(note || result?.state === "failed") && <div className="o2-review-error" dir="auto">{note || result!.text}</div>}
                {result?.fixDms && <Button variant="secondary" size="small" onClick={() => { allowDmsFromO2cord(); setResult(null); }}>Allow DMs from o2cord</Button>}
                {result?.join && <Button variant="secondary" size="small" onClick={joinO2cord}>Join o2cord server</Button>}

                <div className="o2-review-footer">
                    <Button variant="secondary" onClick={onClose}>{done ? "Close" : "Cancel"}</Button>
                    {!done && <Button variant="primary" disabled={sending || !inServer || !form} onClick={submit}>{sending ? "Sending..." : "Submit"}</Button>}
                </div>
            </div>
        </Modal>
    );
}

export function openReviewModal() {
    openModal(props => <ReviewModal {...props} />);
}

// Marie's panel in a channel has one button. Here it opens this window (every question, with clickable stars) instead
// of Discord's short form. If anything doesn't match, the click goes through and Discord's form opens.
function onPanelClick(event: MouseEvent) {
    const button = (event.target as Element | null)?.closest?.("button");
    const ids = button?.closest('[id^="chat-messages-"]')?.id.match(/(\d{17,20})-(\d{17,20})$/);
    if (!button || !ids) return;
    const message = MessageStore.getMessage(ids[1], ids[2]) as any;
    if (message?.author?.id !== MARIE_ID) return;
    const own = (message.components ?? []).flatMap((row: any) => row.components ?? [])
        .find((c: any) => (c.customId ?? c.custom_id) === "o2rev:open");
    if (!own?.label || !button.textContent?.includes(own.label)) return;
    event.preventDefault();
    event.stopPropagation();
    openReviewModal();
}

// The star button in the top bar, kept for later: Ryder chose to leave it hidden (the form opens from Marie's message).
const TOP_BUTTON: boolean = false;

let first: ReturnType<typeof setTimeout> | undefined;
let again: ReturnType<typeof setInterval> | undefined;

export default definePlugin({
    name: "O2Review",
    description: "Rate o2cord: the button under Marie's message opens a form with stars, and your review goes to the o2cord team.",
    authors: [Devs.Ryder],
    dependencies: ["HeaderBarAPI"],
    // always on: it can't be switched off in the plugin list. The window itself always closes.
    required: true,
    start() {
        if (TOP_BUTTON) addHeaderBarButton("o2cord-review", () => <HeaderBarButton icon={StarIcon} tooltip="Review o2cord" onClick={openReviewModal} />, 879);
        document.addEventListener("click", onPanelClick, true);
        first = setTimeout(() => void checkPending(), 30_000);
        again = setInterval(() => void checkPending(), 15 * 60_000);
    },
    stop() {
        removeHeaderBarButton("o2cord-review");
        document.removeEventListener("click", onPanelClick, true);
        clearTimeout(first);
        clearInterval(again);
    }
});
