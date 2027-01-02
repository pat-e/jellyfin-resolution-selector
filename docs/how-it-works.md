# How it works

## Loading the client

File Transformation changes files of the web client while they are served; nothing on disk is modified. A startup task registers a callback for `index.html`, which adds the stylesheet and script before `</head>` and respects the configured base URL.

Two details matter:

- **The file name pattern is the literal `index.html`.** File Transformation runs only the first matching pattern and prefers an exact file name. Other plugins register `index.html`, so a regular expression such as `index\.html$` would silently never run next to them.
- **The script is not deferred.** It has to run before Jellyfin's bundles to observe `window.Events`. The first event call that involves `playbackManager` reveals that object, which Jellyfin does not expose otherwise. After that the original functions are restored.
- **Stale `304 Not Modified` responses are prevented.** `IndexHtmlCacheMiddleware` (registered via `IPluginServiceRegistrator`) strips `If-None-Match` and `If-Modified-Since` before Jellyfin's static file middleware serves `/web/index.html` (and restores `If-None-Match` afterward for File Transformation's transformed-ETag check). That ensures browsers that cached the untransformed `index.html` pick up the plugin on their next normal visit or `F5` without needing a hard refresh (`Ctrl+Shift+R`).

The plugin does not ship Newtonsoft.Json. Plugins are loaded in separate contexts, so the payload is parsed with the `JObject` type that File Transformation itself uses.

## Applying a limit

The limit uses two existing `localStorage` settings of the web client:

| Key | Explicit resolution | Source |
| --- | --- | --- |
| `maxVideoWidth` | Width in pixels | `0` |
| `limitSupportedVideoResolution` | `true` | `false` |

They are the same settings as the maximum video resolution in Jellyfin's playback settings, so changes there show up in the selector and the other way round.

When **Source** (`Direct / Auto`) is selected, playback uses the original stream (direct play or remux) without forcing a re-encode.

When any explicit resolution is selected (including 1:1 with the source, marked **Re-encode**), the client writes the width cap, forces `EnableDirectPlay: false`, `EnableDirectStream: false`, and `AllowVideoStreamCopy: false` on `POST /Items/{id}/PlaybackInfo` playback requests, and calls `playbackManager.setMaxStreamingBitrate` to restart the stream at the current position. That scales larger sources down to the chosen width and forces a clean server-side video re-encode (while preserving audio stream copy) even when the source is already at that resolution — useful for problematic AV1/10-bit files in browsers.

| Resolution | Maximum width |
| --- | --- |
| 4K | 3840 |
| 1440p | 2560 |
| 1080p | 1920 |
| 720p | 1280 |
| 480p | 852 |
| 360p | 640 |

Presets strictly above the source resolution are hidden (unless one is already selected from a previous video) so the menu never implies upscaling. A small 2% and height-aware tolerance keeps slightly cropped rips (such as `1918×800`), slightly wider rips (such as `854×480`), and 4:3 videos (`1440×1080`) in their proper tier; the tier matching the source is marked **Re-encode**.

Bitrates follow Jellyfin's Quality menu (one step above the source and everything below it, with 50% headroom for HEVC, AV1, and VP9 sources), and always keep options up to **20 Mbps** available for home/LAN playback so low-bitrate 4K AV1 files can still transcode with plenty of headroom. Bitrates above the source's normal step are marked **Home**.

## When the selector is hidden

- The user may not transcode video.
- The server cannot transcode the current media.
- Playback runs on another device.

## Endpoints

| Path | Access | Purpose |
| --- | --- | --- |
| `GET /ResolutionSelector/client.js` | Anonymous | Client script |
| `GET /ResolutionSelector/client.css` | Anonymous | Client stylesheet |
| `GET /ResolutionSelector/config` | Anonymous | `enabled`, `showOsdButton`, `showInSettingsMenu`, `version` |
| `GET /ResolutionSelector/status` | Administrator | File Transformation status and plugin version |

The client files are anonymous because the login page loads them as well.

## Troubleshooting

- **The dashboard shows that File Transformation was not found:** install or enable it, then restart Jellyfin.
- **The status is green, but the button is missing:** reload the page without the browser cache and check that the user may transcode video.
- **A limit has no effect:** the source is probably not wider than the limit. The dialog shows the source resolution at the top.
