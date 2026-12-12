/**
 * Yardım Merkezi — JSON içerik (native SPA)
 */
(function (window, document) {
    'use strict';

    var DATA_URL = 'data/wiki-content.json';
    var scrollOffset = 88;
    var data = null;
    var scrollState = { idx: -1, ids: [] };
    var scrollRoot = null;
    var bound = [];
    var destroyed = false;

    var els = {
        cats: document.getElementById('wiki-cats'),
        tocDesktop: document.getElementById('wiki-toc-desktop-nav'),
        tocMobile: document.getElementById('wiki-toc-mobile-nav'),
        tocSheet: document.getElementById('wiki-toc-sheet-nav'),
        content: document.getElementById('wiki-content'),
        empty: document.getElementById('wiki-search-empty'),
        search: document.getElementById('wiki-search'),
        back: document.getElementById('wiki-back-btn'),
        progressBar: document.getElementById('wiki-read-progress-bar'),
        progressWrap: document.getElementById('wiki-read-progress'),
        topbarTitle: document.getElementById('wiki-topbar-title'),
        tocNow: document.getElementById('wiki-toc-now'),
        tocPct: document.getElementById('wiki-toc-pct'),
        dock: document.getElementById('wiki-scroll-dock'),
        dockTitle: document.getElementById('wiki-scroll-dock-title'),
        dockPct: document.getElementById('wiki-scroll-dock-pct'),
        btnPrev: document.getElementById('wiki-scroll-prev'),
        btnNext: document.getElementById('wiki-scroll-next'),
        btnTop: document.getElementById('wiki-scroll-top'),
        btnToc: document.getElementById('wiki-scroll-toc'),
        tocSheetEl: document.getElementById('wiki-toc-sheet'),
        tocSheetClose: document.getElementById('wiki-toc-sheet-close'),
        tocSheetBackdrop: document.getElementById('wiki-toc-sheet-backdrop'),
        tocStickBar: document.getElementById('wiki-toc-stick-bar'),
        tocStickTitle: document.getElementById('wiki-toc-stick-title'),
        tocStickOpen: document.getElementById('wiki-toc-stick-open'),
    };

    var tocObserver = null;

    function on(el, ev, fn, opts) {
        if (!el) return;
        el.addEventListener(ev, fn, opts || false);
        bound.push([el, ev, fn, opts || false]);
    }

    function nativeRoute(route) {
        if (!route) return '';
        if (window.GmProLight && typeof GmProLight.webNativePath === 'function') {
            var p = GmProLight.webNativePath(route);
            if (p) return '#' + p;
        }
        if (String(route).charAt(0) === '#') return route;
        if (route === 'index' || route === 'kiosk-dashboard') return '#/dashboard';
        if (route === 'destek') return '#/destek';
        if (route === 'offline-yardim') return '#/wiki';
        return '#/' + String(route).replace(/\.php$/i, '').replace(/_/g, '-');
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function norm(s) {
        return (s || '').toLowerCase()
            .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u')
            .replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c');
    }

    function colorClass(c) {
        return 'c-' + String(c || 'indigo').replace(/[^a-z]/gi, '');
    }

    function buildCategoryButtons() {
        if (!els.cats || !data.groups) return;
        var html = '';
        data.groups.forEach(function (g) {
            var slug = 'grp-' + norm(g.key).replace(/\s+/g, '-');
            html += '<button type="button" class="wiki-cat-btn" data-jump="' + esc(slug) + '">';
            html += '<i class="fa-solid ' + esc(g.icon) + '" aria-hidden="true"></i>';
            html += '<span>' + esc(g.label) + '</span></button>';
        });
        els.cats.innerHTML = html;
        els.cats.querySelectorAll('.wiki-cat-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var id = btn.getAttribute('data-jump');
                var t = document.getElementById(id);
                if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        });
    }

    function buildToc(navEl) {
        if (!navEl) return;
        var html = '';
        data.groups.forEach(function (g) {
            var arts = data.articles.filter(function (a) { return a.group === g.key; });
            if (!arts.length) return;
            html += '<div class="wiki-toc-grp" data-grp="' + esc(g.key) + '">';
            html += '<div class="wiki-toc-grp-title">' + esc(g.label) + '</div>';
            arts.forEach(function (a) {
                var desc = (a.summary || '').length > 72 ? (a.summary || '').slice(0, 72) + '…' : (a.summary || '');
                html += '<a href="#' + esc(a.id) + '" class="wiki-toc-link" data-id="' + esc(a.id) + '">';
                html += '<span class="wiki-toc-link-title">' + esc(a.title) + '</span>';
                if (desc) html += '<span class="wiki-toc-link-desc">' + esc(desc) + '</span>';
                html += '</a>';
            });
            html += '</div>';
        });
        navEl.innerHTML = html;
    }

    function panel(label, icon, text, type) {
        if (!text) return '';
        var cls = 'wiki-panel';
        var types = ['highlight', 'tip', 'lock', 'intro', 'glossary', 'faq', 'warn', 'detail'];
        if (type && types.indexOf(type) !== -1) cls += ' is-' + type;
        return '<div class="' + cls + '">' +
            '<p class="wiki-panel-label"><i class="fa-solid ' + icon + '" aria-hidden="true"></i> ' + esc(label) + '</p>' +
            '<div class="wiki-panel-text">' + text + '</div></div>';
    }

    function renderGlossary(items) {
        if (!items || !items.length) return '';
        var html = '<dl class="wiki-glossary">';
        items.forEach(function (g) {
            html += '<div class="wiki-gloss-row"><dt>' + esc(g.term) + '</dt><dd>' + esc(g.def) + '</dd></div>';
        });
        html += '</dl>';
        return panel('Kelime anlamları (sıfırdan)', 'fa-book', html, 'glossary');
    }

    function renderFaq(items) {
        if (!items || !items.length) return '';
        var html = '<div class="wiki-faq">';
        items.forEach(function (f, i) {
            html += '<details class="wiki-faq-item"><summary><span class="wiki-faq-q">' + esc(f.q) + '</span></summary>';
            html += '<p class="wiki-faq-a">' + esc(f.a) + '</p></details>';
        });
        html += '</div>';
        return panel('Sık sorulan sorular', 'fa-comments', html, 'faq');
    }

    function renderMistakes(items) {
        if (!items || !items.length) return '';
        var html = '<ul class="wiki-mistakes">';
        items.forEach(function (m) { html += '<li>' + esc(m) + '</li>'; });
        html += '</ul>';
        return panel('Sık yapılan hatalar', 'fa-triangle-exclamation', html, 'warn');
    }

    function renderArticleBody(a) {
        var steps = '';
        if (a.steps && a.steps.length) {
            steps = '<ol class="wiki-steps">';
            a.steps.forEach(function (st, i) {
                steps +=
                    '<li><span class="wiki-step-n">' +
                    (i + 1) +
                    '</span><span class="wiki-step-t">' +
                    esc(st) +
                    '</span></li>';
            });
            steps += '</ol>';
            steps = panel('Adım adım nasıl yapılır?', 'fa-list-ol', steps, '');
        }

        var tips = '';
        if (a.tips && a.tips.length) {
            tips = '<ul class="wiki-tips">';
            a.tips.forEach(function (t) {
                tips += '<li>' + esc(t) + '</li>';
            });
            tips += '</ul>';
            tips = panel('Pratik ipuçları', 'fa-lightbulb', tips, 'tip');
        }

        var intro = a.intro
            ? panel('Bu rehber kime?', 'fa-graduation-cap', '<p class="wiki-intro-text">' + esc(a.intro) + '</p>', 'intro')
            : '';

        return (
            intro +
            (a.when ? panel('Ne zaman kullanılır?', 'fa-clock', '<p>' + esc(a.when) + '</p>', 'highlight') : '') +
            panel('Ne işe yarar?', 'fa-circle-question', '<p>' + esc(a.aim) + '</p>', 'highlight') +
            panel('Kimler kullanır?', 'fa-user-group', '<p>' + esc(a.users) + '</p>', '') +
            (a.scenario ? panel('Örnek senaryo', 'fa-play', '<p>' + esc(a.scenario) + '</p>', 'detail') : '') +
            renderGlossary(a.glossary) +
            steps +
            tips +
            renderMistakes(a.mistakes) +
            panel('Menüde göremiyorsanız', 'fa-lock', '<p>' + esc(a.perm) + '</p>', 'lock') +
            renderFaq(a.faq) +
            (a.extra ? panel('Ek açıklama ve senaryolar', 'fa-book-open', '<p>' + esc(a.extra) + '</p>', 'detail') : '')
        );
    }

    function articleSearchBlob(a) {
        return norm(
            [
                a.title,
                a.summary,
                a.intro,
                a.aim,
                a.when,
                a.users,
                a.scenario,
                a.perm,
                a.extra,
                (a.tags || []).join(' '),
                (a.steps || []).join(' '),
                (a.tips || []).join(' '),
            ].join(' ')
        );
    }

    function findArticle(id) {
        if (!data || !data.articles) return null;
        for (var i = 0; i < data.articles.length; i++) {
            if (data.articles[i].id === id) return data.articles[i];
        }
        return null;
    }

    function expandArticleEl(el) {
        if (!el || el.getAttribute('data-expanded') === '1') return el;
        var id = el.id;
        var a = findArticle(id);
        if (!a) return el;
        var body = el.querySelector('.wiki-article-body');
        if (body) {
            body.hidden = false;
            body.innerHTML = renderArticleBody(a);
        }
        el.setAttribute('data-expanded', '1');
        var btn = el.querySelector('[data-wiki-expand]');
        if (btn) btn.remove();
        return el;
    }

    function expandArticleById(id) {
        return expandArticleEl(document.getElementById(id));
    }

    function renderArticle(a) {
        var btn = a.route
            ? '<a href="' +
              esc(nativeRoute(a.route)) +
              '" class="wiki-btn-page">Sayfayı aç <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>'
            : '';

        var badge = a.adminOnly ? '<span class="wiki-badge">Yönetici</span>' : '';
        var menuPath = a.menuPath
            ? '<p class="wiki-menu-path"><i class="fa-solid fa-location-dot" aria-hidden="true"></i> ' +
              esc(a.menuPath) +
              '</p>'
            : '';

        return (
            '<article class="wiki-article" id="' +
            esc(a.id) +
            '" data-expanded="0" data-title="' +
            esc(norm(a.title)) +
            '" data-tags="' +
            esc(norm((a.tags || []).join(' '))) +
            '" data-search="' +
            esc(articleSearchBlob(a)) +
            '" data-grp="' +
            esc(a.group) +
            '">' +
            '<div class="wiki-article-head">' +
            '<div class="wiki-article-icon ' +
            colorClass(a.color) +
            '"><i class="fa-solid ' +
            esc(a.icon) +
            '" aria-hidden="true"></i></div>' +
            '<div class="wiki-article-titles">' +
            '<h2 class="wiki-article-title">' +
            esc(a.title) +
            badge +
            '</h2>' +
            '<p class="wiki-article-summary">' +
            esc(a.summary) +
            '</p>' +
            menuPath +
            '</div>' +
            btn +
            '</div>' +
            '<div class="wiki-article-body" hidden></div>' +
            '<button type="button" class="wiki-expand-btn" data-wiki-expand="' +
            esc(a.id) +
            '"><i class="fa-solid fa-chevron-down" aria-hidden="true"></i> Devamını oku</button>' +
            '</article>'
        );
    }

    function buildContent() {
        if (!els.content || !data) return;
        var groups = data.groups || [];
        var html = '';
        var gi = 0;

        function appendGroup(g) {
            var arts = data.articles.filter(function (a) {
                return a.group === g.key;
            });
            if (!arts.length) return '';
            var slug = 'grp-' + norm(g.key).replace(/\s+/g, '-');
            var block =
                '<div class="wiki-grp-block" id="' +
                esc(slug) +
                '" data-grp="' +
                esc(g.key) +
                '">' +
                '<div class="wiki-grp-head">' +
                '<div class="wiki-grp-icon"><i class="fa-solid ' +
                esc(g.icon) +
                '" aria-hidden="true"></i></div>' +
                '<div class="wiki-grp-meta"><p class="wiki-grp-eyebrow">Bölüm</p>' +
                '<h2 class="wiki-grp-title">' +
                esc(g.label) +
                '</h2>' +
                (g.desc ? '<p class="wiki-grp-desc">' + esc(g.desc) + '</p>' : '') +
                '</div></div>' +
                '<div class="wiki-articles">';
            arts.forEach(function (a) {
                block += renderArticle(a);
            });
            block += '</div></div>';
            return block;
        }

        // İlk 2 grup senkron — uzun task'ı böl
        for (; gi < groups.length && gi < 2; gi++) {
            html += appendGroup(groups[gi]);
        }
        els.content.innerHTML = html || '<p class="wiki-loading">İçerik yok</p>';

        function appendRest() {
            if (destroyed || !els.content) return;
            if (gi >= groups.length) {
                initTocObserver();
                updateScrollUX();
                return;
            }
            var chunk = '';
            var end = Math.min(gi + 2, groups.length);
            for (; gi < end; gi++) {
                chunk += appendGroup(groups[gi]);
            }
            if (chunk) els.content.insertAdjacentHTML('beforeend', chunk);
            window.requestAnimationFrame(appendRest);
        }
        if (gi < groups.length) {
            window.requestAnimationFrame(appendRest);
        } else {
            initTocObserver();
            updateScrollUX();
        }
    }

    function filter(q) {
        q = norm(q.trim());
        var visible = 0;
        document.querySelectorAll('.wiki-article').forEach(function (el) {
            var match =
                !q ||
                (el.getAttribute('data-title') || '').indexOf(q) !== -1 ||
                (el.getAttribute('data-tags') || '').indexOf(q) !== -1 ||
                (el.getAttribute('data-search') || '').indexOf(q) !== -1;
            el.classList.toggle('is-hidden', !match);
            if (match) visible++;
            // Aramada eşleşenleri aç — içerik görünsün
            if (match && q) expandArticleEl(el);
        });

        document.querySelectorAll('.wiki-toc-link').forEach(function (link) {
            var id = link.getAttribute('data-id');
            var art = document.getElementById(id);
            link.style.display = art && !art.classList.contains('is-hidden') ? '' : 'none';
        });

        document.querySelectorAll('.wiki-toc-grp').forEach(function (grp) {
            var any = false;
            grp.querySelectorAll('.wiki-toc-link').forEach(function (l) {
                if (l.style.display !== 'none') any = true;
            });
            grp.classList.toggle('is-hidden', !any);
        });

        document.querySelectorAll('.wiki-grp-block').forEach(function (blk) {
            var g = blk.getAttribute('data-grp');
            var any = false;
            document.querySelectorAll('.wiki-article[data-grp="' + g + '"]').forEach(function (a) {
                if (!a.classList.contains('is-hidden')) any = true;
            });
            blk.classList.toggle('is-hidden', q && !any);
        });

        if (els.empty) {
            els.empty.hidden = visible > 0 || !q;
            els.empty.classList.toggle('is-visible', q.length > 0 && visible === 0);
        }
    }

    function visibleArticles() {
        return Array.prototype.slice.call(document.querySelectorAll('.wiki-article:not(.is-hidden)'));
    }

    function articleTitle(el) {
        var t = el.querySelector('.wiki-article-title');
        if (!t) return 'Konu';
        var badge = t.querySelector('.wiki-badge');
        var text = t.textContent || '';
        if (badge) text = text.replace(badge.textContent, '');
        return text.trim();
    }

    function scrollYNow() {
        if (scrollRoot) return scrollRoot.scrollTop || 0;
        return window.scrollY || 0;
    }
    function scrollPct() {
        if (scrollRoot) {
            var h = scrollRoot.scrollHeight - scrollRoot.clientHeight;
            if (h <= 0) return 0;
            return Math.min(100, Math.round((scrollRoot.scrollTop / h) * 100));
        }
        var hh = document.documentElement.scrollHeight - window.innerHeight;
        if (hh <= 0) return 0;
        return Math.min(100, Math.round((window.scrollY / hh) * 100));
    }

    function scrollActiveLinkIntoView(link) {
        if (!link) return;
        try {
            link.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch (e) {
            var nav = link.closest('.wiki-toc-nav');
            if (!nav) return;
            var linkTop = link.offsetTop;
            var linkH = link.offsetHeight;
            var navH = nav.clientHeight;
            var navScroll = nav.scrollTop;
            if (linkTop < navScroll + 8) {
                nav.scrollTop = Math.max(0, linkTop - 12);
            } else if (linkTop + linkH > navScroll + navH - 8) {
                nav.scrollTop = linkTop + linkH - navH + 12;
            }
        }
    }

    function setActiveToc(currentId) {
        document.querySelectorAll('.wiki-toc-link').forEach(function (l) {
            var on = l.getAttribute('data-id') === currentId;
            l.classList.toggle('is-active', on);
            if (on) scrollActiveLinkIntoView(l);
        });
        document.querySelectorAll('.wiki-toc-grp').forEach(function (grp) {
            var hasActive = !!grp.querySelector('.wiki-toc-link.is-active');
            grp.classList.toggle('is-expanded', hasActive);
        });
    }

    function initTocObserver() {
        if (tocObserver) {
            tocObserver.disconnect();
            tocObserver = null;
        }
        var list = visibleArticles();
        if (!list.length || typeof IntersectionObserver === 'undefined') return;

        var visibleMap = {};
        tocObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                visibleMap[entry.target.id] = entry.isIntersecting ? entry.intersectionRatio : 0;
            });
            var bestId = null;
            var bestRatio = -1;
            list.forEach(function (el) {
                var r = visibleMap[el.id] || 0;
                if (r > bestRatio) {
                    bestRatio = r;
                    bestId = el.id;
                }
            });
            if (bestId == null) {
                list.forEach(function (el) {
                    if (el.getBoundingClientRect().top <= scrollOffset + 40) bestId = el.id;
                });
            }
            if (bestId) setActiveToc(bestId);
        }, {
            root: scrollRoot || null,
            rootMargin: '-72px 0px -55% 0px',
            threshold: [0, 0.1, 0.25, 0.5, 0.75, 1],
        });

        list.forEach(function (el) { tocObserver.observe(el); });
    }

    function goToArticle(idx) {
        var list = visibleArticles();
        if (idx < 0 || idx >= list.length) return;
        expandArticleEl(list[idx]);
        list[idx].scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function openTocSheet() {
        if (!els.tocSheetEl) return;
        els.tocSheetEl.hidden = false;
        document.body.classList.add('wiki-toc-open');
    }

    function closeTocSheet() {
        if (!els.tocSheetEl) return;
        els.tocSheetEl.hidden = true;
        document.body.classList.remove('wiki-toc-open');
    }

    function updateScrollUX() {
        var list = visibleArticles();
        scrollState.ids = list.map(function (el) { return el.id; });

        var currentId = null;
        var currentIdx = -1;
        list.forEach(function (el, i) {
            if (el.getBoundingClientRect().top <= scrollOffset + 24) {
                currentId = el.id;
                currentIdx = i;
            }
        });

        scrollState.idx = currentIdx;
        var pct = scrollPct();
        var title = currentIdx >= 0 ? articleTitle(list[currentIdx]) : 'Yardım Merkezi';
        var showDock = window.scrollY > 220;

        if (els.progressBar) els.progressBar.style.width = pct + '%';
        if (els.progressWrap) els.progressWrap.setAttribute('aria-valuenow', String(pct));
        if (els.tocPct) els.tocPct.textContent = pct + '%';
        if (els.dockPct) els.dockPct.textContent = pct + '%';
        if (els.tocNow) els.tocNow.textContent = currentIdx >= 0 ? title : 'Aşağı kaydırın';
        if (els.dockTitle) els.dockTitle.textContent = title;
        if (els.topbarTitle) {
            els.topbarTitle.textContent = showDock && currentIdx >= 0 ? title : 'Yardım Merkezi';
        }
        if (els.dock) els.dock.classList.toggle('is-visible', showDock);

        if (els.btnPrev) els.btnPrev.disabled = currentIdx <= 0;
        if (els.btnNext) els.btnNext.disabled = currentIdx < 0 || currentIdx >= list.length - 1;

        if (currentId) setActiveToc(currentId);

        var showStick = scrollYNow() > 320 && window.innerWidth < 960;
        if (els.tocStickBar) {
            els.tocStickBar.classList.toggle('is-visible', showStick);
            els.tocStickBar.setAttribute('aria-hidden', showStick ? 'false' : 'true');
        }
        if (els.tocStickTitle) {
            els.tocStickTitle.textContent = currentIdx >= 0 ? title : 'Konular';
        }
        document.body.classList.toggle('wiki-toc-stick-on', showStick);
    }

    function bindScrollUX() {
        var ticking = false;
        function onScroll() {
            if (!ticking) {
                ticking = true;
                requestAnimationFrame(function () {
                    updateScrollUX();
                    ticking = false;
                });
            }
        }
        on(scrollRoot || window, 'scroll', onScroll, { passive: true });
        on(window, 'resize', onScroll, { passive: true });

        if (els.btnTop) {
            on(els.btnTop, 'click', function () {
                if (scrollRoot) scrollRoot.scrollTo({ top: 0, behavior: 'smooth' });
                else window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        }
        if (els.btnPrev) {
            on(els.btnPrev, 'click', function () {
                goToArticle(scrollState.idx - 1);
            });
        }
        if (els.btnNext) {
            on(els.btnNext, 'click', function () {
                goToArticle(scrollState.idx + 1);
            });
        }
        if (els.btnToc) on(els.btnToc, 'click', openTocSheet);
        if (els.tocStickOpen) on(els.tocStickOpen, 'click', openTocSheet);
        if (els.tocSheetClose) on(els.tocSheetClose, 'click', closeTocSheet);
        if (els.tocSheetBackdrop) on(els.tocSheetBackdrop, 'click', closeTocSheet);

        on(document, 'click', function (e) {
            var expandBtn = e.target.closest('[data-wiki-expand]');
            if (expandBtn) {
                e.preventDefault();
                expandArticleById(expandBtn.getAttribute('data-wiki-expand'));
                return;
            }
            var link = e.target.closest('.wiki-toc-link');
            if (!link) return;
            e.preventDefault();
            var id = link.getAttribute('data-id');
            expandArticleById(id);
            var t = id ? document.getElementById(id) : null;
            if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
            closeTocSheet();
        });

        updateScrollUX();
    }

    function init() {
        buildCategoryButtons();
        buildToc(els.tocDesktop);
        // TOC bir kez — diğer panellere kopyala (3× innerHTML yok)
        if (els.tocDesktop) {
            var tocHtml = els.tocDesktop.innerHTML;
            if (els.tocMobile) els.tocMobile.innerHTML = tocHtml;
            if (els.tocSheet) els.tocSheet.innerHTML = tocHtml;
        }
        buildContent();
        bindScrollUX();
        // Observer buildContent chunk bitince kuruluyor

        if (els.search) {
            on(els.search, 'input', function () {
                filter(els.search.value);
                initTocObserver();
                updateScrollUX();
            });
        }
    }

    function showError() {
        if (els.content) {
            els.content.innerHTML = '<p class="wiki-loading">İçerik yüklenemedi. Sayfayı yenileyin.</p>';
        }
    }

    function collectEls(root) {
        function q(id) {
            return (root && root.querySelector('#' + id)) || document.getElementById(id);
        }
        els.cats = q('wiki-cats');
        els.tocDesktop = q('wiki-toc-desktop-nav');
        els.tocMobile = q('wiki-toc-mobile-nav');
        els.tocSheet = q('wiki-toc-sheet-nav');
        els.content = q('wiki-content');
        els.empty = q('wiki-search-empty');
        els.search = q('wiki-search');
        els.back = q('wiki-back-btn');
        els.progressBar = q('wiki-read-progress-bar');
        els.progressWrap = q('wiki-read-progress');
        els.topbarTitle = q('wiki-topbar-title');
        els.tocNow = q('wiki-toc-now');
        els.tocPct = q('wiki-toc-pct');
        els.dock = q('wiki-scroll-dock');
        els.dockTitle = q('wiki-scroll-dock-title');
        els.dockPct = q('wiki-scroll-dock-pct');
        els.btnPrev = q('wiki-scroll-prev');
        els.btnNext = q('wiki-scroll-next');
        els.btnTop = q('wiki-scroll-top');
        els.btnToc = q('wiki-scroll-toc');
        els.tocSheetEl = q('wiki-toc-sheet');
        els.tocSheetClose = q('wiki-toc-sheet-close');
        els.tocSheetBackdrop = q('wiki-toc-sheet-backdrop');
        els.tocStickBar = q('wiki-toc-stick-bar');
        els.tocStickTitle = q('wiki-toc-stick-title');
        els.tocStickOpen = q('wiki-toc-stick-open');
    }

    function destroy() {
        destroyed = true;
        bound.forEach(function (b) {
            try {
                b[0].removeEventListener(b[1], b[2], b[3]);
            } catch (e) {}
        });
        bound = [];
        if (tocObserver) {
            tocObserver.disconnect();
            tocObserver = null;
        }
        document.body.classList.remove('wiki-toc-stick-on');
        scrollRoot = null;
        data = null;
    }

    function mount(root, opts) {
        opts = opts || {};
        destroy();
        destroyed = false;
        scrollRoot = opts.scrollRoot || root || null;
        collectEls(root || document);
        if (els.content) {
            els.content.innerHTML =
                '<div class="wiki-loading"><i class="fa-solid fa-spinner" aria-hidden="true"></i>Yükleniyor…</div>';
        }
        var url = opts.dataUrl || DATA_URL;
        if (window.__gmWikiCache && window.__gmWikiCacheUrl === url) {
            data = window.__gmWikiCache;
            init();
            return;
        }
        fetch(url)
            .then(function (r) {
                return r.json();
            })
            .then(function (json) {
                if (destroyed) return;
                window.__gmWikiCache = json;
                window.__gmWikiCacheUrl = url;
                data = json;
                init();
            })
            .catch(showError);
    }

    window.GmWikiApp = { mount: mount, destroy: destroy };
})(window, document);
