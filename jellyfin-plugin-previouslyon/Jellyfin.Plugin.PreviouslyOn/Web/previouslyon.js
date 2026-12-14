(function () {
    'use strict';

    if (window.__previouslyOnLoaded) {
        return;
    }
    window.__previouslyOnLoaded = true;

    var cfg = window.PreviouslyOnConfig || {};
    if (cfg.Enabled === false) {
        return;
    }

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
        var code = 'S' + pad(ep.ParentIndexNumber) + 'E' + pad(ep.IndexNumber);
        if (ep.IndexNumberEnd && ep.IndexNumberEnd > ep.IndexNumber) {
            code += '-E' + pad(ep.IndexNumberEnd);
        }
        return code;
    }

    function truncate(text, max) {
        text = (text || '').replace(/\s+/g, ' ').trim();
        if (!max || max <= 0 || text.length <= max) {
            return text;
        }
        var cut = text.lastIndexOf(' ', max);
        if (cut < max / 2) {
            cut = max;
        }
        return text.substring(0, cut).replace(/[\s,;.:]+$/, '') + '…';
    }

    function formatHeader(ep) {
        var format = cfg.HeaderFormat || '{code}: {title}';
        return format
            .split('{code}').join(episodeCode(ep))
            .split('{season}').join(String(ep.ParentIndexNumber || 0))
            .split('{episode}').join(String(ep.IndexNumber || 0))
            .split('{title}').join(ep.Name || '?');
    }

    function removeBlocks(page) {
        var blocks = page.querySelectorAll('.previouslyOnBlock');
        for (var i = 0; i < blocks.length; i++) {
            blocks[i].parentNode.removeChild(blocks[i]);
        }
    }

    function render(page, id, prev) {
        removeBlocks(page);
        if (!prev) {
            return;
        }

        var container = page.querySelector('.detailSectionContent');
        if (!container) {
            return;
        }

        var block = document.createElement('div');
        block.className = 'previouslyOnBlock';
        block.setAttribute('data-id', id);
        block.style.margin = '0 0 1.2em 0';
        block.style.padding = '0.8em 1em';
        block.style.color = '#8a8a8a';
        block.style.background = 'rgba(255,255,255,0.04)';
        block.style.border = '1px solid rgba(255,255,255,0.08)';
        block.style.borderRadius = '0.6em';

        var header = document.createElement('div');
        header.style.fontWeight = '600';
        header.style.marginBottom = '0.3em';
        header.textContent = formatHeader(prev);
        block.appendChild(header);

        if (cfg.IncludeSummary !== false) {
            var summary = truncate(prev.Overview, cfg.MaxSummaryLength);
            if (summary) {
                var body = document.createElement('div');
                body.style.lineHeight = '1.4';
                body.textContent = summary;
                block.appendChild(body);
            }
        }

        container.insertBefore(block, container.firstChild);
    }

    function findPrevious(item, episodes) {
        if (item.ParentIndexNumber == null || item.IndexNumber == null) {
            return null;
        }
        if (!cfg.IncludeSpecials && item.ParentIndexNumber === 0) {
            return null;
        }

        var list = [];
        for (var i = 0; i < episodes.length; i++) {
            var e = episodes[i];
            if (e.IndexNumber == null || e.ParentIndexNumber == null) continue;
            if (!cfg.IncludeSpecials && e.ParentIndexNumber === 0) continue;
            if (cfg.UseMissingEpisodes === false && e.LocationType === 'Virtual') continue;
            list.push(e);
        }

        list.sort(function (a, b) {
            return (a.ParentIndexNumber - b.ParentIndexNumber) || (a.IndexNumber - b.IndexNumber);
        });

        var prev = null;
        for (var j = 0; j < list.length; j++) {
            var ep = list[j];
            var before = ep.ParentIndexNumber < item.ParentIndexNumber
                || (ep.ParentIndexNumber === item.ParentIndexNumber && ep.IndexNumber < item.IndexNumber);
            if (!before) break;
            prev = ep;
        }

        if (prev && cfg.CrossSeasons === false && prev.ParentIndexNumber !== item.ParentIndexNumber) {
            return null;
        }
        return prev;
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
                Fields: 'Overview'
            });
            return api.getJSON(url).then(function (result) {
                return findPrevious(item, (result && result.Items) || []);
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
        if (page.getAttribute('data-previouslyon-id') === id) {
            return;
        }

        removeBlocks(page);
        loadingId = id;
        load(id).then(function (prev) {
            loadingId = null;
            var current = activePage();
            if (current && getParam('id') === id) {
                current.setAttribute('data-previouslyon-id', id);
                render(current, id, prev);
            }
        }, function () {
            loadingId = null;
            page.setAttribute('data-previouslyon-id', id);
        });
    }

    document.addEventListener('viewshow', function () {
        setTimeout(tick, 300);
    }, true);
    window.addEventListener('hashchange', function () {
        setTimeout(tick, 300);
    });
    setInterval(tick, 1000);
})();
