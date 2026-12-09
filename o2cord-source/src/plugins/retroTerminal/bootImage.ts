/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Turns a picture into braille art (each character is a 2 x 4 dot block), the
 * size of the original (60 x 31) or bigger. Its colours are kept too. A moving
 * picture (GIF, animated WebP or PNG) gives one piece of art per frame; those
 * are too big for the settings file, so they live in DataStore.
 */

import * as DataStore from "@api/DataStore";

/** characters across -> rows */
export const SIZES: [label: string, cols: number, rows: number][] = [["Normal", 60, 31], ["Big", 90, 46], ["Huge", 120, 62]];
// a moving picture is redrawn many times a second, so it stops at "Big"
const MOVING_MAX_COLS = 90;
/** braille dot bit for (x, y) inside a 2 x 4 cell */
export const DOT = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]];

const FRAMES_KEY = "o2cord.retro.bootFrames";
const MAX_FRAMES = 40;
const MAX_DECODE = 600;
// ordered dithering for moving pictures: the same spot gets the same dots every frame, so it doesn't shimmer
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export interface BootFrame {
    /** rows joined with "\n" */
    art: string;
    /** one line per art row, 3 hex digits per character */
    colors: string;
    ms: number;
}

/** The saved animation, if it belongs to the picture that is set now. */
export async function loadFrames(art: string): Promise<BootFrame[]> {
    const frames = await DataStore.get<BootFrame[]>(FRAMES_KEY).catch(() => undefined);
    return frames && frames.length > 1 && frames[0].art === art ? frames : [];
}

export async function saveFrames(frames: BootFrame[]) {
    await (frames.length > 1 ? DataStore.set(FRAMES_KEY, frames) : DataStore.del(FRAMES_KEY));
}

function surface(cols: number) {
    const canvas = document.createElement("canvas");
    canvas.width = cols * 2;
    canvas.height = (SIZES.find(s => s[1] === cols) ?? SIZES[0])[2] * 4;
    return canvas.getContext("2d", { willReadFrequently: true })!;
}

function convert(ctx: CanvasRenderingContext2D, source: CanvasImageSource, width: number, height: number, invert: boolean, moving: boolean) {
    const { width: W, height: H } = ctx.canvas;
    const COLS = W / 2, ROWS = H / 4;
    // fit inside, centred, black around it
    const scale = Math.min(W / width, H / height);
    const dw = width * scale, dh = height * scale;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(source, (W - dw) / 2, (H - dh) / 2, dw, dh);

    const { data } = ctx.getImageData(0, 0, W, H);
    const gray = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) {
        const v = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
        gray[i] = invert ? 1 - v : v;
    }

    // lit dot where the picture is bright
    const on = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            const v = gray[i];
            if (moving) {
                on[i] = v > (BAYER[(y % 4) * 4 + x % 4] + 0.5) / 16 ? 1 : 0;
                continue;
            }
            // Floyd-Steinberg for still pictures, so faces still read
            const n = v >= 0.5 ? 1 : 0;
            on[i] = n;
            const err = v - n;
            if (x + 1 < W) gray[i + 1] += err * 7 / 16;
            if (y + 1 < H) {
                if (x > 0) gray[i + W - 1] += err * 3 / 16;
                gray[i + W] += err * 5 / 16;
                if (x + 1 < W) gray[i + W + 1] += err * 1 / 16;
            }
        }
    }

    const lines: string[] = [];
    const colors: string[] = [];
    for (let r = 0; r < ROWS; r++) {
        let line = "";
        let tint = "";
        for (let c = 0; c < COLS; c++) {
            let bits = 0, red = 0, green = 0, blue = 0;
            for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) {
                const i = (r * 4 + dy) * W + c * 2 + dx;
                if (on[i]) bits |= DOT[dy][dx];
                red += data[i * 4] / 8;
                green += data[i * 4 + 1] / 8;
                blue += data[i * 4 + 2] / 8;
            }
            line += String.fromCharCode(0x2800 + bits);
            // the dots already carry how bright the spot is, so dark colours are lifted to stay visible on black
            const max = Math.max(red, green, blue);
            const lift = max < 160 ? 160 / Math.max(max, 1) : 1;
            tint += (max < 12 ? [160, 160, 160] : [red * lift, green * lift, blue * lift])
                .map(v => Math.min(15, Math.round(v / 17)).toString(16)).join("");
        }
        lines.push(line);
        colors.push(tint);
    }
    return { art: lines.join("\n"), colors: colors.join("\n") };
}

/** A still picture gives one frame, a moving one up to MAX_FRAMES. */
export async function readPicture(file: Blob, invert = false, cols = 60): Promise<BootFrame[]> {
    const Decoder = (window as any).ImageDecoder;

    if (Decoder && /gif|webp|png/.test(file.type)) {
        const decoder = new Decoder({ data: await file.arrayBuffer(), type: file.type, preferAnimation: true });
        try {
            await decoder.tracks.ready;
            await decoder.completed;
            const total = Math.min(MAX_DECODE, decoder.tracks.selectedTrack?.frameCount ?? 1);
            if (total > 1) {
                const ctx = surface(Math.min(cols, MOVING_MAX_COLS));
                const keep = Math.min(MAX_FRAMES, total);
                const frames: BootFrame[] = [];
                for (let i = 0; i < total; i++) {
                    const { image } = await decoder.decode({ frameIndex: i });
                    // GIFs often say 0 and mean "the usual", which browsers play as 100ms
                    const ms = (image.duration ?? 0) / 1000 || 100;
                    // a long one is thinned evenly; the skipped frames' time goes to the one before
                    if (Math.floor(i * keep / total) === frames.length) {
                        frames.push({ ...convert(ctx, image, image.displayWidth, image.displayHeight, invert, true), ms });
                    } else {
                        frames[frames.length - 1].ms += ms;
                    }
                    image.close();
                }
                return frames.map(f => ({ ...f, ms: Math.max(60, Math.round(f.ms)) }));
            }
        } finally {
            decoder.close();
        }
    }

    const bmp = await createImageBitmap(file);
    return [{ ...convert(surface(cols), bmp, bmp.width, bmp.height, invert, false), ms: 0 }];
}
