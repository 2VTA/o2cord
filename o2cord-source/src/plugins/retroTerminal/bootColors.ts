/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Colours for the boot screen picture only: the theme's own colour, the colours
 * of the picture it was made from, one colour of your own, a gradient, or
 * whatever you painted with the brush.
 */

export type BootColorMode = "theme" | "picture" | "one" | "gradient" | "paint";

export interface BootColors {
    mode: BootColorMode;
    one: string;
    /** a key of GRADIENTS, or "custom" for from -> to */
    gradient: string;
    from: string;
    to: string;
    sideways: boolean;
    /** the picture's own colours: one line per art row, 3 hex digits per character */
    picture: string;
    /** painted with the brush: like picture, but "..." = left in the theme colour */
    paint: string;
}

export const GRADIENTS: Record<string, { label: string; stops: string[]; }> = {
    rainbow: { label: "Rainbow", stops: ["#ff4d4d", "#ffa63d", "#ffe94d", "#4dff7a", "#4dc3ff", "#b36bff"] },
    sunset: { label: "Sunset", stops: ["#ffd84d", "#ff6a3d", "#d13dff"] },
    ocean: { label: "Ocean", stops: ["#7dffea", "#2fa8ff", "#6a5cff"] },
    fire: { label: "Fire", stops: ["#fff27a", "#ff8a1f", "#e0201b"] },
    candy: { label: "Candy", stops: ["#ff7ad9", "#b48cff", "#6fe3ff"] }
};

export const SWATCHES = ["#ffffff", "#ff5fb0", "#b36bff", "#3da5ff", "#29e6d6", "#4dff7a", "#ffd23d", "#ff4d4d"];

const HEX = /^#[0-9a-f]{6}$/i;
const safe = (c: string) => HEX.test(c) ? c : "#ffffff";

function mix(stops: string[], t: number) {
    const at = Math.min(1, Math.max(0, t)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(at));
    const a = parseInt(stops[i].slice(1), 16), b = parseInt(stops[i + 1].slice(1), 16);
    return "#" + [16, 8, 0].map(shift => {
        const x = (a >> shift) & 255, y = (b >> shift) & 255;
        return Math.round(x + (y - x) * (at - i)).toString(16).padStart(2, "0");
    }).join("");
}

/** color "" = the theme's colour */
export interface Run { text: string; color: string; }

/** The art as coloured pieces, row by row. null = it stays in the theme's colour. */
export function paintArt(lines: readonly string[], c: BootColors): Run[][] | null {
    if (c.mode !== "picture" && c.mode !== "one" && c.mode !== "gradient" && c.mode !== "paint") return null;
    const paint = c.paint.split("\n");
    const picture = c.picture.split("\n");
    if (c.mode === "picture" && (!c.picture || picture.length !== lines.length)) return null;

    const width = Math.max(2, ...lines.map(l => [...l].length));
    const stops = c.gradient === "custom" ? [safe(c.from), safe(c.to)] : (GRADIENTS[c.gradient] ?? GRADIENTS.rainbow).stops;

    return lines.map((line, row) => {
        const runs: Run[] = [];
        [...line].forEach((ch, col) => {
            const spot = paint[row]?.substr(col * 3, 3);
            const color = c.mode === "paint" ? (spot && spot !== "..." ? "#" + spot : "")
                : c.mode === "one" ? safe(c.one)
                // sideways in 16 steps: a new colour for every character was ~1900 pieces to draw
                : c.mode === "gradient" ? mix(stops, c.sideways ? Math.round(col / (width - 1) * 15) / 15 : row / Math.max(1, lines.length - 1))
                    : "#" + (picture[row].substr(col * 3, 3) || "fff");
            const last = runs[runs.length - 1];
            if (last?.color === color) last.text += ch;
            else runs.push({ text: ch, color });
        });
        return runs;
    });
}
