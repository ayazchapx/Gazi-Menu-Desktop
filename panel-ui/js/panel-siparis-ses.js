/**
 * Pro local SPA sipariş bildirim sesi (gm-ui:// veya panel web).
 * iOS/Safari: muted unlock işe yaramaz — kullanıcı jestiyle sesli unlock + Web Audio tercih edilir.
 */
(function (global) {
    'use strict';

    if (global.__gmSiparisSesModulu) {
        return;
    }
    global.__gmSiparisSesModulu = true;

    function resolveSesUrl() {
        try {
            if (global.document && global.document.baseURI) {
                return new URL('ses/siparis.mp3', global.document.baseURI).href;
            }
            if (global.location && global.location.href) {
                return new URL('ses/siparis.mp3', global.location.href).href;
            }
        } catch (e0) {}
        return 'ses/siparis.mp3';
    }

    var SES_URL = resolveSesUrl();
    var audioEl = null;
    var audioCtx = null;
    var audioBuffer = null;
    var bufferLoading = null;
    var unlocked = false;
    var unlockPromise = null;
    var lastAlertMs = 0;
    var repeatLeft = 0;
    var pendingRepeats = 0;
    var pendingAlertAt = 0;
    var PENDING_MAX_MS = 300000;
    var bannerEl = null;
    var activeSources = [];

    function isLikelyIos() {
        var ua = (global.navigator && global.navigator.userAgent) || '';
        return /iP(hone|od|ad)/.test(ua) || (ua.indexOf('Mac') !== -1 && 'ontouchend' in global.document);
    }

    function isElectronShell() {
        var ua = (global.navigator && global.navigator.userAgent) || '';
        return /Electron/i.test(ua) || !!global.GM_GAZISETUP_HOST;
    }

    function ensureAudioEl() {
        if (!audioEl) {
            audioEl = new global.Audio(SES_URL);
            audioEl.preload = 'auto';
            audioEl.setAttribute('playsinline', 'true');
            audioEl.setAttribute('webkit-playsinline', 'true');
            audioEl.volume = 1;
            audioEl.addEventListener('ended', function () {
                if (repeatLeft > 0) {
                    repeatLeft--;
                    playOnce().catch(function () {});
                }
            });
        }
        return audioEl;
    }

    function ensureAudioCtx() {
        if (audioCtx) {
            return audioCtx;
        }
        var AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) {
            return null;
        }
        audioCtx = new AC();
        return audioCtx;
    }

    function loadBuffer() {
        if (audioBuffer) {
            return Promise.resolve(audioBuffer);
        }
        if (bufferLoading) {
            return bufferLoading;
        }
        var ctx = ensureAudioCtx();
        if (!ctx || !global.fetch) {
            return Promise.reject(new Error('no-webaudio'));
        }
        bufferLoading = fetch(SES_URL, { credentials: 'same-origin', cache: 'force-cache' })
            .then(function (res) {
                if (!res.ok) {
                    throw new Error('mp3-http-' + res.status);
                }
                return res.arrayBuffer();
            })
            .then(function (buf) {
                return new Promise(function (resolve, reject) {
                    ctx.decodeAudioData(
                        buf.slice(0),
                        function (decoded) {
                            audioBuffer = decoded;
                            bufferLoading = null;
                            resolve(decoded);
                        },
                        function (err) {
                            bufferLoading = null;
                            reject(err || new Error('decode-fail'));
                        }
                    );
                });
            })
            .catch(function (err) {
                bufferLoading = null;
                throw err;
            });
        return bufferLoading;
    }

    function playViaWebAudio() {
        var ctx = ensureAudioCtx();
        if (!ctx || !audioBuffer) {
            return Promise.reject(new Error('no-buffer'));
        }
        if (ctx.state === 'suspended') {
            return ctx.resume().then(playViaWebAudio);
        }
        var src = ctx.createBufferSource();
        var gain = ctx.createGain();
        gain.gain.value = 1;
        src.buffer = audioBuffer;
        src.connect(gain);
        gain.connect(ctx.destination);
        activeSources.push(src);
        src.onended = function () {
            var i = activeSources.indexOf(src);
            if (i >= 0) {
                activeSources.splice(i, 1);
            }
            if (repeatLeft > 0) {
                repeatLeft--;
                playOnce().catch(function () {});
            }
        };
        try {
            src.start(0);
            return Promise.resolve(true);
        } catch (e) {
            return Promise.reject(e);
        }
    }

    function playViaHtmlAudio() {
        var a = ensureAudioEl();
        a.muted = false;
        a.volume = 1;
        try {
            a.currentTime = 0;
        } catch (e) {}
        return a.play().then(function () {
            return true;
        });
    }

    function playOnce() {
        if (audioBuffer && audioCtx) {
            return playViaWebAudio().catch(function () {
                return playViaHtmlAudio();
            });
        }
        return playViaHtmlAudio();
    }

    function showBanner() {
        if (!global.document || !global.document.body || bannerEl) {
            return;
        }
        bannerEl = global.document.createElement('button');
        bannerEl.type = 'button';
        bannerEl.id = 'gm-ses-unlock-banner';
        bannerEl.setAttribute('aria-live', 'polite');
        bannerEl.innerHTML = '<i class="fa-solid fa-volume-high" aria-hidden="true"></i><span>Bildirim sesini aç</span>';
        bannerEl.style.cssText = [
            'position:fixed',
            'left:50%',
            'bottom:calc(1rem + env(safe-area-inset-bottom, 0px))',
            'transform:translateX(-50%)',
            'z-index:99999',
            'display:inline-flex',
            'align-items:center',
            'gap:0.55rem',
            'padding:0.85rem 1.25rem',
            'border:0',
            'border-radius:999px',
            'background:#4f46e5',
            'color:#fff',
            'font:700 13px/1.2 system-ui,sans-serif',
            'box-shadow:0 12px 30px rgba(79,70,229,0.35)',
            'cursor:pointer',
            'touch-action:manipulation'
        ].join(';');
        bannerEl.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            unlockInternal(true).then(function (ok) {
                if (ok) {
                    // Onay tığı: kısa ses çal ki kullanıcı duyduğunu bilsin
                    pendingRepeats = Math.max(pendingRepeats, 1);
                    pendingAlertAt = Date.now();
                    lastAlertMs = 0;
                    flushPendingIfFresh();
                }
            });
        });
        global.document.body.appendChild(bannerEl);
    }

    function hideBanner() {
        if (bannerEl && bannerEl.parentNode) {
            bannerEl.parentNode.removeChild(bannerEl);
        }
        bannerEl = null;
    }

    function setUnlocked(ok) {
        unlocked = !!ok;
        if (unlocked) {
            hideBanner();
        } else {
            showBanner();
        }
        try {
            global.dispatchEvent(new CustomEvent('gm-siparis-ses-durum', { detail: { unlocked: unlocked } }));
        } catch (e) {}
    }

    function flushPendingIfFresh() {
        if (pendingRepeats <= 0) {
            return;
        }
        if (pendingAlertAt > 0 && (Date.now() - pendingAlertAt) >= PENDING_MAX_MS) {
            pendingRepeats = 0;
            pendingAlertAt = 0;
            return;
        }
        var reps = pendingRepeats;
        pendingRepeats = 0;
        pendingAlertAt = 0;
        lastAlertMs = 0;
        alertInternal(reps);
    }

    function unlockInternal(fromBanner) {
        if (unlocked && !fromBanner) {
            flushPendingIfFresh();
            return Promise.resolve(true);
        }
        if (unlockPromise) {
            return unlockPromise;
        }

        var ctx = ensureAudioCtx();
        var chain = Promise.resolve();

        if (ctx && ctx.state === 'suspended') {
            chain = chain.then(function () {
                return ctx.resume();
            });
        }

        // Buffer'ı jest sırasında yükle/decode et (iOS için kritik)
        chain = chain
            .then(function () {
                return loadBuffer().catch(function () {
                    return null;
                });
            })
            .then(function () {
                // iOS: muted unlock YASAK — kısa sesli tick (veya buffer start/stop)
                if (audioBuffer && ctx) {
                    var src = ctx.createBufferSource();
                    var gain = ctx.createGain();
                    // Neredeyse duyulmaz tick; muted değil
                    gain.gain.value = 0.001;
                    src.buffer = audioBuffer;
                    src.connect(gain);
                    gain.connect(ctx.destination);
                    src.start(0);
                    src.stop(Math.min(0.05, audioBuffer.duration || 0.05));
                    return true;
                }
                var a = ensureAudioEl();
                a.muted = false;
                a.volume = 0.01;
                try {
                    a.currentTime = 0;
                } catch (e0) {}
                return a.play().then(function () {
                    a.pause();
                    try {
                        a.currentTime = 0;
                    } catch (e1) {}
                    a.volume = 1;
                    return true;
                });
            })
            .then(function () {
                setUnlocked(true);
                unlockPromise = null;
                flushPendingIfFresh();
                return true;
            })
            .catch(function () {
                unlockPromise = null;
                setUnlocked(false);
                return false;
            });

        unlockPromise = chain;
        return unlockPromise;
    }

    function stopInternal() {
        repeatLeft = 0;
        pendingRepeats = 0;
        pendingAlertAt = 0;
        while (activeSources.length) {
            var s = activeSources.pop();
            try {
                s.stop(0);
            } catch (e) {}
        }
        if (audioEl && !audioEl.paused) {
            audioEl.pause();
            try {
                audioEl.currentTime = 0;
            } catch (e2) {}
        }
    }

    function alertInternal(totalRepeats) {
        var now = Date.now();
        if (now - lastAlertMs < 400) {
            return;
        }
        lastAlertMs = now;
        repeatLeft = Math.max(0, (totalRepeats || 4) - 1);

        if (!unlocked) {
            pendingRepeats = totalRepeats || 4;
            pendingAlertAt = now;
            showBanner();
            unlockInternal();
            return;
        }

        playOnce().catch(function () {
            setUnlocked(false);
            pendingRepeats = totalRepeats || 4;
            pendingAlertAt = Date.now();
            showBanner();
        });
    }

    function bindUnlockGestures() {
        if (!global.document) {
            return;
        }
        var events = ['pointerdown', 'touchstart', 'click', 'keydown'];
        function handler() {
            unlockInternal().then(function (ok) {
                if (ok) {
                    events.forEach(function (ev) {
                        global.document.removeEventListener(ev, handler, true);
                    });
                }
            });
        }
        events.forEach(function (ev) {
            global.document.addEventListener(ev, handler, { capture: true, passive: true });
        });

        global.document.addEventListener('visibilitychange', function () {
            if (!global.document.hidden && unlocked) {
                var ctx = ensureAudioCtx();
                if (ctx && ctx.state === 'suspended') {
                    ctx.resume().catch(function () {});
                }
                flushPendingIfFresh();
            } else if (!global.document.hidden && !unlocked) {
                showBanner();
            }
        });

        // Electron: özel şemada autoplay genelde çalışır — banner'ı hemen gösterme
        // iOS: ilk yüklemede banner'ı hemen göster
        if (isLikelyIos() || (!unlocked && !isElectronShell())) {
            if (global.document.body) {
                showBanner();
            } else {
                global.document.addEventListener('DOMContentLoaded', showBanner);
            }
        }

        // Prefetch buffer (jest olmadan decode bazen başarısız olabilir; zararsız deneme)
        try {
            loadBuffer().catch(function () {});
        } catch (e3) {}

        // Masaüstü: ilk jest beklemeden ses kilidini açmayı dene
        if (isElectronShell()) {
            unlockInternal().then(function (ok) {
                if (!ok) {
                    showBanner();
                }
            });
        }
    }

    function bildirimSayilariSesKontrol(prevOnceki, nextYeni, keys) {
        keys = keys || ['siparis', 'garson', 'hesap'];
        var next = {};
        var i;
        for (i = 0; i < keys.length; i++) {
            next[keys[i]] = parseInt(nextYeni[keys[i]], 10) || 0;
        }
        next._init = true;

        if (!prevOnceki || prevOnceki._init !== true) {
            return next;
        }

        var artti = false;
        for (i = 0; i < keys.length; i++) {
            var k = keys[i];
            var onceki = parseInt(prevOnceki[k], 10) || 0;
            if (next[k] > onceki) {
                artti = true;
                break;
            }
        }

        if (artti) {
            alertInternal(4);
        } else {
            var prevToplam = 0;
            var nextToplam = 0;
            for (i = 0; i < keys.length; i++) {
                prevToplam += parseInt(prevOnceki[keys[i]], 10) || 0;
                nextToplam += next[keys[i]];
            }
            if (nextToplam < prevToplam) {
                stopInternal();
            }
        }

        return next;
    }

    if (global.document) {
        if (global.document.readyState === 'loading') {
            global.document.addEventListener('DOMContentLoaded', bindUnlockGestures);
        } else {
            bindUnlockGestures();
        }
    }

    global.gmSiparisSesiHazirla = unlockInternal;
    global.gmSiparisSesiCal = function () {
        alertInternal(4);
    };
    global.gmSiparisSesiDurdur = stopInternal;
    global.gmBildirimSayilariSesKontrol = bildirimSayilariSesKontrol;
    global.gmSiparisSesiUnlocked = function () {
        return unlocked;
    };
})(typeof window !== 'undefined' ? window : this);
