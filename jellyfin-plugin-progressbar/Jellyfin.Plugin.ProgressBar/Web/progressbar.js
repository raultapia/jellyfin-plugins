(function () {
    'use strict';

    if (window.__progressBarLoaded) {
        return;
    }
    window.__progressBarLoaded = true;

    var cfg = window.ProgressBarConfig || {};
    if (cfg.Enabled === false) {
        return;
    }

    var ACCENT = '#00a4dc';
    var UNWATCHED = 'rgba(255,255,255,0.18)';
    var MISSING = 'rgba(255,255,255,0.06)';

    var loadingId = null;

    function getParam(name) {
        var hash = window.location.hash || '';
        var query = hash.indexOf('?') >= 0
            ? hash.substring(hash.indexOf('?') + 1)
            : (window.location.search || '').replace(/^\?/, '');
        var parts = query.split('&');
        for (var i = 0; i < parts.length; i++) {
            var kv = parts[i].split('=');
            if (decodeURIComponent(kv[0] || '').toLowerCase() === name) {
                return decodeURIComponent(kv[1] || '');
            }
        }
        return null;
    }

    function isDetailsRoute() {
        return /details/i.test((window.location.hash || '') + (window.location.pathname || ''));
    }

    function activePage() {
        var pages = document.querySelectorAll('.itemDetailPage');
        for (var i = pages.length - 1; i >= 0; i--) {
            if (!pages[i].classList.contains('hide') && pages[i].offsetParent !== null) {
                return pages[i];
            }
        }
        return null;
    }

    function pad(n) {
        n = n || 0;
        return n < 10 ? '0' + n : String(n);
    }

    function episodeCode(ep) {
        return 'S' + pad(ep.ParentIndexNumber) + 'E' + pad(ep.IndexNumber);
    }

    function isPlayed(ep) {
        return !!(ep.UserData && ep.UserData.Played);
    }

    function playedPercentage(ep) {
        if (isPlayed(ep)) return 100;
        var p = ep.UserData && ep.UserData.PlayedPercentage;
        return p ? Math.max(0, Math.min(100, p)) : 0;
    }

    function removeBlocks(page) {
        var blocks = page.querySelectorAll('.progressBarBlock');
        for (var i = 0; i < blocks.length; i++) {
            blocks[i].parentNode.removeChild(blocks[i]);
        }
    }

    function groupSeasons(episodes) {
        var list = [];
        for (var i = 0; i < episodes.length; i++) {
            var e = episodes[i];
            if (e.IndexNumber == null || e.ParentIndexNumber == null) continue;
            if (!cfg.IncludeSpecials && e.ParentIndexNumber === 0) continue;
            if (cfg.IncludeMissingEpisodes === false && e.LocationType === 'Virtual') continue;
            list.push(e);
        }

        list.sort(function (a, b) {
            return (a.ParentIndexNumber - b.ParentIndexNumber) || (a.IndexNumber - b.IndexNumber);
        });

        var seasons = [];
        var current = null;
        for (var j = 0; j < list.length; j++) {
            var ep = list[j];
            if (!current || current.number !== ep.ParentIndexNumber) {
                current = { number: ep.ParentIndexNumber, episodes: [] };
                seasons.push(current);
            }
            current.episodes.push(ep);
        }
        return seasons;
    }

    function seasonLabel(season) {
        return season.number === 0 ? 'Specials' : 'S' + season.number;
    }

    function navigate(ep) {
        var serverId = ep.ServerId ? '&serverId=' + encodeURIComponent(ep.ServerId) : '';
        window.location.hash = '#/details?id=' + encodeURIComponent(ep.Id) + serverId;
    }

    function buildCell(ep, itemId, compact) {
        var cell = document.createElement('div');
        var isCurrent = ep.Id === itemId;
        var missing = ep.LocationType === 'Virtual';
        var pct = playedPercentage(ep);
        var st = cell.style;

        st.flex = '1 1 0';
        st.minWidth = '0';
        st.height = '100%';
        st.borderRadius = compact ? '0' : '0.15em';
        st.background = missing ? MISSING : UNWATCHED;
        if (pct >= 100) {
            st.background = ACCENT;
        } else if (pct > 0) {
            st.background = 'linear-gradient(to right, ' + ACCENT + ' ' + pct + '%, ' + UNWATCHED + ' ' + pct + '%)';
        }
        if (isCurrent) {
            st.background = '#fff';
            st.boxShadow = '0 0 0 0.12em #fff, 0 0 0.5em rgba(255,255,255,0.8)';
            st.position = 'relative';
            st.zIndex = '1';
            st.minWidth = '0.25em';
        }

        cell.title = episodeCode(ep) + (ep.Name ? ': ' + ep.Name : '')
            + (missing ? ' (missing)' : pct >= 100 ? ' (watched)' : pct > 0 ? ' (' + Math.round(pct) + '%)' : '');

        if (cfg.ClickToNavigate !== false && !isCurrent) {
            st.cursor = 'pointer';
            cell.addEventListener('click', function () {
                navigate(ep);
            });
        }
        return cell;
    }

    function buildSummary(item, seasons) {
        var total = 0;
        var watched = 0;
        var position = 0;
        for (var i = 0; i < seasons.length; i++) {
            var eps = seasons[i].episodes;
            for (var j = 0; j < eps.length; j++) {
                total++;
                if (isPlayed(eps[j])) watched++;
                if (eps[j].Id === item.Id) position = total;
            }
        }

        var parts = [];
        if (position) parts.push('Episode ' + position + ' of ' + total);
        else parts.push(total + ' episodes');
        parts.push(seasons.length + (seasons.length === 1 ? ' season' : ' seasons'));
        parts.push(Math.round(total ? watched * 100 / total : 0) + '% watched');
        return parts.join(' · ');
    }

    function render(page, item, seasons) {
        removeBlocks(page);
        if (!seasons || !seasons.length) {
            return;
        }

        var container = page.querySelector('.detailSectionContent');
        if (!container) {
            return;
        }

        var block = document.createElement('div');
        block.className = 'progressBarBlock';
        block.setAttribute('data-id', item.Id);
        block.style.margin = '0 0 1.2em 0';

        if (cfg.ShowSummary !== false) {
            var summary = document.createElement('div');
            summary.style.color = '#8a8a8a';
            summary.style.fontSize = '0.9em';
            summary.style.marginBottom = '0.4em';
            summary.textContent = buildSummary(item, seasons);
            block.appendChild(summary);
        }

        var bar = document.createElement('div');
        bar.style.display = 'flex';
        bar.style.alignItems = 'flex-start';
        bar.style.gap = '0.4em';
        bar.style.width = '100%';

        for (var i = 0; i < seasons.length; i++) {
            var season = seasons[i];
            var eps = season.episodes;
            var compact = eps.length > 40;

            var group = document.createElement('div');
            group.style.flex = eps.length + ' 1 0';
            group.style.minWidth = '0';

            var track = document.createElement('div');
            track.style.display = 'flex';
            track.style.gap = compact ? '0' : '1px';
            track.style.height = '0.55em';
            track.style.borderRadius = '0.2em';
            track.style.overflow = 'visible';

            var watched = 0;
            for (var j = 0; j < eps.length; j++) {
                if (isPlayed(eps[j])) watched++;
                track.appendChild(buildCell(eps[j], item.Id, compact));
            }
            group.appendChild(track);

            if (cfg.ShowSeasonLabels !== false) {
                var label = document.createElement('div');
                label.style.marginTop = '0.35em';
                label.style.fontSize = '0.75em';
                label.style.color = season.number === item.ParentIndexNumber ? '#fff' : '#8a8a8a';
                label.style.whiteSpace = 'nowrap';
                label.style.overflow = 'hidden';
                label.style.textOverflow = 'ellipsis';
                label.textContent = seasonLabel(season) + ' · ' + watched + '/' + eps.length;
                label.title = (season.number === 0 ? 'Specials' : 'Season ' + season.number) + ': ' + watched + ' of ' + eps.length + ' watched';
                group.appendChild(label);
            }

            bar.appendChild(group);
        }

        block.appendChild(bar);
        container.insertBefore(block, container.firstChild);
    }

    function load(id) {
        var api = window.ApiClient;
        var userId = api.getCurrentUserId();
        return api.getItem(userId, id).then(function (item) {
            if (!item || item.Type !== 'Episode' || !item.SeriesId) {
                return null;
            }
            var url = api.getUrl('Shows/' + item.SeriesId + '/Episodes', {
                UserId: userId,
                EnableUserData: true,
                EnableImages: false
            });
            return api.getJSON(url).then(function (result) {
                return { item: item, seasons: groupSeasons((result && result.Items) || []) };
            });
        });
    }

    function tick() {
        if (!window.ApiClient || !isDetailsRoute()) {
            return;
        }
        var page = activePage();
        var id = getParam('id');
        if (!page || !id || loadingId === id) {
            return;
        }
        if (page.getAttribute('data-progressbar-id') === id) {
            return;
        }

        removeBlocks(page);
        loadingId = id;
        load(id).then(function (data) {
            loadingId = null;
            var current = activePage();
            if (current && getParam('id') === id) {
                current.setAttribute('data-progressbar-id', id);
                if (data) {
                    render(current, data.item, data.seasons);
                } else {
                    removeBlocks(current);
                }
            }
        }, function () {
            loadingId = null;
            page.setAttribute('data-progressbar-id', id);
        });
    }

    function refresh() {
        var page = activePage();
        if (page) {
            page.removeAttribute('data-progressbar-id');
        }
        setTimeout(tick, 300);
    }

    document.addEventListener('viewshow', refresh, true);
    window.addEventListener('hashchange', function () {
        setTimeout(tick, 300);
    });
    setInterval(tick, 1000);
})();
