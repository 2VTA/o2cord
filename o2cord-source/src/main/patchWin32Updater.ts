/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2022 Vendicated and contributors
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

import { app } from "electron";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, watch, writeFileSync } from "original-fs";
import { basename, dirname, join } from "path";

function isNewer($new: string, old: string) {
    const newParts = $new.slice(4).split(".").map(Number);
    const oldParts = old.slice(4).split(".").map(Number);

    for (let i = 0; i < oldParts.length; i++) {
        if (newParts[i] > oldParts[i]) return true;
        if (newParts[i] < oldParts[i]) return false;
    }
    return false;
}

function patchLatest() {
    if (process.env.DISABLE_UPDATER_AUTO_PATCHING) return;

    try {
        const currentAppPath = dirname(process.execPath);
        const currentVersion = basename(currentAppPath);
        const discordPath = join(currentAppPath, "..");

        const latestVersion = readdirSync(discordPath).reduce((prev, curr) => {
            return (curr.startsWith("app-") && isNewer(curr, prev))
                ? curr
                : prev;
        }, currentVersion as string);

        if (latestVersion === currentVersion) return;

        const resources = join(discordPath, latestVersion, "resources");
        const app = join(resources, "app.asar");
        const _app = join(resources, "_app.asar");

        if (!existsSync(app) || statSync(app).isDirectory()) return;

        console.info("[o2cord] Detected Host Update. Repatching...");

        // the loader is built beside app.asar and swapped in, so being ended halfway can't leave Discord without one
        const loader = app + ".new";
        rmSync(loader, { recursive: true, force: true });
        mkdirSync(loader);
        writeFileSync(join(loader, "package.json"), JSON.stringify({
            name: "discord",
            main: "index.js"
        }));
        // if o2cord's files are ever missing, start plain Discord instead of hanging on its splash window
        writeFileSync(join(loader, "index.js"), `const fs = require("fs");
const path = require("path");
const patcher = ${JSON.stringify(join(__dirname, "patcher.js"))};
if (fs.existsSync(patcher)) require(patcher);
else {
    const original = path.join(__dirname, "..", "_app.asar");
    const pkg = require(path.join(original, "package.json"));
    require.main.filename = path.join(original, pkg.main);
    require("electron").app.setAppPath(original);
    require(require.main.filename);
}
`);
        renameSync(app, _app);
        try {
            renameSync(loader, app);
        } catch (err) {
            renameSync(_app, app);
            throw err;
        }
    } catch (err) {
        console.error("[o2cord] Failed to repatch latest host update", err);
    }
}

// A Discord that gets killed (Task Manager, the PC going down, some update restarts) fires none of the quit events below,
// so a new version is also patched as soon as its folder shows up. The updater builds it under a ".app-…" name and renames
// it once it is complete, so it is never seen here half written.
function watchForHostUpdate() {
    let timer: NodeJS.Timeout | undefined;
    try {
        watch(join(dirname(process.execPath), ".."), { persistent: false }, () => {
            clearTimeout(timer);
            timer = setTimeout(patchLatest, 300);
        }).on("error", err => console.error("[o2cord] Stopped watching for host updates", err));
    } catch (err) {
        console.error("[o2cord] Can't watch for host updates", err);
    }
    // in case the folder watch misses it
    setInterval(patchLatest, 60_000).unref();
}

watchForHostUpdate();
// a version that arrived while the last run was being ended
patchLatest();

// Shutting down or signing out of Windows ends Discord without any of the quit events below
app.on("browser-window-created", (_, win) => win.on("session-end", patchLatest));

// Try to patch latest on before-quit
// Discord's Win32 updater will call app.quit() on restart and open new version on will-quit
app.on("before-quit", patchLatest);
// Discord's newer updater can exit without before-quit, which left the new version without o2cord.
// patchLatest does nothing when there is nothing to patch, so running it again is harmless.
app.on("will-quit", patchLatest);
process.on("exit", patchLatest);
