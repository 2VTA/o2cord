/*
 * o2cord local debug tools
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { Settings, useSettings } from "@api/Settings";
import { SettingsTab, wrapTab } from "@components/settings/tabs/BaseTab";
import { openPluginModal } from "@components/settings/tabs/plugins/PluginModal";
import { copyWithToast } from "@utils/discord";
import { Margins } from "@utils/margins";
import {
    O2_LOCAL_BADGES_KEY,
    O2_LOCAL_BADGES_UPDATED_EVENT,
    O2LocalBadge
} from "@utils/o2BadgePresets";
import {
    O2_LOCAL_NAMEPLATES_KEY,
    O2_LOCAL_NAMEPLATES_UPDATED_EVENT,
    O2LocalNameplate
} from "@utils/o2NameplatePresets";
import {
    cleanO2NitroServerImageUrl,
    cleanO2NitroServerRoleId,
    O2_NITROSERVER_LOCAL_ROLE_ICONS_KEY,
    O2_NITROSERVER_LOCAL_ROLE_ICONS_UPDATED_EVENT,
    O2LocalNitroServerRoleIcon
} from "@utils/o2NitroServer";
import {
    cleanO2Ussro2ImageUrl,
    cleanO2Ussro2UserId,
    O2_USSRO2_LOCAL_BACKGROUNDS_KEY,
    O2_USSRO2_LOCAL_BACKGROUNDS_UPDATED_EVENT,
    O2LocalUssro2Background
} from "@utils/o2Ussro2";
import { DEBUG_ACCESS_UPDATED_EVENT, getDebugAccessList, isRealDebugOwner, canUseFakeDM } from "@utils/o2Debug";
import { relaunch } from "@utils/native";
import { getOwnProfileFrame, PROFILE_FRAMES, type ProfileFrameId, setOwnProfileFrame } from "@utils/o2ProfileFrame";
import {
    addTestingPlugin,
    getHiddenPlugins,
    getPublishedPlugins,
    getTestingPlugins,
    isLoadedExtraPlugin,
    O2_EXTRA_PLUGINS_UPDATED_EVENT,
    O2ExtraPlugin,
    PLUGIN_TEMPLATE,
    removeTestingPlugin,
    setPluginHidden
} from "@utils/o2TestPlugins";
import { chooseFile, saveFile } from "@utils/web";
import { Button, Forms, React, RestAPI, TextInput, UserStore, useState } from "@webpack/common";

import Plugins from "~plugins";

import "./styles.css";

type LocalBadge = O2LocalBadge;
type LocalNameplate = O2LocalNameplate;
type LocalUssro2Background = O2LocalUssro2Background;
type LocalNitroServerRoleIcon = O2LocalNitroServerRoleIcon;

interface ManagedPlugin {
    name: string;
    description: string;
}

const BADGES_KEY = O2_LOCAL_BADGES_KEY;
const BADGES_EVENT = O2_LOCAL_BADGES_UPDATED_EVENT;
const SHOW_ADD_BADGE_FEATURE = true;

const NAMEPLATES_KEY = O2_LOCAL_NAMEPLATES_KEY;
const NAMEPLATES_EVENT = O2_LOCAL_NAMEPLATES_UPDATED_EVENT;
const SHOW_ADD_NAMEPLATE_FEATURE = true;

const USSRO2_KEY = O2_USSRO2_LOCAL_BACKGROUNDS_KEY;
const USSRO2_EVENT = O2_USSRO2_LOCAL_BACKGROUNDS_UPDATED_EVENT;
const SHOW_USSRO2_FEATURE = true;

const NITROSERVER_KEY = O2_NITROSERVER_LOCAL_ROLE_ICONS_KEY;
const NITROSERVER_EVENT = O2_NITROSERVER_LOCAL_ROLE_ICONS_UPDATED_EVENT;
const SHOW_NITROSERVER_FEATURE = true;

// #callie in the o2cord server - where Callie listens for -debug-access
const CALLIE_CHANNEL_ID = "1538034368751083550";

const MANAGED_PLUGINS: ManagedPlugin[] = [
    // only in the private build: the public file must not even name them
    ...(O2CORD_DEBUG ? [
        {
            name: "ServerCloner",
            description: "Clone server roles, channels, permissions, icon, and emojis without token or relay sending"
        },
        {
            name: "FakeVoice",
            description: "Debug-only fake mute and fake deafen controls"
        },
        {
            name: "FastDeleteChannels",
            description: "Hold the key combo (Ctrl+Shift+Z by default) to show a trash icon on channels you can manage, click it to delete the channel"
        },
        {
            name: "BackgroundMusic",
            description: "Ryder only: plays a song in the background (YouTube link, audio link or a file on this PC) - the music note in the top bar"
        }
    ] : []),
    {
        name: "FakeDM",
        description: "Button in the text bar: put fake local messages (or a fake call) into a DM or group DM - only you see them"
    },
    {
        name: "PictureRequest",
        description: "Right-click someone > Picture request: send them a new picture or banner to accept"
    }
];

function readLocalJson<T>(key: string, fallback: T): T {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) as T : fallback;
    } catch {
        return fallback;
    }
}

async function readStoredJson<T>(key: string, fallback: T): Promise<T> {
    try {
        const stored = await DataStore.get<T>(key);
        if (stored != null) return stored;
    } catch { }

    return readLocalJson(key, fallback);
}

async function writeStoredJson(key: string, value: unknown) {
    let saved = false;

    try {
        localStorage.setItem(key, JSON.stringify(value));
        saved = true;
    } catch { }

    try {
        await DataStore.set(key, value);
        saved = true;
    } catch { }

    if (!saved) throw new Error("Could not write debug settings.");

    if (key === BADGES_KEY)
        window.dispatchEvent(new CustomEvent(BADGES_EVENT, { detail: value }));
    if (key === NAMEPLATES_KEY)
        window.dispatchEvent(new CustomEvent(NAMEPLATES_EVENT, { detail: value }));
    if (key === USSRO2_KEY)
        window.dispatchEvent(new CustomEvent(USSRO2_EVENT, { detail: value }));
    if (key === NITROSERVER_KEY)
        window.dispatchEvent(new CustomEvent(NITROSERVER_EVENT, { detail: value }));
}

function makeBadgeId() {
    return "badge-" + Date.now().toString(36);
}

function makeNameplateId() {
    return "nameplate-" + Date.now().toString(36);
}

function makeUssro2Id() {
    return "ussro2-" + Date.now().toString(36);
}

function makeNitroServerId() {
    return "nitroserver-" + Date.now().toString(36);
}

/** Posts a message with one file to #callie (Discord's upload slot, like any attachment). */
async function postFileToCallie(content: string, file: File) {
    const { body } = await RestAPI.post({
        url: `/channels/${CALLIE_CHANNEL_ID}/attachments`,
        body: { files: [{ filename: file.name, file_size: file.size, id: "0" }] }
    });
    const slot = body?.attachments?.[0];
    if (!slot?.upload_url) throw new Error("no upload slot");
    const put = await fetch(slot.upload_url, { method: "PUT", body: file });
    if (!put.ok) throw new Error(`upload ${put.status}`);
    await RestAPI.post({
        url: `/channels/${CALLIE_CHANNEL_ID}/messages`,
        body: { content, attachments: [{ id: "0", filename: file.name, uploaded_filename: slot.upload_filename }] }
    });
}

function dataUrlToFile(dataUrl: string, filename: string): File | null {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
    if (!match) return null;

    const [, mimeType, base64] = match;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    return new File([bytes], filename, { type: mimeType });
}

function extensionForMime(mimeType: string) {
    if (mimeType === "video/webm") return "webm";
    if (mimeType === "video/mp4") return "mp4";
    if (mimeType === "image/png") return "png";
    if (mimeType === "image/jpeg") return "jpg";
    if (mimeType === "image/webp") return "webp";
    if (mimeType === "image/gif") return "gif";
    return "bin";
}

function isVideoDataUrl(dataUrl: string) {
    return dataUrl.startsWith("data:video/");
}

function normalizeBadgeSize(size: string | number | undefined) {
    const parsed = typeof size === "number" ? size : Number(size);
    if (!Number.isFinite(parsed)) return 22;

    return Math.min(40, Math.max(14, Math.round(parsed)));
}

function normalizeBadgeLink(value: string) {
    const link = value.trim();
    if (!link) return undefined;

    try {
        const { protocol } = new URL(link);
        return protocol === "http:" || protocol === "https:" ? link : undefined;
    } catch {
        return undefined;
    }
}

function getPublicBadgePayload(badge: LocalBadge) {
    return {
        badges: [{
            id: badge.id,
            userId: badge.userId,
            name: badge.name,
            image: badge.image,
            size: normalizeBadgeSize(badge.size),
            link: badge.link,
            enabled: badge.enabled !== false
        }]
    };
}

function fileToDataUrl(file: File) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error);
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(file);
    });
}

// Discord's real nameplate slot renders with object-fit:contain, right-aligned,
// inside a box that's ~5.33:1 wide (measured live off the actual rendered
// element: 224x42 / 309x58 boxes, both ~320:60). A portrait/square source
// photo contains down to a narrow sliver at the box's right edge - exactly
// where the nameplate's own built-in left-fade mask sits, so it reads as
// half-faded and "not open" instead of filling the banner like a real
// nameplate asset does. Center-cropping to that aspect first (like a cover
// photo) makes it fill the box the same way a real nameplate does.
const NAMEPLATE_ASPECT = 320 / 60;
const NAMEPLATE_MAX_WIDTH = 960;

function loadImageElement(dataUrl: string) {
    return new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Could not read that image."));
        img.src = dataUrl;
    });
}

async function cropImageToNameplateAspect(dataUrl: string): Promise<string> {
    const img = await loadImageElement(dataUrl);

    let cropW = img.width, cropH = img.height, cropX = 0, cropY = 0;
    if (img.width / img.height > NAMEPLATE_ASPECT) {
        cropW = Math.round(img.height * NAMEPLATE_ASPECT);
        cropX = Math.round((img.width - cropW) / 2);
    } else {
        cropH = Math.round(img.width / NAMEPLATE_ASPECT);
        cropY = Math.round((img.height - cropH) / 2);
    }

    const outW = Math.min(NAMEPLATE_MAX_WIDTH, cropW);
    const outH = Math.round(outW / NAMEPLATE_ASPECT);

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;

    ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

    // The account panel's nameplate slot reserves a fixed gap on the left for
    // the avatar circle to sit in, but (unlike the member list, which gets
    // Discord's own left-fade mask automatically) doesn't fade the image into
    // that gap itself - a busy photo starting at full opacity right at the
    // gap's edge reads as an abrupt seam instead of flowing out from behind
    // the avatar. Baking the same kind of fade into our own image (alpha,
    // not color, so it blends into any theme) fixes every surface at once,
    // native mask or not.
    const fade = ctx.createLinearGradient(0, 0, outW, 0);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(0.35, "rgba(0,0,0,1)");
    fade.addColorStop(1, "rgba(0,0,0,1)");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, outW, outH);
    ctx.globalCompositeOperation = "source-over";

    return canvas.toDataURL("image/png");
}

type ActiveSettingsModal = "badge" | "nameplate" | "ussro2" | "nitroserver" | null;

function DebugO2Tab() {
    const [badges, setBadges] = useState<LocalBadge[]>([]);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [userId, setUserId] = useState(() => UserStore.getCurrentUser()?.id ?? "");
    const [badgeName, setBadgeName] = useState("");
    const [badgeImage, setBadgeImage] = useState("");
    const [badgeSize, setBadgeSize] = useState("22");
    const [badgeLink, setBadgeLink] = useState("");
    const [saveStatus, setSaveStatus] = useState("");
    const [pluginStatus, setPluginStatus] = useState("");
    const [activeSettingsModal, setActiveSettingsModal] = useState<ActiveSettingsModal>(null);
    const settings = useSettings(["plugins.*"]);

    const [nameplates, setNameplates] = useState<LocalNameplate[]>([]);
    const [editingNameplateId, setEditingNameplateId] = useState<string | null>(null);
    const [nameplateUserId, setNameplateUserId] = useState(() => UserStore.getCurrentUser()?.id ?? "");
    const [nameplateVideo, setNameplateVideo] = useState("");
    const [nameplateStatus, setNameplateStatus] = useState("");

    const [ussro2Backgrounds, setUssro2Backgrounds] = useState<LocalUssro2Background[]>([]);
    const [editingUssro2Id, setEditingUssro2Id] = useState<string | null>(null);
    const [ussro2UserId, setUssro2UserId] = useState(() => UserStore.getCurrentUser()?.id ?? "");
    const [ussro2Image, setUssro2Image] = useState("");
    const [ussro2Status, setUssro2Status] = useState("");

    const [nitroServerIcons, setNitroServerIcons] = useState<LocalNitroServerRoleIcon[]>([]);
    const [editingNitroServerId, setEditingNitroServerId] = useState<string | null>(null);
    const [nitroServerRoleId, setNitroServerRoleId] = useState("");
    const [nitroServerImage, setNitroServerImage] = useState("");
    const [nitroServerStatus, setNitroServerStatus] = useState("");

    React.useEffect(() => {
        let cancelled = false;

        readStoredJson<LocalBadge[]>(BADGES_KEY, []).then(savedBadges => {
            if (cancelled) return;
            const nextBadges = Array.isArray(savedBadges) ? savedBadges : [];
            setBadges(nextBadges);
            window.dispatchEvent(new CustomEvent(BADGES_EVENT, { detail: nextBadges }));
        });

        readStoredJson<LocalNameplate[]>(NAMEPLATES_KEY, []).then(savedNameplates => {
            if (cancelled) return;
            const nextNameplates = Array.isArray(savedNameplates) ? savedNameplates : [];
            setNameplates(nextNameplates);
            window.dispatchEvent(new CustomEvent(NAMEPLATES_EVENT, { detail: nextNameplates }));
        });

        readStoredJson<LocalUssro2Background[]>(USSRO2_KEY, []).then(savedBackgrounds => {
            if (cancelled) return;
            const nextBackgrounds = Array.isArray(savedBackgrounds) ? savedBackgrounds : [];
            setUssro2Backgrounds(nextBackgrounds);
            window.dispatchEvent(new CustomEvent(USSRO2_EVENT, { detail: nextBackgrounds }));
        });

        readStoredJson<LocalNitroServerRoleIcon[]>(NITROSERVER_KEY, []).then(savedIcons => {
            if (cancelled) return;
            const nextIcons = Array.isArray(savedIcons) ? savedIcons : [];
            setNitroServerIcons(nextIcons);
            window.dispatchEvent(new CustomEvent(NITROSERVER_EVENT, { detail: nextIcons }));
        });

        return () => {
            cancelled = true;
        };
    }, []);

    function resetBadgeForm() {
        const currentUserId = UserStore.getCurrentUser()?.id ?? "";
        setEditingId(null);
        setUserId(currentUserId);
        setBadgeName("");
        setBadgeImage("");
        setBadgeSize("22");
        setBadgeLink("");
    }

    async function saveBadge() {
        const targetUserId = userId.trim() || (UserStore.getCurrentUser()?.id ?? "");
        const targetBadgeName = badgeName.trim() || "Custom Badge";
        const targetBadgeImage = badgeImage.trim();

        if (!targetUserId || !targetBadgeImage) {
            setSaveStatus("Add a Discord user ID and choose a badge image first.");
            return;
        }

        const existingBadge = editingId ? badges.find(badge => badge.id === editingId) : undefined;
        const nextBadge: LocalBadge = {
            id: editingId ?? makeBadgeId(),
            userId: targetUserId,
            name: targetBadgeName,
            image: targetBadgeImage,
            size: normalizeBadgeSize(badgeSize),
            link: normalizeBadgeLink(badgeLink),
            enabled: existingBadge?.enabled ?? true
        };

        const next = editingId
            ? badges.map(badge => badge.id === editingId ? nextBadge : badge)
            : [...badges, nextBadge];

        try {
            await writeStoredJson(BADGES_KEY, next);
            setBadges(next);
            setSaveStatus("Badge saved. Reopen that user's profile to refresh the badge row.");
            resetBadgeForm();
        } catch (e) {
            setSaveStatus(`Save failed: ${String(e)}`);
        }
    }

    async function toggleBadgeEnabled(id: string, enabled: boolean) {
        const next = badges.map(badge => badge.id === id ? { ...badge, enabled } : badge);

        try {
            await writeStoredJson(BADGES_KEY, next);
            setBadges(next);
        } catch (e) {
            setSaveStatus(`Update failed: ${String(e)}`);
        }
    }

    function useMyId() {
        const currentUserId = UserStore.getCurrentUser()?.id;
        if (currentUserId) setUserId(currentUserId);
    }

    function editBadge(badge: LocalBadge) {
        setEditingId(badge.id);
        setUserId(badge.userId);
        setBadgeName(badge.name);
        setBadgeImage(badge.image);
        setBadgeSize(String(normalizeBadgeSize(badge.size)));
        setBadgeLink(badge.link ?? "");
        setActiveSettingsModal("badge");
    }

    async function deleteBadge(id: string) {
        const next = badges.filter(badge => badge.id !== id);

        try {
            await writeStoredJson(BADGES_KEY, next);
            setBadges(next);
            setSaveStatus("Badge deleted.");
            if (editingId === id) resetBadgeForm();
        } catch (e) {
            setSaveStatus(`Delete failed: ${String(e)}`);
        }
    }

    async function chooseImage() {
        const file = await chooseFile("image/png,image/jpeg,image/webp,image/gif,image/svg+xml");
        if (!file) return;

        return fileToDataUrl(file);
    }

    async function chooseBadgeImage() {
        const image = await chooseImage();
        if (!image) return;

        setBadgeImage(image);
        if (!userId.trim()) setUserId(UserStore.getCurrentUser()?.id ?? "");
        if (!badgeName.trim()) setBadgeName("Custom Badge");
        setSaveStatus("Image selected. Press Save Badge to apply it.");
    }

    function downloadPublicBadgeJson() {
        const existingBadge = editingId ? badges.find(badge => badge.id === editingId) : undefined;
        const nextBadge: LocalBadge = {
            id: editingId ?? makeBadgeId(),
            userId: userId.trim() || (UserStore.getCurrentUser()?.id ?? ""),
            name: badgeName.trim() || "Custom Badge",
            image: badgeImage.trim(),
            size: normalizeBadgeSize(badgeSize),
            link: normalizeBadgeLink(badgeLink),
            enabled: existingBadge?.enabled ?? true
        };

        if (!nextBadge.userId || !nextBadge.image) {
            setSaveStatus("Add a Discord user ID and badge image first.");
            return;
        }

        const json = JSON.stringify(getPublicBadgePayload(nextBadge), null, 2);
        saveFile(new File([json], `o2cord-badge-${nextBadge.userId}.txt`, { type: "text/plain" }));
        setSaveStatus("Saved to your Downloads folder. Attach it to /add-badge in Discord.");
    }

    function resetNameplateForm() {
        const currentUserId = UserStore.getCurrentUser()?.id ?? "";
        setEditingNameplateId(null);
        setNameplateUserId(currentUserId);
        setNameplateVideo("");
    }

    async function saveNameplate() {
        const targetUserId = nameplateUserId.trim() || (UserStore.getCurrentUser()?.id ?? "");
        const targetVideo = nameplateVideo.trim();

        if (!targetUserId || !targetVideo) {
            setNameplateStatus("Add a Discord user ID and choose a video or image first.");
            return;
        }

        const nextNameplate: LocalNameplate = {
            id: editingNameplateId ?? makeNameplateId(),
            userId: targetUserId,
            videoUrl: targetVideo
        };

        const next = editingNameplateId
            ? nameplates.map(entry => entry.id === editingNameplateId ? nextNameplate : entry)
            : [...nameplates, nextNameplate];

        try {
            await writeStoredJson(NAMEPLATES_KEY, next);
            setNameplates(next);
            setNameplateStatus("Saved. Previews on your own client immediately - switch servers or scroll the member list to see it.");
            resetNameplateForm();
        } catch (e) {
            setNameplateStatus(`Save failed: ${String(e)}`);
        }
    }

    function useMyIdForNameplate() {
        const currentUserId = UserStore.getCurrentUser()?.id;
        if (currentUserId) setNameplateUserId(currentUserId);
    }

    function editNameplate(entry: LocalNameplate) {
        setEditingNameplateId(entry.id);
        setNameplateUserId(entry.userId);
        setNameplateVideo(entry.videoUrl);
        setActiveSettingsModal("nameplate");
    }

    async function deleteNameplate(id: string) {
        const next = nameplates.filter(entry => entry.id !== id);

        try {
            await writeStoredJson(NAMEPLATES_KEY, next);
            setNameplates(next);
            setNameplateStatus("Nameplate deleted.");
            if (editingNameplateId === id) resetNameplateForm();
        } catch (e) {
            setNameplateStatus(`Delete failed: ${String(e)}`);
        }
    }

    async function chooseNameplateVideo() {
        const file = await chooseFile("video/webm,video/mp4,image/png,image/jpeg,image/webp,image/gif");
        if (!file) return;

        let dataUrl = await fileToDataUrl(file);
        let status = "Selected. Press Save to preview it, or download it to publish for everyone.";

        // Only static (non-animated) images go through the crop here - videos
        // render through our own fixed-aspect CSS overlay instead, and a GIF's
        // frames can't be canvas-cropped without losing the animation. A GIF
        // is cropped + faded by Callie when it is published instead.
        if (file.type === "image/gif")
            status = "GIF selected. This preview shows it as it is - Callie crops and fades it into a nameplate (still animated) when you publish it.";
        if (file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/webp") {
            try {
                dataUrl = await cropImageToNameplateAspect(dataUrl);
            } catch {
                status = "Selected, but couldn't auto-crop it to the nameplate shape - it may look small or off-center.";
            }
        }

        setNameplateVideo(dataUrl);
        if (!nameplateUserId.trim()) setNameplateUserId(UserStore.getCurrentUser()?.id ?? "");
        setNameplateStatus(status);
    }

    function downloadNameplateVideoFile() {
        const targetUserId = nameplateUserId.trim() || (UserStore.getCurrentUser()?.id ?? "");
        if (!targetUserId || !nameplateVideo) {
            setNameplateStatus("Add a Discord user ID and choose a video or image first.");
            return;
        }

        const mimeMatch = nameplateVideo.match(/^data:([^;]+);/);
        const ext = extensionForMime(mimeMatch?.[1] ?? "");
        const file = dataUrlToFile(nameplateVideo, `o2cord-nameplate-${targetUserId}.${ext}`);
        if (!file) {
            setNameplateStatus("Could not read that file.");
            return;
        }

        saveFile(file);
        setNameplateStatus(`Video saved to your Downloads folder. Attach it with: -nameplate ${targetUserId}`);
    }

    async function saveAndDownloadNameplate() {
        // Download first - it reads the current form state, which
        // saveNameplate() clears afterwards via resetNameplateForm().
        downloadNameplateVideoFile();
        await saveNameplate();
    }

    function resetUssro2Form() {
        const currentUserId = UserStore.getCurrentUser()?.id ?? "";
        setEditingUssro2Id(null);
        setUssro2UserId(currentUserId);
        setUssro2Image("");
    }

    function buildUssro2PublishJson(entry?: LocalUssro2Background) {
        const targetUserId = cleanO2Ussro2UserId(entry?.userId ?? ussro2UserId);
        const targetImage = cleanO2Ussro2ImageUrl(entry?.imageUrl ?? ussro2Image);

        if (!targetUserId || !targetImage)
            return null;

        return JSON.stringify({ users: { [targetUserId]: targetImage } }, null, 4);
    }

    async function saveUssro2Background() {
        const targetUserId = cleanO2Ussro2UserId(ussro2UserId);
        const targetImage = cleanO2Ussro2ImageUrl(ussro2Image);

        if (!targetUserId || !targetImage) {
            setUssro2Status("Add a Discord user ID and choose an image or GIF first.");
            return;
        }

        const existing = editingUssro2Id
            ? ussro2Backgrounds.find(entry => entry.id === editingUssro2Id)
            : undefined;
        const nextEntry: LocalUssro2Background = {
            id: editingUssro2Id ?? makeUssro2Id(),
            userId: targetUserId,
            imageUrl: targetImage,
            enabled: existing?.enabled ?? true
        };

        const next = editingUssro2Id
            ? ussro2Backgrounds.map(entry => entry.id === editingUssro2Id ? nextEntry : entry)
            : [...ussro2Backgrounds, nextEntry];

        try {
            await writeStoredJson(USSRO2_KEY, next);
            setUssro2Backgrounds(next);
            setUssro2Status("ussro2 saved locally. Reopen that profile or voice tile to refresh.");
            resetUssro2Form();
        } catch (e) {
            setUssro2Status(`Save failed: ${String(e)}`);
        }
    }

    async function toggleUssro2Enabled(id: string, enabled: boolean) {
        const next = ussro2Backgrounds.map(entry => entry.id === id ? { ...entry, enabled } : entry);

        try {
            await writeStoredJson(USSRO2_KEY, next);
            setUssro2Backgrounds(next);
        } catch (e) {
            setUssro2Status(`Update failed: ${String(e)}`);
        }
    }

    function useMyIdForUssro2() {
        const currentUserId = UserStore.getCurrentUser()?.id;
        if (currentUserId) setUssro2UserId(currentUserId);
    }

    function editUssro2Background(entry: LocalUssro2Background) {
        setEditingUssro2Id(entry.id);
        setUssro2UserId(entry.userId);
        setUssro2Image(entry.imageUrl);
        setActiveSettingsModal("ussro2");
    }

    async function deleteUssro2Background(id: string) {
        const next = ussro2Backgrounds.filter(entry => entry.id !== id);

        try {
            await writeStoredJson(USSRO2_KEY, next);
            setUssro2Backgrounds(next);
            setUssro2Status("ussro2 background deleted.");
            if (editingUssro2Id === id) resetUssro2Form();
        } catch (e) {
            setUssro2Status(`Delete failed: ${String(e)}`);
        }
    }

    async function chooseUssro2Image() {
        const image = await chooseImage();
        if (!image) return;

        setUssro2Image(image);
        if (!ussro2UserId.trim()) setUssro2UserId(UserStore.getCurrentUser()?.id ?? "");
        setUssro2Status("Image selected. Press Save to apply it locally.");
    }

    async function copyUssro2PublicJson(entry?: LocalUssro2Background) {
        const json = buildUssro2PublishJson(entry);
        if (!json) {
            setUssro2Status("Add a Discord user ID and image first.");
            return;
        }

        try {
            await copyWithToast(json, "ussro2 public JSON copied.");
            setUssro2Status("Copied. Send it to publish into backgrounds.json.");
        } catch (e) {
            setUssro2Status(`Copy failed: ${String(e)}`);
        }
    }

    function downloadUssro2PublicJson(entry?: LocalUssro2Background) {
        const json = buildUssro2PublishJson(entry);
        const targetUserId = cleanO2Ussro2UserId(entry?.userId ?? ussro2UserId);
        if (!json || !targetUserId) {
            setUssro2Status("Add a Discord user ID and image first.");
            return;
        }

        saveFile(new File([json], `o2cord-ussro2-${targetUserId}.json`, { type: "application/json" }));
        setUssro2Status("Saved JSON to your Downloads folder.");
    }

    function resetNitroServerForm() {
        setEditingNitroServerId(null);
        setNitroServerRoleId("");
        setNitroServerImage("");
    }

    function buildNitroServerPublishJson(entry?: LocalNitroServerRoleIcon) {
        const targetRoleId = cleanO2NitroServerRoleId(entry?.roleId ?? nitroServerRoleId);
        const targetImage = cleanO2NitroServerImageUrl(entry?.imageUrl ?? nitroServerImage);

        if (!targetRoleId || !targetImage)
            return null;

        return JSON.stringify({ roles: { [targetRoleId]: targetImage } }, null, 4);
    }

    async function saveNitroServerRoleIcon() {
        const targetRoleId = cleanO2NitroServerRoleId(nitroServerRoleId);
        const targetImage = cleanO2NitroServerImageUrl(nitroServerImage);

        if (!targetRoleId || !targetImage) {
            setNitroServerStatus("Add a role ID and choose an image first.");
            return;
        }

        const existing = editingNitroServerId
            ? nitroServerIcons.find(entry => entry.id === editingNitroServerId)
            : undefined;
        const nextEntry: LocalNitroServerRoleIcon = {
            id: editingNitroServerId ?? makeNitroServerId(),
            roleId: targetRoleId,
            imageUrl: targetImage,
            enabled: existing?.enabled ?? true
        };

        const next = editingNitroServerId
            ? nitroServerIcons.map(entry => entry.id === editingNitroServerId ? nextEntry : entry)
            : [...nitroServerIcons, nextEntry];

        try {
            await writeStoredJson(NITROSERVER_KEY, next);
            setNitroServerIcons(next);
            setNitroServerStatus("Role icon saved locally.");
            resetNitroServerForm();
        } catch (e) {
            setNitroServerStatus(`Save failed: ${String(e)}`);
        }
    }

    async function toggleNitroServerEnabled(id: string, enabled: boolean) {
        const next = nitroServerIcons.map(entry => entry.id === id ? { ...entry, enabled } : entry);

        try {
            await writeStoredJson(NITROSERVER_KEY, next);
            setNitroServerIcons(next);
        } catch (e) {
            setNitroServerStatus(`Update failed: ${String(e)}`);
        }
    }

    function editNitroServerRoleIcon(entry: LocalNitroServerRoleIcon) {
        setEditingNitroServerId(entry.id);
        setNitroServerRoleId(entry.roleId);
        setNitroServerImage(entry.imageUrl);
        setActiveSettingsModal("nitroserver");
    }

    async function deleteNitroServerRoleIcon(id: string) {
        const next = nitroServerIcons.filter(entry => entry.id !== id);

        try {
            await writeStoredJson(NITROSERVER_KEY, next);
            setNitroServerIcons(next);
            setNitroServerStatus("Role icon deleted.");
            if (editingNitroServerId === id) resetNitroServerForm();
        } catch (e) {
            setNitroServerStatus(`Delete failed: ${String(e)}`);
        }
    }

    async function chooseNitroServerImage() {
        const image = await chooseImage();
        if (!image) return;

        setNitroServerImage(image);
        setNitroServerStatus("Image selected. Press Save to apply it locally.");
    }

    async function copyNitroServerPublicJson(entry?: LocalNitroServerRoleIcon) {
        const json = buildNitroServerPublishJson(entry);
        if (!json) {
            setNitroServerStatus("Add a role ID and image first.");
            return;
        }

        try {
            await copyWithToast(json, "NitroServer role icon JSON copied.");
            setNitroServerStatus("Copied. Send it to publish into role-icons.json.");
        } catch (e) {
            setNitroServerStatus(`Copy failed: ${String(e)}`);
        }
    }

    function downloadNitroServerPublicJson(entry?: LocalNitroServerRoleIcon) {
        const json = buildNitroServerPublishJson(entry);
        const targetRoleId = cleanO2NitroServerRoleId(entry?.roleId ?? nitroServerRoleId);
        if (!json || !targetRoleId) {
            setNitroServerStatus("Add a role ID and image first.");
            return;
        }

        saveFile(new File([json], `o2cord-nitroserver-${targetRoleId}.json`, { type: "application/json" }));
        setNitroServerStatus("Saved JSON to your Downloads folder.");
    }

    function isManagedPluginEnabled(pluginName: string) {
        return settings.plugins[pluginName]?.enabled ?? false;
    }

    function setManagedPluginEnabled(pluginName: string, enabled: boolean) {
        Settings.plugins[pluginName].enabled = enabled;
        setPluginStatus(`${pluginName} ${enabled ? "enabled" : "disabled"}. Restart Discord to apply it.`);
    }

    function openManagedPluginSettings(pluginName: string) {
        const plugin = Plugins[pluginName];
        if (!plugin) {
            setPluginStatus(`${pluginName} settings are not available in this build.`);
            return;
        }

        openPluginModal(plugin, (name, key) => {
            setPluginStatus(`${name}.${key} changed. Restart Discord to apply it.`);
        });
    }

    const me = UserStore.getCurrentUser();

    // [ access ] - who else gets this window (Ryder only hands it out). The
    // change itself is done by Callie (-debug-access), which publishes the list.
    const [accessIds, setAccessIds] = useState(getDebugAccessList);
    const [accessInput, setAccessInput] = useState("");
    const [accessStatus, setAccessStatus] = useState("");
    const [profileFrame, setProfileFrame] = useState<ProfileFrameId>(getOwnProfileFrame);
    const [frameStatus, setFrameStatus] = useState("");
    async function chooseProfileFrame(id: ProfileFrameId) {
        setOwnProfileFrame(id);
        setProfileFrame(id);
        // and publish it, so everyone using o2cord sees the same frame on your card
        try {
            await RestAPI.post({ url: `/channels/${CALLIE_CHANNEL_ID}/messages`, body: { content: `-profile-frame ${id}` } });
            setFrameStatus(`Sent to Callie: ${id}. Everyone sees it within a minute.`);
        } catch {
            setFrameStatus(`Changed here, but couldn't reach #callie. Send it yourself: -profile-frame ${id}`);
        }
    }
    React.useEffect(() => {
        const onUpdate = () => setAccessIds(getDebugAccessList());
        window.addEventListener(DEBUG_ACCESS_UPDATED_EVENT, onUpdate);
        return () => window.removeEventListener(DEBUG_ACCESS_UPDATED_EVENT, onUpdate);
    }, []);

    async function sendAccessCommand(action: "add" | "remove", id: string) {
        if (!/^\d{17,20}$/.test(id)) {
            setAccessStatus("That isn't a user ID (17-20 digits).");
            return;
        }
        try {
            await RestAPI.post({ url: `/channels/${CALLIE_CHANNEL_ID}/messages`, body: { content: `-debug-access ${action} ${id}` } });
            setAccessStatus(`Sent to Callie: ${action} ${id}. Their access changes after they restart Discord.`);
            setAccessInput("");
            setAccessIds(list => (action === "add" ? [...new Set([...list, id])] : list.filter(x => x !== id)));
        } catch {
            setAccessStatus("Couldn't post to #callie. Send it yourself: -debug-access " + action + " " + id);
        }
    }
    // [ test plugins ] - plugins added from a .js file. They stay TESTING on
    // the device that added them; only Ryder can publish one to everybody.
    const [testPlugins, setTestPlugins] = useState(getTestingPlugins);
    const [publishedPlugins, setPublishedPlugins] = useState(getPublishedPlugins);
    const [hiddenPlugins, setHiddenPlugins] = useState(getHiddenPlugins);
    const [hideInput, setHideInput] = useState("");
    const [testStatus, setTestStatus] = useState("");
    React.useEffect(() => {
        const onUpdate = () => {
            setTestPlugins(getTestingPlugins());
            setPublishedPlugins(getPublishedPlugins());
            setHiddenPlugins(getHiddenPlugins());
        };
        window.addEventListener(O2_EXTRA_PLUGINS_UPDATED_EVENT, onUpdate);
        return () => window.removeEventListener(O2_EXTRA_PLUGINS_UPDATED_EVENT, onUpdate);
    }, []);

    async function addPluginFile() {
        const file = await chooseFile(".js,text/javascript,application/javascript");
        if (!file) return;
        try {
            const entry = addTestingPlugin(await file.text());
            setTestStatus(`${entry.name} added as TESTING. Press [restart] to load it.`);
        } catch (e: any) {
            setTestStatus(`Couldn't add it: ${e?.message ?? String(e)}`);
        }
    }

    function removeExtraPlugin(name: string) {
        removeTestingPlugin(name);
        setTestStatus(`${name} removed. Press [restart] to unload it.`);
    }

    function toggleHidden(name: string, hidden: boolean) {
        setPluginHidden(name, hidden);
        setTestStatus(hidden ? `${name} is hidden from the Plugins page on this device.` : `${name} shows in the Plugins page again.`);
    }

    function hideByName() {
        const name = hideInput.trim();
        const known = Plugins[name] || testPlugins.some(p => p.name === name) || publishedPlugins.some(p => p.name === name);
        if (!known) {
            setTestStatus(`No plugin called "${name}".`);
            return;
        }
        toggleHidden(name, true);
        setHideInput("");
    }

    async function publishExtraPlugin(entry: O2ExtraPlugin) {
        const description = entry.description.replace(/\s+/g, " ").trim().slice(0, 300);
        const file = new File([entry.code], `${entry.name}.js`, { type: "text/javascript" });
        try {
            await postFileToCallie(`-plugin-publish ${entry.name}${description ? ` | ${description}` : ""}`, file);
            setTestStatus(`Sent ${entry.name} to Callie. When she reacts ✅ it's published - everyone gets it after their next restart.`);
        } catch (e: any) {
            setTestStatus(`Couldn't post to #callie (${e?.body?.code ?? e?.status ?? e?.message ?? "error"}).`);
        }
    }

    async function unpublishExtraPlugin(name: string) {
        try {
            await RestAPI.post({ url: `/channels/${CALLIE_CHANNEL_ID}/messages`, body: { content: `-plugin-unpublish ${name}` } });
            setTestStatus(`Sent to Callie: unpublish ${name}. It disappears for everyone after their next restart.`);
        } catch {
            setTestStatus(`Couldn't post to #callie. Send it yourself: -plugin-unpublish ${name}`);
        }
    }

    function downloadPluginTemplate() {
        saveFile(new File([PLUGIN_TEMPLATE], "o2cord-plugin.js", { type: "text/javascript" }));
        setTestStatus("o2cord-plugin.js saved to your Downloads folder - edit it, then [add] it.");
    }

    // a tester's copy wins over the published one on their own device
    const extraRows = [
        ...testPlugins.map(entry => ({ entry, testing: true })),
        ...publishedPlugins.filter(p => !testPlugins.some(t => t.name === p.name)).map(entry => ({ entry, testing: false }))
    ];
    const hiddenOthers = hiddenPlugins.filter(name => !extraRows.some(r => r.entry.name === name));

    // a build without one of them (public) just leaves it out
    const managed = MANAGED_PLUGINS.filter(p => Plugins[p.name] && (p.name !== "FakeDM" || canUseFakeDM()) && (p.name !== "PictureRequest" || isRealDebugOwner()));
    const enabledCount = managed.filter(p => isManagedPluginEnabled(p.name)).length;
    const tools = [
        { key: "profile_img", title: "Profile Image", hint: "ProfileTheme image/target, then a publish code", open: () => openManagedPluginSettings("ProfileTheme"), show: true },
        { key: "role_icon", title: "NitroServer Role Icon", hint: "role icon locally, JSON for the registry", open: () => setActiveSettingsModal("nitroserver"), show: SHOW_NITROSERVER_FEATURE },
        { key: "badge", title: "Add Badge", hint: "image badges on profile badge rows", open: () => setActiveSettingsModal("badge"), show: SHOW_ADD_BADGE_FEATURE },
        { key: "nameplate", title: "Add Nameplate", hint: "video background behind a username", open: () => setActiveSettingsModal("nameplate"), show: SHOW_ADD_NAMEPLATE_FEATURE },
        { key: "ussro2", title: "ussro2", hint: "profile/voice backgrounds, JSON for the registry", open: () => setActiveSettingsModal("ussro2"), show: SHOW_USSRO2_FEATURE }
    ].filter(t => t.show);

    const OnOff = ({ on, onClick, label }: { on: boolean; onClick: () => void; label: string; }) => (
        <button type="button" className={`o2-con-pill${on ? " o2-con-pill-on" : ""}`} aria-label={label} aria-pressed={on} onClick={onClick}>
            {on ? "ON" : "OFF"}
        </button>
    );
    const Act = ({ children, onClick, label, danger }: { children: React.ReactNode; onClick: () => void; label: string; danger?: boolean; }) => (
        <button type="button" className={`o2-con-act${danger ? " o2-con-act-danger" : ""}`} aria-label={label} onClick={onClick}>[{children}]</button>
    );

    return (
        <SettingsTab>
            <div className="o2-con">
                <header className="o2-con-bar">
                    <span>&gt; debug_o2 <span className="o2-con-dim">— {me?.username ?? "you"}@o2cord</span></span>
                    <span className="o2-con-dim">{O2CORD_VERSION || VERSION} · {IS_DISCORD_DESKTOP ? "desktop" : "web"} · <span className="o2-con-ok">online</span></span>
                </header>

                {tools.length > 0 && (
                    <section className="o2-con-section">
                        <div className="o2-con-label">[ tools ]</div>
                        <div className="o2-con-tools">
                            {tools.map((t, i) => (
                                <button key={t.key} type="button" className="o2-con-tool" onClick={t.open} title={t.title}>
                                    <span className="o2-con-num">{String(i + 1).padStart(2, "0")}</span>
                                    <span className="o2-con-tool-name">{t.key}</span>
                                    <span className="o2-con-tool-hint">{t.hint}</span>
                                </button>
                            ))}
                        </div>
                    </section>
                )}

                <section className="o2-con-section">
                    <div className="o2-con-label">[ plugins ] <span className="o2-con-dim">{enabledCount}/{managed.length} on</span></div>
                    <div className="o2-con-list">
                        {managed.map(plugin => (
                            <div key={plugin.name} className="o2-con-row">
                                <span className="o2-con-prompt">$</span>
                                <span className="o2-con-row-main">
                                    <span className="o2-con-row-title">{plugin.name}</span>
                                    <span className="o2-con-row-sub">{plugin.description}</span>
                                </span>
                                <OnOff
                                    on={isManagedPluginEnabled(plugin.name)}
                                    label={`Turn ${plugin.name} on or off`}
                                    onClick={() => setManagedPluginEnabled(plugin.name, !isManagedPluginEnabled(plugin.name))}
                                />
                                <Act label={`${plugin.name} settings`} onClick={() => openManagedPluginSettings(plugin.name)}>cfg</Act>
                            </div>
                        ))}
                    </div>
                    {pluginStatus && <div className="o2-con-status">&gt; {pluginStatus}</div>}
                </section>

                <section className="o2-con-section">
                    <div className="o2-con-label">
                        [ test plugins ] <span className="o2-con-dim">{testPlugins.length} testing · {publishedPlugins.length} published · {hiddenPlugins.length} hidden</span>
                    </div>
                    <div className="o2-con-list">
                        <div className="o2-con-row">
                            <span className="o2-con-prompt">$</span>
                            <span className="o2-con-row-main">
                                <span className="o2-con-row-title">plugin file (.js)</span>
                                <span className="o2-con-row-sub">new plugins start as TESTING here - {isRealDebugOwner() ? "you publish them" : "only Ryder can publish them"}</span>
                            </span>
                            <Act label="Add a plugin file" onClick={addPluginFile}>add</Act>
                            <Act label="Save a plugin template" onClick={downloadPluginTemplate}>template</Act>
                            <Act label="Restart Discord to load plugin changes" onClick={relaunch}>restart</Act>
                        </div>
                        {extraRows.map(({ entry, testing }) => {
                            const loaded = isLoadedExtraPlugin(entry.name) && !!Plugins[entry.name];
                            const hidden = hiddenPlugins.includes(entry.name);
                            return (
                                <div key={entry.name} className="o2-con-row">
                                    <span className="o2-con-prompt">$</span>
                                    <span className="o2-con-row-main">
                                        <span className="o2-con-row-title">
                                            {entry.name} <span className={`o2-con-tag${testing ? " o2-con-tag-testing" : ""}`}>{testing ? "testing" : "published"}</span>
                                            {hidden && <> <span className="o2-con-tag">hidden</span></>}
                                        </span>
                                        <span className="o2-con-row-sub">{entry.description || "no description"} · {loaded ? "running" : "restart to load"}</span>
                                    </span>
                                    {loaded && (
                                        <OnOff
                                            on={isManagedPluginEnabled(entry.name)}
                                            label={`Turn ${entry.name} on or off`}
                                            onClick={() => setManagedPluginEnabled(entry.name, !isManagedPluginEnabled(entry.name))}
                                        />
                                    )}
                                    {loaded && <Act label={`${entry.name} settings`} onClick={() => openManagedPluginSettings(entry.name)}>cfg</Act>}
                                    <Act label={`${hidden ? "Show" : "Hide"} ${entry.name}`} onClick={() => toggleHidden(entry.name, !hidden)}>{hidden ? "show" : "hide"}</Act>
                                    {testing && isRealDebugOwner() && <Act label={`Publish ${entry.name} to everyone`} onClick={() => publishExtraPlugin(entry)}>publish</Act>}
                                    {!testing && isRealDebugOwner() && <Act label={`Unpublish ${entry.name}`} danger onClick={() => unpublishExtraPlugin(entry.name)}>unpublish</Act>}
                                    {testing && <Act label={`Remove ${entry.name}`} danger onClick={() => removeExtraPlugin(entry.name)}>del</Act>}
                                </div>
                            );
                        })}
                        {hiddenOthers.map(name => (
                            <div key={name} className="o2-con-row">
                                <span className="o2-con-prompt">$</span>
                                <span className="o2-con-row-main">
                                    <span className="o2-con-row-title">{name} <span className="o2-con-tag">hidden</span></span>
                                    <span className="o2-con-row-sub">not shown in the Plugins page on this device</span>
                                </span>
                                <Act label={`Show ${name}`} onClick={() => toggleHidden(name, false)}>show</Act>
                            </div>
                        ))}
                        <div className="o2-con-row">
                            <span className="o2-con-prompt">$</span>
                            <span className="o2-con-dim">hide</span>
                            <input
                                className="o2-con-input"
                                value={hideInput}
                                placeholder="plugin name"
                                onChange={e => setHideInput(e.target.value.replace(/[^A-Za-z0-9_]/g, "").slice(0, 40))}
                                onKeyDown={e => { if (e.key === "Enter") hideByName(); }}
                            />
                            <Act label="Hide a plugin from the Plugins page" onClick={hideByName}>hide</Act>
                        </div>
                    </div>
                    {testStatus && <div className="o2-con-status">&gt; {testStatus}</div>}
                </section>

                {isRealDebugOwner() && (
                    <section className="o2-con-section">
                        <div className="o2-con-label">[ profile frame ] <span className="o2-con-dim">everyone sees it · open your profile card to check</span></div>
                        <div className="o2-con-list">
                            {PROFILE_FRAMES.map(frame => (
                                <div key={frame.id} className="o2-con-row">
                                    <span className="o2-con-prompt">$</span>
                                    <span className="o2-con-row-main">
                                        <span className="o2-con-row-title">{frame.name}</span>
                                        <span className="o2-con-row-sub">{frame.hint}</span>
                                    </span>
                                    <OnOff on={profileFrame === frame.id} label={`Use the ${frame.name} profile frame`} onClick={() => chooseProfileFrame(frame.id)} />
                                </div>
                            ))}
                        </div>
                        {frameStatus && <div className="o2-con-status">&gt; {frameStatus}</div>}
                    </section>
                )}

                {isRealDebugOwner() && (
                    <section className="o2-con-section">
                        <div className="o2-con-label">[ my designs ] <span className="o2-con-dim">your own profile frames · everyone sees the one you pick</span></div>
                        <div className="o2-con-list">
                            <div className="o2-con-row">
                                <span className="o2-con-prompt">$</span>
                                <span className="o2-con-row-main">
                                    <span className="o2-con-row-title">Profile frames</span>
                                    <span className="o2-con-row-sub">O2 Ink Drip, O2 Terminal, O2 VHS Tape, O2 Neon, O2 Glitch</span>
                                </span>
                                <Act label="Open my designs" onClick={() => (Plugins as any).CustomProfile?.openMyDesigns?.()}>open</Act>
                            </div>
                        </div>
                    </section>
                )}

                {isRealDebugOwner() && (
                    <section className="o2-con-section">
                        <div className="o2-con-label">[ access ] <span className="o2-con-dim">{accessIds.length} granted</span></div>
                        <div className="o2-con-list">
                            {accessIds.map(id => {
                                const u = UserStore.getUser(id);
                                return (
                                    <div key={id} className="o2-con-row">
                                        <span className="o2-con-prompt">$</span>
                                        <span className="o2-con-row-main">
                                            <span className="o2-con-row-title">{u?.username ?? id}</span>
                                            <span className="o2-con-row-sub">{id}</span>
                                        </span>
                                        <Act label={`Remove debug access for ${id}`} danger onClick={() => sendAccessCommand("remove", id)}>revoke</Act>
                                    </div>
                                );
                            })}
                            <div className="o2-con-row">
                                <span className="o2-con-prompt">$</span>
                                <span className="o2-con-dim">grant</span>
                                <input
                                    className="o2-con-input"
                                    value={accessInput}
                                    placeholder="user id"
                                    onChange={e => setAccessInput(e.target.value.replace(/\D/g, "").slice(0, 20))}
                                    onKeyDown={e => { if (e.key === "Enter") void sendAccessCommand("add", accessInput); }}
                                />
                                <Act label="Grant debug access" onClick={() => sendAccessCommand("add", accessInput)}>grant</Act>
                            </div>
                        </div>
                        {accessStatus && <div className="o2-con-status">&gt; {accessStatus}</div>}
                    </section>
                )}

                <section className="o2-con-section">
                    <div className="o2-con-label">
                        [ saved ] <span className="o2-con-dim">
                            badges {badges.length} · nameplates {nameplates.length} · ussro2 {ussro2Backgrounds.length} · role_icons {nitroServerIcons.length}
                        </span>
                    </div>
                    <div className="o2-con-list">
                        {SHOW_ADD_BADGE_FEATURE && badges.map(badge => (
                            <div key={badge.id} className="o2-con-row">
                                <span className="o2-con-prompt">$</span>
                                <span className="o2-con-thumb">{badge.image ? <img src={badge.image} alt="" /> : null}</span>
                                <span className="o2-con-row-main">
                                    <span className="o2-con-row-title">{badge.name} <span className="o2-con-tag">badge</span></span>
                                    <span className="o2-con-row-sub">{badge.userId}{badge.link ? " · has link" : ""}</span>
                                </span>
                                <OnOff on={badge.enabled ?? true} label={`Show ${badge.name}`} onClick={() => toggleBadgeEnabled(badge.id, !(badge.enabled ?? true))} />
                                <Act label={`Edit ${badge.name}`} onClick={() => editBadge(badge)}>edit</Act>
                                <Act label={`Delete ${badge.name}`} danger onClick={() => deleteBadge(badge.id)}>del</Act>
                            </div>
                        ))}
                        {SHOW_ADD_NAMEPLATE_FEATURE && nameplates.map(entry => (
                            <div key={entry.id} className="o2-con-row">
                                <span className="o2-con-prompt">$</span>
                                <span className="o2-con-thumb o2-con-thumb-wide">
                                    {isVideoDataUrl(entry.videoUrl)
                                        ? <video src={entry.videoUrl} autoPlay loop muted playsInline />
                                        : <img src={entry.videoUrl} alt="" />}
                                </span>
                                <span className="o2-con-row-main">
                                    <span className="o2-con-row-title">{entry.userId} <span className="o2-con-tag">nameplate</span></span>
                                    <span className="o2-con-row-sub">local preview until published with the bot</span>
                                </span>
                                <Act label={`Edit nameplate for ${entry.userId}`} onClick={() => editNameplate(entry)}>edit</Act>
                                <Act label={`Delete nameplate for ${entry.userId}`} danger onClick={() => deleteNameplate(entry.id)}>del</Act>
                            </div>
                        ))}
                        {SHOW_USSRO2_FEATURE && ussro2Backgrounds.map(entry => (
                            <div key={entry.id} className="o2-con-row">
                                <span className="o2-con-prompt">$</span>
                                <span className="o2-con-thumb o2-con-thumb-wide"><img src={entry.imageUrl} alt="" /></span>
                                <span className="o2-con-row-main">
                                    <span className="o2-con-row-title">{entry.userId} <span className="o2-con-tag">ussro2</span></span>
                                    <span className="o2-con-row-sub">background</span>
                                </span>
                                <OnOff on={entry.enabled !== false} label={`Show ussro2 for ${entry.userId}`} onClick={() => toggleUssro2Enabled(entry.id, entry.enabled === false)} />
                                <Act label={`Edit ussro2 for ${entry.userId}`} onClick={() => editUssro2Background(entry)}>edit</Act>
                                <Act label={`Delete ussro2 for ${entry.userId}`} danger onClick={() => deleteUssro2Background(entry.id)}>del</Act>
                            </div>
                        ))}
                        {SHOW_NITROSERVER_FEATURE && nitroServerIcons.map(entry => (
                            <div key={entry.id} className="o2-con-row">
                                <span className="o2-con-prompt">$</span>
                                <span className="o2-con-thumb"><img src={entry.imageUrl} alt="" /></span>
                                <span className="o2-con-row-main">
                                    <span className="o2-con-row-title">{entry.roleId} <span className="o2-con-tag">role_icon</span></span>
                                    <span className="o2-con-row-sub">NitroServer role icon</span>
                                </span>
                                <OnOff on={entry.enabled !== false} label={`Show role icon ${entry.roleId}`} onClick={() => toggleNitroServerEnabled(entry.id, entry.enabled === false)} />
                                <Act label={`Copy JSON for ${entry.roleId}`} onClick={() => copyNitroServerPublicJson(entry)}>json</Act>
                                <Act label={`Edit role icon for ${entry.roleId}`} onClick={() => editNitroServerRoleIcon(entry)}>edit</Act>
                                <Act label={`Delete role icon for ${entry.roleId}`} danger onClick={() => deleteNitroServerRoleIcon(entry.id)}>del</Act>
                            </div>
                        ))}
                        {badges.length + nameplates.length + ussro2Backgrounds.length + nitroServerIcons.length === 0 && (
                            <div className="o2-con-row o2-con-dim"><span className="o2-con-prompt">$</span> nothing saved yet - open a tool above<span className="o2-con-caret">_</span></div>
                        )}
                    </div>
                    {(ussro2Status || nitroServerStatus) && <div className="o2-con-status">&gt; {ussro2Status || nitroServerStatus}</div>}
                </section>

            {SHOW_ADD_BADGE_FEATURE && activeSettingsModal === "badge" && (
                <div className="o2-debug-modal-backdrop" onClick={() => setActiveSettingsModal(null)}>
                    <div
                        className="o2-debug-modal o2-debug-modal-badge"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="o2-debug-modal-header">
                            <div>
                                <h2>Add Badge</h2>
                                <Forms.FormText>
                                    Add a Discord user ID and image. The badge appears in that user's profile badge row.
                                </Forms.FormText>
                            </div>
                            <button
                                type="button"
                                className="o2-debug-modal-close"
                                aria-label="Close"
                                onClick={() => setActiveSettingsModal(null)}
                            >
                                X
                            </button>
                        </div>

                        <section>
                            <Forms.FormTitle tag="h5">Settings</Forms.FormTitle>
                            <div className="o2-debug-modal-settings">
                                <TextInput
                                    placeholder="Discord user ID"
                                    value={userId}
                                    onChange={setUserId}
                                />
                                <div className="o2-debug-actions">
                                    <Button size={Button.Sizes.SMALL} onClick={useMyId}>Use My ID</Button>
                                </div>
                                <TextInput
                                    placeholder="Badge name"
                                    value={badgeName}
                                    onChange={setBadgeName}
                                />
                                <TextInput
                                    placeholder="Badge image URL"
                                    value={badgeImage}
                                    onChange={setBadgeImage}
                                />
                                <TextInput
                                    placeholder="Badge size, 14-40 px"
                                    value={badgeSize}
                                    onChange={setBadgeSize}
                                />
                                <TextInput
                                    placeholder="Link opened when the badge is clicked (optional)"
                                    value={badgeLink}
                                    onChange={setBadgeLink}
                                />
                                <div className="o2-debug-image-file-row">
                                    <div className="o2-debug-image-file-preview">
                                        {badgeImage ? <img src={badgeImage} alt="" /> : <span>No image</span>}
                                    </div>
                                    <Button size={Button.Sizes.SMALL} onClick={chooseBadgeImage}>Choose Image</Button>
                                </div>
                                <div className="o2-debug-actions">
                                    <Button onClick={saveBadge}>{editingId ? "Save Changes" : "Save Badge"}</Button>
                                    <Button color={Button.Colors.GREEN} onClick={downloadPublicBadgeJson}>Download Public JSON</Button>
                                    <Button color={Button.Colors.PRIMARY} onClick={resetBadgeForm}>Clear</Button>
                                </div>
                                {saveStatus && (
                                    <Forms.FormText className={Margins.top8}>{saveStatus}</Forms.FormText>
                                )}
                            </div>
                        </section>
                    </div>
                </div>
            )}

            {SHOW_ADD_NAMEPLATE_FEATURE && activeSettingsModal === "nameplate" && (
                <div className="o2-debug-modal-backdrop" onClick={() => setActiveSettingsModal(null)}>
                    <div
                        className="o2-debug-modal o2-debug-modal-badge"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="o2-debug-modal-header">
                            <div>
                                <h2>Add Nameplate</h2>
                                <Forms.FormText>
                                    Add a Discord user ID and a short video or a static image (png, jpg, webp,
                                    gif). It previews on your own client right away; download it and publish
                                    with <code>-nameplate</code> to show it for everyone.
                                </Forms.FormText>
                            </div>
                            <button
                                type="button"
                                className="o2-debug-modal-close"
                                aria-label="Close"
                                onClick={() => setActiveSettingsModal(null)}
                            >
                                X
                            </button>
                        </div>

                        <section>
                            <Forms.FormTitle tag="h5">Settings</Forms.FormTitle>
                            <div className="o2-debug-modal-settings">
                                <TextInput
                                    placeholder="Discord user ID"
                                    value={nameplateUserId}
                                    onChange={setNameplateUserId}
                                />
                                <div className="o2-debug-actions">
                                    <Button size={Button.Sizes.SMALL} onClick={useMyIdForNameplate}>Use My ID</Button>
                                </div>
                                <div className="o2-debug-image-file-row">
                                    <div className="o2-debug-image-file-preview">
                                        {nameplateVideo
                                            ? (isVideoDataUrl(nameplateVideo)
                                                ? <video src={nameplateVideo} autoPlay loop muted playsInline />
                                                : <img src={nameplateVideo} alt="" />)
                                            : <span>No file</span>}
                                    </div>
                                    <Button size={Button.Sizes.SMALL} onClick={chooseNameplateVideo}>Choose Video/Image</Button>
                                </div>
                                <div className="o2-debug-actions">
                                    <Button onClick={saveNameplate}>{editingNameplateId ? "Save Changes" : "Save Nameplate"}</Button>
                                    <Button color={Button.Colors.GREEN} onClick={downloadNameplateVideoFile}>Download for Bot</Button>
                                    <Button color={Button.Colors.GREEN} onClick={saveAndDownloadNameplate}>Save & Download</Button>
                                    <Button color={Button.Colors.PRIMARY} onClick={resetNameplateForm}>Clear</Button>
                                </div>
                                {nameplateStatus && (
                                    <Forms.FormText className={Margins.top8}>{nameplateStatus}</Forms.FormText>
                                )}
                            </div>
                        </section>
                    </div>
                </div>
            )}

            {SHOW_USSRO2_FEATURE && activeSettingsModal === "ussro2" && (
                <div className="o2-debug-modal-backdrop" onClick={() => setActiveSettingsModal(null)}>
                    <div
                        className="o2-debug-modal o2-debug-modal-badge"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="o2-debug-modal-header">
                            <div>
                                <h2>ussro2</h2>
                                <Forms.FormText>
                                    Add a Discord user ID and an image or GIF. Debug sees it locally;
                                    public builds see it after the JSON is published to backgrounds.json.
                                </Forms.FormText>
                            </div>
                            <button
                                type="button"
                                className="o2-debug-modal-close"
                                aria-label="Close"
                                onClick={() => setActiveSettingsModal(null)}
                            >
                                X
                            </button>
                        </div>

                        <section>
                            <Forms.FormTitle tag="h5">Settings</Forms.FormTitle>
                            <div className="o2-debug-modal-settings">
                                <TextInput
                                    placeholder="Discord user ID"
                                    value={ussro2UserId}
                                    onChange={setUssro2UserId}
                                />
                                <div className="o2-debug-actions">
                                    <Button size={Button.Sizes.SMALL} onClick={useMyIdForUssro2}>Use My ID</Button>
                                </div>
                                <TextInput
                                    placeholder="Image or GIF URL"
                                    value={ussro2Image}
                                    onChange={setUssro2Image}
                                />
                                <div className="o2-debug-image-file-row">
                                    <div className="o2-debug-image-file-preview o2-debug-image-file-preview-wide">
                                        {ussro2Image ? <img src={ussro2Image} alt="" /> : <span>No image</span>}
                                    </div>
                                    <Button size={Button.Sizes.SMALL} onClick={chooseUssro2Image}>Choose GIF/Image</Button>
                                </div>
                                <div className="o2-debug-actions">
                                    <Button onClick={saveUssro2Background}>{editingUssro2Id ? "Save Changes" : "Save"}</Button>
                                    <Button color={Button.Colors.GREEN} onClick={() => copyUssro2PublicJson()}>Copy Public JSON</Button>
                                    <Button color={Button.Colors.GREEN} onClick={() => downloadUssro2PublicJson()}>Download JSON</Button>
                                    <Button color={Button.Colors.PRIMARY} onClick={resetUssro2Form}>Clear</Button>
                                </div>
                                {ussro2Status && (
                                    <Forms.FormText className={Margins.top8}>{ussro2Status}</Forms.FormText>
                                )}
                            </div>
                        </section>

                        <section className="o2-debug-ussro2-preview-section">
                            <Forms.FormTitle tag="h5">Preview</Forms.FormTitle>
                            <div
                                className="o2-debug-ussro2-preview"
                                style={ussro2Image ? { backgroundImage: `url(${ussro2Image})` } : undefined}
                            >
                                <span>{ussro2Image ? "ussro2 preview" : "Choose an image or GIF"}</span>
                            </div>
                        </section>
                    </div>
                </div>
            )}

            {SHOW_NITROSERVER_FEATURE && activeSettingsModal === "nitroserver" && (
                <div className="o2-debug-modal-backdrop" onClick={() => setActiveSettingsModal(null)}>
                    <div
                        className="o2-debug-modal o2-debug-modal-badge"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="o2-debug-modal-header">
                            <div>
                                <h2>NitroServer Role Icon</h2>
                                <Forms.FormText>
                                    Add a role ID (right-click a role &gt; Copy Role ID) and an image. Debug sees it
                                    locally right away; public builds see it after the JSON is published to role-icons.json.
                                </Forms.FormText>
                            </div>
                            <button
                                type="button"
                                className="o2-debug-modal-close"
                                aria-label="Close"
                                onClick={() => setActiveSettingsModal(null)}
                            >
                                X
                            </button>
                        </div>

                        <section>
                            <Forms.FormTitle tag="h5">Settings</Forms.FormTitle>
                            <div className="o2-debug-modal-settings">
                                <TextInput
                                    placeholder="Role ID"
                                    value={nitroServerRoleId}
                                    onChange={setNitroServerRoleId}
                                />
                                <div className="o2-debug-image-file-row">
                                    <div className="o2-debug-image-file-preview">
                                        {nitroServerImage ? <img src={nitroServerImage} alt="" /> : <span>No image</span>}
                                    </div>
                                    <Button size={Button.Sizes.SMALL} onClick={chooseNitroServerImage}>Choose Image</Button>
                                </div>
                                <div className="o2-debug-actions">
                                    <Button onClick={saveNitroServerRoleIcon}>{editingNitroServerId ? "Save Changes" : "Save"}</Button>
                                    <Button color={Button.Colors.GREEN} onClick={() => copyNitroServerPublicJson()}>Copy Public JSON</Button>
                                    <Button color={Button.Colors.GREEN} onClick={() => downloadNitroServerPublicJson()}>Download JSON</Button>
                                    <Button color={Button.Colors.PRIMARY} onClick={resetNitroServerForm}>Clear</Button>
                                </div>
                                {nitroServerStatus && (
                                    <Forms.FormText className={Margins.top8}>{nitroServerStatus}</Forms.FormText>
                                )}
                            </div>
                        </section>
                    </div>
                </div>
            )}
            </div>
        </SettingsTab>
    );
}

export default wrapTab(DebugO2Tab, "debug o2");
