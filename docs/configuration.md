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

## Per-browser behavior

Resolution and bitrate caps are stored locally in each browser's `localStorage` for that Jellyfin origin (note that `http://<lan-ip>:8096` and `https://jellyfin.example.com` are separate browser origins):

- `maxVideoWidth` — Maximum width in pixels (`0` for Auto).
- `limitSupportedVideoResolution` — `true` when capped, `false` for Auto.

Because these are Jellyfin's own native web-client keys:

- Limiting a mini-PC or laptop browser to `1080p` leaves your TV, Apple TV, phone, and other desktop browsers on full 4K direct play.
- Changes made in Jellyfin's **User Settings → Playback → Video Quality** stay in sync with the player selector and vice versa.

## Permissions and reverse proxies

- **Transcoding permission:** The selector only appears when the logged-in user has **Allow video playback that requires transcoding** enabled and the active media source supports transcoding.
- **Base URL / subpaths:** The plugin reads Jellyfin's configured network `BaseUrl` automatically when injecting `/ResolutionSelector/client.js` and `/ResolutionSelector/client.css`, so subpath reverse proxies work without extra configuration.
- **Native apps & casting:** Because File Transformation only patches the web client, native apps and remote cast targets are unaffected.
