/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isPluginEnabled } from "@api/PluginManager";
import { Devs } from "@utils/constants";
import { fetchWithGithubFallback } from "@utils/githubFallbackFetch";
import definePlugin, { OptionType } from "@utils/types";
import { Channel } from "@vencord/discord-types";
import { findStoreLazy } from "@webpack";
import { Forms, UserStore } from "@webpack/common";

// Set your own phrase with the bot's /set-typing-phrase command (self-serve,
// no approval needed - it's short text, not an asset). Any o2cord user with
// this plugin on then sees "is <phrase>..." instead of "is typing..." for
// you, the same way ussro2/Nameplate/ProfileTheme read their own registries.
// Only handles the single-typer case for now - "A, B and C are typing..."
// is left alone rather than half-translating a multi-user sentence.
type Phrases = Record<string, string>;
const REGISTRY_REFRESH_MS = 30_000;
const PHRASE_MAX_LENGTH = 40;

const TypingStore = findStoreLazy("TypingStore");

let remotePhrases: Phrases = {};
let lastRegistryRefresh = 0;
let registryRefreshPromise: Promise<void> | null = null;
let registryRefreshTimer: number | undefined;

// One registry entry per person: the free phrase, and after a "§" the typing style that Discord's own
// server refuses to save from the desktop app (emojis, animation, fixed sentence):
//   "meowing"   |   "meowing§3.0.813575223814914079,🧡,!1531641254130094130~"   |   "§3.10.🧡,💙,💚~"
// ("!" before an id = animated custom emoji). A plain phrase stays valid, so old entries keep working.
export interface TypingEntryEmoji { id?: string | null; name?: string; animated?: boolean; }
export interface TypingEntryStyle { emojis: TypingEntryEmoji[]; animation: number; typingSuggestion: number; }
export interface TypingEntry { phrase: string; style: TypingEntryStyle | null; }

const ENTRY_SEP = "§";
const ENTRY_END = "~"; // closes the style part: a cut-off entry (an old bot trimming it) has no "~" and is ignored
const ENTRY_MAX_LENGTH = 200;

export function encodeTypingEntry(phrase: string, style: TypingEntryStyle | null): string {
    const p = phrase.trim().slice(0, PHRASE_MAX_LENGTH).replaceAll(ENTRY_SEP, "");
    if (!style || (!style.emojis.length && !style.typingSuggestion)) return p;
    const emojis = style.emojis.slice(0, 3).map(e => e.id ? (e.animated ? "!" : "") + e.id : (e.name ?? "").replaceAll(",", "").replaceAll(ENTRY_SEP, "")).join(",");
    return `${p}${ENTRY_SEP}${style.animation}.${p ? 0 : style.typingSuggestion}.${emojis}${ENTRY_END}`;
}

export function decodeTypingEntry(raw: unknown): TypingEntry {
    if (typeof raw !== "string") return { phrase: "", style: null };
    const at = raw.indexOf(ENTRY_SEP);
    const phrase = (at < 0 ? raw : raw.slice(0, at)).trim().slice(0, PHRASE_MAX_LENGTH);
    if (at < 0) return { phrase, style: null };

    const m = /^(\d)\.(\d{1,2})\.(.*)~$/su.exec(raw.slice(at + 1));
    if (!m) return { phrase, style: null };
    const animation = Number(m[1]), typingSuggestion = Number(m[2]);
    if (animation > 3 || typingSuggestion > 12) return { phrase, style: null };
    const emojis: TypingEntryEmoji[] = m[3].split(",").filter(Boolean).slice(0, 3).map(t =>
        /^!?\d{5,25}$/.test(t)
            ? { id: t.replace("!", ""), name: "", animated: t.startsWith("!") }
            : { id: null, name: t.slice(0, 16), animated: false }
    );
    if (!emojis.length && !typingSuggestion) return { phrase, style: null };
    return { phrase, style: { emojis, animation: emojis.length === 3 ? animation : 0, typingSuggestion } };
}

function cleanPhrase(value: unknown): string {
    // the raw entry (phrase + style); it is decoded when it is read
    return typeof value === "string" ? value.trim().slice(0, ENTRY_MAX_LENGTH) : "";
}

function cleanPhrases(raw: unknown): Phrases {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};

    const out: Phrases = {};
    for (const [userId, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!/^\d{5,25}$/.test(userId)) continue;
        const phrase = cleanPhrase(value);
        if (phrase) out[userId] = phrase;
    }
    return out;
}

function getRegistryUrl() {
    const updateManifestUrl = typeof O2CORD_UPDATE_MANIFEST === "string" ? O2CORD_UPDATE_MANIFEST.trim() : "";
    if (!updateManifestUrl) return "";

    try {
        return new URL("typing-phrases.json", updateManifestUrl).href;
    } catch {
        return "";
    }
}

async function refreshRegistry(force = false) {
    const registryUrl = getRegistryUrl();
    if (!registryUrl) return;

    const now = Date.now();
    if (!force && now - lastRegistryRefresh < REGISTRY_REFRESH_MS) return;
    if (registryRefreshPromise) return registryRefreshPromise;

    registryRefreshPromise = fetchWithGithubFallback(`${registryUrl}${registryUrl.includes("?") ? "&" : "?"}t=${now}`, {
        cache: "no-store"
    })
        .then(async res => {
            if (!res.ok) throw new Error(`typing-phrases registry returned ${res.status}`);
            // Merge, don't replace - same reasoning as ussro2/Nameplate/ProfileTheme:
            // a CDN edge briefly serving a stale copy shouldn't wipe out an
            // already-known-good phrase for the ~30s until the next refresh.
            remotePhrases = { ...remotePhrases, ...cleanPhrases(await res.json()) };
            lastRegistryRefresh = Date.now();
        })
        .catch(() => {
            lastRegistryRefresh = Date.now();
        })
        .finally(() => {
            registryRefreshPromise = null;
        });

    return registryRefreshPromise;
}

function startRegistryRefresh() {
    if (registryRefreshTimer) return;
    void refreshRegistry(true);
    registryRefreshTimer = window.setInterval(() => void refreshRegistry(true), REGISTRY_REFRESH_MS);
}

function stopRegistryRefresh() {
    if (!registryRefreshTimer) return;
    clearInterval(registryRefreshTimer);
    registryRefreshTimer = undefined;
}

// for the Marie window: what phrase a person has right now (so it can be edited, not retyped)
export function getKnownPhrase(userId: string): string {
    return getPhraseForUser(userId);
}

// what was just saved from this window: used until the registry (GitHub's cache) has caught up, so the
// editor never shows the old value again right after a save
const justSaved = new Map<string, { raw: string; until: number; }>();
export function rememberSavedEntry(userId: string, raw: string) {
    justSaved.set(userId, { raw, until: Date.now() + 5 * 60_000 });
}

// a person's whole entry (phrase + style) as it is in the registry right now
export function getKnownEntry(userId: string): TypingEntry {
    void refreshRegistry();
    const local = justSaved.get(userId);
    if (local && local.until > Date.now()) return decodeTypingEntry(local.raw);
    return decodeTypingEntry(remotePhrases[userId]);
}

// waits for a fresh copy of the registry (the editor opens with what is really saved)
export function reloadTypingRegistry(): Promise<void> {
    return refreshRegistry(true) ?? Promise.resolve();
}

function getPhraseForUser(userId: string): string {
    return getKnownEntry(userId).phrase;
}

export default definePlugin({
    name: "CustomTyping",
    description: "Shows other o2cord users' custom typing phrase (set with /set-typing-phrase) instead of \"is typing...\".",
    tags: ["Fun", "Customisation"],
    authors: [Devs.Ryder],

    start: startRegistryRefresh,
    stop: stopRegistryRefresh,

    settingsAboutComponent: () => (
        <Forms.FormText>
            Set your own phrase from anywhere in Discord with the bot's <code>/set-typing-phrase</code> command
            (e.g. "meowing" shows as "is meowing..." instead of "is typing..." to others with this on).
            Use <code>/clear-typing-phrase</code> to go back to normal.
        </Forms.FormText>
    ),

    patches: [
        {
            // Discord builds the typing line in one component; only the single-typer sentence is
            // wrapped, and only an "is typing" in it is swapped (other fixed sentences stay as they are)
            find: ".TYPING_INDICATOR_STYLE_SEEN,",
            // TypingTweaks patches this same component for its own purpose
            predicate: () => !isPluginEnabled("TypingTweaks"),
            replacement: {
                match: /(?<=typingUsers:\i,[^}]*?channel:(\i),.+?return 1===\i\.length\?)(null!=\i\?\i\.intl\.format\(\(0,\i\.\i\)\(\i\.typingSuggestion\),\{name:\i\}\):\i\.intl\.format\(\i\.t\.\i,\{a:\i\}\))/,
                replace: "$self.phrase($1,$2)"
            }
        }
    ],

    // text = what Discord would show for one person typing (an array like [<strong>name</strong>, " is typing..."])
    phrase(channel: Channel | undefined, text: unknown) {
        try {
            if (!channel || !Array.isArray(text)) return text;
            const me = UserStore.getCurrentUser()?.id;
            const ids = Object.keys(TypingStore.getTypingUsers(channel.id)).filter(id => id !== me);
            if (ids.length !== 1) return text;

            const phrase = getPhraseForUser(ids[0]);
            if (!phrase) return text;

            return text.map((c: unknown) =>
                typeof c === "string" && /is typing/i.test(c) ? c.replace(/is typing/i, `is ${phrase}`) : c
            );
        } catch {
            return text;
        }
    }
});
