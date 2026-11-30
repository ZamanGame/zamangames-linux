# Opt-in covers and metadata (plan, nothing built yet)

Rules: off by default; every fetch is a user click ("هات الأغلفة" for a system or one game); covers are cached in the app's data folder and never packaged; the user can always add their own image (drag and drop already works); no game files are ever involved, only pictures and text.

## Sources (official pages only, read 2026-11-26)

| Source | Needs | Notes |
| --- | --- | --- |
| libretro-thumbnails (public static file server, files named after RetroArch playlists) | nothing | The repo has no license file: its issue "License?" (github.com/libretro-thumbnails/libretro-thumbnails/issues/6) shows the question was never settled. Fetch on demand only, never bundle, show the user where the image came from. Lowest effort: match by cleaned game title and system. |
| SteamGridDB API v2 (https://www.steamgriddb.com/api/v2) | the user's own free API key | Covers, heroes, logos. Terms: https://www.steamgriddb.com/terms (read before shipping). The user pastes their own key in Settings, stored locally. |
| ScreenScraper API (https://www.screenscraper.fr/webapi2.php) | the user's own free account; the site bans accounts and IPs that break its rules | Metadata, covers, manuals. Beta API. Needs a developer id for the app; do not ship one without the site's permission. |

## Steps

1. Title matching: clean the file name (region tags, disc numbers) and match by system; the user can correct a wrong match.
2. "Covers" button per system and per game, with a size estimate and a progress bar, cancel and retry.
3. Cache: data folder, one file per game, small WebP/JPEG; a "clear cache" button.
4. Credits line for every source in About and THIRD-PARTY-NOTICES.
5. The existing setting `covers download` stays OFF until the user turns it on and clicks.

Open question for the owner: which of the three to build first. Suggested: libretro-thumbnails (no key), then SteamGridDB with the user's own key.
