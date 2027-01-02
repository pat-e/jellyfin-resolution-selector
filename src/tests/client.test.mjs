import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const client = createRequire(import.meta.url)('../Jellyfin.Plugin.ResolutionSelector/Web/resolution-selector.js');

function createStorage(initial = {}) {
    const data = new Map(Object.entries(initial));
    return {
        getItem: key => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: key => data.delete(key),
        dump: () => Object.fromEntries(data)
    };
}

function createEvents() {
    const calls = [];
    return {
        calls,
        on(obj, type) { calls.push(['on', obj, type]); return 'on-result'; },
        off(obj, type) { calls.push(['off', obj, type]); },
        trigger(obj, type, args) { calls.push(['trigger', obj, type, args]); }
    };
}

function createManager(overrides = {}) {
    const calls = [];
    const player = { isLocalPlayer: true };
    return {
        calls,
        player,
        getCurrentPlayer: () => player,
        currentMediaSource: () => ({
            SupportsTranscoding: true,
            MediaStreams: [
                { Type: 'Audio', BitRate: 128000 },
                { Type: 'Video', Width: 3840, Height: 2160, Codec: 'av1', BitRate: 3800000 }
            ]
        }),
        getSupportedCommands: () => ['SetMaxStreamingBitrate'],
        playMethod: () => 'DirectPlay',
        enableAutomaticBitrateDetection: () => true,
        getMaxStreamingBitrate: () => 42000000,
        setMaxStreamingBitrate: (options, target) => calls.push({ options, target }),
        ...overrides
    };
}

describe('captureFromEvents', () => {
    it('captures playbackManager when Events is assigned later', () => {
        const win = {};
        const captured = [];
        client.captureFromEvents(win, pm => captured.push(pm));

        const events = createEvents();
        win.Events = events;
        assert.equal(win.Events, events, 'the original object must stay in place');

        const manager = createManager();
        events.on({}, 'unrelated');
        assert.equal(captured.length, 0);
        assert.equal(events.on(manager, 'playbackstart'), 'on-result');
        assert.deepEqual(captured, [manager]);
    });

    it('captures through trigger when Events already exists', () => {
        const events = createEvents();
        const manager = createManager();
        const captured = [];
        client.captureFromEvents({ Events: events }, pm => captured.push(pm));
        events.trigger(manager, 'playerchange', [1]);

        assert.deepEqual(captured, [manager]);
        assert.deepEqual(events.calls, [['trigger', manager, 'playerchange', [1]]]);
    });

    it('captures once and then restores the original methods', () => {
        const events = createEvents();
        const { on, off, trigger } = events;
        let count = 0;
        client.captureFromEvents({ Events: events }, () => count++);
        events.on(createManager(), 'a');
        events.on(createManager(), 'b');

        assert.equal(count, 1);
        assert.deepEqual([events.on, events.off, events.trigger], [on, off, trigger]);
    });

    it('keeps a wrapper that another plugin added on top', () => {
        const events = createEvents();
        client.captureFromEvents({ Events: events }, () => {});
        const ours = events.on;
        const theirs = function (...args) { return ours.apply(this, args); };
        events.on = theirs;
        events.on(createManager(), 'a');
        assert.equal(events.on, theirs);
    });

    it('chains an accessor defined by another plugin', () => {
        const win = {};
        let stored;
        Object.defineProperty(win, 'Events', { configurable: true, get: () => stored, set: v => { stored = v; } });
        const captured = [];
        client.captureFromEvents(win, pm => captured.push(pm));
        const events = createEvents();
        win.Events = events;

        assert.equal(stored, events);
        assert.equal(win.Events, events);
        events.on(createManager(), 'a');
        assert.equal(captured.length, 1);
    });

    it('tolerates null targets', () => {
        const events = createEvents();
        client.captureFromEvents({ Events: events }, () => assert.fail());
        events.on(null, 'a');
        events.trigger(undefined, 'a');
        assert.equal(events.calls.length, 2);
    });
});

describe('stored limit', () => {
    it('writes the keys jellyfin-web reads and the force re-encode flag', () => {
        const storage = createStorage();
        client.writeLimit(storage, 1920, true);
        assert.deepEqual(storage.dump(), {
            maxVideoWidth: '1920',
            limitSupportedVideoResolution: 'true',
            rsForceReencode: 'true'
        });
        assert.equal(client.readLimit(storage), 1920);
        assert.equal(client.readForceReencode(storage), true);

        client.writeLimit(storage, 1920, false);
        assert.equal(client.readLimit(storage), 1920);
        assert.equal(client.readForceReencode(storage), false);
    });

    it('Source disables both the limit and forced re-encode', () => {
        const storage = createStorage({ maxVideoWidth: '1280', limitSupportedVideoResolution: 'true', rsForceReencode: 'true' });
        client.writeLimit(storage, 0, true);
        assert.deepEqual(storage.dump(), {
            maxVideoWidth: '0',
            limitSupportedVideoResolution: 'false',
            rsForceReencode: 'false'
        });
        assert.equal(client.readLimit(storage), 0);
        assert.equal(client.readForceReencode(storage), false);
    });

    it('ignores a width that is not enforced, garbage, and blocked storage', () => {
        assert.equal(client.readLimit(createStorage({ maxVideoWidth: '1920' })), 0);
        assert.equal(client.readLimit(createStorage({ maxVideoWidth: 'x', limitSupportedVideoResolution: 'true' })), 0);
        assert.equal(client.readLimit({ getItem() { throw new Error('denied'); } }), 0);
        assert.equal(client.readForceReencode(createStorage({ maxVideoWidth: '1920', limitSupportedVideoResolution: 'true' })), false);
    });
});

describe('user preferences', () => {
    it('defaults to Source, cap only, and keep selected', () => {
        const storage = createStorage();
        assert.deepEqual(client.readPreferences(storage), {
            defaultResolution: 0,
            defaultMode: 'cap',
            resetBehavior: 'keep'
        });
        assert.equal(client.formatPreferencesSummary(client.readPreferences(storage)), 'Source · Keep selected');
    });

    it('persists valid preferences and sanitizes unknown values', () => {
        const storage = createStorage();
        const saved = client.writePreferences(storage, {
            defaultResolution: 1920,
            defaultMode: 'reencode',
            resetBehavior: 'stop'
        });
        assert.deepEqual(saved, { defaultResolution: 1920, defaultMode: 'reencode', resetBehavior: 'stop' });
        assert.deepEqual(client.readPreferences(storage), saved);
        assert.equal(
            client.formatPreferencesSummary(saved),
            '1080p (Force re-encode) · Reset when leaving player'
        );

        const sanitized = client.writePreferences(storage, {
            defaultResolution: 9999,
            defaultMode: 'bogus',
            resetBehavior: 'invalid'
        });
        assert.deepEqual(sanitized, { defaultResolution: 0, defaultMode: 'cap', resetBehavior: 'keep' });
    });

    it('applies default preference in cap-only or force-reencode mode', () => {
        const storage = createStorage();
        client.applyDefaultPreference(storage, { defaultResolution: 1920, defaultMode: 'cap', resetBehavior: 'stop' });
        assert.equal(client.readLimit(storage), 1920);
        assert.equal(client.readForceReencode(storage), false);

        client.applyDefaultPreference(storage, { defaultResolution: 1920, defaultMode: 'reencode', resetBehavior: 'stop' });
        assert.equal(client.readLimit(storage), 1920);
        assert.equal(client.readForceReencode(storage), true);

        client.applyDefaultPreference(storage, { defaultResolution: 0, defaultMode: 'reencode', resetBehavior: 'video' });
        assert.equal(client.readLimit(storage), 0);
        assert.equal(client.readForceReencode(storage), false);
    });

    it('evaluates reset behavior across stop, next episode, every video, and remote players', () => {
        const exiting = { player: { isLocalPlayer: true }, nextItem: null, nextMediaType: null };
        const nextEpisode = { player: { isLocalPlayer: true }, nextItem: { Id: 'ep2' }, nextMediaType: 'Video' };
        const remote = { player: { isLocalPlayer: false }, nextItem: null, nextMediaType: null };

        assert.equal(client.shouldResetOnStop({ resetBehavior: 'keep' }, exiting), false);
        assert.equal(client.shouldResetOnStop({ resetBehavior: 'keep' }, nextEpisode), false);

        assert.equal(client.shouldResetOnStop({ resetBehavior: 'stop' }, exiting), true);
        assert.equal(client.shouldResetOnStop({ resetBehavior: 'stop' }, nextEpisode), false);
        assert.equal(client.shouldResetOnStop({ resetBehavior: 'stop' }, remote), false);

        assert.equal(client.shouldResetOnStop({ resetBehavior: 'video' }, exiting), true);
        assert.equal(client.shouldResetOnStop({ resetBehavior: 'video' }, nextEpisode), true);
        assert.equal(client.shouldResetOnStop({ resetBehavior: 'video' }, remote), false);
    });
});

describe('resolution options', () => {
    it('hides presets strictly above the source and marks the source tier as Re-encode', () => {
        const options = client.getResolutionOptions(1920, 0, 804);
        assert.deepEqual(options.map(o => [o.value, o.name, o.note, !!o.noEffect]), [
            [0, 'Source', 'Direct / Auto', false],
            [1920, '1080p', 'Re-encode', false],
            [1280, '720p', undefined, false],
            [852, '480p', undefined, false],
            [640, '360p', undefined, false]
        ]);
    });

    it('keeps a currently selected above-source preset visible so the viewer can see and change it', () => {
        const options = client.getResolutionOptions(1920, 2560, 804);
        assert.deepEqual(options.map(o => [o.value, o.name, o.note, !!o.noEffect]), [
            [0, 'Source', 'Direct / Auto', false],
            [2560, '1440p', 'Above source', true],
            [1920, '1080p', 'Re-encode', false],
            [1280, '720p', undefined, false],
            [852, '480p', undefined, false],
            [640, '360p', undefined, false]
        ]);
    });

    it('handles slightly cropped, slightly wider, and 4:3 rips without misclassifying their tier', () => {
        // Slightly cropped 1080p stays in 1080p (does not downgrade to 720p)
        const cropped = client.getResolutionOptions(1918, 0, 800);
        assert.deepEqual(cropped.map(o => o.name), ['Source', '1080p', '720p', '480p', '360p']);
        assert.equal(cropped[1].note, 'Re-encode');

        // Slightly wider 1080p (within 2% tolerance) stays in 1080p (does not jump up to 1440p)
        const slightlyWide = client.getResolutionOptions(1924, 0, 1080);
        assert.deepEqual(slightlyWide.map(o => o.name), ['Source', '1080p', '720p', '480p', '360p']);

        // 4:3 1080p Blu-ray (1440×1080) maps to 1080p via height
        const fourByThree = client.getResolutionOptions(1440, 0, 1080);
        assert.deepEqual(fourByThree.map(o => o.name), ['Source', '1080p', '720p', '480p', '360p']);
        assert.equal(fourByThree[1].note, 'Re-encode');

        // Standard 854×480 / 720×480 stays in 480p
        const sd = client.getResolutionOptions(854, 0, 480);
        assert.deepEqual(sd.map(o => o.name), ['Source', '480p', '360p']);
        assert.equal(sd[1].note, 'Re-encode');
    });

    it('shows all presets when the source is unknown or larger than every preset', () => {
        for (const width of [0, 7680]) {
            const options = client.getResolutionOptions(width, 0);
            assert.equal(options.length, 7);
            assert.ok(options.every(o => !o.noEffect));
        }
    });

    it('lists limits that were set in the Jellyfin settings', () => {
        assert.deepEqual(client.getResolutionOptions(3840, 7680).slice(0, 2).map(o => o.name), ['Source', '8K']);
        assert.ok(client.getResolutionOptions(3840, -1).some(o => o.value === -1 && o.name === 'Screen'));
    });

    it('formats the badge', () => {
        assert.deepEqual(
            [0, 3840, 2560, 1920, 1280, 852, 640, 7680, -1, 1000].map(client.formatLimit),
            ['Source', '4K', '1440p', '1080p', '720p', '480p', '360p', '8K', 'Screen', '1000px']
        );
    });
});

describe('bitrate options', () => {
    const values = (bitrate, codec) => client.getBitrateOptions(bitrate, codec).map(o => o.value);

    it('lists everything when the source bitrate is unknown', () => {
        assert.equal(values(0, 'h264').length, 15);
        assert.equal(values(undefined, undefined)[1], 120000000);
    });

    it('keeps home bitrates up to 20 Mbps available for low-bitrate sources and marks them Home', () => {
        const options = client.getBitrateOptions(3000000, 'av1');
        assert.deepEqual(options.map(o => [o.value, o.note]), [
            [0, 'No limit'],
            [20000000, 'Home'],
            [15000000, 'Home'],
            [10000000, 'Home'],
            [8000000, 'Home'],
            [6000000, undefined],
            [4000000, undefined],
            [3000000, undefined],
            [1500000, undefined],
            [720000, undefined],
            [420000, undefined]
        ]);
    });

    it('keeps one step above the source without Home tags above 20 Mbps', () => {
        const options = client.getBitrateOptions(25000000, 'h264');
        assert.equal(options[1].value, 40000000);
        assert.ok(options.slice(1).every(o => o.note === undefined));
    });

    it('gives efficient codecs 50% headroom', () => {
        for (const codec of ['av1', 'hevc', 'vp9', 'AV1']) {
            assert.equal(values(16000000, codec)[1], 40000000, codec);
        }
        assert.equal(values(16000000, 'h264')[1], 20000000);
        assert.equal(values(30000000, 'hevc')[1], 40000000, 'no headroom above 20 Mbps');
    });

    it('lists everything for very high bitrates', () => {
        assert.equal(values(150000000, 'hevc').length, 15);
    });

    it('finds the selected option like jellyfin-web', () => {
        const options = client.getBitrateOptions(8000000, 'h264');
        assert.equal(client.findSelectedBitrate(options, true, 8000000), 0);
        assert.equal(client.findSelectedBitrate(options, false, 8000000), 8000000);
        assert.equal(client.findSelectedBitrate(options, false, 5000000), 4000000);
        assert.equal(client.findSelectedBitrate(options, false, 100000), 420000);
    });

    it('shows the detected bitrate only when it is meaningful', () => {
        assert.equal(client.formatDetectedBitrate({ isAutomatic: true, maxBitrate: 42000000 }), '42 Mbps');
        assert.equal(client.formatDetectedBitrate({ isAutomatic: true, maxBitrate: 2147483647 }), '');
        assert.equal(client.formatDetectedBitrate({ isAutomatic: false, maxBitrate: 4000000 }), '');
    });

    it('formats bitrates', () => {
        assert.deepEqual([120000000, 1500000, 720000, 3812345, 0].map(client.formatBitrate), ['120 Mbps', '1.5 Mbps', '720 kbps', '3.8 Mbps', '']);
    });
});

describe('readPlayback', () => {
    it('describes the source', () => {
        const playback = client.readPlayback(createManager());
        assert.equal(client.formatSource(playback), '3840×2160 · AV1 · 3.8 Mbps · Direct Play');
        assert.equal(client.formatSource({ ...playback, playMethod: 'Transcode' }), '3840×2160 · AV1 · 3.8 Mbps · Transcoding');
        assert.equal(client.formatSource({}), '');
    });

    it('returns null when the selector does not apply', () => {
        const cases = {
            'no manager': null,
            'no player': createManager({ getCurrentPlayer: () => null }),
            'remote player': createManager({ getCurrentPlayer: () => ({ isLocalPlayer: false }) }),
            'no media': createManager({ currentMediaSource: () => null }),
            'no transcoding': createManager({ currentMediaSource: () => ({ SupportsTranscoding: false, MediaStreams: [{ Type: 'Video' }] }) }),
            'audio only': createManager({ currentMediaSource: () => ({ SupportsTranscoding: true, MediaStreams: [{ Type: 'Audio' }] }) }),
            'no bitrate command': createManager({ getSupportedCommands: () => [] }),
            'throws': createManager({ currentMediaSource: () => { throw new Error('no player data'); } })
        };
        for (const [name, manager] of Object.entries(cases)) {
            assert.equal(client.readPlayback(manager), null, name);
        }
    });
});

describe('applySelection', () => {
    it('stores the limit before restarting the stream once', () => {
        const storage = createStorage();
        let limitAtCall;
        const calls = [];
        const manager = createManager({
            setMaxStreamingBitrate(options, player) {
                limitAtCall = client.readLimit(storage);
                calls.push({ options, player });
            }
        });
        client.applySelection(manager, storage, client.readPlayback(manager), 1920, 4000000);

        assert.equal(limitAtCall, 1920);
        assert.deepEqual(calls, [{ options: { enableAutomaticBitrateDetection: false, maxBitrate: 4000000 }, player: manager.player }]);
    });

    it('keeps the exact current bitrate setting when only the resolution changes', () => {
        const automatic = createManager();
        client.applySelection(automatic, createStorage(), client.readPlayback(automatic), 1280, undefined);
        assert.deepEqual(automatic.calls[0].options, { enableAutomaticBitrateDetection: true, maxBitrate: 0 });

        const manual = createManager({ enableAutomaticBitrateDetection: () => false, getMaxStreamingBitrate: () => 5123456 });
        client.applySelection(manual, createStorage(), client.readPlayback(manual), 1280, undefined);
        assert.deepEqual(manual.calls[0].options, { enableAutomaticBitrateDetection: false, maxBitrate: 5123456 });
    });

    it('resets both to Auto', () => {
        const storage = createStorage({ maxVideoWidth: '1280', limitSupportedVideoResolution: 'true' });
        const manager = createManager({ enableAutomaticBitrateDetection: () => false });
        client.applySelection(manager, storage, client.readPlayback(manager), 0, 0);
        assert.equal(client.readLimit(storage), 0);
        assert.deepEqual(manager.calls[0].options, { enableAutomaticBitrateDetection: true, maxBitrate: 0 });
    });

    it('leaves the stored width alone when only the bitrate changes', () => {
        const storage = createStorage({ maxVideoWidth: '-1' });
        const manager = createManager();
        client.applySelection(manager, storage, client.readPlayback(manager), 0, 3000000);
        assert.deepEqual(storage.dump(), { maxVideoWidth: '-1' });
    });

    it('switches from cap-only to forced re-encode when the same resolution is re-selected manually', () => {
        const storage = createStorage({ maxVideoWidth: '1920', limitSupportedVideoResolution: 'true', rsForceReencode: 'false' });
        const manager = createManager();
        client.applySelection(manager, storage, client.readPlayback(manager), 1920, undefined, true);
        assert.equal(client.readLimit(storage), 1920);
        assert.equal(client.readForceReencode(storage), true);
        assert.equal(manager.calls.length, 1);
    });

    it('restores the previous limit if the switch fails', () => {
        const storage = createStorage({ maxVideoWidth: '1280', rsForceReencode: 'false' });
        const manager = createManager({ setMaxStreamingBitrate() { throw new Error('no item'); } });
        assert.throws(() => client.applySelection(manager, storage, client.readPlayback(manager), 1920, 0), /no item/);
        assert.deepEqual(storage.dump(), { maxVideoWidth: '1280', rsForceReencode: 'false' });
    });
});

describe('forced re-encode hook', () => {
    it('matches PlaybackInfo URLs only', () => {
        assert.equal(client.isPlaybackInfoUrl('http://jellyfin.home.lan:8096/Items/abc123/PlaybackInfo?UserId=1'), true);
        assert.equal(client.isPlaybackInfoUrl('/jellyfin/Items/abc-123/PlaybackInfo'), true);
        assert.equal(client.isPlaybackInfoUrl('/Items/abc123/Images/Primary'), false);
        assert.equal(client.isPlaybackInfoUrl('/ResolutionSelector/config'), false);
    });

    it('disables direct play and video stream copy only for IsPlayback requests', () => {
        const playbackBody = JSON.stringify({ IsPlayback: true, MaxStreamingBitrate: 20000000 });
        const patched = JSON.parse(client.patchPlaybackInfoBody(playbackBody));
        assert.equal(patched.EnableDirectPlay, false);
        assert.equal(patched.EnableDirectStream, false);
        assert.equal(patched.AllowVideoStreamCopy, false);
        assert.equal(patched.MaxStreamingBitrate, 20000000);

        const detailProbe = JSON.stringify({ IsPlayback: false });
        assert.equal(client.patchPlaybackInfoBody(detailProbe), detailProbe);
        assert.equal(client.patchPlaybackInfoBody('not-json'), 'not-json');
    });

    it('patches XHR and fetch PlaybackInfo POSTs only when forcing is active', () => {
        const sent = [];
        class FakeXHR {
            open(method, url) { this._open = [method, url]; }
            send(body) { sent.push({ via: 'xhr', open: this._open, body }); }
        }
        const win = {
            XMLHttpRequest: FakeXHR,
            fetch(url, init) { sent.push({ via: 'fetch', url, init }); return Promise.resolve(); }
        };

        let force = true;
        client.hookPlaybackInfo(win, () => force);

        const body = JSON.stringify({ IsPlayback: true, EnableDirectPlay: true });
        const xhr = new win.XMLHttpRequest();
        xhr.open('POST', 'http://host/Items/item1/PlaybackInfo');
        xhr.send(body);
        assert.equal(JSON.parse(sent[0].body).AllowVideoStreamCopy, false);

        win.fetch('http://host/Items/item1/PlaybackInfo', { method: 'POST', body });
        assert.equal(JSON.parse(sent[1].init.body).EnableDirectPlay, false);

        force = false;
        const xhr2 = new win.XMLHttpRequest();
        xhr2.open('POST', 'http://host/Items/item1/PlaybackInfo');
        xhr2.send(body);
        assert.equal(sent[2].body, body);

        win.fetch('http://host/Items/item1/PlaybackInfo', { method: 'POST', body });
        assert.equal(sent[3].init.body, body);
    });
});

describe('configuration', () => {
    it('derives the base path from the script URL', () => {
        assert.equal(client.getBasePath('https://h/ResolutionSelector/client.js?v=1.0.0.0'), 'https://h');
        assert.equal(client.getBasePath('https://h:8096/jellyfin/ResolutionSelector/client.js'), 'https://h:8096/jellyfin');
        assert.equal(client.getBasePath(''), '..');
    });

    it('loads settings', async () => {
        const urls = [];
        const config = await client.loadConfig(async url => {
            urls.push(url);
            return { ok: true, json: async () => ({ enabled: true, showOsdButton: false, showInSettingsMenu: true }) };
        }, 'https://h/base');
        assert.deepEqual(urls, ['https://h/base/ResolutionSelector/config']);
        assert.deepEqual(config, { enabled: true, showOsdButton: false, showInSettingsMenu: true });
    });

    it('falls back to defaults', async t => {
        t.mock.method(console, 'warn', () => {});
        const defaults = { enabled: true, showOsdButton: true, showInSettingsMenu: true };
        assert.deepEqual(await client.loadConfig(async () => { throw new Error('offline'); }, ''), defaults);
        assert.deepEqual(await client.loadConfig(async () => ({ ok: false, status: 404 }), ''), defaults);
        assert.deepEqual(await client.loadConfig(() => { throw new Error('sync'); }, ''), defaults);
    });
});
