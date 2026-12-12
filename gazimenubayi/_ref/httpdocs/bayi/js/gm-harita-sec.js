/**
 * Ortak harita seçici: arama listesi + tıklanabilir / sürüklenebilir pin.
 * window.GmHaritaSec.init({ mapId, latId, lngId, qId, btnId, listId, searchUrl, lat, lng })
 */
(function (global) {
    'use strict';
    function setPin(state, lat, lng, zoom) {
        if (!state.map) return;
        lat = Number(lat);
        lng = Number(lng);
        if (!isFinite(lat) || !isFinite(lng)) return;
        if (!state.marker) {
            state.marker = L.marker([lat, lng], { draggable: true }).addTo(state.map);
            state.marker.on('dragend', function () {
                var p = state.marker.getLatLng();
                write(state, p.lat, p.lng);
            });
        } else {
            state.marker.setLatLng([lat, lng]);
        }
        state.map.setView([lat, lng], zoom || Math.max(state.map.getZoom(), 16));
        write(state, lat, lng);
        setTimeout(function () { state.map.invalidateSize(); }, 200);
    }
    function write(state, lat, lng) {
        var a = document.getElementById(state.latId);
        var b = document.getElementById(state.lngId);
        if (a) a.value = Number(lat).toFixed(7);
        if (b) b.value = Number(lng).toFixed(7);
    }
    function ara(state) {
        var qEl = document.getElementById(state.qId);
        var list = document.getElementById(state.listId);
        var q = (qEl && qEl.value ? qEl.value : '').trim();
        if (q.length < 3) {
            if (list) list.innerHTML = '<p class="text-[11px] font-bold text-rose-600">En az 3 karakter yazın.</p>';
            return;
        }
        if (list) list.innerHTML = '<p class="text-[11px] font-bold text-slate-500">Aranıyor…</p>';
        fetch(state.searchUrl + (state.searchUrl.indexOf('?') >= 0 ? '&' : '?') + 'q=' + encodeURIComponent(q), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                var rows = (res && (res.sonuclar || res.results)) || [];
                if (!res || !res.ok || !rows.length) {
                    if (list) list.innerHTML = '<p class="text-[11px] font-bold text-rose-600">' + ((res && res.mesaj) ? res.mesaj : 'Adres bulunamadı. Haritaya tıklayın.') + '</p>';
                    return;
                }
                if (list) {
                    list.innerHTML = rows.map(function (row, i) {
                        var et = (row.etiket || row.label || '').replace(/</g, '');
                        return '<button type="button" data-i="' + i + '" class="w-full text-left px-3 py-2 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-[12px] font-semibold text-slate-800">' + et + '</button>';
                    }).join('<div class="h-1"></div>');
                    list.querySelectorAll('button[data-i]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            var row = rows[parseInt(btn.getAttribute('data-i'), 10)];
                            setPin(state, row.lat, row.lng, 17);
                        });
                    });
                }
            })
            .catch(function () {
                if (list) list.innerHTML = '<p class="text-[11px] font-bold text-rose-600">Adres servisine ulaşılamadı.</p>';
            });
    }
    global.GmHaritaSec = {
        init: function (opts) {
            var state = {
                map: null,
                marker: null,
                latId: opts.latId,
                lngId: opts.lngId,
                qId: opts.qId,
                listId: opts.listId,
                searchUrl: opts.searchUrl
            };
            var el = document.getElementById(opts.mapId);
            if (!el || typeof L === 'undefined') return null;
            var lat = Number(opts.lat) || 39.9334;
            var lng = Number(opts.lng) || 32.8597;
            var has = opts.hasPin === true || (Math.abs(Number(opts.lat) || 0) > 0.01);
            state.map = L.map(opts.mapId).setView([lat, lng], has ? 16 : 6);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap' }).addTo(state.map);
            if (has) setPin(state, lat, lng, 16);
            state.map.on('click', function (e) {
                setPin(state, e.latlng.lat, e.latlng.lng, state.map.getZoom());
            });
            var btn = document.getElementById(opts.btnId);
            if (btn) btn.addEventListener('click', function () { ara(state); });
            var qEl = document.getElementById(opts.qId);
            if (qEl) qEl.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') { e.preventDefault(); ara(state); }
            });
            setTimeout(function () { state.map.invalidateSize(); }, 250);
            return { setPin: function (a, b, z) { setPin(state, a, b, z); } };
        }
    };
})(window);
