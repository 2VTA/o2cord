/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import { ModalCloseButton as ModalCloseButtonRaw, ModalContent as ModalContentRaw, ModalHeader as ModalHeaderRaw, ModalRoot as ModalRootRaw, openModal } from "@utils/modal";
import definePlugin, { OptionType } from "@utils/types";
import { findByCodeLazy } from "@webpack";

import { getOwnerSender, sendRequest } from "../callieRequests";
import { encodeTypingEntry, getKnownEntry, reloadTypingRegistry, rememberSavedEntry, TypingEntryStyle } from "../customTyping";
import { EmojiStore, FluxDispatcher, GuildStore, Menu, React, RestAPI, UserStore } from "@webpack/common";

// Discord already ships the Custom Typing Indicator (it shows other people's styles and saves yours),
// but only the phone app has the editor. This is that editor for the desktop.

interface TypingEmoji { id?: string | null; name?: string; animated?: boolean; }
interface TypingStyle { emojis: TypingEmoji[]; animation: number; typingSuggestion: number; }

const ANIMATIONS = [
    { value: 1, label: "Pulse", css: "pulse" },
    { value: 2, label: "Ring", css: "ring" },
    { value: 3, label: "Wave", css: "wave" }
];

// numbers are Discord's own enum values for the sentence
const TEXTS = [
    { value: 0, label: "is typing..." },
    { value: 1, label: "is yapping..." },
    { value: 2, label: "is venting..." },
    { value: 3, label: "is oversharing..." },
    { value: 4, label: "is barking..." },
    { value: 5, label: "is babbling..." },
    { value: 6, label: "is daydreaming..." },
    { value: 7, label: "is meowing..." },
    { value: 8, label: "is purring..." },
    { value: 9, label: "is chirping..." },
    { value: 10, label: "is keysmashing..." },
    { value: 11, label: "is thinking..." },
    { value: 12, label: "is squeaking..." }
];

const COMMON = "😀 😂 🤣 😍 😎 🥹 😭 😡 🥱 😴 🤔 🙄 😈 👻 💀 🔥 ✨ 💫 💥 ⚡ 🌈 ❤️ 💜 🖤 👀 🫡 🫠 🤝 👏 🙏 🎮 🎧 🎵 🍕 🍔 ☕ 🐱 🐶 🦊 🐸 🐧 🦑 🐙 🌸 🌙 ⭐ 💬 📝 ⌨️".split(" ");

const settings = definePluginSettings({
    editor: {
        type: OptionType.COMPONENT,
        component: () => <Editor />
    }
});

const EMPTY: TypingStyle = { emojis: [], animation: 0, typingSuggestion: 0 };

function currentStyle(): TypingStyle {
    const s = (UserStore.getCurrentUser() as any)?.typingIndicatorStyle;
    if (!s) return { ...EMPTY, emojis: [] };
    return {
        emojis: (s.emojis ?? []).map((e: any) => ({ id: e.id ?? null, name: e.name ?? "", animated: !!e.animated })),
        animation: s.animation ?? 0,
        typingSuggestion: s.typingSuggestion ?? 0
    };
}

const sameStyle = (a: TypingStyle, b: TypingStyle) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
const normalize = (s: TypingStyle) => ({
    e: s.emojis.map(e => e.id ?? e.name ?? ""),
    a: s.emojis.length === 3 ? s.animation : 0,
    t: s.typingSuggestion
});

// the same shape Discord's own save sends (custom emoji by id, normal emoji as the character)
function toWire(s: TypingStyle) {
    return {
        emojis: s.emojis.map(e => e.id ? { custom_emoji_id: e.id } : { unicode_emoji: e.name }),
        animation: s.emojis.length === 3 ? s.animation : 0,
        typing_suggestion: s.typingSuggestion
    };
}

async function saveStyle(s: TypingStyle | null) {
    const res = await RestAPI.patch({
        url: "/users/@me",
        body: { typing_indicator_style: s ? toWire(s) : null }
    });
    // let Discord's stores take the new user, like its own profile save does
    if (res?.body) FluxDispatcher.dispatch({ type: "CURRENT_USER_UPDATE", user: res.body });
}

const emojiUrl = (id: string, animated?: boolean) => `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "png"}?size=48&quality=lossless`;

function EmojiView({ e }: { e: TypingEmoji; }) {
    return <span className="o2ct-emoji">{e.id ? <img src={emojiUrl(e.id, e.animated)} alt="" /> : e.name}</span>;
}

function Preview({ style, phrase }: { style: TypingStyle; phrase: string; }) {
    const me = UserStore.getCurrentUser() as any;
    const anim = style.emojis.length === 3 ? ANIMATIONS.find(a => a.value === style.animation)?.css : undefined;
    const text = phrase.trim() ? `is ${phrase.trim()}...` : TEXTS.find(t => t.value === style.typingSuggestion)?.label ?? TEXTS[0].label;
    return (
        <div className="o2ct-preview">
            {style.emojis.length > 0 && (
                <span className={"o2ct-preview-emojis" + (anim ? ` o2ct-anim-${anim}` : "")}>
                    {style.emojis.map((e, i) => <EmojiView key={i} e={e} />)}
                </span>
            )}
            <span>{me?.globalName ?? me?.username} {text}</span>
        </div>
    );
}

function serverEmojis(): TypingEmoji[] {
    const out: TypingEmoji[] = [];
    try {
        for (const g of Object.values(GuildStore.getGuilds()) as any[]) {
            for (const e of EmojiStore.getGuildEmoji(g.id) as any[]) {
                if (e.available === false) continue;
                out.push({ id: e.id, name: e.name, animated: !!e.animated, ...({ guild: g.name } as any) });
            }
        }
    } catch { /* the store was not ready, the list just stays short */ }
    return out;
}

// Discord's own emoji picker (the one reactions use), so it looks and searches exactly like the chat one
const DiscordEmojiPicker = findByCodeLazy('location:"message_reaction"');

function Picker({ onPick, onClear, hasValue }: { onPick(e: TypingEmoji): void; onClear(): void; hasValue: boolean; }) {
    return (
        <div className="o2ct-picker">
            <DiscordEmojiPicker
                closePopout={() => { }}
                onSelectEmoji={(r: any) => {
                    const e = r?.emoji;
                    if (!e) return;
                    onPick(e.id ? { id: e.id, name: "", animated: !!e.animated } : { id: null, name: e.surrogates ?? e.name ?? "" });
                }}
            />
            {hasValue && (
                <div className="o2ct-picker-actions">
                    <button className="o2ct-btn danger" style={{ padding: "0 12px" }} onClick={onClear}>Clear this slot</button>
                </div>
            )}
        </div>
    );
}

const entryStyle = (s: TypingEntryStyle | null): TypingStyle | null => s && {
    emojis: s.emojis.map(e => ({ id: e.id, name: e.name, animated: e.animated })),
    animation: s.animation,
    typingSuggestion: s.typingSuggestion
};

function Editor() {
    const meId = UserStore.getCurrentUser()?.id ?? "";
    const saved = React.useMemo(() => {
        const mine = getKnownEntry(meId);
        return entryStyle(mine.style) ?? currentStyle();
    }, []);
    const [style, setStyle] = React.useState<TypingStyle>(saved);
    const [slot, setSlot] = React.useState<number | null>(null);
    const [busy, setBusy] = React.useState(false);
    const [status, setStatus] = React.useState<{ ok: boolean; text: string; } | null>(null);
    const [base, setBase] = React.useState<TypingStyle>(saved);

    // the free phrase is not part of Discord's own style (that only takes the 12 fixed sentences): it goes
    // through the old Typing Phrase request, and only people with o2cord see it
    const firstPhrase = React.useMemo(() => getKnownEntry(meId).phrase, []);
    const [phrase, setPhrase] = React.useState(firstPhrase);
    const [phraseBase, setPhraseBase] = React.useState(firstPhrase);
    const touched = React.useRef(false);
    const nativeDirty = !sameStyle(style, base);
    const phraseDirty = phrase.trim() !== phraseBase;
    const dirty = nativeDirty || phraseDirty;
    const set = (patch: Partial<TypingStyle>) => { touched.current = true; setStyle(s => ({ ...s, ...patch })); setStatus(null); };

    // open with what is really saved: fetch a fresh registry and fill the window with it, unless he already started changing things
    React.useEffect(() => {
        let gone = false;
        reloadTypingRegistry().then(() => {
            if (gone || touched.current) return;
            const e = getKnownEntry(meId);
            const s = entryStyle(e.style);
            if (s) { setStyle(s); setBase(s); }
            setPhrase(e.phrase);
            setPhraseBase(e.phrase);
        });
        return () => { gone = true; };
    }, []);

    const pickInto = (e: TypingEmoji) => {
        if (slot == null) return;
        const emojis = [...style.emojis];
        emojis[slot] = e;
        // a gap (slot 3 filled before slot 1) is closed up, Discord keeps the list dense
        set({ emojis: emojis.filter(Boolean) });
        setSlot(null);
    };
    const clearSlot = () => {
        if (slot == null) return;
        set({ emojis: style.emojis.filter((_, i) => i !== slot) });
        setSlot(null);
    };

    const surprise = () => {
        const pool = COMMON;
        const mine = serverEmojis();
        const pick = (): TypingEmoji => Math.random() < 0.4 && mine.length
            ? { id: mine[Math.floor(Math.random() * mine.length)].id, name: "", animated: false }
            : { id: null, name: pool[Math.floor(Math.random() * pool.length)] };
        set({
            emojis: [pick(), pick(), pick()],
            animation: ANIMATIONS[Math.floor(Math.random() * 3)].value,
            typingSuggestion: 1 + Math.floor(Math.random() * 12)
        });
        setSlot(null);
    };

    const save = async (value: TypingStyle | null) => {
        setBusy(true);
        setStatus(null);
        try {
            await saveStyle(value);
            const next = value ?? { ...EMPTY, emojis: [] };
            setStyle(next);
            setBase(next);
            setStatus({ ok: true, text: value ? "Saved. Everyone who sees you typing gets this now." : "Reset to the normal typing indicator." });
        } catch (err: any) {
            setStatus({ ok: false, text: "Discord refused it: " + (err?.body?.message ?? err?.message ?? "unknown error") });
        } finally {
            setBusy(false);
        }
    };

    const saveAll = async () => {
        setBusy(true);
        setStatus(null);
        let ok = true;
        let text = "";
        try {
            const p = phrase.trim().slice(0, 40);
            // with a free phrase the fixed sentence must stay on "is typing...", or it would hide the phrase
            const toSave: TypingStyle = p ? { ...style, typingSuggestion: 0 } : style;
            const entry = encodeTypingEntry(p, toSave);

            // Discord's own server ignores this save from the desktop app (it answers 200 and keeps the old value),
            // so it is only a bonus for the day it accepts it; what everyone with o2cord sees comes from the registry
            await saveStyle(toSave.emojis.length || toSave.typingSuggestion ? toSave : null).catch(() => { });

            // Ryder's own things go through Marie (his private bot), everybody else through Callie
            const me = UserStore.getCurrentUser()?.id;
            const toMarie = me === String(Devs.Ryder.id) ? getOwnerSender() : null;
            const r = toMarie
                ? await toMarie(entry ? "typing-phrase" : "clear-typing-phrase", { target: me, ...(entry ? { phrase: entry } : {}) })
                : entry ? await sendRequest("typing-phrase", { phrase: entry }) : await sendRequest("clear-typing-phrase", {});
            ok = r.ok;
            if (r.ok) {
                rememberSavedEntry(String(me), entry);
                setStyle(toSave);
                setBase(toSave);
                setPhraseBase(p);
                text = entry ? "Saved. Everyone with o2cord sees it within about a minute." : "Back to the normal typing indicator.";
            } else {
                text = r.text.replace(/\*\*|`/g, "").replace(/<@!?\d+>/g, "you");
            }
        } catch (err: any) {
            ok = false;
            text = "Couldn't save: " + (err?.body?.message ?? err?.message ?? "unknown error");
        } finally {
            setBusy(false);
        }
        setStatus({ ok, text });
    };

    const three = style.emojis.length === 3;

    return (
        <div className="o2ct">
            <div className="o2ct-card">
                <div className="o2ct-label">Preview</div>
                <Preview style={style} phrase={phrase} />
            </div>

            <div className="o2ct-card">
                <div className="o2ct-label">Emojis</div>
                <div className="o2ct-slots">
                    {[0, 1, 2].map(i => (
                        <button
                            key={i}
                            className={"o2ct-slot" + (slot === i ? " active" : "")}
                            onClick={() => setSlot(slot === i ? null : i)}
                        >
                            {style.emojis[i] ? <EmojiView e={style.emojis[i]} /> : "+"}
                        </button>
                    ))}
                </div>
                {slot != null && <Picker onPick={pickInto} onClear={clearSlot} hasValue={!!style.emojis[slot]} />}

                <div className="o2ct-label" style={{ marginTop: 14 }}>Animation</div>
                <div className="o2ct-seg">
                    {ANIMATIONS.map(a => (
                        <button key={a.value} disabled={!three} className={three && style.animation === a.value ? "on" : ""} onClick={() => set({ animation: a.value })}>
                            {a.label}
                        </button>
                    ))}
                </div>
                {!three && <div className="o2ct-note">The animation needs all 3 emojis.</div>}
            </div>

            <div className="o2ct-card">
                <div className="o2ct-label">Text</div>
                <div className="o2ct-seg o2ct-texts">
                    {TEXTS.map(t => (
                        <button key={t.value} className={!phrase.trim() && style.typingSuggestion === t.value ? "on" : ""} onClick={() => { setPhrase(""); set({ typingSuggestion: t.value }); }}>
                            {t.label}
                        </button>
                    ))}
                </div>
                <div className="o2ct-note">When you type, others see this instead of the normal typing indicator.</div>

                <div className="o2ct-label" style={{ marginTop: 14 }}>Or your own phrase</div>
                <input
                    className="o2ct-input"
                    maxLength={40}
                    placeholder="e.g. meowing  ->  is meowing..."
                    value={phrase}
                    onChange={e => { setPhrase(e.currentTarget.value); setStatus(null); }}
                />
                <div className="o2ct-note">Any text you like. Only people who use o2cord see it (everyone else sees the normal indicator). It is sent through the bot (Callie), so it can take about 30 seconds to show. Empty it and press Save to remove it.</div>
            </div>

            <div className={"o2ct-status" + (status ? (status.ok ? " ok" : " err") : "")}>{status?.text}</div>
            <div className="o2ct-actions">
                <button className="o2ct-btn" disabled={busy} onClick={surprise}>Surprise Me</button>
                <button className="o2ct-btn danger" disabled={busy} onClick={() => save(null)}>Reset</button>
                <button className="o2ct-btn save" disabled={busy || !dirty} onClick={saveAll}>Save</button>
            </div>
        </div>
    );
}

// these are exported as lazy components typed as never, so they are used through any
const ModalRoot = ModalRootRaw as any, ModalHeader = ModalHeaderRaw as any, ModalContent = ModalContentRaw as any, ModalCloseButton = ModalCloseButtonRaw as any;

function CustomTypingModal({ rootProps }: { rootProps: any; }) {
    return (
        <ModalRoot {...rootProps} size="medium">
            <ModalHeader separator={false}>
                <span style={{ flex: 1, fontSize: 20, fontWeight: 700, color: "var(--text-strong, #f2f3f5)" }}>Custom Typing Style</span>
                <ModalCloseButton onClick={rootProps.onClose} />
            </ModalHeader>
            <ModalContent style={{ paddingBottom: 24 }}>
                <Editor />
            </ModalContent>
        </ModalRoot>
    );
}

const openEditor = () => openModal(props => <CustomTypingModal rootProps={props} />);

// the right-click menu of the message box, next to Silent Typing
const chatBoxMenu: NavContextMenuPatchCallback = children => {
    const group = findGroupChildrenByChildId("submit-button", children);
    if (!group) return;
    const idx = group.findIndex(c => c?.props?.id === "submit-button");
    group.splice(idx + 1, 0,
        <Menu.MenuItem id="o2-custom-typing" label="Custom Typing Style" action={openEditor} />
    );
};

export default definePlugin({
    name: "CustomTypingStyle",
    description: "The custom typing indicator editor from the phone app: pick up to 3 emojis, an animation and a sentence that everyone sees while you type.",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.Ryder],
    enabledByDefault: true,
    settings,
    contextMenus: { "textarea-context": chatBoxMenu },

    // what Discord draws for someone typing: the style they saved through o2cord wins over Discord's own
    // (which only people on its experiment get)
    config(userId: string, discordsOwn: unknown) {
        try {
            const s = getKnownEntry(userId).style;
            if (!s) return discordsOwn;
            return {
                emojis: s.emojis.map(e => e.id ? { id: e.id, name: "", animated: e.animated } : { name: e.name }),
                animation: s.animation,
                typingSuggestion: s.typingSuggestion
            };
        } catch {
            return discordsOwn;
        }
    },

    patches: [
        {
            // Discord only draws other people's typing emojis for accounts its experiment is
            // switched on for. The hook call stays (Discord's own bookkeeping), only its answer
            // is forced to "on" so the emojis show on every account with this plugin.
            find: 'useConfig({location:"TypingUsers"})',
            replacement: [
                {
                    match: /(\i)=(\i\.useConfig\(\{location:"TypingUsers"\}\))/,
                    replace: "$1=($2,!0)"
                },
                {
                    // the style a person saved through o2cord wins over the one Discord sends
                    match: /(\i\.\i\.getCustomTypingIndicatorConfig\((\i)\))/,
                    replace: "$self.config($2,$1)"
                }
            ]
        }
    ]
});
