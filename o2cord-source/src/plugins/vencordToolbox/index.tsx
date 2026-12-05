/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2023 Vendicated and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import "./styles.css";

import { HeaderBarButton } from "@api/HeaderBar";
import { definePluginSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { Popout, useRef, useState } from "@webpack/common";
import type { PropsWithChildren } from "react";

import { renderPopout } from "./menu";

// The o2 face, one letter per pixel: # outline, o face. Drawn as squares instead of a picture, so it stays sharp at
// any screen scale (a shrunken picture dropped pixels and came out crooked).
const TOP = ["..#########..", ".#ooooooooo#.", "#ooo#ooo#ooo#", "#ooo#ooo#ooo#", "#ooo#ooo#ooo#", ".#ooooooooo#.", ".#ooooooooo#."];
const FACE = [...TOP, ".#oo#####oo#.", ".#ooooooooo#.", ".#ooooooooo#.", ".###########."];
const SMILE = [...TOP, ".#oo#ooo#oo#.", ".#ooo###ooo#.", ".#ooooooooo#.", ".###########."];
const COLORS = { "#": "#000000", o: "#e2e0a7" } as Record<string, string>;
const WIDE = 13, TALL = 11;

export const settings = definePluginSettings({
    showPluginMenu: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show the plugins menu in the toolbox",
    }
});

function Icon({ isShown }: { isShown: boolean; }) {
    // every pixel of the face covers a whole number of screen pixels, about 22 wide in all
    const dpr = window.devicePixelRatio || 1;
    const cell = Math.max(1, Math.round(22 * dpr / WIDE)) / dpr;
    return (
        <svg
            aria-hidden="true"
            className="vc-toolbox-icon"
            width={WIDE * cell}
            height={TALL * cell}
            viewBox={`0 0 ${WIDE} ${TALL}`}
            shapeRendering="crispEdges"
        >
            {(isShown ? SMILE : FACE).flatMap((row, y) => Array.from(row, (pixel, x) => pixel in COLORS
                ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={COLORS[pixel]} />
                : null))}
        </svg>
    );
}

function O2cordPopoutButton() {
    const buttonRef = useRef(null);
    const [show, setShow] = useState(false);

    return (
        <Popout
            position="bottom"
            align="right"
            animation={Popout.Animation.NONE}
            shouldShow={show}
            onRequestClose={() => setShow(false)}
            targetElementRef={buttonRef}
            renderPopout={() => renderPopout(() => setShow(false))}
        >
            {(_, { isShown }) => {
                const active = show || isShown;

                return (
                    <HeaderBarButton
                        ref={buttonRef}
                        className="vc-toolbox-btn"
                        onClick={() => setShow(v => !v)}
                        tooltip={active ? null : "o2cord Toolbox"}
                        icon={(props: any) => <Icon {...props} isShown={active} />}
                        iconSize={22}
                        selected={active}
                    />
                );
            }}
        </Popout>
    );
}

export default definePlugin({
    name: "o2cordToolbox",
    description: "Adds a button to the titlebar that houses o2cord quick actions",
    tags: ["Utility", "Developers"],
    authors: [Devs.Ven, Devs.AutumnVN],

    settings,

    patches: [
        {
            find: '?"BACK_FORWARD_NAVIGATION":',
            replacement: {
                match: /(trailing:.{0,50}?)\i\.Fragment,(?=\{children:\[)/,
                replace: "$1$self.TrailingWrapper,"
            }
        }
    ],

    TrailingWrapper({ children }: PropsWithChildren) {
        return (
            <>
                {children}
                <ErrorBoundary key="vc-toolbox" noop>
                    <O2cordPopoutButton />
                </ErrorBoundary>
            </>
        );
    },
});
