/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import * as DataStore from "@api/DataStore";
import { definePluginSettings } from "@api/Settings";
import { managedStyleRootNode } from "@api/Styles";
import { Devs } from "@utils/constants";
import { createAndAppendStyle } from "@utils/css";
import { fetchWithGithubFallback } from "@utils/githubFallbackFetch";
import { Margins } from "@utils/margins";
import { isDebugOwner } from "@utils/o2Debug";
import definePlugin, { OptionType, StartAt } from "@utils/types";
import { chooseFile, saveFile } from "@utils/web";
import { cleanFrame, FRAME_CARD_H, FRAME_CARD_W, frameCss, framePlacement, frameToJson, getImageDims, openFrameEditor, parseFrame, ThemeFrame } from "./frame";
import { Button, Forms, GuildStore, React, RestAPI, SearchableSelect, SelectedGuildStore, Slider, showToast, SnowflakeUtils, TextInput, Toasts, UserStore } from "@webpack/common";

const PUBLISH_CODE_PREFIX = "O2PROFILE_PUBLISH:";

// Blink silently refuses to store a CSS custom property value longer than
// ~2MB (confirmed live: setProperty on a --var just no-ops past that, no
// error, no console warning) - a plain longhand property like
// background-image has no such limit. A local/uploaded GIF easily blows
// past 2MB once base64-encoded, so --o2-profile-theme-image (read by
// styles.css's [data-o2-profile-theme-layer] rule) silently never gets
// set for those, and the picture just never shows. Real published themes
// are unaffected (the registry only ever stores short https:// URLs - the
// bot uploads the actual bytes to GitHub separately), but any local
// preview of a sizeable image/GIF hit this. Mirroring the same gradient
// scrim here and setting it directly on the layer element's real
// background-image sidesteps the custom-property size cap entirely.
const IMAGE_SCRIM_GRADIENT = "linear-gradient(180deg, rgba(0, 0, 0, 0.4) 0%, rgba(0, 0, 0, 0.1) 28%, rgba(0, 0, 0, 0.1) 62%, rgba(0, 0, 0, 0.35) 100%)";

// The big profile window is 600px wide with small text (bio, roles, dates) straight on the picture, so it
// gets a bit more scrim than the narrow popout - but kept light so the picture stays bright and clear.
const FULL_IMAGE_SCRIM_GRADIENT = "linear-gradient(180deg, rgba(0, 0, 0, 0.32) 0%, rgba(0, 0, 0, 0.4) 35%, rgba(0, 0, 0, 0.46) 70%, rgba(0, 0, 0, 0.56) 100%)";

const LOCAL_PROFILE_THEMES_KEY = "o2cord.debug.localProfileThemes";
const LOCAL_PROFILE_THEMES_UPDATED_EVENT = "o2cord:debug-local-profile-themes-updated";
const STYLE_ID = "o2-profile-theme-vars";
const TARGET_CLASS = "o2-profile-theme-target";
const TARGET_ATTR = "data-o2-profile-theme-target";
const TARGET_KIND_ATTR = "data-o2-profile-theme-kind";
const IMAGE_LAYER_ATTR = "data-o2-profile-theme-layer";
const TRANSPARENT_CHILD_ATTR = "data-o2-profile-theme-transparent";
const PANEL_CHILD_ATTR = "data-o2-profile-theme-panel";
const TALL_CARD_ATTR = "data-o2-profile-theme-tall";
// A normal card can already reach ~650-750px once extra content is present
// (voice status row, many badges, etc.) without anything being wrong - only
// genuinely extreme cases (dozens of role badges pushing well past 1000px)
// should switch away from `cover`. Set well above normal variation so
// ordinary busy cards don't misfire into "tall" mode and end up with a real
// gap below a `100% auto`-sized image that doesn't reach that far.
const TALL_CARD_HEIGHT_PX = 1400;
const MAX_LOCAL_IMAGE_BYTES = 8 * 1024 * 1024;
const RYDER_USER_ID = "719085334989897750";
// #callie in the o2cord server: Marie (Ryder's owner bot) publishes the profiletheme-<id>.json posted there
const MARIE_CHANNEL_ID = "1538034368751083550";
const NO_SERVER = "__none__";
const DISCORD_ID_RE = /^\d{17,20}$/;
const REGISTRY_REFRESH_MS = 30_000;
const REACT_SCAN_LIMIT = 220;
const REACT_SCAN_DEPTH = 5;
const PROFILE_SCAN_THROTTLE_MS = 250;
const MIN_PRIMARY_AVATAR_SIZE = 48;
const AVATAR_ID_RE = /\/(?:avatars\/|users\/)(\d{17,20})(?:\/avatars)?\//;

const PROFILE_EDITOR_MARKERS = [
    "Main Profile",
    "Nameplate",
    "Avatar & Decoration",
    "Display Name Style",
    "Theme & Banner",
    "Profile Effect & Frame",
    "Change Profile Frame",
    "Your Frames",
    "See What's in Shop",
    "Your Effects",
    "Collectibles",
    "Edit Image"
];
const PROFILE_DIALOG_EDITOR_MARKERS = [
    "Avatar & Decoration",
    "Change Profile Frame",
    "Display Name Style",
    "Edit Image",
    "Main Profile",
    "Nameplate",
    "Profile Effect & Frame",
    "See What's in Shop",
    "Theme & Banner",
    "Your Effects",
    "Your Frames"
];
// "Switch Accounts" / "Copy User ID" are just footer buttons on every
// self-profile popout, so matching on them blocked Ryder's own real
// profile card. "Add an existing account" only shows up once that button
// is actually opened into the real multi-account switcher list.
const ACCOUNT_SWITCHER_MARKERS = ["add an existing account", "add another account"];

type ProfileThemeKind = "popout" | "full";
type ProfileThemes = Record<string, string>;
type ProfileThemeTarget = {
    element: HTMLElement;
    userId: string;
    imageUrl: string;
    // how the picture sits in the card (null = the normal cover look)
    frame: ThemeFrame | null;
};
// Ryder's own personal, local-only reference list of who he's added an
// image for - lives in this machine's DataStore, never synced anywhere.
// Publishing a given entry to everyone else still goes through its own
// "Copy Publish Code" per entry, same as before.
type LocalProfileThemeEntry = {
    id: string;
    userId: string;
    imageUrl: string;
    // a second picture that replaces imageUrl only while that server is the open one
    guildId?: string;
    guildImageUrl?: string;
    frame?: ThemeFrame | null;
    guildFrame?: ThemeFrame | null;
};

let observer: MutationObserver | null = null;
// Discord rewrites the <html> class list whenever the window loses/gets focus (Windows key, Win+Shift+S, alt-tab) and that
// dropped our "o2-profile-theme-active" class - every rule of the theme hangs on it, so the picture vanished until the next
// keep-alive tick. This puts the class straight back.
let rootClassObserver: MutationObserver | null = null;
let scanFrame: number | null = null;
let scanDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let scanTimeouts: ReturnType<typeof setTimeout>[] = [];
let keepAliveInterval: ReturnType<typeof setInterval> | null = null;
let registryRefreshTimer: number | undefined;
let lastRegistryRefresh = 0;
let registryRefreshPromise: Promise<void> | null = null;
let remoteProfileThemes: ProfileThemes = {};
// userId -> { serverId -> picture }, from profile-theme-servers.json: inside that server this picture replaces the public one
let remoteProfileThemeServers: Record<string, Record<string, string>> = {};
let localProfileThemeServerPics: Record<string, { guildId: string; imageUrl: string; frame: ThemeFrame | null; }> = {};
let localProfileThemeFramesById: Record<string, ThemeFrame | null> = {};
// from profile-theme-frames.json: { userId: frame, "userId@serverId": frame }
let remoteProfileThemeFrames: Record<string, ThemeFrame> = {};
let styleElement: HTMLStyleElement | null = null;
let lifecycleListenersActive = false;
let applyingTargets = false;
let lastProfileScan = 0;
let lastProfileThemeCss = "";
let localProfileThemeEntries: LocalProfileThemeEntry[] = [];
let localProfileThemesById: ProfileThemes = {};
let localProfileThemesLoaded = false;

function cleanImageUrl(value?: string | null) {
    return (value ?? "").trim();
}

function cssString(value: string) {
    return value
        .replace(/\\/g, "\\\\")
        .replace(/"/g, "\\\"")
        .replace(/[\n\r\f]/g, "");
}

const PROFILE_TARGET_SELECTOR = [
    "[class*='popoutContainer'][class*='accountPopout'] [class*='outer_c0bea0']",
    "[class*='accountPopout'] [class*='outer_c0bea0']",
    "[role='dialog'] [class*='outer_c0bea0']",
    "[class*='outer_c0bea0']",
    // the big profile window: Discord renamed its hashed "outer_xxxxxx" class, this one doesn't change
    "[class*='user-profile-modal']",
    // the profile panel at the right of a DM: Discord renamed its hashed class too
    "[class*='user-profile-sidebar']",
    "[class*='userProfileOuter']",
    "[class*='userPopoutOuter']",
    "[class*='themeContainer_ce8328']",
    "[class*='profilePanel'] [class*='userProfile']",
    "[style*='--profile-gradient-primary-color']",
    "[style*='--profile-gradient-secondary-color']"
].join(",");

const PROFILE_SHELL_SELECTOR = [
    "[class*='outer_c0bea0']",
    "[class*='userProfileOuter']",
    "[class*='userPopoutOuter']",
    "[class*='themeContainer_ce8328']",
    "[class*='custom-user-profile-theme']",
    "[class*='user-profile-popout']",
    "[class*='user-profile-modal']",
    "[class*='user-profile-sidebar']"
].join(",");

const PROFILE_FRAME_SELECTOR = [
    "[class*='profileFrameContainer']",
    "[class*='custom-profile-frame']",
    "[class*='profileFrameLayer']",
    "[class*='profileFrameMask']",
    "[class*='avatarDecoration']",
    "[class*='decoration']",
    "[src*='collectibles-shop']",
    "[style*='collectibles-shop']",
    "[class*='profileEffect']"
].join(",");

const PROFILE_THEME_EXCLUDED_SELECTOR = [
    "[class*='frameGridItem']",
    "[class*='profilePreviewContainer']",
    "[class*='profileContainer_c9a5b2']",
    "[class*='previewContainer_c9a5b2']",
    "[aria-label*='Profile Frame Preview']",
    "[class*='collectiblesShop']",
    "[class*='collectibles-shop']",
    "[class*='shop_']",
    "[class*='shop__']",
    // Discord's own voice/video call tile background reuses the same
    // --profile-gradient-* CSS variables real profile cards use (native
    // per-user tinted tile color), so PROFILE_TARGET_SELECTOR was
    // wrongly matching it too - confirmed live, it was getting
    // o2-profile-theme-target + an injected image layer, showing
    // Ryder's ProfileTheme picture on his own voice tile instead of his
    // real avatar, and flickering since this element re-renders
    // constantly during a call while ProfileTheme kept re-applying.
    "[class*='user-profile-video-tile-background']"
].join(",");

const TRANSPARENT_CHILD_SELECTOR = [
    "[class*='inner_c0bea0']",
    "[class*='userProfileInner']",
    "[class*='profileFrame__']",
    "[class*='overlayBackground']",
    "[class*='bodyInnerWrapper']",
    "[class*='body_ce8328']",
    "[class*='userInfo_ce8328']",
    "[class*='scrollerBase']",
    "[class*='thin_']",
    "[style*='--profile-gradient-modal-background-color']"
].join(",");

const PANEL_CHILD_SELECTOR = [
    "[class*='activity']",
    "[class*='section']",
    "[class*='menuOverlay']",
    "[class*='card_']",
    "[class*='card__']"
].join(",");

function isAccountSwitcherPopout(element: HTMLElement) {
    for (let node: Element | null = element, depth = 0; node && depth < 8; node = node.parentElement, depth++) {
        if (node === document.body || node === document.documentElement)
            break;

        const text = (node.textContent ?? "").toLowerCase();
        if (ACCOUNT_SWITCHER_MARKERS.some(marker => text.includes(marker)))
            return true;
    }

    return false;
}

function isBlockedProfileArea(element: HTMLElement) {
    // The real multi-account switcher list reuses the same profile-card
    // markup as a real profile, but it isn't one - detect it by its stable
    // "add an existing account" text and skip it outright.
    if (isAccountSwitcherPopout(element))
        return true;

    const settingsRoot = element.closest<HTMLElement>("[class*='standardSidebarView'], [class*='contentRegion']");
    if (settingsRoot) {
        const text = settingsRoot.textContent ?? "";
        return PROFILE_EDITOR_MARKERS.some(marker => text.includes(marker));
    }

    const dialog = element.closest<HTMLElement>("[role='dialog']");
    const text = dialog?.textContent ?? "";

    return PROFILE_DIALOG_EDITOR_MARKERS.some(marker => text.includes(marker));
}

// The big profile window has a thin wrapper above the card that only holds the close button. It carries
// the same profile colours as the card, so it was picked as a "card" too and got its own copy of the picture:
// a 32px square-cornered strip of the image sticking out above the rounded window. A real card is never
// this short.
const MIN_CARD_HEIGHT_PX = 120;

function isTooSmallForCard(element: HTMLElement) {
    return element.getBoundingClientRect().height < MIN_CARD_HEIGHT_PX;
}

function getProfileShell(element: Element) {
    if (element.closest(PROFILE_THEME_EXCLUDED_SELECTOR))
        return null;

    if (element.matches(PROFILE_SHELL_SELECTOR)) {
        const self = element as HTMLElement;
        return isBlockedProfileArea(self) || isTooSmallForCard(self) ? null : self;
    }

    const shell = element.closest<HTMLElement>(PROFILE_SHELL_SELECTOR);
    if (shell?.closest(PROFILE_THEME_EXCLUDED_SELECTOR))
        return null;

    if (shell && (isBlockedProfileArea(shell) || isTooSmallForCard(shell)))
        return null;

    return shell;
}

function getClassName(element: Element) {
    const { className } = element as HTMLElement;
    return typeof className === "string" ? className : "";
}

function isProfileFramePart(element: Element) {
    const className = getClassName(element);

    return className.includes("profileFrameLayer")
        || className.includes("profileFrameMask")
        || className.includes("avatarDecoration")
        || hasProfileFrameUrl(element);
}

function hasProfileFrameUrl(element: Element) {
    const urlText = [
        element instanceof HTMLImageElement ? element.src : "",
        element.getAttribute("src") ?? "",
        element.getAttribute("style") ?? "",
        element instanceof HTMLElement ? element.style.backgroundImage : ""
    ].join(" ");

    return urlText.includes("collectibles-shop");
}

function cleanUserId(value?: string | null) {
    const userId = (value ?? "").trim();
    return DISCORD_ID_RE.test(userId) ? userId : "";
}

function cleanProfileThemes(raw: unknown): ProfileThemes {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};

    const source = "users" in raw && raw.users && typeof raw.users === "object" && !Array.isArray(raw.users)
        ? raw.users
        : raw;

    const profileThemes: ProfileThemes = {};
    for (const [rawUserId, rawImageUrl] of Object.entries(source as Record<string, unknown>)) {
        const userId = cleanUserId(rawUserId.replace(/\D/g, ""));
        const imageUrl = cleanImageUrl(typeof rawImageUrl === "string" ? rawImageUrl : "");

        if (userId && imageUrl)
            profileThemes[userId] = imageUrl;
    }

    return profileThemes;
}

function getTargetUserId() {
    return cleanUserId(settings.store.targetUserId) || RYDER_USER_ID;
}

function getAnyConfiguredImageUrl() {
    return cleanImageUrl(settings.store.imageUrl) || cleanImageUrl(settings.store.publicImageUrl);
}

function hasRemoteProfileThemes() {
    return Object.keys(remoteProfileThemes).length > 0;
}

function getProfileThemeRegistryUrl() {
    const updateManifestUrl = cleanImageUrl(typeof O2CORD_UPDATE_MANIFEST === "string" ? O2CORD_UPDATE_MANIFEST : "");
    if (!updateManifestUrl) return "";

    try {
        return new URL("profile-themes.json", updateManifestUrl).href;
    } catch {
        return "";
    }
}

function getProfileThemeServersUrl() {
    const registryUrl = getProfileThemeRegistryUrl();
    if (!registryUrl) return "";

    try {
        return new URL("profile-theme-servers.json", registryUrl).href;
    } catch {
        return "";
    }
}

// { userId: { serverId: pictureUrl } }
function cleanProfileThemeServers(raw: unknown): Record<string, Record<string, string>> {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};

    const servers: Record<string, Record<string, string>> = {};
    for (const [rawUserId, rawPics] of Object.entries(raw as Record<string, unknown>)) {
        const userId = cleanUserId(rawUserId);
        if (!userId || !rawPics || typeof rawPics !== "object" || Array.isArray(rawPics)) continue;
        for (const [rawGuildId, rawUrl] of Object.entries(rawPics as Record<string, unknown>)) {
            const guildId = cleanUserId(rawGuildId);
            const imageUrl = cleanImageUrl(typeof rawUrl === "string" ? rawUrl : "");
            if (guildId && imageUrl) (servers[userId] ??= {})[guildId] = imageUrl;
        }
    }
    return servers;
}

function getProfileThemeFramesUrl() {
    const registryUrl = getProfileThemeRegistryUrl();
    if (!registryUrl) return "";

    try {
        return new URL("profile-theme-frames.json", registryUrl).href;
    } catch {
        return "";
    }
}

function cleanProfileThemeFrames(raw: unknown): Record<string, ThemeFrame> {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};

    const frames: Record<string, ThemeFrame> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        const [userId, guildId, ...rest] = key.split("@");
        if (rest.length || !cleanUserId(userId) || (guildId !== undefined && !cleanUserId(guildId))) continue;
        const frame = cleanFrame(value);
        if (frame) frames[key] = frame;
    }
    return frames;
}

function hasLocalProfileThemeEntries() {
    return Object.keys(localProfileThemesById).length > 0;
}

function hasProfileThemeSource() {
    return Boolean(
        getAnyConfiguredImageUrl()
        || hasRemoteProfileThemes()
        || getProfileThemeRegistryUrl()
        || hasLocalProfileThemeEntries()
    );
}

// The pictures are plain links on GitHub's CDN, and the first time a card opened the browser only then
// started downloading it - so the background popped in a second or two after the card. Everything the
// registry (and the local list) knows about is requested ahead of time instead, two at a time so the
// start of Discord isn't slowed down, and the loaded copies are kept so the browser can't drop them.
const MAX_PRELOADED_IMAGES = 60;
const PRELOAD_PARALLEL = 2;
const preloadedImages = new Map<string, HTMLImageElement>();
const preloadQueue: string[] = [];
let preloadRunning = 0;

function pumpImagePreloads() {
    while (preloadRunning < PRELOAD_PARALLEL && preloadQueue.length > 0) {
        const url = preloadQueue.shift()!;
        if (preloadedImages.has(url) || preloadedImages.size >= MAX_PRELOADED_IMAGES) continue;

        preloadRunning++;
        const image = new Image();
        image.decoding = "async";
        let finished = false;
        const done = () => {
            if (finished) return;
            finished = true;
            clearTimeout(giveUp);
            preloadRunning--;
            pumpImagePreloads();
        };
        // a picture that never answers must not block the ones behind it
        const giveUp = setTimeout(done, 15_000);
        image.onload = () => {
            // the next one doesn't wait for decoding (an animated GIF can take a long time to decode)
            done();
            void image.decode?.().catch(() => { });
        };
        image.onerror = () => {
            preloadedImages.delete(url);
            done();
        };
        preloadedImages.set(url, image);
        image.src = url;
    }
}

function preloadProfileThemeImages() {
    const urls = new Set<string>([
        ...Object.values(remoteProfileThemes),
        ...Object.values(localProfileThemesById),
        ...Object.values(remoteProfileThemeServers).flatMap(pics => Object.values(pics)),
        getAnyConfiguredImageUrl()
    ]);

    for (const url of urls) {
        // pictures saved inside Discord (data:) are already in memory
        if (!url || url.startsWith("data:") || preloadedImages.has(url) || preloadQueue.includes(url)) continue;
        preloadQueue.push(url);
    }
    pumpImagePreloads();
}

async function refreshProfileThemeRegistry(force = false) {
    const registryUrl = getProfileThemeRegistryUrl();
    if (!registryUrl) return;

    const now = Date.now();
    if (!force && now - lastRegistryRefresh < REGISTRY_REFRESH_MS) return;
    if (registryRefreshPromise) return registryRefreshPromise;

    registryRefreshPromise = fetchWithGithubFallback(`${registryUrl}${registryUrl.includes("?") ? "&" : "?"}t=${now}`, {
        cache: "no-store"
    })
        .then(async res => {
            if (!res.ok) throw new Error(`ProfileTheme registry returned ${res.status}`);

            // Merge, don't replace - a single fetch to the GitHub-raw
            // registry coming back incomplete/stale (no strong consistency
            // across CDN edges) used to wipe out a known-good entry until
            // the next successful 30s refresh restored it, which is exactly
            // the "picture disappears then comes back" flicker reported -
            // same root cause already found and fixed this way in
            // ussro2Public's own registry refresh.
            remoteProfileThemes = { ...remoteProfileThemes, ...cleanProfileThemes(await res.json()) };

            // which pictures are limited to one server (the file may not exist yet: then there are none)
            const serversUrl = getProfileThemeServersUrl();
            if (serversUrl) {
                try {
                    const serversRes = await fetchWithGithubFallback(`${serversUrl}?t=${now}`, { cache: "no-store" });
                    if (serversRes.ok) remoteProfileThemeServers = cleanProfileThemeServers(await serversRes.json());
                } catch { /* keep what we had */ }
            }

            // how the pictures sit in the card (the file may not exist yet: then every picture has the normal look)
            const framesUrl = getProfileThemeFramesUrl();
            if (framesUrl) {
                try {
                    const framesRes = await fetchWithGithubFallback(`${framesUrl}?t=${now}`, { cache: "no-store" });
                    if (framesRes.ok) remoteProfileThemeFrames = cleanProfileThemeFrames(await framesRes.json());
                } catch { /* keep what we had */ }
            }
            lastRegistryRefresh = Date.now();
            preloadProfileThemeImages();
            scheduleProfileScans();
        })
        .catch(() => {
            lastRegistryRefresh = Date.now();
        })
        .finally(() => {
            registryRefreshPromise = null;
        });

    return registryRefreshPromise;
}

function rebuildLocalProfileThemesIndex() {
    const next: ProfileThemes = {};
    const nextServerPics: Record<string, { guildId: string; imageUrl: string; frame: ThemeFrame | null; }> = {};
    const nextFrames: Record<string, ThemeFrame | null> = {};
    for (const entry of localProfileThemeEntries) {
        const userId = cleanUserId(entry.userId);
        const imageUrl = cleanImageUrl(entry.imageUrl);
        const guildId = cleanUserId(entry.guildId);
        const guildImageUrl = cleanImageUrl(entry.guildImageUrl);
        if (userId && imageUrl) { next[userId] = imageUrl; nextFrames[userId] = cleanFrame(entry.frame); }
        if (userId && guildId && guildImageUrl) nextServerPics[userId] = { guildId, imageUrl: guildImageUrl, frame: cleanFrame(entry.guildFrame) };
    }
    localProfileThemesById = next;
    localProfileThemeServerPics = nextServerPics;
    localProfileThemeFramesById = nextFrames;
}

async function loadLocalProfileThemeEntries() {
    if (localProfileThemesLoaded) return localProfileThemeEntries;

    try {
        const stored = await DataStore.get<LocalProfileThemeEntry[]>(LOCAL_PROFILE_THEMES_KEY);
        if (Array.isArray(stored)) localProfileThemeEntries = stored;
    } catch { }

    rebuildLocalProfileThemesIndex();
    localProfileThemesLoaded = true;
    return localProfileThemeEntries;
}

async function writeLocalProfileThemeEntries(next: LocalProfileThemeEntry[]) {
    localProfileThemeEntries = next;
    rebuildLocalProfileThemesIndex();
    await DataStore.set(LOCAL_PROFILE_THEMES_KEY, next);
    window.dispatchEvent(new CustomEvent(LOCAL_PROFILE_THEMES_UPDATED_EVENT, { detail: next }));
    scheduleProfileScans();
}

function onLocalProfileThemesUpdated(event: Event) {
    const entries = (event as CustomEvent<LocalProfileThemeEntry[]>).detail;
    if (!Array.isArray(entries)) return;

    localProfileThemeEntries = entries;
    rebuildLocalProfileThemesIndex();
    scheduleProfileScans();
}

let localProfileThemesListenerActive = false;

function addLocalProfileThemesListener() {
    if (localProfileThemesListenerActive) return;
    localProfileThemesListenerActive = true;
    window.addEventListener(LOCAL_PROFILE_THEMES_UPDATED_EVENT, onLocalProfileThemesUpdated);
}

function removeLocalProfileThemesListener() {
    if (!localProfileThemesListenerActive) return;
    localProfileThemesListenerActive = false;
    window.removeEventListener(LOCAL_PROFILE_THEMES_UPDATED_EVENT, onLocalProfileThemesUpdated);
}

function getRemoteProfileThemeUrl(userId?: string | null) {
    const cleanId = cleanUserId(userId);
    if (!cleanId) return "";

    void refreshProfileThemeRegistry();
    return remoteProfileThemes[cleanId] ?? "";
}

type ResolvedTheme = { imageUrl: string; frame: ThemeFrame | null; };

// Inside a server that has its own picture for this user, that one shows; everywhere else the public one.
// anyServer: settings screens always show the public picture.
function getServerThemeForUser(userId: string, guildId: string): ResolvedTheme | null {
    if (userId === getTargetUserId() && cleanUserId(settings.store.targetGuildId) === guildId) {
        const own = cleanImageUrl(settings.store.guildImageUrl);
        if (own) return { imageUrl: own, frame: parseFrame(settings.store.guildFrame) };
    }
    const saved = localProfileThemeServerPics[userId];
    if (saved && saved.guildId === guildId) return { imageUrl: saved.imageUrl, frame: saved.frame };

    void refreshProfileThemeRegistry();
    const remote = remoteProfileThemeServers[userId]?.[guildId];
    return remote ? { imageUrl: remote, frame: remoteProfileThemeFrames[`${userId}@${guildId}`] ?? null } : null;
}

function getThemeForUser(userId: string, anyServer = false): ResolvedTheme {
    if (!anyServer) {
        const guildId = SelectedGuildStore?.getGuildId?.();
        if (guildId) {
            const serverTheme = getServerThemeForUser(userId, guildId);
            if (serverTheme) return serverTheme;
        }
    }

    const publicImageUrl = cleanImageUrl(settings.store.publicImageUrl);
    // once a server has its own picture, the local "Image" (your own preview) must not cover the public one outside it
    const hasOwnServerPicture = Boolean(cleanUserId(settings.store.targetGuildId) && cleanImageUrl(settings.store.guildImageUrl));
    const localImageUrl = hasOwnServerPicture ? "" : cleanImageUrl(settings.store.imageUrl);
    const savedImageUrl = cleanImageUrl(localProfileThemesById[userId]);
    const remoteFrame = () => remoteProfileThemeFrames[userId] ?? null;

    if (userId === getTargetUserId()) {
        const own = publicImageUrl || localImageUrl;
        if (own) return { imageUrl: own, frame: parseFrame(settings.store.frame) };
    }
    if (savedImageUrl) return { imageUrl: savedImageUrl, frame: localProfileThemeFramesById[userId] ?? null };

    // the published picture: for the target, a position set in the editor is previewed before it is published
    const remote = getRemoteProfileThemeUrl(userId);
    const ownFrame = userId === getTargetUserId() ? parseFrame(settings.store.frame) : null;
    return { imageUrl: remote, frame: remote ? (ownFrame ?? remoteFrame()) : null };
}

function getImageUrlForUser(userId: string, anyServer = false) {
    return getThemeForUser(userId, anyServer).imageUrl;
}

function getElementReactData(element: Element) {
    const record = element as any;
    const values: any[] = [];

    for (const key in record) {
        if (key.startsWith("__reactProps$") || key.startsWith("__reactFiber$")) {
            const value = record[key];
            if (value) values.push(value);
        }
    }

    return values;
}

function pickDirectUserId(value: any) {
    if (!value || typeof value !== "object") return "";

    const candidates = [
        value.userId,
        value.profileUserId,
        value.displayProfile?.userId,
        value.user?.id,
        value.profileUser?.id,
        value.displayProfile?.user?.id,
        value.profile?.userId,
        value.profile?.user?.id
    ];

    for (const candidate of candidates) {
        if (typeof candidate === "string" && DISCORD_ID_RE.test(candidate))
            return candidate;
    }

    if (
        typeof value.id === "string"
        && DISCORD_ID_RE.test(value.id)
        && (
            typeof value.username === "string"
            || typeof value.globalName === "string"
            || typeof value.avatar === "string"
        )
    )
        return value.id;

    return "";
}

function findProfileUserId(value: any, seen = new WeakSet<object>(), depth = 0): string {
    if (!value || depth > REACT_SCAN_DEPTH) return "";
    if (typeof value !== "object" && typeof value !== "function") return "";
    if (seen.has(value)) return "";
    seen.add(value);

    const direct = pickDirectUserId(value);
    if (direct) return direct;

    const nestedKeys = [
        "props",
        "memoizedProps",
        "pendingProps",
        "user",
        "profileUser",
        "displayProfile",
        "profile",
        "userProfile",
        "displayProfileData",
        "children"
    ];

    for (const key of nestedKeys) {
        let nested: any;
        try {
            nested = value[key];
        } catch {
            continue;
        }

        if (!nested) continue;

        if (Array.isArray(nested)) {
            for (const item of nested) {
                const found = findProfileUserId(item, seen, depth + 1);
                if (found) return found;
            }
            continue;
        }

        const found = findProfileUserId(nested, seen, depth + 1);
        if (found) return found;
    }

    return "";
}

function getKnownThemedUserIds() {
    const ids = new Set<string>();

    const targetId = cleanUserId(settings.store.targetUserId);
    if (targetId) ids.add(targetId);
    ids.add(RYDER_USER_ID);

    for (const id of Object.keys(remoteProfileThemes))
        ids.add(id);

    for (const id of Object.keys(localProfileThemesById))
        ids.add(id);

    return ids;
}

function getMainAvatarUserId(shell: HTMLElement) {
    for (const img of Array.from(shell.querySelectorAll<HTMLImageElement>("img"))) {
        const src = img.currentSrc || img.src || "";
        const match = AVATAR_ID_RE.exec(src);
        if (!match) continue;

        const rect = img.getBoundingClientRect();
        if (Math.max(rect.width, rect.height) < MIN_PRIMARY_AVATAR_SIZE) continue;

        // First large avatar in document order is the profile's own header
        // avatar; anything after it (mutual friends, in-voice participants)
        // is someone else's picture and must not be mistaken for the owner.
        return match[1];
    }

    return "";
}

function getProfileUserIdFromAvatar(shell: HTMLElement) {
    const userId = getMainAvatarUserId(shell);
    return userId && getKnownThemedUserIds().has(userId) ? userId : "";
}

function getProfileUserId(shell: HTMLElement) {
    const avatarUserId = getProfileUserIdFromAvatar(shell);
    if (avatarUserId) return avatarUserId;

    for (let node: Element | null = shell, depth = 0; node && depth < 4; node = node.parentElement, depth++) {
        if (node === document.body || node === document.documentElement)
            break;

        for (const reactData of getElementReactData(node)) {
            const userId = findProfileUserId(reactData);
            if (userId) return userId;
        }
    }

    let scanned = 0;
    for (const child of Array.from(shell.querySelectorAll("*"))) {
        if (++scanned > REACT_SCAN_LIMIT) break;

        for (const reactData of getElementReactData(child)) {
            const userId = findProfileUserId(reactData);
            if (userId) return userId;
        }
    }

    return "";
}

function getTargetForShell(shell: HTMLElement): ProfileThemeTarget | null {
    const userId = getProfileUserId(shell);

    if (userId) {
        const { imageUrl, frame } = getThemeForUser(userId);
        return imageUrl ? { element: shell, userId, imageUrl, frame } : null;
    }

    // Only preview on Ryder's own account. Otherwise this would fire for
    // whatever Discord account happens to be logged in (alts included),
    // stamping Ryder's image onto profiles that never asked for it.
    if (isCurrentUserProfileShell(shell) && UserStore.getCurrentUser()?.id === RYDER_USER_ID) {
        const theme = getThemeForUser(RYDER_USER_ID);
        const imageUrl = theme.imageUrl || getAnyConfiguredImageUrl();
        return imageUrl ? { element: shell, userId: RYDER_USER_ID, imageUrl, frame: theme.imageUrl ? theme.frame : null } : null;
    }

    return null;
}

function addTargetFromElement(targets: Map<HTMLElement, ProfileThemeTarget>, element: Element) {
    const shell = getProfileShell(element);
    if (!shell) return;

    const target = getTargetForShell(shell);
    if (target) targets.set(target.element, target);
}

function hasOwnProfileControls(element: HTMLElement) {
    const text = element.textContent ?? "";

    return text.includes("Edit Profile")
        || text.includes("Edit Server Profile")
        || Boolean(element.querySelector("[aria-label*='Edit Profile'], [aria-label*='Edit Server Profile']"));
}

function isCurrentUserProfileShell(element: HTMLElement) {
    const me = UserStore.getCurrentUser() as any;
    if (!me?.id) return false;
    if (!hasOwnProfileControls(element)) return false;

    const avatarUrl = typeof me.getAvatarURL === "function"
        ? me.getAvatarURL(undefined, 128, true)
        : "";
    const avatarHash = typeof me.avatar === "string" ? me.avatar : "";

    if (!avatarUrl && !avatarHash) return true;

    return Array.from(element.querySelectorAll<HTMLImageElement>("img"))
        .some(img => {
            const src = img.src || "";
            return Boolean((avatarUrl && src.includes(avatarUrl.split("?")[0])) || (avatarHash && src.includes(avatarHash)));
        });
}

function ensureImageLayer(element: HTMLElement) {
    if (element.querySelector(`[${IMAGE_LAYER_ATTR}]`)) return;

    const layer = document.createElement("div");
    layer.className = "o2-profile-theme-image-layer";
    layer.setAttribute(IMAGE_LAYER_ATTR, "true");
    layer.setAttribute("aria-hidden", "true");

    /*
     * Discord's own content wrapper inside the card (e.g. "inner_xxxxxx")
     * is a positioned element with z-index:1, which establishes its own
     * stacking context. Placed as a sibling of that wrapper, this layer
     * (z-index:0) would sit entirely behind it and never be visible, no
     * matter how transparent the wrapper's own background is - stacking
     * order between sibling stacking contexts is all-or-nothing, it isn't
     * per-pixel. Prepending into the wrapper instead makes the layer the
     * first child there, so it paints behind the wrapper's real content
     * (avatar, banner, name, badges) in normal DOM order, but still shows
     * through wherever that content doesn't cover it.
     */
    const contentWrapper = Array
        .from(element.children)
        .find(child => child instanceof HTMLElement) as HTMLElement | undefined;

    (contentWrapper ?? element).prepend(layer);
}

function getProfileThemeKind(element: HTMLElement): ProfileThemeKind {
    const width = element.getBoundingClientRect().width;

    if (width >= 500)
        return "full";

    if (element.closest("[class*='userProfileModal'], [class*='fullSize'], [class*='profileModal']"))
        return "full";

    return "popout";
}

const FRAME_SIZE_VAR = "--o2-profile-theme-background-size";
const FRAME_POSITION_VAR = "--o2-profile-theme-background-position";

// zoom + position of the picture. Inline with !important so it also beats the "tall card" rule in styles.css.
function applyFrame(element: HTMLElement, imageUrl: string, frame: ThemeFrame | null) {
    const dims = frame ? getImageDims(imageUrl, scheduleProfileScans) : null;
    // the layout size: getBoundingClientRect() is smaller while the popout is still animating open
    const rect = { width: element.offsetWidth, height: element.offsetHeight };

    if (!frame || !dims || !rect.width || !rect.height) {
        // no frame (or its picture is still loading): the normal cover look
        if (element.style.getPropertyValue(FRAME_SIZE_VAR)) element.style.removeProperty(FRAME_SIZE_VAR);
        if (element.style.getPropertyValue(FRAME_POSITION_VAR)) element.style.removeProperty(FRAME_POSITION_VAR);
        element.querySelector<HTMLElement>(`[${IMAGE_LAYER_ATTR}]`)?.style.removeProperty("mask-image");
        return false;
    }

    // a very tall card (lots of badges): the picture is placed as on the editor's card (300 x 640 scaled to this width) and
    // ends where it ends, its lower edge fading into a plain dark base (returns true = needs the base).
    const refHeight = rect.width * FRAME_CARD_H / FRAME_CARD_W;
    if (rect.height <= TALL_CARD_HEIGHT_PX) {
        // a normal card (also the taller one with Discord's menu): the picture always covers the whole card, the way it
        // was set in the editor, counted from the top
        const placed = framePlacement(frame, rect.width, refHeight, dims.w, dims.h, rect.height);
        element.querySelector<HTMLElement>(`[${IMAGE_LAYER_ATTR}]`)?.style.removeProperty("mask-image");
        if (element.style.getPropertyValue(FRAME_SIZE_VAR) !== placed.size)
            element.style.setProperty(FRAME_SIZE_VAR, placed.size, "important");
        if (element.style.getPropertyValue(FRAME_POSITION_VAR) !== placed.position)
            element.style.setProperty(FRAME_POSITION_VAR, placed.position, "important");
        return false;
    }
    const css = frameCss(frame, rect.width, refHeight, dims.w, dims.h);
    const imgW = rect.width * parseFloat(css.size) / 100;
    const imgH = imgW * dims.h / dims.w;
    const offsetY = Math.min(0, (refHeight - imgH) * frame.y / 100);
    const position = `${frame.x}% ${Math.round(offsetY * 100) / 100}px`;
    const bottom = Math.round(offsetY + imgH);
    const gap = bottom < rect.height - 2;
    const layer = element.querySelector<HTMLElement>(`[${IMAGE_LAYER_ATTR}]`);
    if (layer) {
        const mask = gap ? `linear-gradient(to bottom, #000 ${Math.max(0, bottom - 90)}px, transparent ${bottom}px)` : "";
        if (layer.style.getPropertyValue("mask-image") !== mask) {
            if (mask) layer.style.setProperty("mask-image", mask, "important");
            else layer.style.removeProperty("mask-image");
        }
    }
    if (element.style.getPropertyValue(FRAME_SIZE_VAR) !== css.size)
        element.style.setProperty(FRAME_SIZE_VAR, css.size, "important");
    if (element.style.getPropertyValue(FRAME_POSITION_VAR) !== position)
        element.style.setProperty(FRAME_POSITION_VAR, position, "important");
    return gap;
}

// The big profile window: the picture fills it edge to edge. A picture close to the window's shape is stretched to it,
// so all of it shows; a much taller or wider one would be badly deformed, so it covers the window and loses the rest.
const MAX_FULL_STRETCH = 1.35;
// Callie's and Marie's square pictures look narrow when stretched to the tall window, so theirs is drawn a bit wider
// than the window (a little of each side is cut)
const WIDER_USERS = new Set(["1538029895601623100", "1567843790868189224"]);
const WIDER_BY = "116%";

function applyFullWindowPicture(element: HTMLElement, layer: HTMLElement, imageUrl: string, isFull: boolean, userId: string) {
    if (!isFull) {
        if (layer.style.getPropertyValue("background-size")) layer.style.removeProperty("background-size");
        if (layer.style.getPropertyValue("background-position")) layer.style.removeProperty("background-position");
        return;
    }

    const dims = getImageDims(imageUrl, scheduleProfileScans);
    const { offsetWidth: width, offsetHeight: height } = element;
    // The two-column window is wider than it is tall: the picture keeps its own shape there and covers it (some of the
    // top and bottom is cut). Stretching it sideways made everything look too wide.
    const wide = width > height;
    const stretch = dims && width && height ? (width / height) / (dims.w / dims.h) : Infinity;
    // two values each: the dark layer first, then the picture
    const size = wide || Math.max(stretch, 1 / stretch) > MAX_FULL_STRETCH ? "cover, cover" : `cover, ${WIDER_USERS.has(userId) ? WIDER_BY : "100%"} 100%`;
    if (layer.style.getPropertyValue("background-size") !== size)
        layer.style.setProperty("background-size", size, "important");
    // a covering picture keeps its top (where the face usually is), a little less strictly in the wide window
    const position = wide ? "center, center 30%" : "center, center top";
    if (layer.style.getPropertyValue("background-position") !== position)
        layer.style.setProperty("background-position", position, "important");
}

function applyTargetFallback({ element, userId, imageUrl, frame }: ProfileThemeTarget) {
    const kind = getProfileThemeKind(element);
    const imageValue = `url("${cssString(imageUrl)}")`;

    if (!element.classList.contains(TARGET_CLASS))
        element.classList.add(TARGET_CLASS);
    if (element.getAttribute(TARGET_ATTR) !== "true")
        element.setAttribute(TARGET_ATTR, "true");
    if (element.getAttribute(TARGET_KIND_ATTR) !== kind)
        element.setAttribute(TARGET_KIND_ATTR, kind);
    if (element.getAttribute("data-o2-profile-theme-user-id") !== userId)
        element.setAttribute("data-o2-profile-theme-user-id", userId);
    if (element.style.getPropertyValue("--o2-profile-theme-image") !== imageValue)
        element.style.setProperty("--o2-profile-theme-image", imageValue);

    // Normal-height cards should have the image cover the whole card like
    // before (no gap at the bottom). Only cards pushed unusually tall by a
    // long role/badge row switch to the "pin to top, don't stretch" sizing -
    // otherwise `cover` would zoom absurdly to fill that extra height.
    const isTall = element.getBoundingClientRect().height > TALL_CARD_HEIGHT_PX;
    if (element.getAttribute(TALL_CARD_ATTR) !== String(isTall))
        element.setAttribute(TALL_CARD_ATTR, String(isTall));

    ensureImageLayer(element);

    // Keep Discord's own rounded card. The card's inner wrapper has to stay overflow:visible (profile frames
    // stick out past the edges), so it no longer clips the banner - the banner got square, sharp corners.
    // The corner size is read from Discord's own card (it differs between the popout and the big profile)
    // and handed to the banner in styles.css.
    const inner = element.firstElementChild as HTMLElement | null;
    const radius = getComputedStyle(inner ?? element).borderTopLeftRadius || getComputedStyle(element).borderTopLeftRadius;
    if (radius && element.style.getPropertyValue("--o2-profile-theme-radius") !== radius)
        element.style.setProperty("--o2-profile-theme-radius", radius);

    // Set directly on the layer's own background-image (a real longhand
    // property, no size cap) instead of relying solely on the
    // --o2-profile-theme-image custom property styles.css reads - see
    // IMAGE_SCRIM_GRADIENT above for why. The custom property is left set
    // too since it's harmless for the common short-URL case and nothing
    // else currently depends on removing it.
    const layer = element.querySelector<HTMLElement>(`[${IMAGE_LAYER_ATTR}]`);
    if (layer) {
        const combinedImage = `${kind === "full" ? FULL_IMAGE_SCRIM_GRADIENT : IMAGE_SCRIM_GRADIENT}, ${imageValue}`;
        if (layer.style.getPropertyValue("background-image") !== combinedImage)
            layer.style.setProperty("background-image", combinedImage, "important");
        applyFullWindowPicture(element, layer, imageUrl, kind === "full", userId);
    }

    // the editor's position is for the small card only, the big window fills itself with the picture;
    // a card taller than the picture has a plain dark base below it (it must not be see-through - the server's channel list
    // showed through the faded bottom of the card)
    const needsBase = applyFrame(element, imageUrl, kind === "full" ? null : frame);
    const baseColor = needsBase || kind === "full" ? "#0d0d12" : "transparent";
    if (element.style.getPropertyValue("background-color") !== baseColor)
        element.style.setProperty("background-color", baseColor, "important");
    applyChildFallbacks(element);
}

function applyTransparentChildFallback(element: HTMLElement) {
    if (isProfileFramePart(element)) return;
    if (element.hasAttribute(TRANSPARENT_CHILD_ATTR)) return;

    element.setAttribute(TRANSPARENT_CHILD_ATTR, "true");
    element.style.setProperty("background", "transparent", "important");
    element.style.setProperty("background-color", "transparent", "important");
}

function applyPanelChildFallback(element: HTMLElement) {
    if (isProfileFramePart(element)) return;
    if (element.hasAttribute(PANEL_CHILD_ATTR)) return;

    element.setAttribute(PANEL_CHILD_ATTR, "true");
    element.style.setProperty("background", "var(--o2-profile-theme-panel-bg)", "important");
    element.style.setProperty("background-color", "transparent", "important");
}

function applyChildFallbacks(element: HTMLElement) {
    element
        .querySelectorAll<HTMLElement>(TRANSPARENT_CHILD_SELECTOR)
        .forEach(applyTransparentChildFallback);

    element
        .querySelectorAll<HTMLElement>(PANEL_CHILD_SELECTOR)
        .forEach(applyPanelChildFallback);
}

function clearTargetFallback(element: Element) {
    element.classList.remove(TARGET_CLASS);
    (element as HTMLElement).style?.removeProperty(FRAME_SIZE_VAR);
    (element as HTMLElement).style?.removeProperty(FRAME_POSITION_VAR);
    element.removeAttribute(TARGET_ATTR);
    element.removeAttribute(TARGET_KIND_ATTR);
    element.removeAttribute("data-o2-profile-theme-user-id");

    element
        .querySelectorAll(`[${IMAGE_LAYER_ATTR}]`)
        .forEach(layer => layer.remove());

    element
        .querySelectorAll(`[${TRANSPARENT_CHILD_ATTR}], [${PANEL_CHILD_ATTR}]`)
        .forEach(clearChildFallback);

    if (element instanceof HTMLElement) {
        element.style.removeProperty("--o2-profile-theme-image");
        element.style.removeProperty("background");
        element.style.removeProperty("background-color");
    }
}

function clearChildFallback(element: Element) {
    element.removeAttribute(TRANSPARENT_CHILD_ATTR);
    element.removeAttribute(PANEL_CHILD_ATTR);

    if (element instanceof HTMLElement) {
        element.style.removeProperty("background");
        element.style.removeProperty("background-color");
    }
}

function markProfileTargets() {
    if (!hasProfileThemeSource()) return;
    if (applyingTargets) return;

    applyingTargets = true;

    try {
        const targets = new Map<HTMLElement, ProfileThemeTarget>();

        // Only PROFILE_TARGET_SELECTOR seeds a scan of the whole document.
        // A second global scan keyed on PROFILE_FRAME_SELECTOR's generic
        // "decoration" fragments used to also match decorated avatars in
        // voice call tiles elsewhere on the page - removed on purpose.
        document
            .querySelectorAll<HTMLElement>(PROFILE_TARGET_SELECTOR)
            .forEach(element => addTargetFromElement(targets, element));

        document.querySelectorAll(`.${TARGET_CLASS}, [${TARGET_ATTR}]`).forEach(element => {
            if (!document.documentElement.contains(element)) {
                clearTargetFallback(element);
                return;
            }

            if (element instanceof HTMLElement && isBlockedProfileArea(element)) {
                clearTargetFallback(element);
                return;
            }

            if (targets.has(element as HTMLElement))
                return;

            clearTargetFallback(element);
        });

        document.querySelectorAll(`[${IMAGE_LAYER_ATTR}]`).forEach(layer => {
            // The layer lives inside Discord's own content wrapper now (see
            // ensureImageLayer), not as a direct child of the target, so its
            // owning target has to be found via closest() rather than a
            // direct parentElement lookup. Getting this wrong meant every
            // scan treated a perfectly valid layer as orphaned and removed
            // it, only for ensureImageLayer to immediately recreate it -
            // constant add/remove churn of a raw DOM node inside a
            // React-managed subtree, which is exactly the kind of thing
            // that desyncs React's reconciliation on the next re-render.
            const owner = layer.parentElement?.closest<HTMLElement>(`.${TARGET_CLASS}, [${TARGET_ATTR}]`);
            if (!owner || !targets.has(owner))
                layer.remove();
        });

        targets.forEach(applyTargetFallback);
        lastProfileScan = Date.now();
    } finally {
        applyingTargets = false;
    }
}

function ensureProfileThemeStyle() {
    if (styleElement?.isConnected) return styleElement;

    document.getElementById(STYLE_ID)?.remove();
    styleElement = createAndAppendStyle(STYLE_ID, managedStyleRootNode);
    return styleElement;
}

function queueProfileTargetScan() {
    if (scanFrame != null) return;

    const waitMs = PROFILE_SCAN_THROTTLE_MS - (Date.now() - lastProfileScan);
    if (waitMs > 0) {
        if (scanDebounceTimer == null) {
            scanDebounceTimer = setTimeout(() => {
                scanDebounceTimer = null;
                queueProfileTargetScan();
            }, waitMs);
        }
        return;
    }

    scanFrame = requestAnimationFrame(() => {
        scanFrame = null;
        markProfileTargets();
    });
}

function queueImmediateProfileTargetScan() {
    if (!hasProfileThemeSource()) return;

    try {
        markProfileTargets();
    } catch { }
}

function startProfileWatcher() {
    stopProfileWatcher(false);

    scheduleProfileScans();
    observer = new MutationObserver(mutations => {
        // Every DOM mutation anywhere in the page (typing indicators,
        // timers, unrelated re-renders) used to go through the same
        // throttled path as a freshly-opened profile card, so opening a
        // profile could sit behind up to PROFILE_SCAN_THROTTLE_MS of delay
        // before the image/frame actually applied. Scan immediately - no
        // throttle - specifically when a profile card/popout node just got
        // added to the page, since that's the one case where the delay is
        // actually visible to the user; keep throttling everything else.
        const sawNewProfileNode = mutations.some(mutation =>
            Array.from(mutation.addedNodes).some(node =>
                node instanceof HTMLElement
                && (node.matches(PROFILE_TARGET_SELECTOR) || node.querySelector(PROFILE_TARGET_SELECTOR) != null)
            )
        );

        if (sawNewProfileNode) queueImmediateProfileTargetScan();
        else queueProfileTargetScan();
    });
    observer.observe(document.body, {
        childList: true,
        subtree: true
    });
    rootClassObserver = new MutationObserver(() => {
        const root = document.documentElement;
        if (!root.classList.contains("o2-profile-theme-active") && hasProfileThemeSource())
            root.classList.add("o2-profile-theme-active");
    });
    rootClassObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    addLifecycleListeners();
    startKeepAlive();
}

function scheduleProfileScans() {
    scanTimeouts.forEach(clearTimeout);
    scanTimeouts = [];
    queueProfileTargetScan();

    for (const delay of [50, 150, 350, 800, 1600, 3000, 5000])
        scanTimeouts.push(setTimeout(queueImmediateProfileTargetScan, delay));
}

function handleAppLifecycleChange() {
    if (!hasProfileThemeSource()) return;
    refreshProfileTheme();
    queueImmediateProfileTargetScan();
}

function startKeepAlive() {
    if (keepAliveInterval != null) return;

    keepAliveInterval = setInterval(() => {
        if (!hasProfileThemeSource()) return;

        writeProfileThemeVars();
        queueImmediateProfileTargetScan();
    }, 2500);
}

function stopKeepAlive() {
    if (keepAliveInterval == null) return;

    clearInterval(keepAliveInterval);
    keepAliveInterval = null;
}

function startRegistryRefresh() {
    void refreshProfileThemeRegistry(true);

    if (registryRefreshTimer != null) return;
    registryRefreshTimer = window.setInterval(() => void refreshProfileThemeRegistry(true), REGISTRY_REFRESH_MS);
}

function stopRegistryRefresh() {
    if (registryRefreshTimer == null) return;

    window.clearInterval(registryRefreshTimer);
    registryRefreshTimer = undefined;
}

function addLifecycleListeners() {
    if (lifecycleListenersActive) return;

    lifecycleListenersActive = true;
    window.addEventListener("blur", handleAppLifecycleChange);
    window.addEventListener("focus", handleAppLifecycleChange);
    window.addEventListener("resize", handleAppLifecycleChange);
    document.addEventListener("visibilitychange", handleAppLifecycleChange);
}

function removeLifecycleListeners() {
    if (!lifecycleListenersActive) return;

    lifecycleListenersActive = false;
    window.removeEventListener("blur", handleAppLifecycleChange);
    window.removeEventListener("focus", handleAppLifecycleChange);
    window.removeEventListener("resize", handleAppLifecycleChange);
    document.removeEventListener("visibilitychange", handleAppLifecycleChange);
}

function stopProfileWatcher(clearTargets = true) {
    observer?.disconnect();
    observer = null;
    rootClassObserver?.disconnect();
    rootClassObserver = null;
    removeLifecycleListeners();

    if (scanFrame != null) {
        cancelAnimationFrame(scanFrame);
        scanFrame = null;
    }
    if (scanDebounceTimer != null) {
        clearTimeout(scanDebounceTimer);
        scanDebounceTimer = null;
    }

    scanTimeouts.forEach(clearTimeout);
    scanTimeouts = [];
    stopKeepAlive();
    stopRegistryRefresh();

    if (clearTargets)
        document.querySelectorAll(`.${TARGET_CLASS}, [${TARGET_ATTR}]`).forEach(clearTargetFallback);
}

function writeProfileThemeVars() {
    const root = document.documentElement;

    if (!hasProfileThemeSource())
        return false;

    const brightness = Math.min(1, Math.max(0.05, settings.store.brightness ?? 0.6));
    const style = ensureProfileThemeStyle();

    const nextCss = `
        :root {
            --o2-profile-theme-image-opacity: ${brightness};
            --o2-profile-theme-dim: 0.18;
            --o2-profile-theme-panel-bg: rgba(12, 12, 16, 0.34);
        }
    `;
    if (lastProfileThemeCss !== nextCss) {
        style.textContent = nextCss;
        lastProfileThemeCss = nextCss;
    }
    root.classList.add("o2-profile-theme-active");
    return true;
}

function refreshProfileTheme() {
    if (!hasProfileThemeSource()) return;

    if (writeProfileThemeVars())
        scheduleProfileScans();
    void refreshProfileThemeRegistry();
}

function applyProfileTheme() {
    addLocalProfileThemesListener();

    // hasProfileThemeSource() (and therefore whether this activates at all)
    // can depend on the local entries list, which loads asynchronously from
    // DataStore - if it resolves after this first pass decided there was
    // nothing to show, redo the activation once it's in.
    void loadLocalProfileThemeEntries().then(() => {
        preloadProfileThemeImages();
        if (writeProfileThemeVars()) {
            startProfileWatcher();
            startRegistryRefresh();
            scheduleProfileScans();
        }
    });

    if (!writeProfileThemeVars()) return;
    startProfileWatcher();
    startRegistryRefresh();
    scheduleProfileScans();
}

function removeProfileTheme() {
    document.documentElement.classList.remove("o2-profile-theme-active");
    document.getElementById(STYLE_ID)?.remove();
    styleElement = null;
    lastProfileThemeCss = "";
    stopProfileWatcher();
    removeLocalProfileThemesListener();
}

function clearProfileTheme() {
    settings.store.imageUrl = "";
    settings.store.publicImageUrl = "";
    settings.store.guildImageUrl = "";
    settings.store.frame = "";
    settings.store.guildFrame = "";
    removeProfileTheme();
}

function readFileAsDataUrl(file: File) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error);
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.readAsDataURL(file);
    });
}

async function pickLocalImage() {
    const file = await chooseFile("image/png,image/jpeg,image/webp,image/gif");
    if (!file) return null;

    if (!file.type.startsWith("image/")) {
        showToast("Choose an image or GIF file.", Toasts.Type.FAILURE);
        return null;
    }

    if (file.size > MAX_LOCAL_IMAGE_BYTES) {
        showToast("Use an image or GIF under 8 MB.", Toasts.Type.FAILURE);
        return null;
    }

    return readFileAsDataUrl(file);
}

const DEFAULT_BRIGHTNESS = 0.6;

export function PublicProfileThemeSettings() {
    const [brightness, setBrightness] = React.useState(settings.store.brightness ?? DEFAULT_BRIGHTNESS);
    // bumping this remounts the slider so "Reset" visibly moves it
    const [sliderKey, setSliderKey] = React.useState(0);
    const myId = UserStore.getCurrentUser()?.id ?? "";
    const [myImage, setMyImage] = React.useState(() => (myId ? getImageUrlForUser(myId, true) : ""));

    React.useEffect(() => {
        if (!myId) return;
        let cancelled = false;
        void refreshProfileThemeRegistry(true).then(() => {
            if (!cancelled) setMyImage(getImageUrlForUser(myId, true));
        });
        return () => { cancelled = true; };
    }, [myId]);

    const resetBrightness = () => {
        setBrightness(DEFAULT_BRIGHTNESS);
        settings.store.brightness = DEFAULT_BRIGHTNESS;
        setSliderKey(k => k + 1);
        refreshProfileThemeRegistry();
        refreshProfileTheme();
    };

    return (
        <Forms.FormSection className="o2-profile-theme-settings">
            <Forms.FormTitle tag="h3">Profile images</Forms.FormTitle>
            <Forms.FormText>
                A picture behind a profile card, for people the o2cord team set one up for. You see theirs, and they see yours.
            </Forms.FormText>

            <Forms.FormTitle tag="h5" className={Margins.top16}>Your profile image</Forms.FormTitle>
            {myImage ? (
                <div className="o2-profile-theme-mine">
                    <div className="o2-profile-theme-mine-picture" style={{ backgroundImage: `url("${cssString(myImage)}")` }} />
                    <Forms.FormText>This is the picture shown behind your profile for everyone using o2cord.</Forms.FormText>
                </div>
            ) : (
                <Forms.FormText>
                    You don't have one yet. Use the Callie button at the top of Discord, pick "Profile theme" and send your picture.
                </Forms.FormText>
            )}

            <Forms.FormTitle tag="h5" className={Margins.top16}>Brightness: {Math.round(brightness * 100)}%</Forms.FormTitle>
            <Slider
                key={sliderKey}
                initialValue={brightness}
                minValue={0.1}
                maxValue={1}
                markers={[0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]}
                stickToMarkers={false}
                onValueChange={value => {
                    setBrightness(value);
                    settings.store.brightness = value;
                    refreshProfileTheme();
                }}
                onValueRender={value => `${Math.round(value * 100)}%`}
            />
            <Button size={Button.Sizes.SMALL} color={Button.Colors.PRIMARY} className={Margins.top8} onClick={resetBrightness}>
                Reset brightness
            </Button>
        </Forms.FormSection>
    );
}

export function DebugProfileThemeSettings() {
    const [imageUrl, setImageUrl] = React.useState(settings.store.imageUrl);
    const [publicImageUrl, setPublicImageUrl] = React.useState(settings.store.publicImageUrl);
    const [targetUserId, setTargetUserId] = React.useState(settings.store.targetUserId || RYDER_USER_ID);
    // the server that gets its own picture ("" = none) and that picture
    const [guildId, setGuildId] = React.useState(settings.store.targetGuildId || "");
    const [guildImageUrl, setGuildImageUrl] = React.useState(settings.store.guildImageUrl || "");
    // how each picture sits in the card (null = normal)
    const [frame, setFrame] = React.useState<ThemeFrame | null>(() => parseFrame(settings.store.frame));
    const [guildFrame, setGuildFrame] = React.useState<ThemeFrame | null>(() => parseFrame(settings.store.guildFrame));
    const [brightness, setBrightness] = React.useState(settings.store.brightness ?? 0.6);
    const [savedTargets, setSavedTargets] = React.useState<LocalProfileThemeEntry[]>(localProfileThemeEntries);
    const previewImageRef = React.useRef<HTMLDivElement | null>(null);

    // Set directly rather than through the --o2-profile-theme-settings-preview-image
    // custom property styles.css's ::before rule reads - see IMAGE_SCRIM_GRADIENT's
    // comment above for why a sizeable local image/GIF silently never applies
    // through a CSS custom property.
    React.useEffect(() => {
        if (previewImageRef.current)
            previewImageRef.current.style.backgroundImage = (imageUrl || guildImageUrl) ? `url("${cssString(imageUrl || guildImageUrl)}")` : "none";
    }, [imageUrl, guildImageUrl]);

    React.useEffect(() => {
        let cancelled = false;

        loadLocalProfileThemeEntries().then(entries => {
            if (!cancelled) setSavedTargets(entries);
        });

        const onUpdate = (event: Event) => {
            const entries = (event as CustomEvent<LocalProfileThemeEntry[]>).detail;
            if (Array.isArray(entries)) setSavedTargets(entries);
        };
        window.addEventListener(LOCAL_PROFILE_THEMES_UPDATED_EVENT, onUpdate);

        return () => {
            cancelled = true;
            window.removeEventListener(LOCAL_PROFILE_THEMES_UPDATED_EVENT, onUpdate);
        };
    }, []);

    const save = (
        nextImageUrl = imageUrl,
        nextTargetUserId = targetUserId,
        nextPublicImageUrl = publicImageUrl,
        nextGuildId = guildId,
        nextGuildImageUrl = guildImageUrl,
        nextFrame = frame,
        nextGuildFrame = guildFrame
    ) => {
        settings.store.frame = frameToJson(nextFrame);
        settings.store.guildFrame = frameToJson(nextGuildFrame);
        settings.store.targetGuildId = cleanUserId(nextGuildId);
        settings.store.guildImageUrl = cleanImageUrl(nextGuildImageUrl);
        settings.store.imageUrl = cleanImageUrl(nextImageUrl);
        settings.store.publicImageUrl = cleanImageUrl(nextPublicImageUrl);
        settings.store.targetUserId = cleanUserId(nextTargetUserId) || RYDER_USER_ID;
        applyProfileTheme();
        showToast("ProfileTheme applied.", Toasts.Type.SUCCESS);
    };

    const chooseImage = async () => {
        const picked = await pickLocalImage();
        if (!picked) return;

        setImageUrl(picked);
        setFrame(null);
        if (!publicImageUrl)
            setPublicImageUrl(picked);
        save(picked, targetUserId, publicImageUrl || picked, guildId, guildImageUrl, null, guildFrame);
    };

    const clear = () => {
        setImageUrl("");
        setPublicImageUrl("");
        setGuildImageUrl("");
        setFrame(null);
        setGuildFrame(null);
        clearProfileTheme();
        showToast("ProfileTheme cleared.", Toasts.Type.MESSAGE);
    };

    const downloadPublishCode = (userId: string, imageUrl: string, entryGuildId = "", entryGuildImageUrl = "", entryFrame: ThemeFrame | null = null, entryGuildFrame: ThemeFrame | null = null) => {
        const code = `${PUBLISH_CODE_PREFIX}${JSON.stringify({ userId, imageUrl, ...(entryFrame ? { frame: entryFrame } : {}), ...(entryGuildId && entryGuildImageUrl ? { guildId: entryGuildId, guildImageUrl: entryGuildImageUrl, ...(entryGuildFrame ? { guildFrame: entryGuildFrame } : {}) } : {}) })}`;
        saveFile(new File([code], `o2cord-profile-${userId}.txt`, { type: "text/plain" }));
        showToast("Publish code saved to your Downloads folder. Attach that file to Claude.", Toasts.Type.SUCCESS);
    };

    const copyPublishCode = async () => {
        const userId = cleanUserId(targetUserId) || RYDER_USER_ID;
        const publishImageUrl = cleanImageUrl(publicImageUrl) || cleanImageUrl(imageUrl);

        if (!publishImageUrl && !(cleanUserId(guildId) && cleanImageUrl(guildImageUrl))) {
            showToast("Set an image first.", Toasts.Type.FAILURE);
            return;
        }

        downloadPublishCode(userId, publishImageUrl, cleanUserId(guildId), cleanImageUrl(guildImageUrl), frame, guildFrame);
    };

    // Sends the picture (and the server it is limited to, if any) to Marie in #callie; she publishes it for everyone
    const [publishing, setPublishing] = React.useState(false);
    const publishViaMarie = async (userId: string, imageUrl: string, entryGuildId = "", entryGuildImageUrl = "", entryFrame: ThemeFrame | null = null, entryGuildFrame: ThemeFrame | null = null) => {
        const withServer = Boolean(entryGuildId && entryGuildImageUrl);
        if (!imageUrl && !withServer && !entryFrame) {
            showToast("Set an image first.", Toasts.Type.FAILURE);
            return;
        }
        setPublishing(true);
        try {
            const file = new File(
                // a picture published without a frame resets its framing (frame: null); a frame alone only moves the already published picture
                [JSON.stringify({
                    userId,
                    ...(imageUrl ? { imageUrl, frame: entryFrame } : entryFrame ? { frame: entryFrame } : {}),
                    ...(withServer ? { guildId: entryGuildId, guildImageUrl: entryGuildImageUrl, guildFrame: entryGuildFrame } : {})
                })],
                `profiletheme-${userId}.json`,
                { type: "application/json" }
            );
            if (file.size > 9.5 * 1024 * 1024) throw new Error("the pictures are too big to send together (about 7 MB in total, or send them one at a time)");
            const { body } = await RestAPI.post({
                url: `/channels/${MARIE_CHANNEL_ID}/attachments`,
                body: { files: [{ filename: file.name, file_size: file.size, id: "0" }] }
            });
            const slot = body?.attachments?.[0];
            if (!slot?.upload_url) throw new Error("no upload slot");
            const put = await fetch(slot.upload_url, { method: "PUT", body: file });
            if (!put.ok) throw new Error(`upload ${put.status}`);
            await RestAPI.post({
                url: `/channels/${MARIE_CHANNEL_ID}/messages`,
                body: {
                    content: "",
                    nonce: SnowflakeUtils.fromTimestamp(Date.now()),
                    attachments: [{ id: "0", filename: file.name, uploaded_filename: slot.upload_filename }]
                }
            });
            showToast("Sent to Marie - she answers in #callie and everyone sees it in a minute or so.", Toasts.Type.SUCCESS);
        } catch (e) {
            console.error("[ProfileTheme] couldn't send to Marie", e);
            showToast(`Couldn't reach Marie: ${String((e as Error)?.message ?? e)}`, Toasts.Type.FAILURE);
        } finally {
            setPublishing(false);
        }
    };

    const publishCurrentViaMarie = () => {
        const userId = cleanUserId(targetUserId) || RYDER_USER_ID;
        return publishViaMarie(userId, cleanImageUrl(publicImageUrl) || cleanImageUrl(imageUrl), cleanUserId(guildId), cleanImageUrl(guildImageUrl), frame, guildFrame);
    };

    const saveCurrentToList = async () => {
        const userId = cleanUserId(targetUserId) || RYDER_USER_ID;
        const entryImageUrl = cleanImageUrl(publicImageUrl) || cleanImageUrl(imageUrl);

        const entryGuildId = cleanUserId(guildId);
        const entryGuildImageUrl = cleanImageUrl(guildImageUrl);

        // a picture for one server alone is a valid entry (the public picture stays as published)
        if (!entryImageUrl && !(entryGuildId && entryGuildImageUrl)) {
            showToast("Set an image first.", Toasts.Type.FAILURE);
            return;
        }

        const existing = savedTargets.find(entry => entry.userId === userId);
        const nextEntry: LocalProfileThemeEntry = {
            id: existing?.id ?? `profile-theme-${Date.now().toString(36)}`,
            userId,
            imageUrl: entryImageUrl,
            ...(frame ? { frame } : {}),
            ...(entryGuildId && entryGuildImageUrl ? { guildId: entryGuildId, guildImageUrl: entryGuildImageUrl, ...(guildFrame ? { guildFrame } : {}) } : {})
        };
        const next = existing
            ? savedTargets.map(entry => entry.id === existing.id ? nextEntry : entry)
            : [...savedTargets, nextEntry];

        await writeLocalProfileThemeEntries(next);
        setSavedTargets(next);
        showToast(existing ? "Saved entry updated." : "Added to your saved list.", Toasts.Type.SUCCESS);
    };

    const loadEntryIntoForm = (entry: LocalProfileThemeEntry) => {
        setTargetUserId(entry.userId);
        setPublicImageUrl(entry.imageUrl);
        setImageUrl(entry.imageUrl);
        setGuildId(entry.guildId ?? "");
        setGuildImageUrl(entry.guildImageUrl ?? "");
        setFrame(cleanFrame(entry.frame));
        setGuildFrame(cleanFrame(entry.guildFrame));
    };

    const deleteSavedEntry = async (id: string) => {
        const next = savedTargets.filter(entry => entry.id !== id);
        await writeLocalProfileThemeEntries(next);
        setSavedTargets(next);
        showToast("Removed from your saved list.", Toasts.Type.MESSAGE);
    };

    const copySavedEntryPublishCode = async (entry: LocalProfileThemeEntry) => {
        downloadPublishCode(entry.userId, entry.imageUrl, entry.guildId ?? "", entry.guildImageUrl ?? "", cleanFrame(entry.frame), cleanFrame(entry.guildFrame));
    };

    const previewVars = {
        "--o2-profile-theme-settings-preview-opacity": brightness
    } as React.CSSProperties;

    // the zoom / position editor (drag the picture, zoom with the slider)
    const adjustPublic = () => {
        const url = cleanImageUrl(publicImageUrl) || cleanImageUrl(imageUrl) || getRemoteProfileThemeUrl(cleanUserId(targetUserId) || RYDER_USER_ID);
        if (!url) {
            showToast("Set an image first.", Toasts.Type.FAILURE);
            return;
        }
        openFrameEditor({
            title: "Adjust the public picture",
            imageUrl: url,
            frame,
            brightness,
            onSave: next => {
                setFrame(next);
                settings.store.frame = frameToJson(next);
                applyProfileTheme();
                showToast("Picture position saved.", Toasts.Type.SUCCESS);
            }
        });
    };
    const adjustServer = () => {
        const url = cleanImageUrl(guildImageUrl);
        if (!url) {
            showToast("Set the server image first.", Toasts.Type.FAILURE);
            return;
        }
        openFrameEditor({
            title: "Adjust the server picture",
            imageUrl: url,
            frame: guildFrame,
            brightness,
            onSave: next => {
                setGuildFrame(next);
                settings.store.guildFrame = frameToJson(next);
                applyProfileTheme();
                showToast("Picture position saved.", Toasts.Type.SUCCESS);
            }
        });
    };

    const guildOptions = React.useMemo(() => [
        { label: "No server picture", value: NO_SERVER },
        ...Object.values(GuildStore.getGuilds() as Record<string, { id: string; name: string; }>)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(g => ({ label: g.name, value: g.id }))
    ], []);

    return (
        <Forms.FormSection className="o2-profile-theme-settings">
            <Forms.FormTitle tag="h3">Profile Theme</Forms.FormTitle>
            <Forms.FormText>
                Set a 300x466-style profile background image or GIF for selected Discord profiles. Cards can grow much taller than that (lots of role badges, etc) - the image pins to the top instead of stretching.
            </Forms.FormText>

            {/* with a server picked, the picture for it is the Server Image below; this local preview would only get in the way */}
            {!guildId && (
                <>
                    <Forms.FormTitle tag="h5">Image</Forms.FormTitle>
                    <div className="o2-profile-theme-row">
                        <TextInput
                            value={imageUrl}
                            onChange={setImageUrl}
                            placeholder="Image or GIF URL"
                        />
                        <Button onClick={chooseImage}>Choose Image</Button>
                    </div>
                </>
            )}

            <Forms.FormTitle tag="h5">Public Target</Forms.FormTitle>
            <div className="o2-profile-theme-row">
                <TextInput
                    value={targetUserId}
                    onChange={setTargetUserId}
                    placeholder="Discord user ID"
                />
                <Button
                    onClick={() => {
                        const me = UserStore.getCurrentUser();
                        if (!me?.id) return;
                        setTargetUserId(me.id);
                    }}
                >
                    Use My ID
                </Button>
            </div>

            <Forms.FormTitle tag="h5">Public Image</Forms.FormTitle>
            <div className="o2-profile-theme-row">
                <TextInput
                    value={publicImageUrl}
                    onChange={setPublicImageUrl}
                    placeholder={guildId ? "Public picture (leave empty to keep the published one)" : "Image or GIF URL for the target ID"}
                />
                <Button
                    onClick={() => {
                        setPublicImageUrl(imageUrl);
                        save(imageUrl, targetUserId, imageUrl);
                    }}
                >
                    Use Image
                </Button>
                <Button onClick={adjustPublic}>Adjust</Button>
            </div>

            <Forms.FormTitle tag="h5">Server</Forms.FormTitle>
            <SearchableSelect
                placeholder="No server picture"
                maxVisibleItems={7}
                options={guildOptions}
                value={guildId || NO_SERVER}
                onChange={(v: string) => setGuildId(v === NO_SERVER ? "" : v)}
                closeOnSelect
            />

            {guildId && (
                <>
                    <Forms.FormTitle tag="h5" className={Margins.top16}>Server Image</Forms.FormTitle>
                    <div className="o2-profile-theme-row">
                        <TextInput
                            value={guildImageUrl}
                            onChange={setGuildImageUrl}
                            placeholder="Image or GIF URL, only for this server"
                        />
                        <Button
                            onClick={async () => {
                                const picked = await pickLocalImage();
                                if (!picked) return;
                                setGuildImageUrl(picked);
                                setGuildFrame(null);
                                save(imageUrl, targetUserId, publicImageUrl, guildId, picked, frame, null);
                            }}
                        >
                            Choose Image
                        </Button>
                        <Button onClick={adjustServer}>Adjust</Button>
                    </div>
                </>
            )}
            <Forms.FormText className={Margins.top8}>
                {guildId
                    ? "Inside this server the Server Image shows; in every other server (and DMs) the Public Image shows - or the one already published for you if the Public Image is empty."
                    : "Pick a server to give it a picture of its own. Without one, the Public Image shows everywhere."}
            </Forms.FormText>

            <Forms.FormTitle tag="h5" className={Margins.top16}>Brightness (your own preview)</Forms.FormTitle>
            <Slider
                initialValue={brightness}
                minValue={0.1}
                maxValue={1}
                markers={[0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]}
                stickToMarkers={false}
                onValueChange={value => {
                    setBrightness(value);
                    settings.store.brightness = value;
                    refreshProfileTheme();
                }}
                onValueRender={value => `${Math.round(value * 100)}%`}
            />

            <div className="o2-profile-theme-actions">
                <Button onClick={() => save()}>Apply</Button>
                <Button color={Button.Colors.BRAND} disabled={publishing} onClick={publishCurrentViaMarie}>Publish via Marie</Button>
                <Button onClick={copyPublishCode}>Copy Publish Code</Button>
                <Button color={Button.Colors.GREEN} onClick={saveCurrentToList}>Save to List</Button>
                <Button color={Button.Colors.RED} onClick={clear}>Clear</Button>
            </div>

            <Forms.FormTitle tag="h5" className={Margins.top8}>Preview 300x466</Forms.FormTitle>
            <div className="o2-profile-theme-preview" style={previewVars}>
                <div className="o2-profile-theme-preview-image" ref={previewImageRef} />
                {!imageUrl && !guildImageUrl && <div className="o2-profile-theme-preview-empty">No image selected</div>}
                <div className="o2-profile-theme-preview-card">
                    <div className="o2-profile-theme-preview-name">o2 Profile</div>
                    <div className="o2-profile-theme-preview-subtitle">
                        {Math.round(brightness * 100)}% brightness
                    </div>
                </div>
            </div>

            <Forms.FormTitle tag="h5" className={Margins.top8}>Saved Profile Images</Forms.FormTitle>
            <Forms.FormText>
                People you've added an image for. "Load" fills the fields above so you can tweak or
                republish; "Copy Code" grabs that entry's publish code directly.
            </Forms.FormText>
            <div className="o2-profile-theme-saved-list">
                {savedTargets.length === 0 && (
                    <Forms.FormText className="o2-profile-theme-saved-empty">Nothing saved yet.</Forms.FormText>
                )}
                {savedTargets.map(entry => (
                    <div className="o2-profile-theme-saved-item" key={entry.id}>
                        <img src={entry.imageUrl || entry.guildImageUrl} alt="" />
                        <div className="o2-profile-theme-saved-meta">
                            <strong>{entry.userId}</strong>
                            {entry.guildId && entry.guildImageUrl && <span> · + {GuildStore.getGuild?.(entry.guildId)?.name ?? entry.guildId}</span>}
                        </div>
                        <Button size={Button.Sizes.SMALL} color={Button.Colors.BRAND} onClick={() => publishViaMarie(entry.userId, entry.imageUrl, entry.guildId ?? "", entry.guildImageUrl ?? "", cleanFrame(entry.frame), cleanFrame(entry.guildFrame))}>Publish</Button>
                        <Button size={Button.Sizes.SMALL} onClick={() => loadEntryIntoForm(entry)}>Load</Button>
                        <Button size={Button.Sizes.SMALL} onClick={() => copySavedEntryPublishCode(entry)}>Copy Code</Button>
                        <Button size={Button.Sizes.SMALL} color={Button.Colors.RED} onClick={() => deleteSavedEntry(entry.id)}>Delete</Button>
                    </div>
                ))}
            </div>
        </Forms.FormSection>
    );
}

function ProfileThemeSettings() {
    return isDebugOwner() ? <DebugProfileThemeSettings /> : <PublicProfileThemeSettings />;
}

const settings = definePluginSettings({
    targetUserId: {
        type: OptionType.STRING,
        description: "Discord user ID that receives the public ProfileTheme image",
        default: RYDER_USER_ID,
        hidden: true,
        onChange: applyProfileTheme
    },
    targetGuildId: {
        type: OptionType.STRING,
        description: "Server that gets its own ProfileTheme image for the target ID (empty = none)",
        default: "",
        hidden: true,
        onChange: applyProfileTheme
    },
    guildImageUrl: {
        type: OptionType.STRING,
        description: "ProfileTheme image that replaces the public one inside that server",
        default: "",
        hidden: true,
        onChange: applyProfileTheme
    },
    frame: {
        type: OptionType.STRING,
        description: "Zoom / position of the public ProfileTheme image (JSON, empty = normal)",
        default: "",
        hidden: true,
        onChange: applyProfileTheme
    },
    guildFrame: {
        type: OptionType.STRING,
        description: "Zoom / position of the server ProfileTheme image (JSON, empty = normal)",
        default: "",
        hidden: true,
        onChange: applyProfileTheme
    },
    imageUrl: {
        type: OptionType.STRING,
        description: "Local ProfileTheme image or GIF URL",
        default: "",
        hidden: true,
        onChange: applyProfileTheme
    },
    publicImageUrl: {
        type: OptionType.STRING,
        description: "Public ProfileTheme image or GIF URL for the target ID",
        default: "",
        hidden: true,
        onChange: applyProfileTheme
    },
    brightness: {
        type: OptionType.SLIDER,
        description: "ProfileTheme image brightness",
        markers: [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1],
        default: 0.6,
        stickToMarkers: false,
        hidden: true,
        onChange: refreshProfileTheme
    },
    manager: {
        type: OptionType.COMPONENT,
        description: "",
        component: ProfileThemeSettings
    }
});

export default definePlugin({
    name: "ProfileTheme",
    description: "Adds a decorative background image to selected Discord profiles across o2cord.",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.Ryder],
    // Hidden from the plugin list for everyone, including Ryder - reach its
    // settings via the debug o2 tab's managed plugins list instead. Public
    // users turn it on/off through the ProfileImages plugin, which depends
    // on this one.
    hidden: true,
    enabledByDefault: false,
    settings,
    startAt: StartAt.DOMContentLoaded,
    start: applyProfileTheme,
    stop: removeProfileTheme
});
