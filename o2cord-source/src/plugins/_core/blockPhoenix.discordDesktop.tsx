/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings, Settings } from "@api/Settings";
import { Devs } from "@utils/constants";
import { confirmAction } from "@utils/discord";
import { Logger } from "@utils/Logger";
import definePlugin, { StartAt } from "@utils/types";
import { filters, findStoreLazy, onceReady, waitFor } from "@webpack";
import { AuthenticationStore, SettingsRouter } from "@webpack/common";

const logger = new Logger("BlockPhoenix");
const ApexExperimentStore = findStoreLazy("ApexExperimentStore");

const settings = definePluginSettings({}).withPrivateSettings<{
    shownPhoenixNotice?: boolean;
}>();

async function showPhoenixNotice() {
    // Our patch disables the install experiment, so check the original assignment.
    const [, assignment] = ApexExperimentStore.getConfigEvaluationAndAssignment(
        "user", AuthenticationStore.getId(), "2026-11-phoenix-install"
    );
    if (assignment?.variantId !== 1 || assignment.useAsEligibility) return;

    // Discord can load the rollout module after CONNECTION_OPEN.
    const getRolloutClient = await new Promise<(location: string) => string | null>(resolve => {
        waitFor(filters.byCode("forcedClient:", ".ownerId", ".client"), resolve);
    });
    if (getRolloutClient("AutoUpdateManager") !== "phoenix") return;
    if (!await window.DiscordNative?.app.canInstallPhoenix?.()) return;

    const openSettings = await confirmAction({
        title: "o2cord kept you on normal Discord",
        subtitle: (
            <>
                Discord was going to move this PC to its new app (Phoenix). This o2cord is for the normal app, so it would have disappeared.
                Want the new app? Use <strong>o2cord for Phoenix</strong> from the o2cord website, and turn off <strong>Stay on normal Discord</strong> in the o2cord settings.
            </>
        ),
        cancelText: "Got it",
        confirmText: "Open o2cord settings",
        variant: "primary"
    });

    settings.store.shownPhoenixNotice = true;
    if (openSettings) {
        await SettingsRouter.openUserSettings("o2cord_main_panel");
    }
}

export default definePlugin({
    name: "BlockPhoenix",
    description: "Stops Discord from moving you to its new app (Phoenix) by itself, which would make o2cord disappear. Want to move? Turn off \"Stay on normal Discord\" on the o2cord settings page.",
    authors: [Devs.Ven],
    required: true,
    startAt: StartAt.DOMContentLoaded,
    settings,

    patches: [
        {
            find: "2026-11-phoenix-install",
            predicate: () => Settings.blockPhoenix,
            replacement: {
                match: /(?<=name:"2026-11-phoenix-install",.{0,200}?enabled:)(?:!0|true)/,
                replace: "false"
            }
        }
    ],

    start() {
        if (!Settings.blockPhoenix) return;

        // Discord may have already selected Phoenix for the next launch.
        window.DiscordNative?.app.selectLauncherDistribution?.("app")
            .catch((err: Error) => logger.warn("Failed to select classic Discord", err));

        if (!settings.store.shownPhoenixNotice) {
            onceReady.then(showPhoenixNotice)
                .catch(err => logger.warn("Failed to check the Phoenix rollout", err));
        }
    }
});
