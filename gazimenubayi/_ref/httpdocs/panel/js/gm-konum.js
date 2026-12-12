/**
 * QR menü — güvenilir konum alma ve işletme alanı doğrulama.
 * panel/js/gm-konum.js ile senkron tutulmalı.
 */
(function (global) {
    'use strict';

    var CACHE_PREFIX = 'gm_konum_v2_';
    var CACHE_TTL_MS = 12 * 60 * 1000;
    var iosWatch = { id: null, best: null };

    function mesafeMetre(lat1, lon1, lat2, lon2) {
        if (!koordinatGecerli(lat1, lon1) || !koordinatGecerli(lat2, lon2)) {
            return Infinity;
        }
        var R = 6371000;
        var dLat = (lat2 - lat1) * Math.PI / 180;
        var dLon = (lon2 - lon1) * Math.PI / 180;
        var a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
            * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function koordinatGecerli(lat, lng) {
        lat = Number(lat);
        lng = Number(lng);
        if (!isFinite(lat) || !isFinite(lng)) return false;
        if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
        return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
    }

    function izinDurumu() {
        if (!navigator.permissions || !navigator.permissions.query) {
            return Promise.resolve('unknown');
        }
        return navigator.permissions.query({ name: 'geolocation' })
            .then(function (r) { return r.state || 'unknown'; })
            .catch(function () { return 'unknown'; });
    }

    function guvenliBaglam() {
        return typeof window !== 'undefined' && (window.isSecureContext === true || location.protocol === 'https:' || location.hostname === 'localhost');
    }

    function iosCihaz() {
        if (typeof navigator === 'undefined') {
            return false;
        }
        var ua = navigator.userAgent || '';
        if (/iPad|iPhone|iPod/i.test(ua)) {
            return true;
        }
        return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
    }

    function hataMesaji(err) {
        if (!err) return 'Konum alınamadı.';
        if (typeof err === 'string') return err;

        var code = err.code;
        var perm = err.permissionState;

        if (code === 1) {
            if (perm === 'granted') {
                return 'Tarayıcıda site izni açık görünüyor; buna rağmen cihaz konumu alınamadı. '
                    + 'Telefon/ bilgisayar ayarlarında <b>Konum servisleri</b>ni açın ve Wi‑Fi veya GPS sinyalini kontrol edin.';
            }
            if (window.self !== window.top) {
                return 'Sayfa bir çerçeve içinde açılmış olabilir; konum için üst pencereden izin gerekir.';
            }
            if (!guvenliBaglam()) {
                return 'Konum yalnızca güvenli bağlantıda (HTTPS) çalışır.';
            }
            return 'Konum izni verilmedi. Adres çubuğundaki kilit simgesinden <b>Konum → İzin ver</b> seçin ve sayfayı yenileyin.';
        }
        if (code === 2) {
            return 'Konum şu an alınamıyor. Açık alana çıkmayı veya Wi‑Fi/GPS açmayı deneyin.';
        }
        if (code === 3) {
            if (iosCihaz()) {
                return 'Konum zaman aşımına uğradı. iPhone’da <b>Ayarlar → Gizlilik → Konum Servisleri</b> açık olsun; Safari’ye izin verip tekrar deneyin.';
            }
            return 'Konum zaman aşımına uğradı. Birkaç saniye bekleyip tekrar deneyin.';
        }
        if (err.message) return err.message;
        return 'Konum alınamadı. GPS ve konum iznini kontrol edin.';
    }

    function getPositionOnce(options) {
        return new Promise(function (resolve, reject) {
            if (!navigator.geolocation) {
                reject(new Error('Tarayıcınız konum özelliğini desteklemiyor.'));
                return;
            }
            if (!guvenliBaglam()) {
                var insecure = new Error('Güvenli bağlantı gerekli (HTTPS).');
                insecure.code = 1;
                reject(insecure);
                return;
            }
            navigator.geolocation.getCurrentPosition(resolve, reject, options);
        });
    }

    function pickBest(a, b) {
        if (!a) return b;
        if (!b) return a;
        var accA = a.coords.accuracy != null ? a.coords.accuracy : 99999;
        var accB = b.coords.accuracy != null ? b.coords.accuracy : 99999;
        return accB < accA ? b : a;
    }

    function positionToResult(pos) {
        return {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy != null ? pos.coords.accuracy : null
        };
    }

    function cacheKey(cfg) {
        if (!cfg) return CACHE_PREFIX + 'genel';
        return CACHE_PREFIX + (cfg.slug || (cfg.enlem + '_' + cfg.boylam));
    }

    function cacheOku(cfg) {
        try {
            var raw = sessionStorage.getItem(cacheKey(cfg));
            if (!raw) return null;
            var o = JSON.parse(raw);
            if (!o || !o.ts || (Date.now() - o.ts) > CACHE_TTL_MS) return null;
            if (!koordinatGecerli(o.lat, o.lng)) return null;
            return { lat: o.lat, lng: o.lng, accuracy: o.accuracy != null ? o.accuracy : null };
        } catch (e) {
            return null;
        }
    }

    function iosWatchTemizle() {
        if (iosWatch.id != null) {
            try {
                navigator.geolocation.clearWatch(iosWatch.id);
            } catch (e) { /* ignore */ }
            iosWatch.id = null;
        }
    }

    function iosWatchKaydet(pos) {
        if (!pos || !koordinatGecerli(pos.coords.latitude, pos.coords.longitude)) {
            return;
        }
        iosWatch.best = pickBest(iosWatch.best, pos);
    }

    /**
     * iOS Safari: izin penceresi yalnızca kullanıcı dokunuşuyla aynı anda çağrılırsa çıkar.
     * Buton onclick’inin ilk satırında (await/Swal öncesi) senkron çağırın.
     */
    function izinPenceresiAc() {
        if (!iosCihaz() || !navigator.geolocation || !guvenliBaglam()) {
            return;
        }
        try {
            navigator.geolocation.getCurrentPosition(
                iosWatchKaydet,
                function () {},
                { enableHighAccuracy: false, timeout: 25000, maximumAge: 300000 }
            );
        } catch (e) { /* ignore */ }

        if (iosWatch.id == null) {
            try {
                iosWatch.id = navigator.geolocation.watchPosition(
                    iosWatchKaydet,
                    function () {},
                    { enableHighAccuracy: false, maximumAge: 30000, timeout: 25000 }
                );
            } catch (e) { /* ignore */ }
        }
    }

    function bekleIosWatch(maxMs) {
        maxMs = maxMs || 4000;
        return new Promise(function (resolve) {
            var start = Date.now();
            (function tick() {
                if (iosWatch.best && koordinatGecerli(iosWatch.best.coords.latitude, iosWatch.best.coords.longitude)) {
                    resolve(iosWatch.best);
                    return;
                }
                if (Date.now() - start >= maxMs) {
                    resolve(iosWatch.best || null);
                    return;
                }
                setTimeout(tick, 180);
            })();
        });
    }

    function cacheYaz(cfg, pos) {
        try {
            sessionStorage.setItem(cacheKey(cfg), JSON.stringify({
                lat: pos.lat,
                lng: pos.lng,
                accuracy: pos.accuracy,
                ts: Date.now()
            }));
        } catch (e) { /* quota */ }
    }

    function gpsDenemeleri() {
        if (iosCihaz()) {
            return [
                { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 },
                { enableHighAccuracy: false, timeout: 14000, maximumAge: 60000 },
                { enableHighAccuracy: true, timeout: 18000, maximumAge: 30000 },
                { enableHighAccuracy: true, timeout: 22000, maximumAge: 0 }
            ];
        }
        return [
            { enableHighAccuracy: false, timeout: 4500, maximumAge: 300000 },
            { enableHighAccuracy: false, timeout: 6000, maximumAge: 120000 },
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 45000 }
        ];
    }

    function alWatch(opts, maxWaitMs) {
        maxWaitMs = maxWaitMs || (iosCihaz() ? 20000 : 10000);
        opts = opts || {
            enableHighAccuracy: !iosCihaz(),
            maximumAge: iosCihaz() ? 30000 : 15000,
            timeout: iosCihaz() ? 15000 : 8000
        };
        return new Promise(function (resolve, reject) {
            if (!navigator.geolocation) {
                reject(new Error('Konum desteklenmiyor.'));
                return;
            }
            var wid = null;
            var best = null;
            var settled = false;
            var timer = setTimeout(function () {
                if (settled) return;
                settled = true;
                if (wid != null) navigator.geolocation.clearWatch(wid);
                if (best && koordinatGecerli(best.coords.latitude, best.coords.longitude)) {
                    resolve(best);
                } else {
                    reject(new Error('Konum zaman aşımı'));
                }
            }, maxWaitMs);

            wid = navigator.geolocation.watchPosition(
                function (pos) {
                    if (!koordinatGecerli(pos.coords.latitude, pos.coords.longitude)) return;
                    best = pickBest(best, pos);
                    var acc = pos.coords.accuracy;
                    if (acc != null && acc <= (iosCihaz() ? 350 : 180)) {
                        if (settled) return;
                        settled = true;
                        clearTimeout(timer);
                        navigator.geolocation.clearWatch(wid);
                        resolve(best);
                    }
                },
                function () { /* timeout’a kadar bekle */ },
                opts
            );
        });
    }

    function pickFinalError(errors, permissionState) {
        if (!errors.length) {
            var e = new Error('Konum alınamadı.');
            e.permissionState = permissionState;
            return e;
        }
        if (permissionState === 'granted') {
            var t = null, u = null, d = null;
            for (var i = 0; i < errors.length; i++) {
                if (errors[i].code === 3) t = errors[i];
                if (errors[i].code === 2) u = errors[i];
                if (errors[i].code === 1) d = errors[i];
            }
            var chosen = u || t || d || errors[errors.length - 1];
            chosen.permissionState = 'granted';
            return chosen;
        }
        var last = errors[errors.length - 1];
        last.permissionState = permissionState;
        return last;
    }

    function gpsAl(permissionState, opts) {
        var errors = [];
        var denemeler = gpsDenemeleri();
        var max = Math.min(denemeler.length, opts.maxAttempts || (iosCihaz() ? 4 : 3));

        return (async function () {
            var best = null;

            if (iosCihaz()) {
                var primed = await bekleIosWatch(opts.iosPrimeWaitMs || 4500);
                if (primed && koordinatGecerli(primed.coords.latitude, primed.coords.longitude)) {
                    iosWatchTemizle();
                    return positionToResult(primed);
                }
            }

            for (var i = 0; i < max; i++) {
                try {
                    var pos = await getPositionOnce(denemeler[i]);
                    if (koordinatGecerli(pos.coords.latitude, pos.coords.longitude)) {
                        best = pickBest(best, pos);
                        var acc = pos.coords.accuracy;
                        if (acc == null || acc <= (opts.hedefAccuracy || (iosCihaz() ? 400 : 200))) break;
                    }
                } catch (e) {
                    e.permissionState = permissionState;
                    errors.push(e);
                }
            }

            if (!best) {
                try {
                    best = await alWatch(
                        {
                            enableHighAccuracy: !iosCihaz(),
                            maximumAge: iosCihaz() ? 30000 : 10000
                        },
                        opts.watchMaxMs || (iosCihaz() ? 20000 : 10000)
                    );
                } catch (e) {
                    e.permissionState = permissionState;
                    errors.push(e);
                }
            }

            if (!best) {
                throw pickFinalError(errors, permissionState);
            }
            return positionToResult(best);
        })();
    }

    function al(opts) {
        opts = opts || {};
        var cfg = opts.cfg || null;

        /* iOS: getCurrentPosition aynı dokunuş tick’inde tetiklensin (izin penceresi için). */
        if (iosCihaz() && !opts._iosPrimed) {
            opts._iosPrimed = true;
            izinPenceresiAc();
        }

        return izinDurumu().then(function (permissionState) {
            /* iOS’ta Permissions API güvenilir değil; gerçek izni GPS çağrısı belirler. */
            if (permissionState === 'denied' && !iosCihaz()) {
                var denied = new Error('Konum izni reddedildi.');
                denied.code = 1;
                denied.permissionState = 'denied';
                throw denied;
            }

            var cached = cfg ? cacheOku(cfg) : null;
            if (cached) {
                if (!cfg || !cfg.zorunlu) {
                    return cached;
                }
                var cacheCheck = isletmeIcinde(cfg, cached);
                if (cacheCheck.ok) {
                    return cached;
                }
            }

            return gpsAl(permissionState, opts).then(function (pos) {
                if (cfg) cacheYaz(cfg, pos);
                return pos;
            });
        });
    }

    function isletmeKonumZorunlu(cfg) {
        return !!(cfg && cfg.zorunlu);
    }

    function isletmeIcinde(cfg, pos) {
        if (!cfg || !cfg.zorunlu) {
            return { ok: true };
        }
        if (!koordinatGecerli(pos.lat, pos.lng)) {
            return {
                ok: false,
                mesaj: 'Konumunuz alınamadı. Tarayıcıda konum iznini açıp tekrar deneyin.'
            };
        }
        var tolerans = Number(cfg.tolerans) || 100;
        var mesafe = mesafeMetre(pos.lat, pos.lng, Number(cfg.enlem), Number(cfg.boylam));
        var acc = pos.accuracy != null ? Number(pos.accuracy) : 0;
        var accOran = iosCihaz() ? 0.65 : 0.5;
        var accTavan = tolerans * (iosCihaz() ? 0.5 : 0.3);
        var accIndirim = Math.min(acc * accOran, accTavan);
        var efektif = mesafe - accIndirim;
        if (efektif > tolerans) {
            return {
                ok: false,
                mesaj: 'İşletme alanı dışında görünüyorsunuz (yaklaşık ' + Math.round(mesafe) + ' m). Masa QR kodunu işletme içinden okuttuğunuzdan emin olun. Hata olduğunu düşünüyorsanız Sayfayı yenileyip tekrar deneyin.',
                mesafe: Math.round(mesafe),
                tolerans: tolerans
            };
        }
        return { ok: true, mesafe: Math.round(mesafe), tolerans: tolerans };
    }

    function alVeDogrula(cfg, opts) {
        opts = opts || {};
        opts.cfg = cfg;
        return al(opts).then(function (pos) {
            var check = isletmeIcinde(cfg, pos);
            if (!check.ok) {
                var err = new Error(check.mesaj);
                err.konum = check;
                throw err;
            }
            return Object.assign({}, pos, { mesafe: check.mesafe });
        });
    }

    /** Sayfa açılınca arka planda konum ısıt (sipariş anında hızlı yanıt). */
    function oncedenIsin(cfg) {
        if (!cfg || !cfg.zorunlu) return;
        /* iOS Safari konumu kullanıcı dokunuşu olmadan sık reddeder; ısıtmayı atla. */
        if (iosCihaz()) return;
        al({ cfg: cfg, sessiz: true }).catch(function () { /* izin yoksa sessiz */ });
    }

    function gmKonumKontrol(cfg, cb) {
        if (!isletmeKonumZorunlu(cfg)) {
            if (typeof cb === 'function') cb(true);
            return Promise.resolve(true);
        }
        return alVeDogrula(cfg).then(function () {
            if (typeof cb === 'function') cb(true);
            return true;
        }).catch(function (e) {
            if (typeof cb === 'function') cb(false);
            throw e;
        });
    }

    /** Oturum önbelleğindeki son konum (GPS beklemeden). */
    function onbellekKonum(cfg) {
        return cacheOku(cfg || null);
    }

    global.GmKonum = {
        al: al,
        alVeDogrula: alVeDogrula,
        izinPenceresiAc: izinPenceresiAc,
        oncedenIsin: oncedenIsin,
        onbellekKonum: onbellekKonum,
        gmKonumKontrol: gmKonumKontrol,
        isletmeIcinde: isletmeIcinde,
        isletmeKonumZorunlu: isletmeKonumZorunlu,
        izinDurumu: izinDurumu,
        iosCihaz: iosCihaz,
        mesafeMetre: mesafeMetre,
        koordinatGecerli: koordinatGecerli,
        hataMesaji: hataMesaji
    };
    global.gmKonumKontrol = gmKonumKontrol;
})(typeof window !== 'undefined' ? window : this);
