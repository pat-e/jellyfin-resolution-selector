# jellyfin-resolution-selector

A lightweight Jellyfin 12 plugin that adds a combined **resolution + bitrate selector** directly to the web video player.

Jellyfin's built-in Quality menu only caps **bitrate**, so low-bitrate 4K AV1/HEVC files (e.g. under 4 Mbps) keep direct-playing in 4K even on a weaker mini-PC or browser. This plugin lets each browser pick a real maximum resolution (360p to 4K, or Auto) alongside a bitrate cap and switches the stream cleanly at the current playback position.

![Resolution & Bitrate selector in the Jellyfin web player](docs/screenshot.webp)

## Highlights

- **Real resolution cap + forced re-encode per browser** — Choose **Source** for untouched direct play, or pick any explicit resolution (`360p` to `4K`) to force a server-side video transcode at that resolution (even 1:1 with the source to work around problematic AV1/10-bit streams in browsers) without affecting other devices or native apps.
- **Resolution + bitrate in one switch** — Adjust resolution, bitrate, or both together and apply in a single stream restart from the exact timestamp.
- **Native player integration** — Adds an **HQ / active-cap** button (showing e.g. `1080p` when capped) right next to the settings gear, plus a **Resolution** entry inside the settings menu.
- **Per-browser user preferences** — Under **User icon → Settings → Resolution Selector**, each browser can choose its own default resolution, **Cap only** vs **Force re-encode** default behavior, and whether changes in the player persist, reset when leaving the player (binge-watch friendly), or reset on every video.
- **Works everywhere in the web client** — Mouse, touch, keyboard navigation, and TV remote support; automatically hidden for users without transcoding permission or when casting to remote players.
- **Non-destructive delivery** — Injected cleanly at request time via the [File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation) plugin, so Jellyfin web updates never break it.

## Requirements

- **Jellyfin 12.0+** (tested on Jellyfin 12.4.0)
- **[File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation)** plugin v3.0+
- User account with **Allow video playback that requires transcoding** enabled

## Quick start

1. Install the **[File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation#installation)** plugin first (follow its GitHub installation instructions for its current repository URL).
2. In Jellyfin, open **Dashboard → Plugins → Manage Repositories** and add this repository:
   - **Resolution Selector:** `https://raw.githubusercontent.com/pat-e/jellyfin-resolution-selector/main/manifest.json`
3. Open **Catalog**, install **Resolution Selector**, restart Jellyfin, and reload the web client.

To verify the hook is active, open **Dashboard → Plugins → Resolution Selector** — both File Transformation status checks should show green.

## Usage

Start any video and click the **HQ** button next to the settings gear (or open the gear menu and select **Resolution**):

- Pick **Source** for original playback, or pick any explicit **Resolution** (including 1:1 **Re-encode**), **Bitrate**, or both, then click **Apply** (double-clicking any option applies immediately).
- When a resolution is active, the player button displays it (for example **1080p**).
- Click **Reset** to return to **Source** resolution and **Auto** bitrate.
- The choice is stored per browser in `localStorage` and carries over to subsequent videos on that device.

## Documentation

- **[Configuration & settings](docs/configuration.md)** — Dashboard toggles, status checks, per-browser storage, and reverse-proxy `BaseUrl` support
- **[How it works](docs/how-it-works.md)** — File Transformation `index.html` injection, Jellyfin device-profile width limits, API endpoints, and troubleshooting
- **[Building & releasing](docs/development.md)** — `src/` repository layout, running tests with Docker or .NET 10, packaging, and automated GitHub releases

## License

[GPL-3.0](LICENSE)
