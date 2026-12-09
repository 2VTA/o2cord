/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The brush window for the boot screen picture: drag over the art to colour the
 * parts you want. Only the dots take colour; what isn't painted stays in the
 * theme's colour.
 */

import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import { extractAndLoadChunksLazy } from "@webpack";
import { ColorPicker, Modal, openModalLazy, useEffect, useRef, useState } from "@webpack/common";

import { Run, SWATCHES } from "./bootColors";
import { DOT } from "./bootImage";

// size of one character on the canvas
const CW = 10, CH = 20;
const BRUSHES: [string, number][] = [["Fine", 0], ["Small", 14], ["Medium", 28], ["Big", 55]];
const UNDO_STEPS = 40;

// Discord's own colour picker lives in a part of the app that may not be loaded yet
export const loadColorPicker = extractAndLoadChunksLazy(['type:"USER_SETTINGS_MODAL_OPEN"']);

export function DiscordColor({ value, onChange }: { value: string; onChange(v: string): void; }) {
    return (
        <div style={{ width: 70 }}>
            <ErrorBoundary noop>
                <ColorPicker
                    color={parseInt(value.slice(1), 16) || 0}
                    showEyeDropper
                    onChange={n => { if (n != null) onChange("#" + n.toString(16).padStart(6, "0")); }}
                />
            </ErrorBoundary>
        </div>
    );
}

export const swatchStyle = (value: string, picked: boolean) => ({
    width: 26, height: 26, borderRadius: 6, cursor: "pointer", background: value, padding: 0,
    border: picked ? "3px solid #fff" : "1px solid #666"
});

/** "#rrggbb" -> the 3 hex digits kept per character */
const short = (color: string) => [1, 3, 5].map(i => Math.round(parseInt(color.substr(i, 2), 16) / 17).toString(16)).join("");

interface Options {
    lines: readonly string[];
    /** what was painted before */
    paint: string;
    /** the colours in use now (gradient, picture...), to start painting from */
    current: Run[][] | null;
    themeColor: string;
    onSave(paint: string): void;
}

function PaintModal({ lines, paint, current, themeColor, onSave, modalProps }: Options & { modalProps: any; }) {
    const chars = lines.map(l => [...l]);
    const cols = Math.max(1, ...chars.map(l => l.length));
    const width = cols * CW, height = chars.length * CH;

    const canvas = useRef<HTMLCanvasElement>(null);
    const ring = useRef<HTMLDivElement>(null);
    // "" = not painted
    const cells = useRef<string[][]>(null as any);
    const history = useRef<string[][][]>([]);
    const last = useRef<{ x: number; y: number; } | null>(null);
    const [color, setColor] = useState(SWATCHES[1]);
    const [brush, setBrush] = useState(2);
    const [eraser, setEraser] = useState(false);
    const [steps, setSteps] = useState(0);

    if (!cells.current) {
        const saved = paint.split("\n");
        cells.current = chars.map((line, r) => line.map((_, c) => {
            const spot = saved[r]?.substr(c * 3, 3);
            return spot && spot !== "..." ? spot : "";
        }));
    }

    function drawCell(r: number, c: number) {
        const ctx = canvas.current?.getContext("2d");
        if (!ctx) return;
        const x = c * CW, y = r * CH;
        ctx.fillStyle = "#000";
        ctx.fillRect(x, y, CW, CH);
        ctx.fillStyle = cells.current[r][c] ? "#" + cells.current[r][c] : themeColor;
        const ch = chars[r][c];
        const bits = ch.charCodeAt(0) - 0x2800;
        if (bits >= 0 && bits <= 0xff) {
            for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) {
                if (bits & DOT[dy][dx]) ctx.fillRect(x + dx * 5 + 1, y + dy * 5 + 1, 3.5, 3.5);
            }
        } else {
            ctx.font = "16px Consolas, monospace";
            ctx.textBaseline = "middle";
            ctx.fillText(ch, x, y + CH / 2, CW);
        }
    }

    function redraw() {
        const ctx = canvas.current?.getContext("2d");
        if (!ctx) return;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, width, height);
        cells.current.forEach((line, r) => line.forEach((_, c) => drawCell(r, c)));
    }
    useEffect(redraw, []);

    function remember() {
        history.current.push(cells.current.map(l => l.slice()));
        if (history.current.length > UNDO_STEPS) history.current.shift();
        setSteps(history.current.length);
    }

    function dab(x: number, y: number, value: string) {
        const radius = BRUSHES[brush][1];
        const hit = (r: number, c: number) => {
            if (cells.current[r]?.[c] === undefined || cells.current[r][c] === value) return;
            cells.current[r][c] = value;
            drawCell(r, c);
        };
        // the cell under the pointer always, then everything whose middle is inside the circle
        hit(Math.floor(y / CH), Math.floor(x / CW));
        for (let r = Math.floor((y - radius) / CH); r <= Math.floor((y + radius) / CH); r++) {
            for (let c = Math.floor((x - radius) / CW); c <= Math.floor((x + radius) / CW); c++) {
                if (Math.hypot((c + 0.5) * CW - x, (r + 0.5) * CH - y) <= radius) hit(r, c);
            }
        }
    }

    function pointer(e: any, start: boolean) {
        const box = canvas.current!.getBoundingClientRect();
        const scale = width / box.width;
        const x = (e.clientX - box.left) * scale, y = (e.clientY - box.top) * scale;

        const size = Math.max(BRUSHES[brush][1], CW / 2) * 2 / scale;
        Object.assign(ring.current!.style, {
            display: "block", width: size + "px", height: size + "px",
            left: (e.clientX - box.left - size / 2) + "px", top: (e.clientY - box.top - size / 2) + "px"
        });

        if (start) {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            remember();
            last.current = { x, y };
        }
        // left button paints, right button erases
        if (!last.current || !(e.buttons & 3)) return;
        const value = eraser || e.buttons & 2 ? "" : short(color);
        // fill the gap since the last move, so a fast drag leaves no holes
        const count = Math.max(1, Math.ceil(Math.hypot(x - last.current.x, y - last.current.y) / (CW / 2)));
        for (let i = 1; i <= count; i++) {
            dab(last.current.x + (x - last.current.x) * i / count, last.current.y + (y - last.current.y) * i / count, value);
        }
        last.current = { x, y };
    }

    function replaceAll(next: (r: number, c: number) => string) {
        remember();
        cells.current = cells.current.map((line, r) => line.map((_, c) => next(r, c)));
        redraw();
    }

    function copyCurrent() {
        const colors = current!.map(runs => runs.flatMap(run => [...run.text].map(() => run.color ? short(run.color) : "")));
        replaceAll((r, c) => colors[r]?.[c] ?? "");
    }

    function undo() {
        const previous = history.current.pop();
        if (!previous) return;
        cells.current = previous;
        setSteps(history.current.length);
        redraw();
    }

    const row = { display: "flex", gap: 8, flexWrap: "wrap" as const, alignItems: "center" as const, marginBottom: 8 };

    return (
        <Modal
            {...modalProps}
            size="lg"
            title="Paint the boot picture"
            subtitle="Drag to paint. Right button erases. What you don't paint stays in the theme colour."
            actions={[
                { text: "Cancel", variant: "secondary", onClick: modalProps.onClose },
                {
                    text: "Save",
                    variant: "primary",
                    onClick: () => {
                        onSave(cells.current.map(l => l.map(v => v || "...").join("")).join("\n"));
                        modalProps.onClose();
                    }
                }
            ]}
        >
            <div style={row}>
                {SWATCHES.map(c => <button key={c} type="button" aria-label={c} style={swatchStyle(c, !eraser && color === c)} onClick={() => { setColor(c); setEraser(false); }} />)}
                <DiscordColor value={color} onChange={c => { setColor(c); setEraser(false); }} />
            </div>
            <div style={row}>
                {BRUSHES.map(([label], i) => (
                    <Button key={label} size="small" variant={brush === i ? "primary" : "secondary"} onClick={() => setBrush(i)}>{label}</Button>
                ))}
                <Button size="small" variant={eraser ? "primary" : "secondary"} onClick={() => setEraser(!eraser)}>Eraser</Button>
                <Button size="small" variant="secondary" disabled={!steps} onClick={undo}>Undo</Button>
                <Button size="small" variant="secondary" onClick={() => replaceAll(() => short(color))}>Fill all</Button>
                {current && <Button size="small" variant="secondary" onClick={copyCurrent}>Start from current colours</Button>}
                <Button size="small" variant="dangerSecondary" onClick={() => replaceAll(() => "")}>Erase all</Button>
            </div>
            <div style={{ display: "flex", justifyContent: "center", background: "#000", borderRadius: 8, padding: 8 }}>
                <div style={{ position: "relative", overflow: "hidden", width: `min(100%, ${(55 * width / height).toFixed(2)}vh)` }}>
                    <canvas
                        ref={canvas}
                        width={width}
                        height={height}
                        style={{ display: "block", width: "100%", cursor: "crosshair", touchAction: "none" }}
                        onPointerDown={e => pointer(e, true)}
                        onPointerMove={e => pointer(e, false)}
                        onPointerUp={() => { last.current = null; }}
                        onPointerLeave={() => { ring.current!.style.display = "none"; }}
                        onContextMenu={e => e.preventDefault()}
                    />
                    <div ref={ring} style={{ display: "none", position: "absolute", pointerEvents: "none", borderRadius: "50%", border: `2px solid ${eraser ? "#999" : color}` }} />
                </div>
            </div>
        </Modal>
    );
}

const SafePaintModal = ErrorBoundary.wrap(PaintModal, { noop: false });

export function openPaintEditor(options: Options) {
    openModalLazy(async () => {
        await loadColorPicker().catch(() => { });
        return modalProps => <SafePaintModal {...options} modalProps={modalProps} />;
    });
}
