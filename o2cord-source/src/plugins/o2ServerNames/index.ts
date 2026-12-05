/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Callie's website runs on her keeper's own PC, and Callie only knows the servers she is in. For that one account the
 * server list is left in a file on the PC (see native.ts) so the website can offer those servers too. Everyone else:
 * nothing.
 */

import { Devs } from "@utils/constants";
import definePlugin, { PluginNative } from "@utils/types";
import { GuildStore, UserStore } from "@webpack/common";

const KEEPER = "1542531988727140477"; // @aloshsaudi
// not there on the web build
const Native = VencordNative.pluginHelpers.O2ServerNames as PluginNative<typeof import("./native")> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

// the account isn't known yet when plugins start, so it's checked when the list is written
function save() {
    clearTimeout(timer);
    timer = setTimeout(() => {
        if (UserStore.getCurrentUser()?.id !== KEEPER) return;
        const servers = Object.values(GuildStore.getGuilds() ?? {}).map((g: any) => ({ id: g.id, name: g.name, icon: g.icon ?? null }));
        if (servers.length) void Native?.saveServers(servers);
    }, 5000);
}

export default definePlugin({
    name: "O2ServerNames",
    description: "Lets Callie's website show her keeper's servers by name. Nothing leaves the PC.",
    authors: [Devs.Ryder],
    enabledByDefault: true,
    required: true,
    hidden: true,

    flux: {
        CONNECTION_OPEN: save,
        GUILD_CREATE: save,
        GUILD_UPDATE: save,
        GUILD_DELETE: save
    },

    start: save,
    stop: () => clearTimeout(timer)
});
