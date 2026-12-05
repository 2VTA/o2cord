/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Writes the server list Callie's website reads on the same PC. Only each server's id, name and icon: nothing about
 * the account, and nothing is sent anywhere.
 */

import { IpcMainInvokeEvent } from "electron";
import { writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

const FILE = join(homedir(), ".o2cord-my-servers.json");

export function saveServers(_: IpcMainInvokeEvent, servers: unknown) {
    if (!Array.isArray(servers)) return;
    const clean = servers.slice(0, 300)
        .filter(s => /^\d{17,20}$/.test(s?.id) && typeof s?.name === "string")
        .map(s => ({ id: s.id, name: s.name.slice(0, 100), icon: /^(a_)?[0-9a-f]{32}$/.test(s.icon) ? s.icon : null }));
    writeFileSync(FILE, JSON.stringify(clean));
}
