(function () {
    'use strict';

    if (window.__playbackInfoLoaded) {
        return;
    }
    window.__playbackInfoLoaded = true;

    var cfg = window.PlaybackInfoConfig || {};
    if (cfg.Enabled === false) {
        return;
    }

    var START_MS = (cfg.ShowOnStartSeconds == null ? 10 : cfg.ShowOnStartSeconds) * 1000;
    var POLL_MS = 5000;

    var panel = null;
    var signature = null;
    var visibleUntil = 0;
    var pinned = false;
    var lastPoll = 0;
    var polling = false;
    var lastSession = null;
    var lastItem = null;

    var CODECS = {
        hevc: 'HEVC', h265: 'HEVC', h264: 'H.264', avc: 'H.264', av1: 'AV1', vp9: 'VP9', vp8: 'VP8',
        mpeg2video: 'MPEG-2', mpeg4: 'MPEG-4', vc1: 'VC-1', msmpeg4v3: 'DivX',
        eac3: 'E-AC-3 (DD+)', ac3: 'AC-3 (DD)', truehd: 'TrueHD', dts: 'DTS', dca: 'DTS', aac: 'AAC',
        flac: 'FLAC', opus: 'Opus', mp3: 'MP3', vorbis: 'Vorbis', alac: 'ALAC', pcm_s16le: 'PCM', pcm_s24le: 'PCM',
        subrip: 'SRT', srt: 'SRT', ass: 'ASS', ssa: 'SSA', pgssub: 'PGS', pgs: 'PGS', dvdsub: 'VobSub',
        dvbsub: 'DVB', webvtt: 'WebVTT', vtt: 'WebVTT', mov_text: 'MOV text'
    };

    var LANGS = {
        spa: 'Spanish', es: 'Spanish', eng: 'English', en: 'English', fre: 'French', fra: 'French', fr: 'French',
        ger: 'German', deu: 'German', de: 'German', ita: 'Italian', it: 'Italian', jpn: 'Japanese', ja: 'Japanese',
        por: 'Portuguese', pt: 'Portuguese', cat: 'Catalan', ca: 'Catalan', kor: 'Korean', ko: 'Korean',
        chi: 'Chinese', zho: 'Chinese', zh: 'Chinese', rus: 'Russian', ru: 'Russian', baq: 'Basque', eus: 'Basque',
        glg: 'Galician', dut: 'Dutch', nld: 'Dutch', swe: 'Swedish', dan: 'Danish', nor: 'Norwegian',
        fin: 'Finnish', pol: 'Polish', tur: 'Turkish', ara: 'Arabic', hin: 'Hindi', und: 'Unknown'
    };

    var REASONS = {
        ContainerNotSupported: 'container not supported',
        VideoCodecNotSupported: 'video codec not supported',
        AudioCodecNotSupported: 'audio codec not supported',
        SubtitleCodecNotSupported: 'subtitles burned into the video',
        AudioIsExternal: 'external audio',
        SecondaryAudioNotSupported: 'secondary audio track',
        VideoProfileNotSupported: 'video profile not supported',
        VideoLevelNotSupported: 'video level not supported',
        VideoResolutionNotSupported: 'resolution not supported',
        VideoBitDepthNotSupported: 'bit depth not supported',
        VideoFramerateNotSupported: 'frame rate not supported',
        RefFramesNotSupported: 'reference frames not supported',
        AnamorphicVideoNotSupported: 'anamorphic video',
        InterlacedVideoNotSupported: 'interlaced video',
        AudioChannelsNotSupported: 'audio channels not supported',
        AudioProfileNotSupported: 'audio profile not supported',
        AudioSampleRateNotSupported: 'audio sample rate not supported',
        AudioBitDepthNotSupported: 'audio bit depth not supported',
        ContainerBitrateExceedsLimit: 'bitrate above the limit',
        VideoBitrateNotSupported: 'video bitrate not supported',
        AudioBitrateNotSupported: 'audio bitrate not supported',
        UnknownVideoStreamInfo: 'unknown video stream info',
        UnknownAudioStreamInfo: 'unknown audio stream info',
        DirectPlayError: 'direct play error',
        VideoRangeTypeNotSupported: 'HDR not supported by the device',
        VideoCodecTagNotSupported: 'codec tag not supported',
        StreamCountExceedsLimit: 'too many streams'
    };

    function codecName(codec, profile) {
        if (!codec) return '?';
        var base = CODECS[String(codec).toLowerCase()] || String(codec).toUpperCase();
        if (!profile) return base;
        var p = String(profile);
        if (/dolby|dts/i.test(p) || p.toLowerCase().indexOf(base.toLowerCase()) >= 0) return p;
        return base + ' ' + p;
    }

    function language(code) {
        if (!code) return null;
        return LANGS[String(code).toLowerCase()] || String(code).toUpperCase();
    }

    function size(bytes) {
        if (!bytes) return null;
        var gb = bytes / 1073741824;
        return gb >= 1 ? gb.toFixed(2) + ' GB' : (bytes / 1048576).toFixed(0) + ' MB';
    }

    function bitrate(bps) {
        if (!bps) return null;
        return bps >= 1000000 ? (bps / 1000000).toFixed(1) + ' Mbps' : Math.round(bps / 1000) + ' kbps';
    }

    function resolutionLabel(w, h) {
        if (!w || !h) return '';
        var label;
        if (w >= 3800 || h >= 2100) label = '4K';
        else if (w >= 2500 || h >= 1400) label = '1440p';
        else if (w >= 1900 || h >= 1000) label = '1080p';
        else if (w >= 1200 || h >= 700) label = '720p';
        else label = 'SD ' + h + 'p';
        return w + '×' + h + ' (' + label + ')';
    }

    function channels(stream) {
        if (stream.ChannelLayout) {
            var l = String(stream.ChannelLayout).replace('(side)', '');
            if (l === 'stereo') return '2.0';
            if (l === 'mono') return '1.0';
            return l;
        }
        if (!stream.Channels) return null;
        var map = { 1: '1.0', 2: '2.0', 6: '5.1', 8: '7.1' };
        return map[stream.Channels] || stream.Channels + ' channels';
    }

    function hdrLabel(v) {
        if (v.VideoDoViTitle) return v.VideoDoViTitle;
        var t = v.VideoRangeType || v.VideoRange;
        var map = {
            SDR: 'SDR', HDR10: 'HDR10', HDR10Plus: 'HDR10+', HLG: 'HLG',
            DOVI: 'Dolby Vision', DOVIWithHDR10: 'Dolby Vision + HDR10', DOVIWithHLG: 'Dolby Vision + HLG',
            DOVIWithSDR: 'Dolby Vision + SDR', DOVIWithEL: 'Dolby Vision (EL)', DOVIWithHDR10Plus: 'Dolby Vision + HDR10+',
            DOVIWithELHDR10Plus: 'Dolby Vision (EL) + HDR10+', DOVIInvalid: 'Dolby Vision (invalid)'
        };
        return map[t] || t || null;
    }

    function join(parts) {
        var out = [];
        for (var i = 0; i < parts.length; i++) {
            if (parts[i]) out.push(parts[i]);
        }
        return out.join(' · ');
    }

    function streamsOf(source, type) {
        var res = [];
        var list = (source && source.MediaStreams) || [];
        for (var i = 0; i < list.length; i++) {
            if (list[i].Type === type) res.push(list[i]);
        }
        return res;
    }

    function findStream(source, type, index) {
        var list = streamsOf(source, type);
        if (index != null && index >= 0) {
            for (var i = 0; i < list.length; i++) {
                if (list[i].Index === index) return list[i];
            }
        }
        if (type === 'Subtitle') return null;
        for (var j = 0; j < list.length; j++) {
            if (list[j].IsDefault) return list[j];
        }
        return list[0] || null;
    }

    function pickSource(item, mediaSourceId) {
        var sources = (item && item.MediaSources) || [];
        for (var i = 0; i < sources.length; i++) {
            if (sources[i].Id === mediaSourceId) return sources[i];
        }
        return sources[0] || null;
    }

    function titleOf(item) {
        if (item.Type === 'Episode') {
            var pad = function (n) { return n < 10 ? '0' + n : String(n); };
            var code = (item.ParentIndexNumber != null && item.IndexNumber != null)
                ? 'S' + pad(item.ParentIndexNumber) + 'E' + pad(item.IndexNumber) : '';
            return join([item.SeriesName, code, item.Name]);
        }
        return join([item.Name, item.ProductionYear ? String(item.ProductionYear) : null]);
    }

    function build(session, item) {
        var ps = session.PlayState || {};
        var tr = session.TranscodingInfo || null;
        var source = pickSource(item, ps.MediaSourceId);
        var rows = [];

        rows.push({ title: titleOf(item) });

        if (source) {
            rows.push({ section: 'File' });
            rows.push({ label: 'Format', value: join([(source.Container || '').toUpperCase(), size(source.Size), bitrate(source.Bitrate)]) });
            if (cfg.ShowFileName && source.Path) {
                var path = String(source.Path);
                rows.push({ label: 'Name', value: path.substring(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1) });
            }

            var v = findStream(source, 'Video', null);
            if (v) {
                rows.push({ section: 'Video' });
                rows.push({ label: 'Codec', value: join([codecName(v.Codec, v.Profile), v.BitDepth ? v.BitDepth + ' bit' : null]) });
                var fps = v.RealFrameRate || v.AverageFrameRate;
                rows.push({ label: 'Resolution', value: join([resolutionLabel(v.Width, v.Height), fps ? (Math.round(fps * 1000) / 1000) + ' fps' : null]) });
                rows.push({ label: 'Range', value: hdrLabel(v) });
                if (v.BitRate) rows.push({ label: 'Bitrate', value: bitrate(v.BitRate) });
            }

            var a = findStream(source, 'Audio', ps.AudioStreamIndex);
            if (a) {
                var audioCount = streamsOf(source, 'Audio').length;
                rows.push({ section: 'Audio' + (audioCount > 1 ? ' (' + audioCount + ' tracks)' : '') });
                rows.push({ label: 'Track', value: join([language(a.Language), a.Title && a.Title !== a.Language ? a.Title : null]) || 'Track ' + a.Index });
                rows.push({ label: 'Codec', value: join([codecName(a.Codec, a.Profile), channels(a)]) });
                rows.push({ label: 'Quality', value: join([bitrate(a.BitRate), a.SampleRate ? (a.SampleRate / 1000) + ' kHz' : null, a.BitDepth ? a.BitDepth + ' bit' : null]) });
            }

            var s = findStream(source, 'Subtitle', ps.SubtitleStreamIndex);
            var subCount = streamsOf(source, 'Subtitle').length;
            rows.push({ section: 'Subtitles' + (subCount > 1 ? ' (' + subCount + ' tracks)' : '') });
            rows.push({
                label: 'Track',
                value: s
                    ? join([language(s.Language), s.Title && s.Title !== s.Language ? s.Title : null, codecName(s.Codec),
                        s.IsForced ? 'forced' : null, s.IsExternal ? 'external' : null])
                    : 'Off'
            });
        }

        rows.push({ section: 'Playback' });
        var method = ps.PlayMethod;
        if (method === 'Transcode' && tr) {
            var direct = tr.IsVideoDirect && tr.IsAudioDirect;
            rows.push({ label: 'Method', value: direct ? 'Direct Stream (remux)' : 'Transcoding', warn: !direct });
            var target = [];
            target.push(tr.IsVideoDirect ? 'video copied' : join([codecName(tr.VideoCodec), tr.Width && tr.Height ? resolutionLabel(tr.Width, tr.Height) : null]));
            target.push(tr.IsAudioDirect ? 'audio copied' : join([codecName(tr.AudioCodec), tr.AudioChannels ? channels({ Channels: tr.AudioChannels }) : null]));
            rows.push({ label: 'Output', value: join([join(target), (tr.Container || '').toUpperCase(), bitrate(tr.Bitrate)]) });
            if (tr.HardwareAccelerationType && tr.HardwareAccelerationType !== 'none') {
                rows.push({ label: 'Hardware', value: String(tr.HardwareAccelerationType).toUpperCase() });
            }
            if (tr.Framerate) rows.push({ label: 'Speed', value: tr.Framerate + ' fps' + (tr.CompletionPercentage ? ' · ' + tr.CompletionPercentage.toFixed(0) + '%' : '') });
            var reasons = tr.TranscodeReasons;
            if (reasons && !reasons.length && typeof reasons === 'string') reasons = reasons.split(',');
            if (reasons && reasons.length) {
                var txt = [];
                for (var i = 0; i < reasons.length; i++) txt.push(REASONS[reasons[i]] || reasons[i]);
                rows.push({ label: 'Reason', value: txt.join(', ') });
            }
        } else if (method === 'DirectStream') {
            rows.push({ label: 'Method', value: 'Direct Stream (remux)' });
        } else if (method === 'DirectPlay') {
            rows.push({ label: 'Method', value: 'Direct Play' });
        } else {
            rows.push({ label: 'Method', value: method || 'Unknown' });
        }

        return rows;
    }

    function ensurePanel() {
        if (panel) return panel;
        panel = document.createElement('div');
        panel.id = 'playbackInfoPanel';
        var right = cfg.Position === 'TopRight';
        var st = panel.style;
        st.position = 'fixed';
        st.top = '5em';
        st[right ? 'right' : 'left'] = '1.5em';
        st.zIndex = '99999';
        st.maxWidth = '34em';
        st.padding = '0.9em 1.2em';
        st.background = 'rgba(0,0,0,0.75)';
        st.color = '#fff';
        st.borderRadius = '0.6em';
        st.fontSize = '0.9em';
        st.lineHeight = '1.45';
        st.pointerEvents = 'none';
        st.display = 'none';
        st.boxShadow = '0 0.3em 1.2em rgba(0,0,0,0.5)';
        document.body.appendChild(panel);
        return panel;
    }

    function render(rows) {
        var p = ensurePanel();
        while (p.firstChild) p.removeChild(p.firstChild);

        var table = document.createElement('table');
        table.style.borderCollapse = 'collapse';

        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (r.title) {
                var t = document.createElement('div');
                t.textContent = r.title;
                t.style.fontWeight = '600';
                t.style.fontSize = '1.05em';
                t.style.marginBottom = '0.2em';
                p.appendChild(t);
            } else if (r.section) {
                var hr = document.createElement('tr');
                var h = document.createElement('td');
                h.colSpan = 2;
                h.textContent = r.section.toUpperCase();
                h.style.color = '#8a8a8a';
                h.style.fontSize = '0.75em';
                h.style.letterSpacing = '0.08em';
                h.style.paddingTop = '0.9em';
                hr.appendChild(h);
                table.appendChild(hr);
            } else if (r.value) {
                var tr = document.createElement('tr');
                var l = document.createElement('td');
                l.textContent = r.label;
                l.style.color = '#aaa';
                l.style.paddingRight = '1em';
                l.style.verticalAlign = 'top';
                l.style.whiteSpace = 'nowrap';
                var v = document.createElement('td');
                v.textContent = r.value;
                if (r.warn) v.style.color = '#ffb74d';
                tr.appendChild(l);
                tr.appendChild(v);
                table.appendChild(tr);
            }
        }
        p.appendChild(table);
    }

    function videoPage() {
        var page = document.getElementById('videoOsdPage');
        if (!page || page.classList.contains('hide')) return null;
        return page;
    }

    function controlsVisible(page) {
        var bottom = page.querySelector('.videoOsdBottom');
        return !!bottom && !bottom.classList.contains('hide') && !bottom.classList.contains('videoOsdBottom-hidden');
    }

    function poll() {
        var api = window.ApiClient;
        if (polling || !api) return;
        polling = true;
        lastPoll = new Date().getTime();

        var opts = {};
        if (typeof api.deviceId === 'function') opts.deviceId = api.deviceId();

        api.getSessions(opts).then(function (sessions) {
            var session = null;
            for (var i = 0; i < (sessions || []).length; i++) {
                if (sessions[i].NowPlayingItem) { session = sessions[i]; break; }
            }
            if (!session) { polling = false; return; }

            var ps = session.PlayState || {};
            var tr = session.TranscodingInfo || {};
            var sig = [session.NowPlayingItem.Id, ps.MediaSourceId, ps.AudioStreamIndex, ps.SubtitleStreamIndex,
                ps.PlayMethod, tr.VideoCodec, tr.AudioCodec].join('|');

            var itemPromise = (lastItem && lastItem.Id === session.NowPlayingItem.Id)
                ? Promise.resolve(lastItem)
                : api.getItem(api.getCurrentUserId(), session.NowPlayingItem.Id);

            return itemPromise.then(function (item) {
                polling = false;
                lastItem = item;
                lastSession = session;
                if (sig !== signature) {
                    var first = signature === null || signature.split('|')[0] !== session.NowPlayingItem.Id;
                    signature = sig;
                    if (START_MS > 0) visibleUntil = new Date().getTime() + START_MS;
                    else if (!first) visibleUntil = new Date().getTime() + 5000;
                }
                render(build(session, item));
                update();
            });
        }).then(null, function () {
            polling = false;
        });
    }

    function update() {
        var page = videoPage();
        if (!page) {
            if (panel) panel.style.display = 'none';
            signature = null;
            lastItem = null;
            pinned = false;
            return;
        }

        if (new Date().getTime() - lastPoll > POLL_MS) poll();
        if (!panel || !lastSession) return;

        var show = cfg.AlwaysVisible || pinned
            || new Date().getTime() < visibleUntil
            || (cfg.ShowWithControls !== false && controlsVisible(page));
        panel.style.display = show ? 'block' : 'none';
    }

    document.addEventListener('keydown', function (e) {
        if (!videoPage()) return;
        var tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        var key = e.keyCode || e.which;
        if (key === 73 || key === 457) {
            pinned = !pinned;
            visibleUntil = 0;
            update();
        }
    }, true);

    setInterval(update, 500);
})();
