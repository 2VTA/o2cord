/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { AudioPlayerInterface, createAudioPlayer } from "@api/AudioPlayer";
import { HeaderBarButton } from "@api/HeaderBar";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { RenderModalProps } from "@vencord/discord-types";
import { Modal, openModal, React, RestAPI } from "@webpack/common";
let boopSound: AudioPlayerInterface;
let song: AudioPlayerInterface;

function assignSong(url: string, volume: number) {
    song?.delete();
    song = createAudioPlayer(url, { volume, preload: true, persistent: true });
    song.load();
}

function assignBoop(url: string, volume: number) {
    boopSound?.delete();
    boopSound = createAudioPlayer(url, { volume, preload: true, persistent: true });
    boopSound.load();
}

// A picture pasted from Discord stops working after about a day (its link carries an end date). Discord renews such a
// link for anyone who can still see the message, so an old one is renewed here and the chosen picture keeps showing.
const renewed = new Map<string, Promise<string>>();
const isAttachment = (url: string) => /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\//.test(url);
function isOver(url: string) {
    const end = /[?&]ex=([0-9a-f]+)/i.exec(url)?.[1];
    return !end || parseInt(end, 16) * 1000 < Date.now() + 60_000;
}

async function workingLink(url: string): Promise<string> {
    if (!isAttachment(url) || !isOver(url)) return url;
    const earlier = await renewed.get(url);
    if (earlier && !isOver(earlier)) return earlier;
    const asked: Promise<string> = RestAPI.post({ url: "/attachments/refresh-urls", body: { attachment_urls: [url] } })
        .then(res => res.body?.refreshed_urls?.[0]?.refreshed || url, () => url);
    renewed.set(url, asked);
    return asked;
}

function SoggyImage(props: React.ImgHTMLAttributes<HTMLImageElement>) {
    const { imageLink } = settings.use(["imageLink"]);
    const [src, setSrc] = React.useState(() => isAttachment(imageLink!) && isOver(imageLink!) ? undefined : imageLink);

    React.useEffect(() => {
        let live = true;
        void workingLink(imageLink!).then(url => live && setSrc(url));
        return () => { live = false; };
    }, [imageLink]);

    return <img alt="" {...props} src={src} />;
}

function SoggyModal(props: RenderModalProps) {
    if (settings.store.songVolume !== 0) {
        React.useEffect(() => {
            song?.loop();

            return () => {
                song?.stop();
            };
        }, []);
    }

    const boop = (e: React.MouseEvent<HTMLImageElement>) => {
        const { offsetX, offsetY } = e.nativeEvent;

        const region = { x: 155, y: 220, width: 70, height: 70 };

        if (
            settings.store.boopVolume !== 0 &&
            offsetX >= region.x &&
            offsetX <= region.x + region.width &&
            offsetY >= region.y &&
            offsetY <= region.y + region.height
        ) {
            boopSound?.play();
        }
    };

    return (
        <Modal {...props} size="dynamic" title="Soggy Cat">
            <SoggyImage
                onClick={boop}
                style={{ display: "block", maxWidth: "80vw", maxHeight: "75vh" }}
            />
        </Modal>
    );
}

function buildSoggyModal(): any {
    openModal(props => <SoggyModal {...props} />);
}

function SoggyButton() {
    return (
        <HeaderBarButton
            className="soggy-button"
            tooltip={settings.store.tooltipText}
            icon={() => <SoggyImage width={24} height={24} draggable={false} style={{ pointerEvents: "none", objectFit: "cover", borderRadius: 4 }} />}
            onClick={() => buildSoggyModal()}
            selected={false}
        />
    );
}

const settings = definePluginSettings({
    songVolume: {
        description: "Volume of the song. 0 to disable",
        type: OptionType.SLIDER,
        default: 0.25,
        markers: [0, 0.25, 0.5, 0.75, 1],
        stickToMarkers: false,

    },
    boopVolume: {
        description: "Volume of the boop sound",
        type: OptionType.SLIDER,
        default: 0.2,
        markers: [0, 0.25, 0.5, 0.75, 1],
        stickToMarkers: false,
    },
    tooltipText: {
        description: "The text shown when hovering over the button",
        type: OptionType.STRING,
        default: "the soggy",
    },
    imageLink: {
        description: "URL for the image (button and modal)",
        type: OptionType.STRING,
        default: "https://equicord.org/assets/plugins/soggy/cat.png",
    },
    songLink: {
        description: "URL for the song to play",
        type: OptionType.STRING,
        default: "https://github.com/Equicord/Equibored/raw/main/sounds/soggy/song.mp3?raw=true",
        onChange(newValue) {
            assignSong(newValue, settings.store.songVolume * 100);
        },
    },
    boopLink: {
        description: "URL for the boop sound",
        type: OptionType.STRING,
        default: "https://github.com/Equicord/Equibored/raw/main/sounds/soggy/honk.wav?raw=true",
        onChange(newValue) {
            assignBoop(newValue, settings.store.boopVolume * 100);
        }
    }
});

export default definePlugin({
    name: "Soggy",
    description: "Adds a soggy button to the toolbox",
    tags: ["Fun"],
    authors: [Devs.Ryder],
    settings,
    dependencies: ["AudioPlayerAPI", "HeaderBarAPI"],

    headerBarButton: {
        icon: () => <SoggyImage width={24} height={24} draggable={false} style={{ pointerEvents: "none", objectFit: "cover", borderRadius: 4 }} />,
        render: SoggyButton
    },

    start() {
        assignBoop(settings.store.boopLink, settings.store.boopVolume * 100);
        assignSong(settings.store.songLink, settings.store.songVolume * 100);
    },

    stop() {
        boopSound?.delete();
        song?.delete();
    },
});
