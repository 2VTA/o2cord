/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * ServerLook: while the o2cord server is the open one, Discord wears a look - a picture behind see-through menus. It
 * simply appears (no transition). Leaving the server puts everything back. Everyone sees Ryder's picture; only he has the
 * round button that changes it.
 */

import "./styles.css";

import * as DataStore from "@api/DataStore";
import { isPluginEnabled } from "@api/PluginManager";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import { isRealDebugOwner } from "@utils/o2Debug";
import definePlugin, { OptionType } from "@utils/types";
import { chooseFile } from "@utils/web";
import { MessageStore, SelectedGuildStore, showToast, Toasts } from "@webpack/common";

import { Look, LOOKS } from "./pictures";

const O2CORD_SERVER = "1473639169535512679";
const notOwner = () => !isRealDebugOwner();
// a theme that repaints all of Discord wins over this one
const themed = () => ["RetroTerminal", "VHS", "SplatInk"].some(name => isPluginEnabled(name))
    || ["o2-vice-city", "o2-owner-theme"].some(name => document.documentElement.classList.contains(name));

const SHAPES = [
    { id: "calm", name: "🍃 هادي" },
    { id: "neon", name: "⚡ نيون" }
];

const settings = definePluginSettings({
    shape: {
        type: OptionType.SELECT,
        hidden: notOwner,
        description: "Shape of the channel and member lists (also in the round button).",
        options: SHAPES.map((shape, index) => ({ label: shape.name, value: shape.id, default: index === 0 })),
        onChange: () => refresh()
    },
    serverId: {
        type: OptionType.STRING,
        hidden: notOwner,
        description: "The server that wears the look (server ID).",
        default: O2CORD_SERVER,
        onChange: () => refresh()
    },
    look: {
        type: OptionType.SELECT,
        hidden: notOwner,
        description: "Which look (also switchable from the round button inside the server).",
        options: LOOKS.map((look, index) => ({ label: `${look.emoji} ${look.name}`, value: look.id, default: index === 0 })),
        onChange: () => refresh()
    }
});

// a data attribute, not a class: Discord rewrites the class list of <html> whenever the window loses or gets focus
const ON = "data-o2sl";
let inside = false;
let timer: ReturnType<typeof setInterval> | undefined;
let scene: HTMLElement | null = null;
let picker: HTMLElement | null = null;

// pictures Ryder added himself from the picker, kept on this PC
const KEY = "o2cord.serverLook.pictures";
let own: Look[] = [];
// one picture at a time: the one he picked from his PC, else the built-in one
const current = (): Look => notOwner() ? LOOKS[0] : own.find(look => look.id === settings.store.look) ?? own[own.length - 1] ?? LOOKS[0];
const shapeNow = () => (notOwner() ? undefined : SHAPES.find(shape => shape.id === settings.store.shape)?.id) ?? SHAPES[0].id;

async function saveOwn(next: Look[]) {
    own = next;
    await DataStore.set(KEY, next);
    picker?.remove();
    picker = null;
    refresh();
}

// shrinks the picture to screen size and takes its menu colours from the picture itself
async function lookFromFile(file: File): Promise<Look> {
    const image = await createImageBitmap(file);
    const width = Math.min(2560, image.width);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.round(image.height * width / image.width);
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const small = document.createElement("canvas");
    small.width = small.height = 16;
    const smallContext = small.getContext("2d")!;
    smallContext.drawImage(image, 0, 0, 16, 16);
    const pixels = smallContext.getImageData(0, 0, 16, 16).data;
    const mean = [0, 1, 2].map(c => pixels.filter((_, i) => i % 4 === c).reduce((a, b) => a + b, 0) / 256);
    const dark = mean.map(v => Math.round(v * 0.18));
    const light = mean.map(v => Math.round(v + (255 - v) * 0.45));

    return {
        id: `own-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 24) || "صورتي",
        emoji: "🖼️",
        tint: `rgba(${dark.join(", ")}, 0.55)`,
        accent: `rgb(${light.join(", ")})`,
        picture: canvas.toDataURL("image/jpeg", 0.88)
    };
}

async function addOwn() {
    const file = await chooseFile("image/*");
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) return void showToast("الصورة أكبر من 15MB", Toasts.Type.FAILURE);
    try {
        const look = await lookFromFile(file);
        settings.store.look = look.id;
        // the new picture takes the old one's place
        await saveOwn([look]);
    } catch {
        showToast("ما قدرت أقرأ هذي الصورة", Toasts.Type.FAILURE);
    }
}

function colours(node: HTMLElement, look: Look) {
    node.style.setProperty("--o2sl-tint", look.tint);
    node.style.setProperty("--o2sl-accent", look.accent);
}

function buildPicker() {
    const node = document.createElement("div");
    node.className = "o2sl-picker";
    const list = document.createElement("div");
    list.className = "o2sl-list";
    for (const shape of SHAPES) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.shape = shape.id;
        button.textContent = shape.name;
        button.onclick = () => {
            settings.store.shape = shape.id;
            node.remove();
            picker = null;
            refresh();
        };
        list.append(button);
    }
    list.append(Object.assign(document.createElement("hr"), { className: "o2sl-line" }));
    const add = document.createElement("button");
    add.type = "button";
    add.textContent = "➕ صورة من جهازي";
    add.onclick = () => {
        node.classList.remove("o2sl-open");
        void addOwn();
    };
    list.append(add);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.title = "ثيم السيرفر";
    toggle.textContent = "🎨";
    toggle.onclick = () => node.classList.toggle("o2sl-open");
    node.append(list, toggle);
    return node;
}

let frame = 0;

// everyone sees only the chat there; the owner of the server keeps his channel list
const chatOnly = () => notOwner();

// The folded channel list opens when the mouse reaches the strip, and stays while the mouse is over it.
function fold(x: number) {
    const side = document.querySelector("[data-o2sl-side]");
    if (!side) return;
    const rail = side.querySelector("[class*='guilds_']")?.getBoundingClientRect().right ?? 72;
    const open = x >= rail && x <= (side.hasAttribute("data-o2sl-open") ? rail + 270 : rail + 14);
    flag(side, "data-o2sl-open", open);
}

function onMouse(event: MouseEvent) {
    if (!inside) return;
    fold(event.clientX);
    if (frame) return;
    frame = requestAnimationFrame(() => {
        frame = 0;
        if (!scene) return;
        scene.style.setProperty("--o2sl-px", `${((0.5 - event.clientX / innerWidth) * 22).toFixed(1)}px`);
        scene.style.setProperty("--o2sl-py", `${((0.5 - event.clientY / innerHeight) * 14).toFixed(1)}px`);
    });
}

let watcher: MutationObserver | undefined;
let queued = false;
// at most once a frame, before it is painted
function onRedraw() {
    if (queued || !inside) return;
    queued = true;
    requestAnimationFrame(() => {
        queued = false;
        if (!inside) return;
        if (!scene?.isConnected) refresh();
        else mark();
    });
}

// Which elements get the special shapes. Decided here, never with CSS ":has" (see styles.css).
const MARKS = ["data-o2sl-solo", "data-o2sl-thanks", "data-o2sl-locked", "data-o2sl-side", "data-o2sl-open"];

function flag(element: Element, name: string, on: boolean) {
    if (element.hasAttribute(name) !== on) element.toggleAttribute(name, on);
}

// text this plugin reworded, to put back when leaving
const reworded = new Set<Node>();

function mark() {
    // "This is the beginning of this server." names the server instead
    for (const line of document.querySelectorAll("[data-list-id='chat-messages'] > div[class*='container_'] [class*='subtitle']"))
        for (const node of line.childNodes)
            if (node.nodeType === Node.TEXT_NODE && node.textContent?.includes("this server")) {
                node.textContent = node.textContent.replace("this server", "o2cord");
                reworded.add(node);
            }
    // a quiet channel: its beginning is on screen, five messages at most, and all of them from bots (a welcome
    // channel, not a chat that has only just started)
    for (const list of document.querySelectorAll('[data-list-id="chat-messages"]')) {
        const content = list.parentElement;
        if (!content?.matches("[class*='scrollerContent']")) continue;
        const solo = !!list.querySelector(":scope > div[class*='container_'] h3") && !content.querySelector("li:nth-of-type(6)")
            && [...list.querySelectorAll("li[id^='chat-messages-']")].every(li => {
                const ids = /(\d{17,20})-(\d{17,20})$/.exec(li.id);
                return !!ids && !!MessageStore.getMessage(ids[1], ids[2])?.author?.bot;
            });
        flag(content, "data-o2sl-solo", solo);
        if (!solo) continue;
        for (const reaction of list.querySelectorAll("li [class*='reaction_']"))
            flag(reaction, "data-o2sl-thanks", !!reaction.querySelector('img[alt*="thanks_callie"]'));
    }
    for (const form of document.querySelectorAll("[class*='chatContent'] form"))
        flag(form, "data-o2sl-locked", !!form.querySelector("[class*='channelTextAreaDisabled'], [class*='textAreaDisabled']"));
    // only the chat: the channel list folds away to a strip beside the servers (see onMouse)
    const side = document.querySelector("[class*='sidebarList']")?.parentElement;
    if (side) flag(side, "data-o2sl-side", chatOnly());
    // the round button stays out of settings screens
    if (picker?.isConnected) flag(picker, "hidden", !!document.querySelector("[class*='layers_'] > [class*='layer_'] ~ [class*='layer_']"));
}

function remove() {
    for (const node of reworded) node.textContent = node.textContent!.replace("o2cord", "this server");
    reworded.clear();
    for (const name of MARKS)
        for (const element of document.querySelectorAll(`[${name}]`)) element.removeAttribute(name);
    document.documentElement.removeAttribute(ON);
    delete document.documentElement.dataset.o2slStyle;
    document.documentElement.style.removeProperty("--o2sl-tint");
    document.documentElement.style.removeProperty("--o2sl-accent");
    scene?.remove();
    picker?.remove();
    scene = picker = null;
    inside = false;
}

function refresh() {
    const server = notOwner() ? O2CORD_SERVER : settings.store.serverId?.trim();
    if (SelectedGuildStore.getGuildId() !== server || themed()) {
        if (inside || scene) remove();
        return;
    }

    // Discord's own full-window background layer, behind every menu
    const background = document.querySelector<HTMLElement>("[class*='appAsidePanelWrapper'] [class^='bg_']");
    if (!background) return;

    const look = current();
    inside = true;
    if (!document.documentElement.hasAttribute(ON)) document.documentElement.setAttribute(ON, "");
    colours(document.documentElement, look);
    if (document.documentElement.dataset.o2slStyle !== shapeNow()) document.documentElement.dataset.o2slStyle = shapeNow();
    const rail = document.querySelector<HTMLElement>("[class*='guilds_']")?.getBoundingClientRect().right ?? 0;

    if (!scene || scene.dataset.look !== look.id || !scene.isConnected) {
        scene?.remove();
        scene = document.createElement("div");
        scene.className = "o2sl-scene";
        scene.dataset.look = look.id;
        scene.style.backgroundImage = `url("${look.picture}")`;
        background.append(scene);
    }

    scene.style.left = `${rail}px`;
    if (!notOwner()) {
        if (!picker?.isConnected) document.body.append(picker = buildPicker());
        colours(picker, look);
        for (const button of picker.querySelectorAll<HTMLElement>("[data-shape]"))
            button.classList.toggle("o2sl-current", button.dataset.shape === (shapeNow()));
    }
    mark();
}

export default definePlugin({
    name: "ServerLook",
    description: "The o2cord server gets its own look: a picture behind see-through menus while it is open.",
    authors: [Devs.Ryder],
    enabledByDefault: true,
    settings,

    start() {
        void DataStore.get<Look[]>(KEY).then(saved => { own = saved ?? []; picker?.remove(); picker = null; refresh(); });
        SelectedGuildStore.addChangeListener(refresh);
        watcher = new MutationObserver(onRedraw);
        watcher.observe(document.body, { childList: true, subtree: true });
        document.addEventListener("mousemove", onMouse, { passive: true });
        // the account may not be loaded yet at start, and Discord can redraw its background layer
        timer = setInterval(refresh, 1500);
        refresh();
    },

    stop() {
        SelectedGuildStore.removeChangeListener(refresh);
        watcher?.disconnect();
        document.removeEventListener("mousemove", onMouse);
        clearInterval(timer);
        remove();
    }
});
