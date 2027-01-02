/*
 * Resolution Selector for the Jellyfin web client.
 * Loaded from <head> before Jellyfin's deferred bundles. Under Node the core logic is exported for tests instead.
 * Sticks to ES2017 syntax because Jellyfin also runs in older TV browsers.
 */
(function (root, factory) {
    'use strict';

    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        factory().start(root);
    }
}(typeof window === 'undefined' ? globalThis : window, function () {
    'use strict';

    const LOG_PREFIX = '[ResolutionSelector]';

    // Keys owned by jellyfin-web (appSettings.maxVideoWidth / limitSupportedVideoResolution).
    const KEY_WIDTH = 'maxVideoWidth';
    const KEY_LIMIT = 'limitSupportedVideoResolution';

    // Keys owned by Resolution Selector (per-browser user preferences & active re-encode flag).
    const KEY_FORCE = 'rsForceReencode';
    const KEY_PREF_DEFAULT = 'rsDefaultResolution';
    const KEY_PREF_MODE = 'rsDefaultMode';
    const KEY_PREF_RESET = 'rsResetBehavior';

    const DEFAULT_MODES = ['cap', 'reencode'];
    const RESET_BEHAVIORS = ['keep', 'stop', 'video'];

    const RESOLUTIONS = [
        { width: 3840, name: '4K' },
        { width: 2560, name: '1440p' },
        { width: 1920, name: '1080p' },
        { width: 1280, name: '720p' },
        { width: 852, name: '480p' },
        { width: 640, name: '360p' }
    ];

    // Same list as jellyfin-web's qualityOptions.js.
    const BITRATES = [
        120000000, 80000000, 60000000, 40000000, 20000000, 15000000, 10000000, 8000000,
        6000000, 4000000, 3000000, 1500000, 720000, 420000
    ];

    // Always keep home/LAN bitrates up to 20 Mbps selectable even for low-bitrate AV1/HEVC files.
    const HOME_BITRATE_FLOOR = 20000000;

    const EFFICIENT_CODECS = ['hevc', 'av1', 'vp9'];

    const PLAY_METHODS = {
        DirectPlay: 'Direct Play',
        DirectStream: 'Direct Stream',
        Transcode: 'Transcoding'
    };

    // ---------------------------------------------------------------- formatting

    function formatBitrate(bitrate) {
        if (!(bitrate > 0)) {
            return '';
        }
        if (bitrate >= 1000000) {
            return (Math.round(bitrate / 100000) / 10) + ' Mbps';
        }
        return Math.round(bitrate / 1000) + ' kbps';
    }

    /** Bitrate behind Auto. On a LAN jellyfin-web stores a huge placeholder, which is not worth showing. */
    function formatDetectedBitrate(playback) {
        return playback.isAutomatic && playback.maxBitrate <= BITRATES[0] ? formatBitrate(playback.maxBitrate) : '';
    }

    /** Label for a limit width. 0 is untouched source playback; jellyfin-web uses -1 for "screen resolution". */
    function formatLimit(width) {
        if (!width) {
            return 'Source';
        }
        if (width < 0) {
            return 'Screen';
        }
        const preset = RESOLUTIONS.find(r => r.width === width);
        if (preset) {
            return preset.name;
        }
        return width === 7680 ? '8K' : width + 'px';
    }

    /** For example "3840×2160 · AV1 · 3.8 Mbps · Direct Play". */
    function formatSource(source) {
        const parts = [];
        if (source.width && source.height) {
            parts.push(source.width + '×' + source.height);
        }
        if (source.codec) {
            parts.push(source.codec.toUpperCase());
        }
        if (source.bitrate) {
            parts.push(formatBitrate(source.bitrate));
        }
        if (source.playMethod) {
            parts.push(PLAY_METHODS[source.playMethod] || source.playMethod);
        }
        return parts.join(' · ');
    }

    // ---------------------------------------------------------------- stored limit & user preferences

    /** Returns the enforced width limit, or 0 when direct play is unrestricted. */
    function readLimit(storage) {
        try {
            if (storage.getItem(KEY_LIMIT) !== 'true') {
                return 0;
            }
            return parseInt(storage.getItem(KEY_WIDTH) || '0', 10) || 0;
        } catch (err) {
            return 0;
        }
    }

    /** Returns true when an active explicit resolution should force server-side video re-encoding. */
    function readForceReencode(storage) {
        try {
            return readLimit(storage) > 0 && storage.getItem(KEY_FORCE) === 'true';
        } catch (err) {
            return false;
        }
    }

    function writeLimit(storage, width, forceReencode) {
        const w = width || 0;
        storage.setItem(KEY_WIDTH, String(w));
        storage.setItem(KEY_LIMIT, w ? 'true' : 'false');
        storage.setItem(KEY_FORCE, w > 0 && forceReencode ? 'true' : 'false');
    }

    function snapshotLimit(storage) {
        return [KEY_WIDTH, KEY_LIMIT, KEY_FORCE].map(key => [key, storage.getItem(key)]);
    }

    function restoreLimit(storage, snapshot) {
        snapshot.forEach(([key, value]) => {
            if (value === null) {
                storage.removeItem(key);
            } else {
                storage.setItem(key, value);
            }
        });
    }

    function readPreferences(storage) {
        try {
            const rawRes = parseInt(storage.getItem(KEY_PREF_DEFAULT) || '0', 10) || 0;
            const defaultResolution = RESOLUTIONS.some(r => r.width === rawRes) ? rawRes : 0;
            const rawMode = storage.getItem(KEY_PREF_MODE);
            const defaultMode = DEFAULT_MODES.indexOf(rawMode) !== -1 ? rawMode : 'cap';
            const rawReset = storage.getItem(KEY_PREF_RESET);
            const resetBehavior = RESET_BEHAVIORS.indexOf(rawReset) !== -1 ? rawReset : 'keep';
            return { defaultResolution, defaultMode, resetBehavior };
        } catch (err) {
            return { defaultResolution: 0, defaultMode: 'cap', resetBehavior: 'keep' };
        }
    }

    function writePreferences(storage, prefs) {
        const next = prefs || {};
        const defaultResolution = RESOLUTIONS.some(r => r.width === next.defaultResolution) ? next.defaultResolution : 0;
        const defaultMode = DEFAULT_MODES.indexOf(next.defaultMode) !== -1 ? next.defaultMode : 'cap';
        const resetBehavior = RESET_BEHAVIORS.indexOf(next.resetBehavior) !== -1 ? next.resetBehavior : 'keep';
        storage.setItem(KEY_PREF_DEFAULT, String(defaultResolution));
        storage.setItem(KEY_PREF_MODE, defaultMode);
        storage.setItem(KEY_PREF_RESET, resetBehavior);
        return { defaultResolution, defaultMode, resetBehavior };
    }

    function applyDefaultPreference(storage, prefs) {
        const current = prefs || readPreferences(storage);
        const width = current.defaultResolution || 0;
        writeLimit(storage, width, width > 0 && current.defaultMode === 'reencode');
    }

    function shouldResetOnStop(prefs, stopInfo) {
        if (stopInfo && stopInfo.player && stopInfo.player.isLocalPlayer === false) {
            return false;
        }
        const behavior = prefs && prefs.resetBehavior;
        if (behavior === 'video') {
            return true;
        }
        if (behavior === 'stop') {
            return !(stopInfo && (stopInfo.nextItem || stopInfo.nextMediaType));
        }
        return false;
    }

    function formatPreferencesSummary(prefs) {
        const current = prefs || { defaultResolution: 0, defaultMode: 'cap', resetBehavior: 'keep' };
        const resPart = current.defaultResolution
            ? formatLimit(current.defaultResolution) + (current.defaultMode === 'reencode' ? ' (Force re-encode)' : ' (Cap only)')
            : 'Source';
        const resetLabels = {
            keep: 'Keep selected',
            stop: 'Reset when leaving player',
            video: 'Reset on every video'
        };
        return resPart + ' · ' + (resetLabels[current.resetBehavior] || resetLabels.keep);
    }

    // ---------------------------------------------------------------- options

    /**
     * Resolution choices. Source plays the original stream without forcing transcoding.
     * Selecting an explicit resolution caps width and forces a server re-encode, even at 1:1 source resolution.
     * Presets strictly above the source are hidden (unless currently selected) to avoid implying upscaling,
     * with a small tolerance so slightly cropped (e.g. 1918×800) or slightly wider (e.g. 854×480) rips stay in their tier.
     */
    function getResolutionOptions(sourceWidth, currentLimit, sourceHeight) {
        let options = RESOLUTIONS.map(r => ({ value: r.width, name: r.name }));
        if (currentLimit && !options.some(o => o.value === currentLimit)) {
            options.push({ value: currentLimit, name: formatLimit(currentLimit) });
            options.sort((a, b) => (b.value < 0 ? Infinity : b.value) - (a.value < 0 ? Infinity : a.value));
        }

        const effectiveWidth = Math.max(
            sourceWidth > 0 ? sourceWidth : 0,
            sourceHeight > 0 ? Math.round(sourceHeight * 16 / 9) : 0
        );

        if (effectiveWidth > 0) {
            const fitting = options.filter(o =>
                o.value > 0 && o.value + Math.max(16, Math.round(o.value * 0.02)) >= effectiveWidth
            );
            const sourceOption = fitting[fitting.length - 1];
            if (sourceOption) {
                sourceOption.note = 'Re-encode';
                options = options.filter(o => {
                    if (o.value > sourceOption.value) {
                        if (o.value === currentLimit) {
                            o.noEffect = true;
                            o.note = 'Above source';
                            return true;
                        }
                        return false;
                    }
                    return true;
                });
            }
        }

        options.unshift({ value: 0, name: 'Source', note: 'Direct / Auto' });
        return options;
    }

    /**
     * Bitrate choices: Auto, one step above the source (with 50% headroom for efficient codecs),
     * and always at least up to HOME_BITRATE_FLOOR (20 Mbps) so low-bitrate 4K AV1/HEVC files can
     * still be given high LAN transcode headroom. Options above the source's normal step are marked "Home".
     */
    function getBitrateOptions(sourceBitrate, codec) {
        let reference = sourceBitrate > 0 ? sourceBitrate : 0;
        let values = BITRATES;
        let sourceTop = 0;

        if (reference && reference < BITRATES[0]) {
            if (EFFICIENT_CODECS.indexOf((codec || '').toLowerCase()) !== -1 && reference <= 20000000) {
                reference *= 1.5;
            }
            const above = BITRATES.filter(b => b > reference).slice(-1);
            sourceTop = above.length ? above[0] : reference;
            const ceiling = Math.max(sourceTop, HOME_BITRATE_FLOOR);
            values = BITRATES.filter(b => b <= ceiling);
        }

        return [{ value: 0, name: 'Auto', note: 'No limit' }].concat(values.map(b => {
            const option = { value: b, name: formatBitrate(b) };
            if (sourceTop && b > sourceTop) {
                option.note = 'Home';
            }
            return option;
        }));
    }

    /** Value of the option jellyfin-web would mark as selected. */
    function findSelectedBitrate(options, isAutomatic, maxBitrate) {
        if (isAutomatic || !maxBitrate) {
            return 0;
        }
        const match = options.find(o => o.value > 0 && o.value <= maxBitrate);
        return match ? match.value : options[options.length - 1].value;
    }

    // ---------------------------------------------------------------- playbackManager

    function isPlaybackManager(obj) {
        return !!obj
            && typeof obj.setMaxStreamingBitrate === 'function'
            && typeof obj.getMaxStreamingBitrate === 'function'
            && typeof obj.currentMediaSource === 'function';
    }

    /**
     * Watches calls on the global Events object until one is made on playbackManager, which is not exposed
     * otherwise. Works whether window.Events already exists or is assigned later.
     */
    function captureFromEvents(win, onCapture) {
        let captured = false;
        const patches = [];

        function inspect(obj) {
            if (captured || !isPlaybackManager(obj)) {
                return;
            }
            captured = true;
            // Leave a method alone if someone else wrapped it after us.
            patches.forEach(p => {
                if (p.events[p.name] === p.wrapper) {
                    p.events[p.name] = p.original;
                }
            });
            onCapture(obj);
        }

        function patch(events) {
            if (captured || !events || patches.some(p => p.events === events)) {
                return;
            }
            ['on', 'off', 'trigger'].forEach(name => {
                const original = events[name];
                if (typeof original !== 'function') {
                    return;
                }
                const wrapper = function (obj) {
                    try {
                        inspect(obj);
                    } catch (err) {
                        console.error(LOG_PREFIX, err);
                    }
                    return original.apply(this, arguments);
                };
                events[name] = wrapper;
                patches.push({ events, name, original, wrapper });
            });
        }

        if (win.Events) {
            patch(win.Events);
        }

        const existing = Object.getOwnPropertyDescriptor(win, 'Events');
        if (existing && !existing.configurable) {
            return;
        }

        const chained = existing && (existing.get || existing.set) ? existing : null;
        let value = chained ? undefined : win.Events;
        Object.defineProperty(win, 'Events', {
            configurable: true,
            enumerable: true,
            get() {
                return chained ? chained.get && chained.get.call(win) : value;
            },
            set(events) {
                if (chained) {
                    if (chained.set) {
                        chained.set.call(win, events);
                    }
                } else {
                    value = events;
                }
                patch(events);
            }
        });
    }

    /** Current video and playback state, or null when the selector does not apply. */
    function readPlayback(playbackManager) {
        if (!playbackManager) {
            return null;
        }

        try {
            const player = typeof playbackManager.getCurrentPlayer === 'function' ? playbackManager.getCurrentPlayer() : undefined;
            // The limit lives in this browser's device profile, so it cannot affect a remote player.
            if (!player || player.isLocalPlayer === false) {
                return null;
            }

            const mediaSource = playbackManager.currentMediaSource(player);
            if (!mediaSource || !mediaSource.SupportsTranscoding) {
                return null;
            }

            if (typeof playbackManager.getSupportedCommands === 'function'
                && playbackManager.getSupportedCommands(player).indexOf('SetMaxStreamingBitrate') === -1) {
                return null;
            }

            const video = (mediaSource.MediaStreams || []).find(s => s.Type === 'Video');
            if (!video) {
                return null;
            }

            return {
                player,
                width: video.Width || 0,
                height: video.Height || 0,
                codec: video.Codec || '',
                bitrate: video.BitRate || 0,
                playMethod: typeof playbackManager.playMethod === 'function' ? playbackManager.playMethod(player) : '',
                isAutomatic: typeof playbackManager.enableAutomaticBitrateDetection === 'function'
                    ? !!playbackManager.enableAutomaticBitrateDetection(player)
                    : false,
                maxBitrate: playbackManager.getMaxStreamingBitrate(player) || 0
            };
        } catch (err) {
            console.debug(LOG_PREFIX, 'playback state unavailable', err);
            return null;
        }
    }

    /**
     * Stores the limit and restarts the stream once at the current position. setMaxStreamingBitrate always
     * rebuilds the device profile, which is what makes the new limit take effect.
     * `bitrate` is 0 for Auto, or undefined to keep the current bitrate setting exactly as it is.
     * `forceReencode` defaults to true for explicit resolutions and false for Source (0).
     */
    function applySelection(playbackManager, storage, playback, limit, bitrate, forceReencode) {
        const keepBitrate = bitrate === undefined;
        const automatic = keepBitrate ? playback.isAutomatic : !bitrate;
        const maxBitrate = keepBitrate ? playback.maxBitrate : bitrate;
        const desiredForce = limit > 0 && (forceReencode === undefined ? true : !!forceReencode);

        const previous = snapshotLimit(storage);
        try {
            if (limit !== readLimit(storage) || desiredForce !== readForceReencode(storage)) {
                writeLimit(storage, limit, desiredForce);
            }
            playbackManager.setMaxStreamingBitrate({
                enableAutomaticBitrateDetection: automatic,
                maxBitrate: automatic ? 0 : maxBitrate
            }, playback.player);
        } catch (err) {
            restoreLimit(storage, previous);
            throw err;
        }
    }

    // ---------------------------------------------------------------- forced re-encode

    function isPlaybackInfoUrl(url) {
        return /\/Items\/[^/]+\/PlaybackInfo(?:[?#]|$)/i.test(String(url || ''));
    }

    /**
     * Disables direct play and video stream copy on PlaybackInfo playback requests so selecting an explicit
     * resolution (even 1:1 with the source) forces a clean server-side video re-encode while keeping audio copy.
     */
    function patchPlaybackInfoBody(body) {
        if (typeof body !== 'string') {
            return body;
        }
        try {
            const parsed = JSON.parse(body);
            if (!parsed || typeof parsed !== 'object' || parsed.IsPlayback !== true) {
                return body;
            }
            parsed.EnableDirectPlay = false;
            parsed.EnableDirectStream = false;
            parsed.AllowVideoStreamCopy = false;
            return JSON.stringify(parsed);
        } catch (err) {
            return body;
        }
    }

    function hookPlaybackInfo(win, shouldForce) {
        if (win.__resolutionSelectorPlaybackHooked) {
            return;
        }
        win.__resolutionSelectorPlaybackHooked = true;

        if (win.XMLHttpRequest && win.XMLHttpRequest.prototype) {
            const proto = win.XMLHttpRequest.prototype;
            const origOpen = proto.open;
            const origSend = proto.send;
            if (typeof origOpen === 'function' && typeof origSend === 'function') {
                proto.open = function (method, url) {
                    this.__rsMethod = typeof method === 'string' ? method.toUpperCase() : '';
                    this.__rsUrl = url != null ? String(url) : '';
                    return origOpen.apply(this, arguments);
                };
                proto.send = function (body) {
                    if (this.__rsMethod === 'POST' && isPlaybackInfoUrl(this.__rsUrl) && shouldForce()) {
                        return origSend.call(this, patchPlaybackInfoBody(body));
                    }
                    return origSend.apply(this, arguments);
                };
            }
        }

        if (typeof win.fetch === 'function') {
            const origFetch = win.fetch;
            win.fetch = function (input, init) {
                const url = typeof input === 'string' ? input : (input && input.url ? input.url : String(input || ''));
                const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
                if (method === 'POST' && isPlaybackInfoUrl(url) && init && typeof init.body === 'string' && shouldForce()) {
                    const nextInit = Object.assign({}, init, { body: patchPlaybackInfoBody(init.body) });
                    return origFetch.call(this, input, nextInit);
                }
                return origFetch.apply(this, arguments);
            };
        }
    }

    // ---------------------------------------------------------------- configuration

    function getBasePath(scriptSrc) {
        const match = /^(.*?)\/ResolutionSelector\/client\.js(?:[?#].*)?$/i.exec(scriptSrc || '');
        return match ? match[1] : '..';
    }

    function normalizeConfig(config) {
        const source = config || {};
        return {
            enabled: source.enabled !== false,
            showOsdButton: source.showOsdButton !== false,
            showInSettingsMenu: source.showInSettingsMenu !== false
        };
    }

    function loadConfig(fetchFn, basePath) {
        return Promise.resolve()
            .then(() => fetchFn(basePath + '/ResolutionSelector/config', { cache: 'no-cache' }))
            .then(response => {
                if (!response.ok) {
                    throw new Error('HTTP ' + response.status);
                }
                return response.json();
            })
            .then(normalizeConfig, err => {
                console.warn(LOG_PREFIX, 'using default settings', err);
                return normalizeConfig(null);
            });
    }

    // ---------------------------------------------------------------- user interface

    function el(doc, tag, className, text) {
        const node = doc.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text) {
            node.textContent = text;
        }
        return node;
    }

    function createUi(win, config) {
        const doc = win.document;
        const storage = win.localStorage;
        let playbackManager = null;
        let popover = null;
        let prefsModal = null;
        let transcodingAllowed = true;
        let policyUserId = null;

        function getPlayback() {
            return transcodingAllowed ? readPlayback(playbackManager) : null;
        }

        /** jellyfin-web hides Quality from users who may not transcode; so do we. */
        function checkPolicy() {
            const api = win.ApiClient;
            const userId = api && typeof api.getCurrentUserId === 'function' ? api.getCurrentUserId() : null;
            if (!userId || userId === policyUserId) {
                return;
            }
            policyUserId = userId;
            transcodingAllowed = true;
            Promise.resolve(api.getCurrentUser()).then(user => {
                if (policyUserId === userId) {
                    transcodingAllowed = !(user && user.Policy && user.Policy.EnableVideoPlaybackTranscoding === false);
                    refreshButton();
                }
            }).catch(() => {
                policyUserId = null;
            });
        }

        // ---- player button

        function refreshButton() {
            const gears = doc.getElementsByClassName('btnVideoOsdSettings');
            for (let i = 0; i < gears.length; i++) {
                const gear = gears[i];
                let button = gear.parentNode.querySelector('.btnResolutionSelector');
                if (!button) {
                    button = createButton();
                    gear.parentNode.insertBefore(button, gear);
                }
                updateButton(button);
            }
        }

        function createButton() {
            const button = el(doc, 'button', 'paper-icon-button-light autoSize btnResolutionSelector hide');
            button.type = 'button';
            if (doc.documentElement.classList.contains('layout-tv')) {
                button.classList.add('show-focus');
            }
            const icon = el(doc, 'span', 'xlargePaperIconButton material-icons high_quality rsButtonIcon');
            icon.setAttribute('aria-hidden', 'true');
            button.appendChild(icon);
            button.appendChild(el(doc, 'span', 'rsBadge'));
            button.addEventListener('click', () => openPopover(button));
            return button;
        }

        function setClass(node, name, on) {
            // Skipping no-op writes keeps our own MutationObserver quiet.
            if (node.classList.contains(name) !== on) {
                node.classList.toggle(name, on);
            }
        }

        function updateButton(button) {
            const limit = readLimit(storage);
            const label = formatLimit(limit);
            const title = 'Resolution: ' + label;

            setClass(button, 'hide', !getPlayback());
            setClass(button, 'rsActive', limit !== 0);
            if (button.title !== title) {
                button.title = title;
                button.setAttribute('aria-label', title);
                button.querySelector('.rsBadge').textContent = limit ? label : '';
            }
        }

        // ---- settings menu entry

        function extendSettingsMenu(sheet) {
            const quality = sheet.querySelector('[data-id="quality"]');
            if (!quality || sheet.querySelector('[data-id="resolution-selector"]') || !getPlayback()) {
                return;
            }

            const entry = quality.cloneNode(true);
            entry.setAttribute('data-id', 'resolution-selector');
            entry.removeAttribute('autofocus');
            entry.querySelector('.actionSheetItemText').textContent = 'Resolution';

            let aside = entry.querySelector('.actionSheetItemAsideText');
            if (!aside) {
                aside = el(doc, 'div', 'listItemAside actionSheetItemAsideText');
                entry.appendChild(aside);
            }
            aside.textContent = formatLimit(readLimit(storage));
            quality.parentNode.insertBefore(entry, quality.nextSibling);

            // The sheet was positioned before it grew by one row.
            const top = parseFloat(sheet.style.top);
            const overflow = top + sheet.offsetHeight + 20 - win.innerHeight;
            if (overflow > 0) {
                sheet.style.top = Math.max(10, top - overflow) + 'px';
            }

            // The sheet closes itself when any entry is clicked. Opening after that avoids two stacked dialogs.
            entry.addEventListener('click', () => {
                sheet.addEventListener('close', () => openPopover(findVisibleButton()), { once: true });
            });
        }

        function findVisibleButton() {
            return Array.from(doc.querySelectorAll('.btnResolutionSelector:not(.hide), .btnVideoOsdSettings'))
                .find(b => b.offsetWidth > 0) || null;
        }

        // ---- popover

        /** Makes the player re-evaluate its auto-hide timer, which it suspends while a dialog is open. */
        function pokeIdleTimer() {
            doc.dispatchEvent(new win.KeyboardEvent('keydown'));
        }

        function buildColumn(title, name, options, autoNote) {
            const column = el(doc, 'div', 'rsColumn');
            const heading = el(doc, 'h3', 'rsColumnTitle', title);
            heading.id = 'rsTitle-' + name;
            const list = el(doc, 'div', 'rsOptions');
            list.setAttribute('role', 'radiogroup');
            list.setAttribute('aria-labelledby', heading.id);

            options.forEach(option => {
                const button = el(doc, 'button', 'rsOption');
                button.type = 'button';
                button.setAttribute('role', 'radio');
                button.dataset.group = name;
                button.dataset.value = option.value;
                setClass(button, 'rsNoEffect', !!option.noEffect);

                const check = el(doc, 'span', 'material-icons check rsCheck');
                check.setAttribute('aria-hidden', 'true');
                button.appendChild(check);
                button.appendChild(el(doc, 'span', 'rsOptionName', option.name));
                const note = option.value === 0 && autoNote ? autoNote : option.note;
                if (note) {
                    button.appendChild(el(doc, 'span', 'rsOptionNote', note));
                }
                list.appendChild(button);
            });

            column.appendChild(heading);
            column.appendChild(list);
            return { column, list };
        }

        function openPopover(anchor) {
            closePopover();
            const playback = getPlayback();
            if (!playback) {
                return;
            }

            const limit = readLimit(storage);
            const initialForce = readForceReencode(storage);
            const bitrateOptions = getBitrateOptions(playback.bitrate, playback.codec);
            const initial = {
                resolution: limit,
                bitrate: findSelectedBitrate(bitrateOptions, playback.isAutomatic, playback.maxBitrate),
                force: initialForce
            };
            const pending = Object.assign({}, initial);

            // These class names make jellyfin-web treat this as one of its dialogs: the controls stay
            // visible, and Escape and the mouse wheel do not reach the player.
            const container = el(doc, 'div', 'dialogContainer rsContainer');
            const dialog = el(doc, 'div', 'dialog opened rsDialog');
            dialog.setAttribute('role', 'dialog');
            dialog.setAttribute('aria-modal', 'true');
            dialog.setAttribute('aria-labelledby', 'rsDialogTitle');

            const header = el(doc, 'div', 'rsHeader');
            const title = el(doc, 'h2', 'rsTitle', 'Resolution & Bitrate');
            title.id = 'rsDialogTitle';
            header.appendChild(title);
            header.appendChild(el(doc, 'div', 'rsSource', formatSource(playback)));

            const columns = el(doc, 'div', 'rsColumns');
            const groups = {
                resolution: buildColumn('Resolution', 'resolution', getResolutionOptions(playback.width, limit, playback.height)),
                bitrate: buildColumn('Bitrate', 'bitrate', bitrateOptions,
                    formatDetectedBitrate(playback))
            };
            columns.appendChild(groups.resolution.column);
            columns.appendChild(groups.bitrate.column);

            const footer = el(doc, 'div', 'rsFooter');
            const reset = el(doc, 'button', 'rsAction rsReset', 'Reset');
            const cancel = el(doc, 'button', 'rsAction rsCancel', 'Cancel');
            const apply = el(doc, 'button', 'rsAction rsApply', 'Apply');
            [reset, cancel, apply].forEach(b => {
                b.type = 'button';
                footer.appendChild(b);
            });
            setClass(reset, 'hide', !initial.resolution && !initial.bitrate);

            dialog.appendChild(header);
            dialog.appendChild(columns);
            dialog.appendChild(footer);
            container.appendChild(dialog);

            function update() {
                Object.keys(groups).forEach(name => {
                    Array.from(groups[name].list.children).forEach(button => {
                        const selected = Number(button.dataset.value) === pending[name];
                        button.setAttribute('aria-checked', String(selected));
                        button.tabIndex = selected ? 0 : -1;
                    });
                });
                apply.disabled = pending.resolution === initial.resolution
                    && pending.bitrate === initial.bitrate
                    && pending.force === initial.force;
            }

            function commit() {
                closePopover();
                if (pending.resolution === initial.resolution
                    && pending.bitrate === initial.bitrate
                    && pending.force === initial.force) {
                    return;
                }
                // Playback may have moved on to another item while the dialog was open.
                const current = getPlayback();
                if (!current) {
                    return;
                }
                try {
                    applySelection(
                        playbackManager,
                        storage,
                        current,
                        pending.resolution,
                        pending.bitrate === initial.bitrate ? undefined : pending.bitrate,
                        pending.force
                    );
                } catch (err) {
                    console.error(LOG_PREFIX, 'could not change the stream', err);
                }
                refreshButton();
            }

            function activate(button) {
                if (!button || button.disabled) {
                    return;
                }
                if (button.dataset.group) {
                    const val = Number(button.dataset.value);
                    pending[button.dataset.group] = val;
                    if (button.dataset.group === 'resolution') {
                        pending.force = val > 0;
                    }
                    update();
                } else if (button === reset) {
                    pending.resolution = 0;
                    pending.bitrate = 0;
                    pending.force = false;
                    commit();
                } else if (button === apply) {
                    commit();
                } else {
                    closePopover();
                }
            }

            dialog.addEventListener('click', e => activate(e.target.closest('button')));
            dialog.addEventListener('dblclick', e => {
                const option = e.target.closest('.rsOption');
                if (option) {
                    activate(option);
                    commit();
                }
            });

            // Only close if the press also started outside, so dragging out of the dialog is harmless.
            let pressedOutside = false;
            container.addEventListener('mousedown', e => {
                pressedOutside = e.target === container;
            });
            container.addEventListener('click', e => {
                if (e.target === container && pressedOutside) {
                    closePopover();
                }
            });

            function focusables() {
                return Array.from(dialog.querySelectorAll('button')).filter(b => !b.disabled && b.offsetWidth > 0);
            }

            function moveFocus(key) {
                const current = doc.activeElement;
                const group = current && current.dataset.group;
                const vertical = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
                const horizontal = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
                const actions = [reset, cancel, apply].filter(b => !b.disabled && b.offsetWidth > 0);
                let target = null;

                if (group) {
                    if (vertical) {
                        target = vertical < 0 ? current.previousElementSibling : current.nextElementSibling;
                        if (!target && vertical > 0) {
                            target = actions[actions.length - 1];
                        }
                    } else {
                        const other = horizontal < 0 ? 'resolution' : 'bitrate';
                        if (other !== group) {
                            target = groups[other].list.querySelector('[aria-checked="true"]');
                        }
                    }
                } else if (vertical < 0) {
                    target = groups.resolution.list.lastElementChild;
                } else if (horizontal) {
                    target = actions[actions.indexOf(current) + horizontal];
                }

                if (target) {
                    target.focus();
                }
            }

            /**
             * Runs before every other key handler, so player shortcuts cannot fire while the dialog is open.
             * Buttons are activated here rather than by the browser's click, which jellyfin-web discards in
             * Firefox when it has not seen the matching key press.
             */
            function onKey(e) {
                if (!e.key || e.ctrlKey || e.altKey || e.metaKey) {
                    return;
                }
                // Let media and volume keys through.
                if (/^(Media|Audio|F\d)/.test(e.key)) {
                    return;
                }
                e.stopImmediatePropagation();

                if (e.key !== 'Shift') {
                    e.preventDefault();
                }
                if (e.type !== 'keydown') {
                    return;
                }

                const inside = dialog.contains(doc.activeElement);
                const list = focusables();

                // 461 and 10009 are the Back keys of webOS and Tizen remotes.
                if (['Escape', 'Esc', 'GoBack', 'BrowserBack', 'Backspace'].indexOf(e.key) !== -1
                    || e.keyCode === 461 || e.keyCode === 10009) {
                    closePopover();
                } else if (!inside) {
                    focusSelected();
                } else if (e.key === 'Tab') {
                    const stops = list.filter(b => b.tabIndex === 0);
                    const index = stops.indexOf(doc.activeElement);
                    stops[(index + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
                } else if (e.key === 'Enter' || e.key === ' ') {
                    if (!e.repeat) {
                        activate(doc.activeElement);
                    }
                } else if (e.key.indexOf('Arrow') === 0) {
                    moveFocus(e.key);
                }
            }

            function focusSelected() {
                const selected = groups.resolution.list.querySelector('[aria-checked="true"]');
                if (selected) {
                    selected.focus({ preventScroll: true });
                }
            }

            const closeEvents = ['popstate', 'hashchange'];
            win.addEventListener('keydown', onKey, true);
            win.addEventListener('keyup', onKey, true);
            closeEvents.forEach(name => win.addEventListener(name, closePopover));
            doc.addEventListener('viewbeforehide', closePopover);

            popover = {
                close() {
                    win.removeEventListener('keydown', onKey, true);
                    win.removeEventListener('keyup', onKey, true);
                    closeEvents.forEach(name => win.removeEventListener(name, closePopover));
                    doc.removeEventListener('viewbeforehide', closePopover);
                    container.remove();
                    if (anchor && anchor.isConnected && !anchor.classList.contains('hide')) {
                        anchor.focus({ preventScroll: true });
                    }
                    pokeIdleTimer();
                }
            };

            update();
            doc.body.appendChild(container);
            positionPopover(dialog, anchor);
            Object.keys(groups).forEach(name => {
                const selected = groups[name].list.querySelector('[aria-checked="true"]');
                if (selected) {
                    groups[name].list.scrollTop = selected.offsetTop - groups[name].list.clientHeight / 2;
                }
            });
            focusSelected();
            pokeIdleTimer();
        }

        /** Places the dialog above its button. Narrow screens use a bottom sheet from the stylesheet instead. */
        function positionPopover(dialog, anchor) {
            if (!anchor || win.matchMedia('(max-width: 40em), (max-height: 30em)').matches) {
                return;
            }
            const rect = anchor.getBoundingClientRect();
            const margin = 12;
            const left = rect.left + rect.width / 2 - dialog.offsetWidth / 2;
            dialog.classList.add('rsAnchored');
            dialog.style.left = Math.max(margin, Math.min(left, win.innerWidth - dialog.offsetWidth - margin)) + 'px';
            dialog.style.bottom = Math.max(margin, Math.min(
                win.innerHeight - rect.top + margin,
                win.innerHeight - dialog.offsetHeight - margin
            )) + 'px';
        }

        function closePopover() {
            if (popover) {
                const current = popover;
                popover = null;
                current.close();
            }
        }

        // ---- User Settings -> Resolution Selector

        function isViewingOwnPreferences() {
            try {
                const hash = (win.location && win.location.hash) || '';
                const qIndex = hash.indexOf('?');
                if (qIndex === -1) {
                    return true;
                }
                const params = new win.URLSearchParams(hash.slice(qIndex + 1));
                const targetId = params.get('userId');
                const api = win.ApiClient;
                const currentId = api && typeof api.getCurrentUserId === 'function' ? api.getCurrentUserId() : null;
                return !targetId || !currentId || targetId === currentId;
            } catch (err) {
                return true;
            }
        }

        function closePrefsModal() {
            if (prefsModal) {
                const current = prefsModal;
                prefsModal = null;
                current.close();
            }
        }

        function openPrefsModal(anchor) {
            closePrefsModal();
            const prefs = readPreferences(storage);

            const container = el(doc, 'div', 'dialogContainer rsContainer rsPrefsContainer');
            const dialog = el(doc, 'div', 'dialog opened rsDialog rsPrefsDialog');
            dialog.setAttribute('role', 'dialog');
            dialog.setAttribute('aria-modal', 'true');
            dialog.setAttribute('aria-labelledby', 'rsPrefsTitle');

            const header = el(doc, 'div', 'rsHeader');
            const title = el(doc, 'h2', 'rsTitle', 'Resolution Selector');
            title.id = 'rsPrefsTitle';
            header.appendChild(title);
            header.appendChild(el(doc, 'div', 'rsSource', 'Saved for this browser only'));

            const body = el(doc, 'div', 'rsPrefsBody');

            function buildSelectField(id, labelText, choices, selectedValue, helpText) {
                const field = el(doc, 'div', 'rsField');
                const label = el(doc, 'label', 'rsFieldLabel', labelText);
                label.htmlFor = id;
                const select = el(doc, 'select', 'rsSelect');
                select.id = id;
                choices.forEach(c => {
                    const opt = doc.createElement('option');
                    opt.value = String(c.value);
                    opt.textContent = c.label;
                    if (String(c.value) === String(selectedValue)) {
                        opt.selected = true;
                    }
                    select.appendChild(opt);
                });
                const help = el(doc, 'div', 'rsFieldHelp', helpText);
                field.appendChild(label);
                field.appendChild(select);
                field.appendChild(help);
                return { field, select };
            }

            const resChoices = [{ value: 0, label: 'Source (Direct / Auto)' }]
                .concat(RESOLUTIONS.map(r => ({ value: r.width, label: r.name })));
            const resField = buildSelectField(
                'rsPrefDefaultRes',
                'Default resolution',
                resChoices,
                prefs.defaultResolution,
                'Applied automatically on startup and whenever the resolution resets.'
            );

            const modeField = buildSelectField(
                'rsPrefDefaultMode',
                'Default resolution behavior',
                [
                    { value: 'cap', label: 'Cap only (direct play at or below resolution)' },
                    { value: 'reencode', label: 'Force re-encode (always transcode on server)' }
                ],
                prefs.defaultMode,
                'Controls whether the saved default resolution only caps larger videos or always re-encodes.'
            );

            const resetField = buildSelectField(
                'rsPrefResetBehavior',
                'After changing resolution in the player',
                [
                    { value: 'keep', label: 'Keep selected' },
                    { value: 'stop', label: 'Reset to default when leaving player' },
                    { value: 'video', label: 'Reset to default on every video' }
                ],
                prefs.resetBehavior,
                '"Reset when leaving player" keeps your choice while binge-watching episodes and resets once you exit.'
            );

            function syncModeState() {
                const isSource = Number(resField.select.value) === 0;
                modeField.select.disabled = isSource;
                setClass(modeField.field, 'rsFieldDisabled', isSource);
            }
            resField.select.addEventListener('change', syncModeState);
            syncModeState();

            body.appendChild(resField.field);
            body.appendChild(modeField.field);
            body.appendChild(resetField.field);

            const footer = el(doc, 'div', 'rsFooter');
            const cancel = el(doc, 'button', 'rsAction rsCancel', 'Cancel');
            const save = el(doc, 'button', 'rsAction rsApply', 'Save');
            cancel.type = 'button';
            save.type = 'button';
            footer.appendChild(cancel);
            footer.appendChild(save);

            dialog.appendChild(header);
            dialog.appendChild(body);
            dialog.appendChild(footer);
            container.appendChild(dialog);

            cancel.addEventListener('click', closePrefsModal);
            save.addEventListener('click', () => {
                const saved = writePreferences(storage, {
                    defaultResolution: Number(resField.select.value),
                    defaultMode: modeField.select.value,
                    resetBehavior: resetField.select.value
                });
                applyDefaultPreference(storage, saved);
                refreshPreferencesEntry();
                refreshButton();
                closePrefsModal();
            });

            let pressedOutside = false;
            container.addEventListener('mousedown', e => {
                pressedOutside = e.target === container;
            });
            container.addEventListener('click', e => {
                if (e.target === container && pressedOutside) {
                    closePrefsModal();
                }
            });

            function onKey(e) {
                if (e.key === 'Escape' || e.key === 'Esc') {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    closePrefsModal();
                }
            }

            const closeEvents = ['popstate', 'hashchange'];
            win.addEventListener('keydown', onKey, true);
            closeEvents.forEach(name => win.addEventListener(name, closePrefsModal));

            prefsModal = {
                close() {
                    win.removeEventListener('keydown', onKey, true);
                    closeEvents.forEach(name => win.removeEventListener(name, closePrefsModal));
                    container.remove();
                    if (anchor && anchor.isConnected) {
                        anchor.focus({ preventScroll: true });
                    }
                }
            };

            doc.body.appendChild(container);
            resField.select.focus({ preventScroll: true });
        }

        function refreshPreferencesEntry() {
            const page = doc.getElementById('myPreferencesMenuPage');
            if (!page) {
                return;
            }
            const existing = page.querySelector('.lnkResolutionSelectorPreferences');
            if (!transcodingAllowed || !isViewingOwnPreferences()) {
                if (existing) {
                    existing.remove();
                }
                return;
            }
            const section = page.querySelector('.verticalSection');
            if (!section) {
                return;
            }
            const summaryText = formatPreferencesSummary(readPreferences(storage));
            if (existing) {
                const summary = existing.querySelector('.rsPrefsSummary');
                if (summary && summary.textContent !== summaryText) {
                    summary.textContent = summaryText;
                }
                return;
            }

            const button = el(doc, 'button', 'lnkResolutionSelectorPreferences listItem-border rsPrefsLink');
            button.type = 'button';
            const item = el(doc, 'div', 'listItem');
            const icon = el(doc, 'span', 'material-icons listItemIcon listItemIcon-transparent high_quality');
            icon.setAttribute('aria-hidden', 'true');
            const body = el(doc, 'div', 'listItemBody two-line');
            body.appendChild(el(doc, 'div', 'listItemBodyText', 'Resolution Selector'));
            body.appendChild(el(doc, 'div', 'listItemBodyText secondary rsPrefsSummary', summaryText));
            item.appendChild(icon);
            item.appendChild(body);
            button.appendChild(item);
            button.addEventListener('click', () => openPrefsModal(button));
            section.appendChild(button);
        }

        // ---- wiring

        function onMutations(mutations) {
            let elementsAdded = false;
            mutations.forEach(mutation => {
                mutation.addedNodes.forEach(node => {
                    if (node.nodeType !== 1) {
                        return;
                    }
                    elementsAdded = true;
                    if (config.showInSettingsMenu && node.classList.contains('dialogContainer')) {
                        const sheet = node.querySelector('.actionSheet');
                        if (sheet) {
                            extendSettingsMenu(sheet);
                        }
                    }
                });
            });
            if (elementsAdded) {
                if (config.showOsdButton) {
                    refreshButton();
                }
                refreshPreferencesEntry();
            }
        }

        return {
            attach(manager) {
                playbackManager = manager;
                hookPlaybackInfo(win, () => transcodingAllowed && readForceReencode(storage));

                // Wrap nextTrack/previousTrack so "Reset on every video" resets before getDeviceProfile runs.
                ['nextTrack', 'previousTrack'].forEach(methodName => {
                    const orig = manager[methodName];
                    if (typeof orig === 'function' && !orig.__rsWrapped) {
                        const wrapped = function () {
                            const prefs = readPreferences(storage);
                            if (prefs.resetBehavior === 'video') {
                                applyDefaultPreference(storage, prefs);
                            }
                            return orig.apply(this, arguments);
                        };
                        wrapped.__rsWrapped = true;
                        manager[methodName] = wrapped;
                    }
                });

                // If nothing is currently playing on startup, apply configured default when reset is active
                // (covers closing a tab mid-video) or when a default resolution is set with no active limit.
                if (!readPlayback(manager)) {
                    const startupPrefs = readPreferences(storage);
                    if (startupPrefs.resetBehavior !== 'keep') {
                        applyDefaultPreference(storage, startupPrefs);
                    }
                }

                const refresh = () => {
                    checkPolicy();
                    if (config.showOsdButton) {
                        refreshButton();
                    }
                    refreshPreferencesEntry();
                };

                new win.MutationObserver(onMutations).observe(doc.documentElement, { childList: true, subtree: true });
                win.addEventListener('storage', refresh);
                if (win.Events && typeof win.Events.on === 'function') {
                    ['playbackstart', 'playerchange'].forEach(name => win.Events.on(manager, name, refresh));
                    win.Events.on(manager, 'playbackstop', (e, stopInfo) => {
                        closePopover();
                        const prefs = readPreferences(storage);
                        if (shouldResetOnStop(prefs, stopInfo)) {
                            applyDefaultPreference(storage, prefs);
                        }
                        refresh();
                    });
                }
                refresh();
            }
        };
    }

    // ---------------------------------------------------------------- startup

    function start(win) {
        if (win.__resolutionSelectorStarted) {
            return;
        }
        win.__resolutionSelectorStarted = true;

        // currentScript is only available now, and the hook has to be in place before Jellyfin starts.
        const script = win.document.currentScript;
        const captured = new Promise(resolve => captureFromEvents(win, resolve));
        const configured = loadConfig(win.fetch.bind(win), getBasePath(script && script.src));

        Promise.all([captured, configured]).then(([playbackManager, config]) => {
            if (config.enabled && (config.showOsdButton || config.showInSettingsMenu)) {
                createUi(win, config).attach(playbackManager);
            }
        }).catch(err => console.error(LOG_PREFIX, err));
    }

    return {
        start,
        createUi,
        captureFromEvents,
        isPlaybackManager,
        readPlayback,
        applySelection,
        isPlaybackInfoUrl,
        patchPlaybackInfoBody,
        hookPlaybackInfo,
        readLimit,
        readForceReencode,
        writeLimit,
        readPreferences,
        writePreferences,
        applyDefaultPreference,
        shouldResetOnStop,
        formatPreferencesSummary,
        getResolutionOptions,
        getBitrateOptions,
        findSelectedBitrate,
        formatBitrate,
        formatDetectedBitrate,
        formatLimit,
        formatSource,
        getBasePath,
        normalizeConfig,
        loadConfig
    };
}));
