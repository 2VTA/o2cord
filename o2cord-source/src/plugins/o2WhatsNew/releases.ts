/*
 * o2cord, a Discord client mod
 * Copyright (c) 2026 Ryder
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { IMAGES } from "./images";

// New features get a picture (cropped to just the thing that changed);
// fixes are text only. Newest release first - the window shows RELEASES[0].
export interface Feature {
    plugin: string;
    title: string;
    text: string;
    image?: string;
}

export interface Fix {
    plugin?: string;
    text: string;
}

export interface Release {
    version: string;
    /** optional nickname shown next to the version, like "Bread Update" */
    name?: string;
    date: string;
    features: Feature[];
    fixes: Fix[];
}

export const RELEASES: Release[] = [
    {
        version: "1.3.124",
        date: "December 28, 2026",
        features: [],
        fixes: [
            { text: "o2cord stays installed more reliably: an update that gets interrupted no longer leaves half a file behind, and a new Discord version is patched even while the PC is shutting down." }
        ]
    },
    {
        version: "1.3.123",
        date: "December 26, 2026",
        features: [],
        fixes: [
            { text: "o2cord no longer keeps you on normal Discord. When Discord moves you to its new app (Phoenix), o2cord disappears there: install o2cord for Phoenix from the o2cord website." }
        ]
    },
    {
        version: "1.3.122",
        date: "December 25, 2026",
        features: [],
        fixes: [
            { text: "o2cord's core moved to the newest Vencord version, so it keeps up with this month's Discord changes." },
            { text: "About 30 plugins that had quietly stopped working work again, including BetterInvites, Timezones, ClickableRoles, FriendTags, HideServers, ExportMessages, BetterAudioPlayer and RoleColorEverywhere." },
            { text: "Chat commands added by plugins show up in the list again, and so do plugin buttons next to your name and in the top bar." },
            { plugin: "KeywordNotify", text: "Rebuilt for the new inbox." },
            { plugin: "FindReply", text: "The bar that jumps between replies is back." },
            { text: "New setting: Stay on normal Discord. Keeps Discord from moving you to its new Phoenix app." }
        ]
    },
    {
        version: "1.3.121",
        date: "December 17, 2026",
        features: [],
        fixes: [
            { plugin: "VHS", text: "Discord no longer stops for a moment every time it starts or reconnects with VHS on." },
            { plugin: "SmoothType", text: "Lighter while the page is changing." }
        ]
    },
    {
        version: "1.3.120",
        date: "December 9, 2026",
        features: [
            { plugin: "RetroTerminal", title: "Colour your boot screen picture", text: "The boot picture can keep the theme colour, take the picture's own colours, use one colour or a gradient, or be painted by hand with a brush." },
            { plugin: "RetroTerminal", title: "Moving and bigger boot pictures", text: "A GIF now moves on the boot screen, and the Detail buttons (Normal, Big, Huge) keep more of a large picture. 'Show the boot screen now' previews it." }
        ],
        fixes: []
    },
    {
        version: "1.3.119",
        date: "December 8, 2026",
        features: [
            { plugin: "EditUsers", title: "Change how anyone looks, only for you", text: "Turn on EditUsers in Plugins and restart. Then right-click anyone (or open the ⋯ menu on their profile) and choose Edit User: name and name colour, avatar, banner, pronouns, message tag, decoration, effect, nameplate and frame. Nobody else sees the changes.", image: IMAGES.editUsers }
        ],
        fixes: [
            { plugin: "CustomTypingStyle", text: "You can now use server emojis in your typing style without Nitro." },
            { plugin: "CustomTypingStyle", text: "Reset now really removes your saved typing style." }
        ]
    },
    {
        version: "1.3.118",
        date: "December 7, 2026",
        features: [],
        fixes: [
            { plugin: "CustomTypingStyle", text: "Your typing style (emojis, animation, sentence or own phrase) now really saves, and everyone with o2cord sees it. Before, Discord silently ignored the save from the desktop app and your choice went back to the old one after a restart." }
        ]
    },
    {
        version: "1.3.117",
        date: "December 7, 2026",
        features: [],
        fixes: [
            { plugin: "CustomTypingStyle", text: "Other people's custom typing emojis now show even if Discord hasn't turned the feature on for your account, and they are twice as big." },
            { plugin: "CustomTypingStyle", text: "Now on by default, so everyone with o2cord sees your typing emojis." }
        ]
    },
    {
        version: "1.3.116",
        date: "December 6, 2026",
        features: [],
        fixes: [
            { plugin: "CustomTyping", text: "Custom typing phrases (\"is meowing...\") show again after Discord changed its typing line." }
        ]
    },
    {
        version: "1.3.115",
        date: "December 6, 2026",
        features: [
            { plugin: "CustomTypingStyle", title: "Custom Typing Style", text: "Pick the emojis, the animation and the sentence people see when you type, like on the phone. Right-click the message box and choose Custom Typing Style. You can also write your own short phrase." }
        ],
        fixes: [
            { plugin: "AutoZipper", text: "Dropping a folder or a big file (like an .iso) no longer freezes Discord while it is being zipped." },
            { plugin: "CallieRequests", text: "The Typing Phrase card moved out of the Callie window into the new Custom Typing Style window." }
        ]
    },
    {
        version: "1.3.114",
        date: "December 5, 2026",
        features: [],
        fixes: [
            { plugin: "GifCollections", text: "Your GIF collections show in the GIF picker again." }
        ]
    },
    {
        version: "1.3.113",
        date: "December 5, 2026",
        features: [],
        fixes: [
            { plugin: "o2cord", text: "o2cord no longer disappears when Discord updates itself and is then closed without a normal quit." },
            { plugin: "o2cord", text: "Small fix for Callie's website." },
            { plugin: "VHS", text: "With a background picture, server settings stay solid instead of showing the app through them." }
        ]
    },
    {
        version: "1.3.112",
        date: "December 5, 2026",
        features: [],
        fixes: [
            { plugin: "VHS", text: "With a background picture, settings and popup windows are solid again, the server panels are less see-through, and a new slider sets how much." },
            { plugin: "ServerInfo", text: "The Friends, Blocked and Ignored tabs show people again, and the window no longer scrolls sideways." },
            { plugin: "o2cordToolbox", text: "The face on the toolbox button is sharp again, and it smiles when the menu is open (that picture was broken)." },
            { plugin: "Soggy", text: "A button picture pasted from Discord no longer breaks after a day: the old link is renewed. The big picture also fits the screen." }
        ]
    },
    {
        version: "1.3.111",
        date: "December 5, 2026",
        features: [],
        fixes: [
            { plugin: "Profile Frames", text: "ALU's frame switch now reaches Callie by private message, so it works without any channel permission." },
            { plugin: "ProfileTheme", text: "The picture shows again in Discord's new two-column profile window, instead of being covered by a dark column." }
        ]
    },
    {
        version: "1.3.110",
        date: "November 30, 2026",
        features: [
            { plugin: "Bot tags", title: "Callie and Marie have their own colours", text: "The APP tag next to Callie is now pink, and next to Marie it is lime, instead of Discord's blue." }
        ],
        fixes: []
    },
    {
        version: "1.3.109",
        date: "November 30, 2026",
        features: [
            { plugin: "ServerLook", title: "Just the chat in the o2cord server", text: "The channel list now folds away in the o2cord server. Move your mouse to the left edge, right beside the server list, to open it (your mic and settings panel comes with it)." },
            { plugin: "Profile Frames", title: "A Splatoon frame for ALU", text: "ALU has a new Splatoon profile frame, with a button on their own card to switch between it and their checker frame." }
        ],
        fixes: [
            { plugin: "FakeNitro", text: "Stickers from other servers are sent as a picture link again, instead of failing with \"Your message could not be delivered\"." }
        ]
    },
    {
        version: "1.3.108",
        date: "November 29, 2026",
        features: [
            { plugin: "ServerLook", title: "The o2cord server has its own look", text: "A starry picture behind see-through menus while the o2cord server is open, with its own look for the channel and member lists. You can turn it off in Plugins (ServerLook)." },
            { plugin: "O2Review", title: "Rate o2cord", text: "Tell us what you think: the button under Marie's message in #rev, in the o2cord server, opens a short form with stars, comments, and pictures or videos." }
        ],
        fixes: []
    },
    {
        version: "1.3.107",
        date: "November 28, 2026",
        features: [],
        fixes: [
            { plugin: "ProfileSong", text: "Profile songs now play on bots too. A bot's profile card is built differently by Discord, so its song never started." },
            { plugin: "ProfileTheme", text: "Callie's and Marie's pictures are a bit wider on their big profile window." }
        ]
    },
    {
        version: "1.3.106",
        date: "November 28, 2026",
        features: [
            { plugin: "CallieRequests", title: "Pick which part of your picture shows", text: "Adjust position now works for all three pictures in the Callie window: profile theme, nameplate and background. Drag the picture and zoom, and the preview shows what you will get." }
        ],
        fixes: []
    },
    {
        version: "1.3.105",
        date: "November 28, 2026",
        features: [],
        fixes: [
            { plugin: "ProfileTheme", text: "The big profile window no longer zooms into one part of the picture: it fills the window edge to edge, and a square or near-square picture shows completely." },
            { plugin: "ProfileTheme", text: "On the small profile card the picture now starts exactly where you put it in the position editor, on short and tall cards." }
        ]
    },
    {
        version: "1.3.104",
        date: "November 26, 2026",
        features: [
            {
                plugin: "Nameplate",
                title: "A nameplate or background for one server",
                text: "Like the profile picture, a nameplate or a profile background can now be made for one server only. Inside that server people see it instead of the public one, everywhere else they still see the public one."
            }
        ],
        fixes: [
            { plugin: "ProfileTheme", text: "The picture no longer disappears for a moment when you press the Windows key or take a screenshot with Win+Shift+S." },
            { plugin: "ProfileTheme", text: "A picture now sits the same way on your profile card as in the position editor, and covers the whole card without a faded bottom." },
            { plugin: "ProfileTheme", text: "A picture made for one server only can now be saved to your list, and it shows in the preview." },
            { plugin: "Nameplate", text: "A nameplate that vanished and only came back after setting another one now comes back on its own." },
            { plugin: "ussro2", text: "Profile backgrounds are cut to Discord's real banner shape, so what you position is what everyone sees." }
        ]
    },
    {
        version: "1.3.103",
        date: "November 25, 2026",
        features: [
            {
                plugin: "ProfileTheme",
                title: "Move and zoom your profile picture",
                text: "Pick where your profile theme picture sits in the card: drag it, zoom with the wheel or the slider, and watch it on a real profile card. The same \"Adjust position\" button is in the Callie requests window, so the picture you send for review keeps the position you chose."
            },
            {
                plugin: "ProfileTheme",
                title: "A different picture for one server",
                text: "Besides your public picture you can set a second one that replaces it only inside one server you pick. Everywhere else people still see the first one."
            }
        ],
        fixes: [
            { plugin: "FakeNitro", text: "Stickers from other servers are no longer locked in channels that don't allow external stickers or emojis. They show in the sticker picker and are sent as a link (animated ones as a file)." }
        ]
    },
    {
        version: "1.3.102",
        date: "November 23, 2026",
        features: [],
        fixes: [
            { plugin: "PluginShare", text: "A shared plugin now shows up in your friend's o2cord as a message from Callie (Marie when it comes from Ryder) with the plugin's card and switch. The share window opens and ticks faster, and a setting lets you send through the bot instead." }
        ]
    },
    {
        version: "1.3.101",
        date: "November 23, 2026",
        features: [],
        fixes: [
            { plugin: "PluginShare", text: "Sharing a plugin no longer sends from your own account: you pick friends and Callie sends them the message with the plugin's switch. The /share-plugin command opens the same window." }
        ]
    },
    {
        version: "1.3.100",
        date: "November 23, 2026",
        features: [
            {
                plugin: "PluginShare",
                title: "Share a plugin with friends",
                text: "Press the share button on any plugin card, pick friends in a Forward-style window and send. They get a message with a card and a switch for that plugin (and a Restart button if it needs one), so nobody has to search for the name."
            }
        ],
        fixes: [
            { plugin: "FakeNitro", text: "Soundboard sounds from other servers, custom call sounds and the 100-server limit in the join window work again after Discord's change. Discord's own servers can still refuse a join over the limit." },
            { text: "Notices that plugins show only to you (command results and the like) now come from Callie instead of Clyde." }
        ]
    },
    {
        version: "1.3.99",
        date: "November 18, 2026",
        features: [],
        fixes: [
            { plugin: "o2cord Settings", text: "Backup: a clear green Done message now shows right next to Copy code, under Apply code, and under Save and Load, so you can see it worked." }
        ]
    },
    {
        version: "1.3.98",
        date: "November 18, 2026",
        features: [],
        fixes: [
            { plugin: "o2cord Settings", text: "Backup > Share code works through chat now: codes are much shorter (only what you changed), use letters and digits only so chat can't eat characters, are split into parts under Discord's 2000-character limit, and say exactly what went wrong if something is cut or changed. Old codes still apply." }
        ]
    },
    {
        version: "1.3.97",
        date: "November 18, 2026",
        features: [],
        fixes: [
            { plugin: "o2cord Settings", text: "Small improvements to the theme cards." }
        ]
    },
    {
        version: "1.3.96",
        date: "November 17, 2026",
        features: [
            {
                plugin: "o2cord Settings",
                title: "Vice City theme",
                text: "Discord's limited-time Vice City colours (the purple-to-orange theme promoted by Rockstar Games), saved as an o2cord theme. Pick it on the o2cord page, next to the other themes - it keeps working after the promotion ends, and without Nitro."
            }
        ],
        fixes: [
            { plugin: "VoiceMessages", text: "The Preview in Send Voice Message shows again - a player with the waveform, play/pause and the time (Discord's update had made it empty)." },
            { plugin: "o2cord Settings", text: "Backup > Apply code gives an answer every time now (it showed nothing when Discord's message popup failed), and tells you what happened right under the box. A code with broken lines or spaces from a chat still works." },
            { plugin: "o2cord Settings", text: "Message popups across o2cord no longer fail after Discord's update." },
            { plugin: "o2cord Settings", text: "Plugins > o2cord now lists every o2cord plugin, including the built-in ones (ProfileTheme, CallieRequests...)." }
        ]
    },
    {
        version: "1.3.95",
        date: "November 16, 2026",
        features: [],
        fixes: [
            { plugin: "ProfileImages", text: "In the small profile card the picture keeps its own colours again - it was too dark. The text on it stays readable with a soft shadow behind the letters." }
        ]
    },
    {
        version: "1.3.94",
        date: "November 16, 2026",
        features: [],
        fixes: [
            { plugin: "ProfileImages", text: "Profile images show in the small profile card (the one that opens when you click a name) for people who have a profile frame - the frame's dark backing used to cover the picture. The text on the picture is also a bit easier to read." }
        ]
    },
    {
        version: "1.3.93",
        date: "November 16, 2026",
        features: [],
        fixes: [
            { plugin: "ProfileImages", text: "Profile images (animated ones too) show again in the profile panel at the right of a chat - Discord renamed that panel, so it was left without its picture." }
        ]
    },
    {
        version: "1.3.92",
        date: "November 15, 2026",
        features: [],
        fixes: [
            { plugin: "ProfileImages", text: "Profile images show in the big profile window again, behind the whole card (top included), with the name and text readable on top of the picture." }
        ]
    },
    {
        version: "1.3.91",
        date: "November 14, 2026",
        features: [
            {
                plugin: "o2cord Settings",
                title: "Share code",
                text: "Backup now has a Share code card: copy your plugins, their settings and your theme links as one piece of text and send it to a friend. They paste it and it adds to their setup instead of replacing it. Tokens and private things are never put in the code, and Custom CSS is only included if you tick it."
            }
        ],
        fixes: []
    },
    {
        version: "1.3.89",
        date: "November 12, 2026",
        features: [
            {
                plugin: "CustomProfile",
                title: "Discord's whole shop in Custom Profile",
                text: "The avatar decoration, profile effect and frame pickers now list everything from Discord's shop, and the \"I have Nitro\" switch is gone - nothing is locked any more."
            }
        ],
        fixes: [
            { plugin: "ScheduledMessages", text: "Fixed a scheduled message being sent again and again. A daily message now goes out once per day at its time, and the same message is never sent twice in a few minutes." },
            { text: "Pop-up messages (toasts) show again on Discord's newest version." },
            { plugin: "CustomProfile", text: "Profile frames show up on Discord's newest version. Publishing your profile now waits for approval before everyone sees it." },
            { plugin: "Nameplate", text: "Custom nameplates are brighter and no longer look washed out." },
            { text: "o2cord now keeps its settings in its own \"o2cord\" folder. Your old folder is copied over once and left untouched." }
        ]
    },
    {
        version: "1.3.82",
        date: "November 5, 2026",
        features: [
            {
                plugin: "CustomProfile",
                title: "Discord's new badges in Custom Profile",
                text: "Game Variety, Game Time, Streaming, Account Age, Gifting and Last Meadow are here, each with all of its levels. Pick a badge and it opens in a big box like Discord's own Your badges window: the artwork, the rarity, what it is for, and every level to choose from. Nitro and Server Boosting got the same box."
            },
            {
                plugin: "CustomProfile",
                title: "See all your badges",
                text: "On your own profile the +N button now opens a list of every badge you have - Discord's, the ones you added in Custom Profile and o2cord's own - with their names."
            }
        ],
        fixes: [
            { plugin: "CustomProfile", text: "Badges are square tiles now, dates are typed as YYYY-MM-DD (the old date box showed mirrored Arabic months) and the scrollbars are slim and match the theme." },
            { plugin: "ProfileImages", text: "Profile backgrounds load faster, and the card keeps Discord's rounded corners - no more sharp square banner, and no stray strip above the big profile window." },
            { plugin: "KeyboardSounds", text: "Keyboard sounds load again." },
            { plugin: "GifProviderSwitcher", text: "No more error when the GIF provider is set to Klipy." },
            { plugin: "AlwaysAnimate", text: "Nameplates animate again on Discord's newest version." },
            { plugin: "GifMaker", text: "The font list loads again." }
        ]
    },
    {
        version: "1.3.80",
        date: "November 5, 2026",
        features: [
            {
                plugin: "CustomProfile",
                title: "A brand new Custom Profile window",
                text: "Rebuilt from scratch: a live preview of your card on the left, and Identity / Look / Badges / Share tabs on the right. Apply keeps the window open so you can keep tweaking, and Reset now asks before it wipes anything."
            }
        ],
        fixes: [
            { text: "Fixed o2cord not loading (stuck on Starting...) or Discord crashing after Discord's latest update." },
            { plugin: "CustomProfile", text: "The fake \"Second Account?\" placeholder is gone - only your real accounts show up." }
        ]
    },
    {
        version: "1.3.75",
        date: "November 2, 2026",
        features: [],
        fixes: [
            { text: "Picture requests greet you by name on the frame." },
            { text: "Picture requests can be moving GIFs (taking one needs Nitro)." }
        ]
    },
    {
        version: "1.3.74",
        date: "November 2, 2026",
        features: [],
        fixes: [
            { text: "Picture requests from Ryder now come in his profile frame." }
        ]
    },
    {
        version: "1.3.73",
        date: "November 2, 2026",
        features: [],
        fixes: [
            { text: "Picture requests now show on a copy of your own profile card, so you see how it would look before you accept." }
        ]
    },
    {
        version: "1.3.72",
        date: "November 2, 2026",
        features: [],
        fixes: [
            { text: "Opening a profile picture or banner full size works for every profile again." }
        ]
    },
    {
        version: "1.3.71",
        date: "November 2, 2026",
        features: [
            {
                plugin: "O2Presence",
                title: "Pictures from your computer",
                text: "No more copying links: pick a channel once in the Pictures section (a private one is best), then press \"From computer\" next to Large or Small image. The picture is sent to that channel and its link is filled in - and it keeps showing as long as that message is there."
            }
        ],
        fixes: []
    },
    {
        version: "1.3.70",
        date: "November 2, 2026",
        features: [],
        fixes: [
            { plugin: "O2Presence", text: "Pictures copied from a Discord chat no longer stop showing after a day - O2 Presence gets a fresh link from Discord by itself, as long as the picture's message is still there." }
        ]
    },
    {
        version: "1.3.69",
        date: "November 2, 2026",
        features: [],
        fixes: [
            { plugin: "O2Presence", text: "Your presence now shows for everyone again when a preset uses a custom start time from before 1970 - Discord refused the whole status, so only you could see it. The oldest start is now 1970." }
        ]
    },
    {
        version: "1.3.68",
        date: "November 2, 2026",
        features: [
            {
                plugin: "O2Voice",
                title: "O2 Voice - a voice changer",
                text: "Change your voice in voice channels: Chipmunk, Demon, Robot, Radio, Phone, Alien, Underwater, Cave, Ghost, Megaphone, Squid Talk, live Reverse and your own Custom mix. You can also record a whole sentence and send it backwards. Open it from the new microphone button in the top bar (right-click it for a quick voice menu). It needs the free VB-CABLE driver - the window downloads it and walks you through it."
            }
        ],
        fixes: []
    },
    {
        version: "1.3.67",
        date: "October 31, 2026",
        features: [
            {
                plugin: "VHS",
                title: "VHS in the theme picker",
                text: "VHS is now a card next to Normal, Liquid Glass and Retro Terminal. Double-click it for its settings; the Themes page also has quick buttons for the tape colours."
            }
        ],
        fixes: [
            { plugin: "VHS", text: "The background picture now sits behind Discord: it shows through the panels, while pictures, videos and text stay on top of it." },
            { plugin: "VHS", text: "The background picture waits for the blue PLAY screen to finish, then fades in." }
        ]
    },
    {
        version: "1.3.66",
        date: "October 31, 2026",
        features: [
            {
                plugin: "VHS",
                title: "VHS theme",
                text: "Discord as an old VHS tape: faded tape colours (Home tape, Night tape or the VCR's blue screen), red and blue colour fringing on text, interlace lines, grain and tracking noise - and Discord's small updater window and loading screen become the VCR's blue PLAY screen. Pictures keep their real colours and nothing in Discord's layout moves."
            },
            {
                plugin: "VHS",
                title: "Your own background picture",
                text: "Pick any picture or GIF in the VHS settings and it shows behind the tape effects, like an old recording. Clicks still go to Discord as normal."
            }
        ],
        fixes: [
            { plugin: "StreamingCodecDisabler", text: "Fewer black screens when you share your screen: Discord no longer switches your stream in and out of H265 while people join and leave (now on for everyone, you can change it in the plugin)." }
        ]
    },
    {
        version: "1.3.65",
        date: "October 31, 2026",
        features: [],
        fixes: [
            { plugin: "RetroTerminal", text: "Discord opens faster: the retro updater window no longer holds Discord back for 5 seconds on startup." },
            { plugin: "RetroTerminal", text: "Lighter on your PC: the grain is still by default, moving effects hide while a video or stream plays and pause when Discord isn't focused." },
            { text: "Big saved pictures (Who's Watching, NitroServer) moved out of o2cord's settings file, so o2cord loads and saves settings much faster." }
        ]
    },
    {
        version: "1.3.64",
        date: "October 27, 2026",
        features: [
            {
                plugin: "GifCollections",
                title: "Add to collection from the GIF picker",
                text: "Right-click a GIF in the GIF picker to add it to one of your collections (the menu is back: Copy Link, Add To Collection, Edit GIF)."
            }
        ],
        fixes: [
            { plugin: "GifCollections", text: "GIFs saved from a link are sent as GIFs again, not as an mp4 video. (Ones saved before need to be saved again.)" }
        ]
    },
    {
        version: "1.3.63",
        date: "October 26, 2026",
        features: [],
        fixes: [
            { plugin: "BadgeAPI", text: "Badge category labels in dark colours are readable now: the name and ring are lightened so they don't vanish on the dark panel." }
        ]
    },
    {
        version: "1.3.62",
        date: "October 26, 2026",
        features: [
            {
                plugin: "CustomProfile",
                title: "Share your Custom Profile with one click",
                text: "Press Save with \"Publish to others\" on (or the Publish to others button) and your profile goes straight to Callie - no command, no file. Everyone using o2cord sees it within a minute."
            },
            {
                plugin: "CustomProfile",
                title: "Crop your banner like Discord",
                text: "Choosing a banner now opens the same Edit Image window as your profile picture, with a wide crop, zoom and rotate."
            }
        ],
        fixes: [
            { plugin: "CustomProfile", text: "The rotate button in Edit Image now rotates the picture, and what you see in the preview is exactly what gets saved." }
        ]
    },
    {
        version: "1.3.61",
        date: "October 25, 2026",
        features: [
            {
                plugin: "BadgeAPI",
                title: "o2cord badges in \"Your badges\"",
                text: "The badges you get from o2cord now show in Discord's \"Your badges\" panel, with a rarity label. Friend badges have their own orange-heart FRIEND label, and we can now make new categories with their own name, colour and picture."
            },
            {
                plugin: "PlatformIndicators",
                title: "Platform icons in voice",
                text: "The Desktop / Mobile / Web / Console icon now shows next to names in voice channels and on the call tiles."
            },
            {
                plugin: "FakeNitro",
                title: "Soundboard for everyone",
                text: "FakeNitro can now open the Soundboard: sounds from other servers and your own join sound work without Nitro. There is a switch for it in the plugin's settings."
            },
            {
                plugin: "JumpToTop",
                title: "New plugin: Jump To Top",
                text: "A button in the channel header that jumps to the first message in the channel."
            },
            {
                plugin: "DirectFileDownload",
                title: "New plugin: Direct File Download",
                text: "Download Discord files directly instead of opening them in the browser."
            },
            {
                plugin: "GifProviderSwitcher",
                title: "New plugin: GIF Provider Switcher",
                text: "Use Tenor or Giphy for GIF search instead of Klipy."
            },
            {
                plugin: "CustomProfile",
                title: "See everyone's Custom Profile",
                text: "A new switch in the Custom Profile window shows the profiles other o2cord users published (on by default), and Save can now send your own profile straight to Callie."
            }
        ],
        fixes: [
            { plugin: "Translate", text: "Google Translate works again." },
            { plugin: "CustomProfile", text: "Profiles other people published now actually show up for everyone." }
        ]
    },
    {
        version: "1.3.60",
        date: "October 25, 2026",
        features: [
            {
                plugin: "ProfileImages",
                title: "See your own profile image",
                text: "The Profile Images settings now show the picture set for your profile, and a button puts the brightness back to its default."
            }
        ],
        fixes: [
            { text: "Updates no longer restart Discord on you. o2cord still downloads them by itself, and the new version starts the next time you restart Discord yourself." },
            { plugin: "CustomProfile", text: "Picking a badge no longer hides your real badges - they show together." }
        ]
    },
    {
        version: "1.3.59",
        date: "October 25, 2026",
        features: [],
        fixes: [
            { plugin: "WhosWatching", text: "Screen share panel: the picture button now shows even when someone is watching." }
        ]
    },
    {
        version: "1.3.57",
        date: "October 25, 2026",
        features: [],
        fixes: [
            { text: "Every link to a Discord server in o2cord now goes to the o2cord server." }
        ]
    },
    {
        version: "1.3.55",
        date: "October 25, 2026",
        features: [
            {
                plugin: "RetroTerminal",
                title: "Double-click to edit Retro Terminal",
                text: "On the o2cord settings page, double-click the Retro Terminal card to open all its settings - colours, your own colours, the boot picture, font and effects."
            }
        ],
        fixes: []
    },
    {
        version: "1.3.54",
        name: "Bread Update",
        date: "October 24, 2026",
        features: [
            {
                plugin: "o2cord Settings",
                title: "A new look for o2cord Settings",
                text: "The o2cord page in Discord's settings is all new and much simpler: your version and a Restart button up top, the quick switches, the theme picker, the window options in plain words, and the tools at the bottom. Advanced stuff hides behind \"Advanced\".",
                image: IMAGES.breadSettings
            },
            {
                plugin: "o2cord Settings",
                title: "Plugins page",
                text: "Search, then pick All, On, Off, New or o2cord with one click. Cleaner cards, a count of how many plugins you have on, and the built-in plugins tucked away.",
                image: IMAGES.breadPlugins
            },
            {
                plugin: "o2cord Settings",
                title: "Themes, without the wall of text",
                text: "The three info boxes became one small \"Tips\" box, so your themes show straight away.",
                image: IMAGES.breadThemes
            },
            {
                plugin: "o2cord Settings",
                title: "Backup in one card",
                text: "Save your o2cord settings to a file, or load them back - two buttons, that's it.",
                image: IMAGES.breadBackup
            },
            {
                plugin: "o2cord Settings",
                title: "The dev button",
                text: "Press \"dev\" in Tools to meet the people behind o2cord.",
                image: IMAGES.breadDev
            }
        ],
        fixes: [
            { plugin: "o2Settings", text: "The puzzle button at the top is gone - everything it had is on the o2cord settings page now." },
            { plugin: "o2cord Settings", text: "Patch Helper (a developer tool) was removed." }
        ]
    },
    {
        version: "1.3.53",
        date: "October 24, 2026",
        features: [
            {
                plugin: "o2Settings",
                title: "The o2cord Hub",
                text: "The puzzle button at the top now opens one simple window for everything: quick switches, themes, o2cord's plugins grouped by what they do, your profile tools and the news. Anything advanced is one \"More\" click away.",
                image: IMAGES.o2Hub
            }
        ],
        fixes: []
    },
    {
        version: "1.3.52",
        date: "October 24, 2026",
        features: [],
        fixes: [
            { text: "You can drag the Discord window again (to another screen, or snap it to a side) - on the newest Discord the window had stopped moving." }
        ]
    },
    {
        version: "1.3.51",
        date: "October 24, 2026",
        features: [
            {
                plugin: "RetroTerminal",
                title: "Retro Terminal for everyone",
                text: "Turn Discord into an old CRT screen: phosphor colours, glow, scanlines and a terminal boot screen. Open the o2cord Settings panel (puzzle button at the top) -> Themes -> Retro Terminal, and pick a colour."
            },
            {
                plugin: "RetroTerminal",
                title: "New colour: Red",
                text: "Red phosphor joins Amber, Green, Blue and the rest - also in the quick colour picker."
            }
        ],
        fixes: []
    },
    {
        version: "1.3.50",
        date: "October 24, 2026",
        features: [
            {
                plugin: "AntiMoveDeco",
                title: "AntiMoveDeco for everyone",
                text: "Join a voice channel and press the shield button at the top: if someone moves or disconnects you, o2cord takes you straight back. Turn it on in Plugins."
            },
            {
                plugin: "o2Settings",
                title: "Hide Spectators",
                text: "New switch in the o2cord Settings panel (puzzle button at the top): hides the SPECTATORS list under your stream. Your stream picture stays."
            }
        ],
        fixes: []
    },
    {
        version: "1.3.48",
        date: "October 19, 2026",
        features: [],
        fixes: [
            { plugin: "Settings", text: "The Plugins page opens again - 1.3.47 made it show an error." },
            { plugin: "ProfileSong", text: "Profile frames now also show on your own profile card (when you click your picture bottom-left)." }
        ]
    },
    {
        version: "1.3.47",
        date: "October 19, 2026",
        features: [
            {
                plugin: "ProfileSong",
                title: "o2cord profile frames",
                text: "o2cord can now draw its own frames around profiles. The first one is Ryder's: a terminal frame with a light running round the edge - open his profile to see it."
            }
        ],
        fixes: []
    },
    {
        version: "1.3.46",
        date: "October 19, 2026",
        features: [
            {
                plugin: "ProfileSong",
                title: "Profile songs",
                text: "Like MySpace: some profiles now play a short song when you open them, and it fades out when you close the profile. Don't want it? Turn on \"Don't play profile songs\" in ProfileSong's settings."
            }
        ],
        fixes: [
            { plugin: "ServerInfo", text: "Clicking a friend in Server Info opens their profile again (also fixes other places that open profiles)." },
            { plugin: "TenorGifSearch", text: "Picking a GIF works again after a Discord update." }
        ]
    },
    {
        version: "1.3.45",
        date: "October 18, 2026",
        features: [
            {
                plugin: "RetroTerminal",
                title: "Your own colours",
                text: "Pick \"Custom\" in the colour profile and choose your own text and background colours - or let the background follow Discord's own."
            },
            {
                plugin: "RetroTerminal",
                title: "Your own boot picture",
                text: "The picture on the boot screen can now be yours: choose any image in RetroTerminal's settings and it's turned into dot art."
            },
            {
                plugin: "ServerInfo",
                title: "Roles tab",
                text: "Server Info now lists every role with its colour and ID - click a role to copy its ID."
            }
        ],
        fixes: [
            { plugin: "RetroTerminal", text: "Picking a colour profile works again when the colours were set to Discord's own." },
            { plugin: "ServerInfo", text: "The Friends, Blocked and Ignored tabs show people again." },
            { plugin: "ChannelWallpaper", text: "Back for everyone. Syncing wallpapers with friends is now off unless you turn it on (it posts a message in the DM)." },
            { plugin: "CallieRequests", text: "Join the o2cord server from the window with one button, and fix \"Callie can't DM you\" with one click." }
        ]
    },
    {
        version: "1.3.25",
        date: "September 29, 2026",
        features: [
            {
                plugin: "FakePlaying",
                title: "Its own window",
                text: "Fake Playing now opens in a proper window, laid out like plugin settings, instead of the small menu under the button.",
                image: IMAGES.fakePlayingWindow
            },
            {
                plugin: "FakePlaying",
                title: "Game icons",
                text: "Every game shows its real icon and when you last played it, with the most recent at the top.",
                image: IMAGES.fakePlayingGames
            },
            {
                plugin: "O2WindowControls",
                title: "Images from your device",
                text: "Each window button can now use a link or an image picked from your PC (PNG, JPG, WebP or GIF). Switch between them with Link / From device.",
                image: IMAGES.windowControlsDevice
            }
        ],
        fixes: [
            { plugin: "Settings", text: "Plugin settings windows open again. A Discord update had made them crash or open empty." },
            { text: "Closing all open windows at once works again after the same Discord update." }
        ]
    }
];
