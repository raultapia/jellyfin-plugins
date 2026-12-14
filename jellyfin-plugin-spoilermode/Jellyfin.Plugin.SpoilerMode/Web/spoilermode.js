(function () {
    'use strict';

    if (window.__spoilerModeLoaded) {
        return;
    }
    window.__spoilerModeLoaded = true;

    var cfg = window.SpoilerModeConfig || {};
    if (cfg.Enabled === false) {
        return;
    }

    var root = document.documentElement;
    if (cfg.BlurImages !== false) root.classList.add('spoilermode-img');
    if (cfg.BlurOverview !== false) root.classList.add('spoilermode-text');
    if (cfg.BlurTitles) root.classList.add('spoilermode-title');

    var EP_LIST = '.itemDetailPage .listItem[data-type="Episode"]:not(.spoilermode-seen)';
    var EP_CARD = '.itemDetailPage .card[data-type="Episode"]:not(.spoilermode-seen)';
    var DETAIL = '.itemDetailPage:not([data-spoilermode-state="safe"])';

    var css = [
        '.spoilermode-img ' + EP_LIST + ' .listItemImage,',
        '.spoilermode-img ' + EP_CARD + ' .cardImageContainer',
        '{filter:blur(14px) !important;}',

        '.spoilermode-text ' + EP_LIST + ' .listItem-overview,',
        '.spoilermode-text ' + EP_LIST + ' .listItem-bottomoverview',
        '{filter:blur(5px);-webkit-user-select:none;user-select:none;}',

        '.spoilermode-title ' + EP_LIST + ' .listItemBody > .listItemBodyText:first-child,',
        '.spoilermode-title ' + EP_CARD + ' .cardText',
        '{filter:blur(5px);-webkit-user-select:none;user-select:none;}',

        '.spoilermode-text ' + DETAIL + ' .detailSectionContent .overview:not(.spoilermode-revealed)',
        '{filter:blur(5px);-webkit-user-select:none;user-select:none;}',
        '.spoilermode-img ' + DETAIL + ' .detailImageContainer .cardImageContainer',
        '{filter:blur(14px);}',
        '.spoilermode-title ' + DETAIL + ' .nameContainer .itemName.subtitle',
        '{filter:blur(5px);}',

        '.itemDetailPage[data-spoilermode-state="hide"] .detailSectionContent .overview{cursor:pointer;}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'spoilermode-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);

    var CACHE_MS = 15000;
    var cache = {};
    var pending = {};

    function now() {
        return new Date().getTime();
    }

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

    function activePage() {
        var pages = document.querySelectorAll('.itemDetailPage');
        for (var i = pages.length - 1; i >= 0; i--) {
            if (!pages[i].classList.contains('hide') && pages[i].offsetParent !== null) {
                return pages[i];
            }
        }
        return null;
    }

    function fetchItems(ids) {
        var api = window.ApiClient;
        var todo = [];
        for (var i = 0; i < ids.length; i++) {
            if (!pending[ids[i]]) {
                pending[ids[i]] = true;
                todo.push(ids[i]);
            }
        }
        if (!todo.length) {
            return;
        }

        var url = api.getUrl('Items', {
            userId: api.getCurrentUserId(),
            ids: todo.join(','),
            enableUserData: true,
            enableImages: false,
            fields: ''
        });

        api.getJSON(url).then(function (result) {
            var items = (result && result.Items) || [];
            var t = now();
            for (var j = 0; j < items.length; j++) {
                var it = items[j];
                cache[it.Id] = { played: !!(it.UserData && it.UserData.Played), type: it.Type, t: t };
            }
            for (var k = 0; k < todo.length; k++) {
                delete pending[todo[k]];
                if (!cache[todo[k]]) {
                    cache[todo[k]] = { played: true, type: 'Unknown', t: t };
                }
            }
            scan();
        }, function () {
            for (var k = 0; k < todo.length; k++) {
                delete pending[todo[k]];
            }
        });
    }

    function playedFromButton(container) {
        var btn = container.querySelector('[data-played]');
        if (!btn) return null;
        return btn.getAttribute('data-played') === 'true';
    }

    function handleDetail(page) {
        var id = getParam('id');
        if (!id) return [];

        if (page.getAttribute('data-spoilermode-id') !== id) {
            page.setAttribute('data-spoilermode-id', id);
            page.setAttribute('data-spoilermode-state', 'pending');
            var ov = page.querySelectorAll('.spoilermode-revealed');
            for (var i = 0; i < ov.length; i++) ov[i].classList.remove('spoilermode-revealed');
        }

        var info = cache[id];
        if (!info) {
            return [id];
        }

        var state;
        if (info.type !== 'Episode') {
            state = 'safe';
        } else {
            var btn = page.querySelector('.mainDetailButtons [data-played]');
            var played = btn ? btn.getAttribute('data-played') === 'true' : info.played;
            state = played ? 'safe' : 'hide';
        }
        if (page.getAttribute('data-spoilermode-state') !== state) {
            page.setAttribute('data-spoilermode-state', state);
        }

        return (info.type === 'Episode' && now() - info.t > CACHE_MS) ? [id] : [];
    }

    function handleLists(page) {
        var els = page.querySelectorAll('.listItem[data-type="Episode"][data-id], .card[data-type="Episode"][data-id]');
        var missing = [];
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            var id = el.getAttribute('data-id');
            var played = playedFromButton(el);
            if (played === null) {
                var info = cache[id];
                if (!info || now() - info.t > CACHE_MS) {
                    missing.push(id);
                }
                played = info ? info.played : false;
            }
            if (played) {
                if (!el.classList.contains('spoilermode-seen')) el.classList.add('spoilermode-seen');
            } else if (el.classList.contains('spoilermode-seen')) {
                el.classList.remove('spoilermode-seen');
            }
        }
        return missing;
    }

    function scan() {
        if (!window.ApiClient) return;
        var page = activePage();
        if (!page) return;
        var ids = handleDetail(page).concat(handleLists(page));
        if (ids.length) {
            for (var i = 0; i < ids.length; i += 50) {
                fetchItems(ids.slice(i, i + 50));
            }
        }
    }

    var scheduled = false;
    function scheduleScan() {
        if (scheduled) return;
        scheduled = true;
        setTimeout(function () {
            scheduled = false;
            scan();
        }, 150);
    }

    if (cfg.RevealOnClick !== false) {
        document.addEventListener('click', function (e) {
            var target = e.target;
            while (target && target !== document) {
                if (target.classList && target.classList.contains('overview')) {
                    var page = activePage();
                    if (page && page.getAttribute('data-spoilermode-state') === 'hide' && page.contains(target)) {
                        target.classList.toggle('spoilermode-revealed');
                        e.preventDefault();
                        e.stopPropagation();
                    }
                    return;
                }
                target = target.parentNode;
            }
        }, true);
    }

    if (window.MutationObserver) {
        new MutationObserver(scheduleScan).observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['data-played']
        });
    }
    document.addEventListener('viewshow', scheduleScan, true);
    window.addEventListener('hashchange', function () {
        scan();
        scheduleScan();
    });
    setInterval(scan, 2000);
})();
