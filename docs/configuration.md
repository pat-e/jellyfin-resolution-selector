# Configuration & settings

## Dashboard plugin settings

Open **Dashboard → Plugins → Resolution Selector** to check plugin health and toggle UI integration:

| Setting | Default | Description |
| --- | --- | --- |
| **Enable resolution selector** | Enabled | Injects the client script and stylesheet into `index.html`. Turning this off takes effect on the next page reload without restarting Jellyfin. |
| **Show button in player controls** | Enabled | Adds the **HQ / active-cap** button directly beside the settings gear in the video OSD. |
| **Show Resolution in settings menu** | Enabled | Adds a **Resolution** row inside Jellyfin's native settings gear menu. |

The top of the page also shows live server status from `GET /ResolutionSelector/status`:

- **File Transformation plugin** — Confirms that the File Transformation assembly is loaded.
- **index.html registration** — Confirms that the startup task registered the `index.html` callback without errors.

## Per-browser user preferences

Open **User icon → Settings → Resolution Selector** to configure how the selector behaves on that specific browser/device (stored in `localStorage`, so e.g. a mini-PC and your main desktop stay completely independent even under the same Jellyfin account):

![Per-browser Resolution Selector preferences dialog](settings-screenshot.webp)

| Setting | Default | Options |
| --- | --- | --- |
| **Default resolution** | `Source` | `Source`, `4K`, `1440p`, `1080p`, `720p`, `480p`, `360p` |
| **Default resolution behavior** | `Cap only` | **Cap only** (direct play videos at or below the default resolution; transcode larger ones down) or **Force re-encode** (always transcode video on the server) |
| **After changing resolution in the player** | `Keep selected` | **Keep selected**, **Reset to default when leaving player** (keeps your choice while auto-playing TV episodes, resets when exiting playback), or **Reset to default on every video** |

## Per-browser storage

Resolution caps and preferences are stored locally in each browser's `localStorage` for that Jellyfin origin (note that `http://<lan-ip>:8096` and `https://jellyfin.example.com` are separate browser origins):

- `maxVideoWidth` — Maximum width in pixels (`0` for Source).
- `limitSupportedVideoResolution` — `true` when capped, `false` for Source.
- `rsForceReencode` — `true` when the active resolution should force server-side video re-encoding (manual player selections or `Force re-encode` default mode).
- `rsDefaultResolution`, `rsDefaultMode`, `rsResetBehavior` — Your per-browser preferences from **Settings → Resolution Selector**.

Because these are Jellyfin's own native web-client keys:

- Limiting a mini-PC or laptop browser to `1080p` leaves your TV, Apple TV, phone, and other desktop browsers on full 4K direct play.
- Changes made in Jellyfin's **User Settings → Playback → Video Quality** stay in sync with the player selector and vice versa.

## Permissions and reverse proxies

- **Transcoding permission:** The selector only appears when the logged-in user has **Allow video playback that requires transcoding** enabled and the active media source supports transcoding.
- **Base URL / subpaths:** The plugin reads Jellyfin's configured network `BaseUrl` automatically when injecting `/ResolutionSelector/client.js` and `/ResolutionSelector/client.css`, so subpath reverse proxies work without extra configuration.
- **Native apps & casting:** Because File Transformation only patches the web client, native apps and remote cast targets are unaffected.
