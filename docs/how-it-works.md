# How it works

## Loading the client

File Transformation changes files of the web client while they are served; nothing on disk is modified. A startup task registers a callback for `index.html`, which adds the stylesheet and script before `</head>` and respects the configured base URL.

Two details matter:

- **The file name pattern is the literal `index.html`.** File Transformation runs only the first matching pattern and prefers an exact file name. Other plugins register `index.html`, so a regular expression such as `index\.html$` would silently never run next to them.
- **The script is not deferred.** It has to run before Jellyfin's bundles to observe `window.Events`. The first event call that involves `playbackManager` reveals that object, which Jellyfin does not expose otherwise. After that the original functions are restored.

The plugin does not ship Newtonsoft.Json. Plugins are loaded in separate contexts, so the payload is parsed with the `JObject` type that File Transformation itself uses.

## Applying a limit

The limit uses two existing `localStorage` settings of the web client:

| Key | With a limit | Auto |
| --- | --- | --- |
| `maxVideoWidth` | Width in pixels | `0` |
| `limitSupportedVideoResolution` | `true` | `false` |

They are the same settings as the maximum video resolution in Jellyfin's playback settings, so changes there show up in the selector and the other way round.

The client then calls `playbackManager.setMaxStreamingBitrate`. It rebuilds the device profile, now with a width condition, and restarts the stream at the current position. If the source is wider than the limit, the server refuses direct play with the reason `VideoResolutionNotSupported` and scales the video down.

| Resolution | Maximum width |
| --- | --- |
| 4K | 3840 |
| 1440p | 2560 |
| 1080p | 1920 |
| 720p | 1280 |
| 480p | 852 |
| 360p | 640 |

Entries that are at or above the source resolution are dimmed because they do not change the current video.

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
