/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Lets anyone replace Ryder's picture on the boot screen with their own: the
 * picture is turned into braille art (bootImage.ts), which can be coloured,
 * painted with a brush (PaintEditor.tsx), and moves if the picture does.
 */

import { Button } from "@components/Button";
import { Devs } from "@utils/constants";
import { chooseFile } from "@utils/web";
import { Forms, UserStore, useEffect, useState } from "@webpack/common";

import { BOOT_ART } from "./bootArt";
import { BootColorMode, BootColors, GRADIENTS, paintArt, SWATCHES } from "./bootColors";
import { BootFrame, loadFrames, readPicture, SIZES } from "./bootImage";
import { DiscordColor, loadColorPicker, openPaintEditor, swatchStyle } from "./PaintEditor";

/** Text art pasted by Ryder, tidied: no carriage returns or tabs, no trailing spaces, no blank lines around it. */
export function cleanTextArt(text: string): string {
    const lines = text.replace(/\r/g, "").replace(/\t/g, "    ").split("\n").map(l => l.replace(/\s+$/, ""));
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    return lines.slice(0, 80).map(l => [...l].slice(0, 220).join("")).join("\n");
}

const isRyder = () => UserStore.getCurrentUser()?.id === String(Devs.Ryder.id);

interface Props {
    value: string;
    /** characters across for the next picture */
    size: number;
    onSize(cols: number): void;
    colors: BootColors;
    /** the theme's text colour, for the preview */
    themeColor: string;
    /** frames: more than one when the picture moves */
    onArt(art: string, pictureColors: string, frames: BootFrame[]): void;
    onColors(patch: Partial<BootColors>): void;
    /** shows the boot screen now; false when the theme is off */
    onPreview(): boolean;
}

const MODES: [BootColorMode, string][] = [
    ["theme", "Theme colour"],
    ["picture", "Picture's colours"],
    ["one", "One colour"],
    ["gradient", "Gradient"]
];

const row = { display: "flex", gap: 8, flexWrap: "wrap" as const, alignItems: "center" as const };

export function BootPictureSetting({ value, size: savedSize, onSize, colors: saved, themeColor, onArt, onColors, onPreview }: Props) {
    const [art, setArt] = useState(value);
    const [colors, setColors] = useState(saved);
    const [paste, setPaste] = useState("");
    const [invert, setInvert] = useState(false);
    const [busy, setBusy] = useState(false);
    const [size, setSize] = useState(savedSize);
    // kept while the window is open, so changing the size or the dots redoes the same picture
    const [file, setFile] = useState<File | null>(null);
    const [note, setNote] = useState("");
    const [, setPickerReady] = useState(false);
    useEffect(() => { loadColorPicker().then(() => setPickerReady(true)).catch(() => { }); }, []);
    const [frames, setFrames] = useState<BootFrame[]>([]);
    const [at, setAt] = useState(0);
    useEffect(() => {
        let alive = true;
        loadFrames(value).then(f => { if (alive) setFrames(f); });
        return () => { alive = false; };
    }, []);
    useEffect(() => {
        if (frames.length < 2) return;
        const timer = setTimeout(() => setAt(i => i + 1), frames[at % frames.length].ms);
        return () => clearTimeout(timer);
    }, [frames, at]);

    const lines = art ? art.split("\n") : BOOT_ART;
    const frame = frames.length > 1 ? frames[at % frames.length] : null;
    const shown = frame ? frame.art.split("\n") : lines;
    const painted = paintArt(shown, frame ? { ...colors, picture: frame.colors } : colors);

    const change = (patch: Partial<BootColors>) => {
        setColors(c => ({ ...c, ...patch }));
        onColors(patch);
    };
    const useArt = (next: string, pictureColors: string, moving: BootFrame[] = []) => {
        setArt(next);
        setFrames(moving.length > 1 ? moving : []);
        setAt(0);
        setColors(c => ({ ...c, picture: pictureColors }));
        onArt(next, pictureColors, moving);
    };
    const paint = () => openPaintEditor({
        lines,
        paint: colors.paint,
        current: colors.mode === "paint" ? null : paintArt(lines, colors),
        themeColor,
        onSave: paint => change({ mode: "paint", paint })
    });

    async function convert(picture: File, inv: boolean, cols: number) {
        setBusy(true);
        setNote("");
        try {
            const next = await readPicture(picture, inv, cols);
            useArt(next[0].art, next[0].colors, next);
        } catch {
            setNote("That file could not be read as a picture.");
        } finally {
            setBusy(false);
        }
    }

    async function pick() {
        const picture = await chooseFile("image/png,image/jpeg,image/webp,image/gif");
        if (!picture) return;
        setFile(picture);
        await convert(picture, invert, size);
    }

    return (
        <section>
            <Forms.FormTitle>Boot screen picture</Forms.FormTitle>
            <Forms.FormText>The picture under "Connecting to gateway ..." when Discord starts. Use your own - it's turned into dot art.</Forms.FormText>
            <pre style={{ margin: "10px 0", padding: 10, borderRadius: 6, background: "#000", color: themeColor, fontSize: 6, lineHeight: 1, overflow: "hidden", textShadow: "none" }}>
                {painted
                    ? painted.map((runs, r) => <div key={r} style={{ height: "1em" }}>{runs.map((run, i) => <span key={i} style={{ color: run.color }}>{run.text}</span>)}</div>)
                    : shown.join("\n")}
            </pre>
            <div style={row}>
                <Button size="small" disabled={busy} onClick={() => pick()}>{busy ? "Working..." : "Choose a picture"}</Button>
                <Button size="small" variant="secondary" disabled={busy} onClick={() => { setInvert(!invert); if (file) convert(file, !invert, size); }}>
                    {invert ? "Dark parts lit (on)" : "Dark parts lit (off)"}
                </Button>
                <Button size="small" variant="dangerSecondary" disabled={!art} onClick={() => { setFile(null); useArt("", ""); }}>Back to the original</Button>
            </div>
            <div style={{ ...row, marginTop: 8 }}>
                <Forms.FormText>Detail:</Forms.FormText>
                {SIZES.map(([label, cols]) => (
                    <Button
                        key={cols}
                        size="small"
                        variant={size === cols ? "primary" : "secondary"}
                        disabled={busy}
                        onClick={() => { setSize(cols); onSize(cols); if (file) convert(file, invert, cols); }}
                    >
                        {label}
                    </Button>
                ))}
                {!file && <Forms.FormText>then choose the picture</Forms.FormText>}
            </div>
            <Forms.FormText style={{ marginTop: 6 }}>Bigger keeps more of a large picture (the whole boot screen shrinks to fit it). A GIF goes up to "Big".</Forms.FormText>
            <Forms.FormText style={{ marginTop: 6 }}>A GIF moves on the boot screen{frames.length > 1 ? ` (this one: ${frames.length} frames)` : ""}.</Forms.FormText>
            <Forms.FormText style={{ marginTop: 6 }}>"Dark parts lit" flips which parts light up - try it if your picture comes out mostly empty.</Forms.FormText>

            <Forms.FormTitle style={{ marginTop: 14 }}>Picture colour</Forms.FormTitle>
            <div style={row}>
                {MODES.map(([mode, label]) => (
                    <Button key={mode} size="small" variant={colors.mode === mode ? "primary" : "secondary"} onClick={() => change({ mode })}>{label}</Button>
                ))}
                <Button size="small" variant={colors.mode === "paint" ? "primary" : "secondary"} onClick={paint}>🖌️ Brush</Button>
            </div>
            {colors.mode === "picture" && !painted && (
                <Forms.FormText style={{ marginTop: 6 }}>Press "Choose a picture" to take the colours from it (the original and pasted text have none).</Forms.FormText>
            )}
            {colors.mode === "one" && (
                <div style={{ ...row, marginTop: 8 }}>
                    {SWATCHES.map(c => <button key={c} type="button" aria-label={c} style={swatchStyle(c, colors.one === c)} onClick={() => change({ one: c })} />)}
                    <DiscordColor value={colors.one} onChange={one => change({ one })} />
                </div>
            )}
            {colors.mode === "gradient" && (
                <>
                    <div style={{ ...row, marginTop: 8 }}>
                        {Object.entries(GRADIENTS).map(([id, g]) => (
                            <button
                                key={id}
                                type="button"
                                style={{ ...swatchStyle(`linear-gradient(90deg, ${g.stops.join(", ")})`, colors.gradient === id), width: 82, color: "#000", fontWeight: 700 }}
                                onClick={() => change({ gradient: id })}
                            >
                                {g.label}
                            </button>
                        ))}
                        <Button size="small" variant={colors.gradient === "custom" ? "primary" : "secondary"} onClick={() => change({ gradient: "custom" })}>My two colours</Button>
                        <Button size="small" variant="secondary" onClick={() => change({ sideways: !colors.sideways })}>{colors.sideways ? "Left to right" : "Top to bottom"}</Button>
                    </div>
                    {colors.gradient === "custom" && (
                        <div style={{ ...row, marginTop: 8 }}>
                            <DiscordColor value={colors.from} onChange={from => change({ from })} />
                            <DiscordColor value={colors.to} onChange={to => change({ to })} />
                        </div>
                    )}
                </>
            )}

            <div style={{ ...row, marginTop: 12 }}>
                <Button size="small" variant="secondary" onClick={() => setNote(onPreview() ? "" : "Turn RetroTerminal on first.")}>Show the boot screen now</Button>
                <Forms.FormText>{note || "Click it to close."}</Forms.FormText>
            </div>

            {isRyder() && (
                <div style={{ marginTop: 14 }}>
                    <Forms.FormTitle>Your own text (only you see this)</Forms.FormTitle>
                    <Forms.FormText>Paste any text or text art (braille, ASCII...) - it's shown exactly as pasted, and the boot screen shrinks the text to fit.</Forms.FormText>
                    <textarea
                        value={paste}
                        onChange={e => setPaste(e.currentTarget.value)}
                        spellCheck={false}
                        placeholder="Paste your text here"
                        style={{ width: "100%", height: 140, marginTop: 8, padding: 8, boxSizing: "border-box", resize: "vertical", borderRadius: 6, border: "1px solid #444", background: "#000", color: "#ddd", fontFamily: "Consolas, monospace", fontSize: 8, lineHeight: 1, whiteSpace: "pre", overflow: "auto" }}
                    />
                    <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                        <Button size="small" disabled={!paste.trim()} onClick={() => { useArt(cleanTextArt(paste), ""); setPaste(""); }}>Use this text</Button>
                        <Button size="small" variant="secondary" disabled={!art} onClick={() => setPaste(art)}>Edit the current one</Button>
                    </div>
                </div>
            )}
        </section>
    );
}
