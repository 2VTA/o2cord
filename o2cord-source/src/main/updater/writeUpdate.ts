/*
 * o2cord update writer
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { open, rename, unlink } from "fs/promises";

async function writeWhole(file: string, contents: Buffer) {
    if (!contents.length) throw new Error(`The downloaded ${file} is empty.`);

    const handle = await open(file, "w");
    try {
        await handle.writeFile(contents);
        // on disk before it takes the old file's place, so a PC that shuts down right after keeps a whole file
        await handle.sync();
    } finally {
        await handle.close();
    }
}

async function replace(from: string, to: string) {
    for (let attempt = 1; ; attempt++) {
        try {
            return await rename(from, to);
        } catch (err) {
            // an antivirus may hold the old file for a moment
            if (attempt === 5) throw err;
            await new Promise(resolve => setTimeout(resolve, 200 * attempt));
        }
    }
}

// Every file is written beside the real one and swapped in only when all of them are complete, so a Discord that is
// ended or a PC that shuts down during an update keeps the old files instead of half of a new one.
export async function writeUpdateFiles(files: readonly (readonly [string, Buffer])[]) {
    const temps = files.map(([file]) => file + ".new");

    try {
        const written = await Promise.allSettled(files.map(([, contents], i) => writeWhole(temps[i], contents)));
        const failed = written.find(result => result.status === "rejected");
        if (failed) throw (failed as PromiseRejectedResult).reason;

        for (let i = 0; i < files.length; i++) await replace(temps[i], files[i][0]);
    } finally {
        await Promise.all(temps.map(temp => unlink(temp).catch(() => { })));
    }
}
