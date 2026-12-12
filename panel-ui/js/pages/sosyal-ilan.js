/**
 * Native — sosyal medya, iş ilanları / başvurular, Ai Video
 */
(function (window, document) {
  'use strict';

  function L() {
    return window.GmProLight || {};
  }
  function esc(s) {
    return L().esc ? L().esc(s) : String(s == null ? '' : s);
  }
  function toast(msg, icon) {
    if (L().toast) L().toast(msg, icon);
  }
  function shell(title, back, body) {
    return (
      '<div class="gm-pro-urunler">' +
      L().chrome(title, back) +
      '<div class="gm-pro-page-body p-4 sm:p-8 overflow-y-auto">' +
      body +
      '</div></div>'
    );
  }
  var BODY = 'gm-pro-urunler-body';
  function bindPage(state, loadFn) {
    return {
      mount: function (el, params, query) {
        state.destroyed = false;
        state.rootEl = el;
        state.query = query || {};
        document.body.classList.add('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
        el.innerHTML = shell(state.title || '', state.back || '#/dashboard', '<p class="font-bold text-slate-500">Yükleniyor…</p>');
        el.addEventListener('click', state.onClick);
        el.addEventListener('change', state.onChange || noop);
        el.addEventListener('submit', state.onSubmit || noop);
        if (L().tickTime) {
          L().tickTime();
          state.tick = window.setInterval(L().tickTime, 1000);
        }
        loadFn();
      },
      unmount: function () {
        state.destroyed = true;
        if (state.onUnmount) state.onUnmount();
        if (state.rootEl) {
          state.rootEl.removeEventListener('click', state.onClick);
          state.rootEl.removeEventListener('change', state.onChange || noop);
          state.rootEl.removeEventListener('submit', state.onSubmit || noop);
        }
        state.rootEl = null;
        if (state.tick) window.clearInterval(state.tick);
        document.body.classList.remove('gm-route-fullscreen', BODY, 'gm-pro-light-shell');
      },
    };
  }
  function noop() {}
  function paint(state, html) {
    if (!state.rootEl || state.destroyed) return;
    var body = state.rootEl.querySelector('.gm-pro-page-body');
    if (body) body.innerHTML = html;
    else state.rootEl.innerHTML = shell(state.title, state.back || '#/dashboard', html);
  }
  function fdFields(form) {
    var out = {};
    if (!form) return out;
    form.querySelectorAll('[name]').forEach(function (el) {
      if (!el.name) return;
      if (el.type === 'checkbox') {
        if (el.name.slice(-2) === '[]') {
          var base = el.name.slice(0, -2);
          if (!out[base]) out[base] = [];
          if (el.checked) out[base].push(el.value);
          return;
        }
        out[el.name] = el.checked ? '1' : '0';
        return;
      }
      if (el.type === 'radio') {
        if (el.checked) out[el.name] = el.value;
        return;
      }
      out[el.name] = el.value;
    });
    return out;
  }
  function chk(on) {
    return on ? 'checked' : '';
  }
  function ok(r) {
    return r && (r.durum === 'tamam' || r.durum === 'kuyruk' || r.ok);
  }
  function panelBase() {
    var api = window.GmLocalApi;
    if (api && typeof api.panelBase === 'function') return api.panelBase();
    return 'https://gazimenu.com.tr/panel';
  }
  function openUrl(url) {
    if (window.gaziMenu && typeof window.gaziMenu.openExternal === 'function') {
      window.gaziMenu.openExternal(url);
      return;
    }
    window.open(url, '_blank');
  }
  function absMedia(u) {
    var api = window.GmLocalApi;
    if (api && typeof api.absoluteMediaUrl === 'function') return api.absoluteMediaUrl(u);
    if (!u) return '';
    if (/^https?:/i.test(u) || u.indexOf('data:') === 0) return u;
    return panelBase().replace(/\/panel$/, '') + (u.charAt(0) === '/' ? u : '/' + u);
  }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t);
      return;
    }
    var ta = document.createElement('textarea');
    ta.value = t;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }

  /* ——— SOSYAL MEDYA ——— */
  var sm = {
    destroyed: false,
    rootEl: null,
    tick: null,
    poll: null,
    title: 'AI SOSYAL MEDYA',
    back: '#/dashboard',
    baglanti: {},
    metaHazir: false,
    inbox: {},
    inboxAyar: {},
    urunler: [],
    gonderiler: [],
    yayinlar: [],
    yorumlar: [],
    mesajlar: [],
    kaynaklar: [],
    tab: 'gonderiler',
    filtre: 'onay_bekliyor',
    yorumFiltre: 'yeni',
    kuyruk: null,
    busy: false,
  };
  function smPost(f) {
    return L().posPost('/islem/sosyal-medya-islem.php', f || {});
  }
  function smDurumLabel(d) {
    var m = {
      onay_bekliyor: 'Onay bekliyor',
      yayinlandi: 'Yayınlandı',
      hata: 'Hata',
      ai_isleniyor: 'AI işleniyor',
      kuyruk_bekliyor: 'Kuyrukta',
      iptal: 'İptal',
      yayinlaniyor: 'Yayınlanıyor',
    };
    return m[d] || d;
  }
  function smBadge(d) {
    var cls = 'bg-amber-100 text-amber-800';
    if (d === 'onay_bekliyor') cls = 'bg-emerald-100 text-emerald-800';
    if (d === 'yayinlandi') cls = 'bg-blue-100 text-blue-800';
    if (d === 'hata') cls = 'bg-rose-100 text-rose-800';
    if (d === 'ai_isleniyor' || d === 'kuyruk_bekliyor') cls = 'bg-violet-100 text-violet-800';
    return '<span class="text-xs font-bold px-2 py-1 rounded-full ' + cls + '">' + esc(smDurumLabel(d)) + '</span>';
  }
  function smTabBtn(id, label, badge) {
    var on = sm.tab === id;
    return (
      '<button type="button" data-sm-tab="' +
      id +
      '" class="px-4 py-2 rounded-xl text-sm font-bold ' +
      (on ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600') +
      '">' +
      label +
      (badge
        ? ' <span class="ml-1 px-1.5 py-0.5 rounded-full bg-pink-500 text-white text-[10px]">' + badge + '</span>'
        : '') +
      '</button>'
    );
  }
  function smHikaye(g) {
    var html = '';
    var p = g.platform || 'instagram';
    var b = sm.baglanti || {};
    if ((p === 'instagram' || p === 'her_ikisi') && b.instagram && !g.instagram_story_id) {
      html +=
        '<button type="button" data-hikaye="' +
        g.id +
        '" data-hedef="instagram" class="px-3 py-2 rounded-xl bg-pink-600 text-white text-xs font-bold">IG Hikaye</button>';
    } else if (g.instagram_story_id) {
      html += '<span class="text-[11px] text-pink-600 font-semibold">IG hikayede</span>';
    }
    if ((p === 'facebook' || p === 'her_ikisi') && b.facebook && !g.facebook_story_id) {
      html +=
        '<button type="button" data-hikaye="' +
        g.id +
        '" data-hedef="facebook" class="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">FB Hikaye</button>';
    } else if (g.facebook_story_id) {
      html += '<span class="text-[11px] text-blue-600 font-semibold">FB hikayede</span>';
    }
    return html;
  }
  function smPaint() {
    var b = sm.baglanti || {};
    var bagli = !!(b.instagram || b.facebook);
    var urunOpts = (sm.urunler || [])
      .map(function (u) {
        return (
          '<option value="' +
          esc(u.id) +
          '">' +
          esc(u.urun_adi) +
          (u.kategori_adi ? ' (' + esc(u.kategori_adi) + ')' : '') +
          '</option>'
        );
      })
      .join('');
    var gonderiHtml =
      (sm.gonderiler || []).length === 0
        ? '<p class="text-sm text-slate-400 text-center py-8">Gönderi bulunamadı.</p>'
        : sm.gonderiler
            .map(function (g) {
              var metin = g.kullanici_metin || g.ai_metin || '';
              var img = g.gorsel_url
                ? '<img src="' + esc(absMedia(g.gorsel_url)) + '" class="w-full rounded-xl border aspect-square object-contain bg-slate-50 mb-3" alt="">'
                : '';
              var actions = '';
              if (g.durum === 'onay_bekliyor') {
                actions =
                  '<textarea id="gm-sm-metin-' +
                  g.id +
                  '" rows="4" class="w-full rounded-xl border px-3 py-2 text-sm mb-2">' +
                  esc(metin) +
                  '</textarea><div class="flex gap-2 flex-wrap">' +
                  '<button type="button" data-yayinla="' +
                  g.id +
                  '" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Yayınla</button>' +
                  smHikaye(g) +
                  '<button type="button" data-iptal="' +
                  g.id +
                  '" class="px-4 py-2 rounded-xl border text-xs font-bold">İptal</button></div>';
              } else if (g.durum === 'hata') {
                actions = '<p class="text-xs text-red-600">' + esc(g.hata_mesaj || 'Hata') + '</p>';
              } else if (g.durum === 'yayinlandi') {
                actions =
                  '<p class="text-xs text-emerald-600 mb-2">' +
                  esc(g.yayin_tarihi || '') +
                  '</p><div class="flex gap-2 flex-wrap"><button type="button" data-geri-al="' +
                  g.id +
                  '" class="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">Geri Al</button>' +
                  smHikaye(g) +
                  '</div>';
              } else if (g.durum === 'ai_isleniyor' || g.durum === 'kuyruk_bekliyor') {
                actions = '<p class="text-xs text-violet-600"><i class="fa-solid fa-spinner fa-spin mr-1"></i>' + esc(g.durum_mesaj || 'Hazırlanıyor…') + '</p>';
              }
              return (
                '<div class="border rounded-2xl p-4">' +
                '<div class="flex justify-between gap-2 mb-2">' +
                smBadge(g.durum) +
                '<span class="text-[10px] text-slate-400">' +
                esc(g.platform || '') +
                '</span></div>' +
                img +
                (g.urun_adi ? '<p class="text-sm font-bold mb-1">' + esc(g.urun_adi) + '</p>' : '') +
                actions +
                '</div>'
              );
            })
            .join('');
    var panel = '';
    if (sm.tab === 'gonderiler') {
      panel =
        '<div class="grid lg:grid-cols-5 gap-6"><div class="lg:col-span-2 bg-white rounded-2xl border p-6"><h2 class="font-black mb-4">Yeni Gönderi</h2><form id="gm-sm-olustur" class="space-y-3">' +
        '<select name="platform" class="w-full rounded-xl border px-3 py-2.5 text-sm"><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="her_ikisi">Instagram + Facebook</option></select>' +
        '<select name="urun_id" required class="w-full rounded-xl border px-3 py-2.5 text-sm"><option value="">— Ürün seçin —</option>' +
        urunOpts +
        '</select>' +
        '<textarea name="ek_prompt" rows="2" class="w-full rounded-xl border px-3 py-2.5 text-sm" placeholder="Ek not (isteğe bağlı)"></textarea>' +
        '<label class="flex items-center gap-2 text-sm"><input type="checkbox" name="logo_kullan" value="1" checked> Logo ekle</label>' +
        '<label class="flex items-center gap-2 text-sm"><input type="checkbox" name="ai_gorsel_aktif" value="1" checked> AI afiş (1080×1450)</label>' +
        '<button type="submit" class="w-full py-3 rounded-xl bg-pink-600 text-white font-bold text-sm" ' +
        (sm.busy ? 'disabled' : '') +
        '><i class="fa-solid fa-wand-magic-sparkles mr-1"></i> AI ile Oluştur</button></form></div>' +
        '<div class="lg:col-span-3 bg-white rounded-2xl border p-6"><div class="flex justify-between gap-3 mb-4"><h2 class="font-black">Gönderiler</h2><select id="gm-sm-filtre" class="rounded-lg border px-3 py-1.5 text-xs font-bold">' +
        ['tumu', 'onay_bekliyor', 'kuyruk_bekliyor', 'ai_isleniyor', 'yayinlandi', 'hata']
          .map(function (v) {
            var lab = { tumu: 'Tümü', onay_bekliyor: 'Onay bekleyen', kuyruk_bekliyor: 'Kuyrukta', ai_isleniyor: 'İşleniyor', yayinlandi: 'Yayınlanan', hata: 'Hata' };
            return '<option value="' + v + '" ' + (sm.filtre === v ? 'selected' : '') + '>' + lab[v] + '</option>';
          })
          .join('') +
        '</select></div>' +
        (sm.kuyruk
          ? '<div class="mb-4 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-700">Ortak AI havuzu: ' +
            (sm.kuyruk.global_aktif || 0) +
            '/' +
            (sm.kuyruk.global_limit || 5) +
            ' aktif · kuyruk ' +
            (sm.kuyruk.global_kuyruk || 0) +
            '</div>'
          : '') +
        '<div class="space-y-4">' +
        gonderiHtml +
        '</div></div></div>';
    } else if (sm.tab === 'yayinlar') {
      panel =
        '<div class="bg-white rounded-2xl border p-6 space-y-3">' +
        ((sm.yayinlar || []).length
          ? sm.yayinlar
              .map(function (y) {
                return (
                  '<div class="flex gap-3 border rounded-xl p-3">' +
                  (y.media_url ? '<img src="' + esc(absMedia(y.media_url)) + '" class="w-16 h-16 rounded-lg object-cover">' : '') +
                  '<div class="min-w-0"><p class="text-[10px] font-bold uppercase text-slate-400">' +
                  esc(y.platform) +
                  '</p><p class="text-sm line-clamp-2">' +
                  esc(y.baslik || '—') +
                  '</p>' +
                  (y.permalink
                    ? '<a href="' + esc(y.permalink) + '" target="_blank" class="text-[11px] text-indigo-600">Görüntüle</a>'
                    : '') +
                  '</div></div>'
                );
              })
              .join('')
          : '<p class="text-sm text-slate-400 text-center py-8">Henüz yayın yok. Senkronize edin.</p>') +
        '</div>';
    } else if (sm.tab === 'yorumlar') {
      panel =
        '<div class="bg-white rounded-2xl border p-6"><div class="flex justify-between mb-4"><h2 class="font-black">Yorumlar</h2><select id="gm-sm-yorum-filtre" class="rounded-lg border px-3 py-1.5 text-xs font-bold"><option value="tumu"' +
        (sm.yorumFiltre === 'tumu' ? ' selected' : '') +
        '>Tümü</option><option value="yeni"' +
        (sm.yorumFiltre === 'yeni' ? ' selected' : '') +
        '>Yeni</option><option value="yanitlandi"' +
        (sm.yorumFiltre === 'yanitlandi' ? ' selected' : '') +
        '>Yanıtlanan</option></select></div><div class="space-y-3">' +
        ((sm.yorumlar || []).length
          ? sm.yorumlar
              .map(function (y) {
                return (
                  '<div class="border rounded-xl p-3"><div class="flex justify-between"><span class="text-xs font-bold">@' +
                  esc(y.yazar_adi || 'kullanıcı') +
                  '</span><span class="text-[10px] text-slate-400">' +
                  esc(y.olay_tarihi || '') +
                  '</span></div><p class="text-sm mt-1">' +
                  esc(y.metin) +
                  '</p>' +
                  (y.ai_yanit_metin
                    ? '<p class="text-xs text-emerald-700 bg-emerald-50 rounded-lg p-2 mt-2">Yanıt: ' + esc(y.ai_yanit_metin) + '</p>'
                    : '') +
                  (y.durum === 'yeni'
                    ? '<button type="button" data-yorum-ai="' +
                      y.id +
                      '" class="mt-2 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-[11px] font-bold">AI ile Yanıtla</button>'
                    : '') +
                  '</div>'
                );
              })
              .join('')
          : '<p class="text-sm text-slate-400 text-center py-8">Yorum yok.</p>') +
        '</div></div>';
    } else if (sm.tab === 'dm') {
      panel =
        '<div class="bg-white rounded-2xl border p-6 space-y-3">' +
        ((sm.mesajlar || []).length
          ? sm.mesajlar
              .map(function (m) {
                return (
                  '<div class="border rounded-xl p-3"><p class="text-xs font-bold">' +
                  esc(m.gonderici_adi || 'Kullanıcı') +
                  '</p><p class="text-sm mt-1">' +
                  esc(m.metin) +
                  '</p>' +
                  (m.durum === 'yeni'
                    ? '<button type="button" data-dm-ai="' +
                      esc(m.thread_id) +
                      '" data-platform="' +
                      esc(m.platform || 'instagram') +
                      '" class="mt-2 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-[11px] font-bold">AI ile Yanıtla</button>'
                    : '') +
                  '</div>'
                );
              })
              .join('')
          : '<p class="text-sm text-slate-400 text-center py-8">DM yok.</p>') +
        '</div>';
    } else {
      panel =
        '<div class="bg-white rounded-2xl border p-6 space-y-2">' +
        ((sm.kaynaklar || []).length
          ? sm.kaynaklar
              .map(function (k) {
                return (
                  '<div class="flex justify-between border rounded-xl p-3 text-sm"><span>' +
                  esc(k.etiket || k.kaynak_tip || 'Kaynak') +
                  '</span><span class="font-bold">' +
                  (k.adet || k.sayi || 0) +
                  '</span></div>'
                );
              })
              .join('')
          : '<p class="text-sm text-slate-400 text-center py-8">Kaynak yok.</p>') +
        '</div>';
    }
    paint(
      sm,
      '<p class="text-sm text-slate-500 mb-6">Instagram ve Facebook hesabınızı bağlayın, AI ile gönderi oluşturun, yorum ve DM yönetin.</p>' +
        '<div class="bg-white rounded-2xl border p-6 mb-6"><div class="flex flex-wrap justify-between gap-4"><div><h2 class="font-black">Hesap Bağlantısı</h2>' +
        (!sm.metaHazir
          ? '<p class="text-sm text-amber-700 mt-2">Meta API ayarları henüz yapılandırılmamış.</p>'
          : '<div class="flex flex-wrap gap-3 mt-3"><span class="px-3 py-1.5 rounded-full text-xs font-bold ' +
            (b.instagram ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500') +
            '">Instagram ' +
            (b.instagram ? 'Bağlı' : 'Bağlı değil') +
            '</span><span class="px-3 py-1.5 rounded-full text-xs font-bold ' +
            (b.facebook ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500') +
            '">Facebook ' +
            (b.facebook ? 'Bağlı' : 'Bağlı değil') +
            '</span></div>') +
        '</div>' +
        (bagli
          ? '<button type="button" data-baglanti-kes class="px-4 py-2.5 rounded-xl border text-sm font-bold">Bağlantıyı Kaldır</button>'
          : sm.metaHazir
            ? '<button type="button" data-bagla class="px-4 py-2.5 rounded-xl bg-pink-600 text-white text-sm font-bold">Instagram / Facebook Bağla</button>'
            : '') +
        '</div>' +
        (bagli
          ? '<div class="mt-4 pt-4 border-t flex flex-wrap gap-4 items-center"><label class="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" id="gm-sm-oto-yorum" ' +
            chk(sm.inboxAyar.oto_yanit_yorum) +
            '> Yorumlara AI otomatik yanıt</label><label class="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" id="gm-sm-oto-dm" ' +
            chk(sm.inboxAyar.oto_yanit_dm) +
            '> DM AI otomatik yanıt</label><button type="button" data-inbox-sync class="px-3 py-1.5 rounded-lg bg-violet-100 text-violet-700 text-xs font-bold">Senkronize et</button></div>'
          : '') +
        '</div>' +
        (bagli
          ? '<div class="flex flex-wrap gap-2 mb-6">' +
            smTabBtn('gonderiler', 'Gönderiler') +
            smTabBtn('yayinlar', 'Yayınlar') +
            smTabBtn('yorumlar', 'Yorumlar', sm.inbox.yeni_yorum || 0) +
            smTabBtn('dm', 'DM', sm.inbox.yeni_dm || 0) +
            smTabBtn('kaynak', 'Kaynaklar') +
            '</div>'
          : '') +
        (bagli ? panel : '<p class="text-sm text-slate-500">Önce Instagram / Facebook bağlayın.</p>')
    );
  }
  function smLoadListe() {
    return smPost({ islem: 'liste', durum: sm.filtre }).then(function (d) {
      if (sm.destroyed) return;
      sm.gonderiler = (d && d.gonderiler) || [];
      sm.kuyruk = (d && d.kuyruk_ozet) || null;
      smPaint();
    });
  }
  function smLoadTab() {
    if (sm.tab === 'gonderiler') return smLoadListe();
    if (sm.tab === 'yayinlar') {
      return smPost({ islem: 'yayinlar' }).then(function (d) {
        sm.yayinlar = (d && d.yayinlar) || [];
        smPaint();
      });
    }
    if (sm.tab === 'yorumlar') {
      return smPost({ islem: 'yorumlar', durum: sm.yorumFiltre }).then(function (d) {
        sm.yorumlar = (d && d.yorumlar) || [];
        if (d && d.inbox) sm.inbox = d.inbox;
        smPaint();
      });
    }
    if (sm.tab === 'dm') {
      return smPost({ islem: 'mesajlar' }).then(function (d) {
        sm.mesajlar = (d && d.mesajlar) || [];
        if (d && d.inbox) sm.inbox = d.inbox;
        smPaint();
      });
    }
    return smPost({ islem: 'kaynaklar' }).then(function (d) {
      sm.kaynaklar = (d && d.kaynaklar) || [];
      smPaint();
    });
  }
  function smBoot() {
    smPost({ islem: 'baglanti' }).then(function (d) {
      if (sm.destroyed) return;
      sm.baglanti = (d && d.baglanti) || {};
      sm.metaHazir = !!(d && d.meta_hazir);
      sm.inbox = (d && d.inbox) || {};
      sm.inboxAyar = (d && d.inbox_ayar) || {};
      return smPost({ islem: 'urunler' });
    }).then(function (u) {
      if (sm.destroyed) return;
      if (u) sm.urunler = u.urunler || [];
      smPaint();
      if (sm.baglanti.instagram || sm.baglanti.facebook) smLoadListe();
    });
    sm.poll = window.setInterval(function () {
      if (sm.destroyed || sm.tab !== 'gonderiler') return;
      var busy = (sm.gonderiler || []).some(function (g) {
        return g.durum === 'ai_isleniyor' || g.durum === 'kuyruk_bekliyor';
      });
      if (busy) smLoadListe();
    }, 3500);
  }
  sm.onUnmount = function () {
    if (sm.poll) window.clearInterval(sm.poll);
    sm.poll = null;
  };
  sm.onClick = function (e) {
    var tab = e.target.closest('[data-sm-tab]');
    if (tab) {
      sm.tab = tab.getAttribute('data-sm-tab');
      smLoadTab();
      return;
    }
    if (e.target.closest('[data-bagla]')) {
      openUrl(panelBase() + '/instagram_bagla');
      toast('Tarayıcıda bağladıktan sonra bu sayfayı yenileyin.', 'info');
      return;
    }
    if (e.target.closest('[data-baglanti-kes]')) {
      if (!window.confirm('Instagram/Facebook bağlantısı kaldırılsın mı?')) return;
      smPost({ islem: 'baglanti_kes' }).then(function () {
        smBoot();
      });
      return;
    }
    if (e.target.closest('[data-inbox-sync]')) {
      smPost({ islem: 'inbox_sync' }).then(function (r) {
        toast((r && r.mesaj) || 'Senkron başladı', ok(r) ? 'success' : 'error');
        smLoadTab();
      });
      return;
    }
    var yayin = e.target.closest('[data-yayinla]');
    if (yayin) {
      var id = yayin.getAttribute('data-yayinla');
      var metinEl = document.getElementById('gm-sm-metin-' + id);
      if (!window.confirm('Gönderiyi yayınlamak istediğinize emin misiniz?')) return;
      smPost({ islem: 'yayinla', id: id, metin: (metinEl && metinEl.value) || '' }).then(function (r) {
        toast((r && r.mesaj) || 'Yayınlandı', ok(r) ? 'success' : 'error');
        sm.filtre = 'yayinlandi';
        smLoadListe();
      });
      return;
    }
    var iptal = e.target.closest('[data-iptal]');
    if (iptal) {
      if (!window.confirm('İptal edilsin mi?')) return;
      smPost({ islem: 'iptal', id: iptal.getAttribute('data-iptal') }).then(function () {
        smLoadListe();
      });
      return;
    }
    var geri = e.target.closest('[data-geri-al]');
    if (geri) {
      if (!window.confirm('Yayın geri alınsın mı?')) return;
      smPost({ islem: 'geri_al', id: geri.getAttribute('data-geri-al') }).then(function (r) {
        toast((r && r.mesaj) || 'Geri alındı', ok(r) ? 'success' : 'error');
        sm.filtre = 'onay_bekliyor';
        smLoadListe();
      });
      return;
    }
    var hikaye = e.target.closest('[data-hikaye]');
    if (hikaye) {
      if (!window.confirm('Hikayede paylaşılsın mı?')) return;
      smPost({
        islem: 'hikaye_yayinla',
        id: hikaye.getAttribute('data-hikaye'),
        hedef: hikaye.getAttribute('data-hedef') || 'instagram',
      }).then(function (r) {
        toast((r && r.mesaj) || 'Paylaşıldı', ok(r) ? 'success' : 'error');
        smLoadListe();
      });
      return;
    }
    var yai = e.target.closest('[data-yorum-ai]');
    if (yai) {
      smPost({ islem: 'yorum_yanitla', id: yai.getAttribute('data-yorum-ai'), ai: '1' }).then(function (r) {
        toast((r && r.mesaj) || 'AI yanıt', ok(r) ? 'success' : 'error');
        smLoadTab();
      });
      return;
    }
    var dai = e.target.closest('[data-dm-ai]');
    if (dai) {
      smPost({
        islem: 'mesaj_gonder',
        thread_id: dai.getAttribute('data-dm-ai'),
        platform: dai.getAttribute('data-platform') || 'instagram',
        ai: '1',
      }).then(function (r) {
        toast((r && r.mesaj) || 'AI yanıt', ok(r) ? 'success' : 'error');
        smLoadTab();
      });
    }
  };
  sm.onChange = function (e) {
    if (e.target && e.target.id === 'gm-sm-filtre') {
      sm.filtre = e.target.value;
      smLoadListe();
      return;
    }
    if (e.target && e.target.id === 'gm-sm-yorum-filtre') {
      sm.yorumFiltre = e.target.value;
      smLoadTab();
      return;
    }
    if (e.target && (e.target.id === 'gm-sm-oto-yorum' || e.target.id === 'gm-sm-oto-dm')) {
      var cy = document.getElementById('gm-sm-oto-yorum');
      var cd = document.getElementById('gm-sm-oto-dm');
      smPost({
        islem: 'inbox_ayarlar',
        oto_yanit_yorum: cy && cy.checked ? '1' : '0',
        oto_yanit_dm: cd && cd.checked ? '1' : '0',
      }).then(function (r) {
        if (ok(r)) toast(r.mesaj || 'Kaydedildi', 'success');
      });
    }
  };
  sm.onSubmit = function (e) {
    var form = e.target.closest('#gm-sm-olustur');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    if (!f.urun_id) {
      toast('Ürün seçin', 'error');
      return;
    }
    f.islem = 'olustur';
    sm.busy = true;
    smPaint();
    smPost(f).then(function (d) {
      sm.busy = false;
      if (!ok(d)) {
        toast((d && d.mesaj) || 'Hata', 'error');
        smPaint();
        return;
      }
      toast(d.mesaj || 'Kuyruğa alındı', 'success');
      sm.filtre = 'tumu';
      smLoadListe();
    });
  };
  var smLife = bindPage(sm, smBoot);

  /* ——— İŞ İLANLARI ——— */
  var il = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'İŞ İLANLARI',
    back: '#/dashboard',
    ilanlar: [],
    tipler: {},
    edit: null,
    pendingFile: null,
    yeni_basvuru: 0,
    aktif_say: 0,
  };
  function ilPost(f) {
    return L().posPost('/islem/is-basvuru-ilan-islem.php', f || {});
  }
  function ilPaint() {
    var e = il.edit || {};
    var tipKeys = Object.keys(il.tipler || {});
    var secili = {};
    (e.calisma_keys || []).forEach(function (k) {
      secili[k] = true;
    });
    var list =
      il.ilanlar.length === 0
        ? '<div class="text-center py-14 text-slate-500">Henüz ilan yok.</div>'
        : il.ilanlar
            .map(function (x) {
              return (
                '<div class="p-5 rounded-2xl border"><div class="flex justify-between gap-4"><div class="min-w-0"><p class="font-black text-lg">' +
                esc(x.pozisyon) +
                ' <span class="text-[10px] uppercase px-2 py-0.5 rounded-full ' +
                (x.durum === 'aktif' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500') +
                '">' +
                (x.durum === 'aktif' ? 'Aktif' : 'Pasif') +
                '</span></p>' +
                (x.aciklama ? '<p class="text-sm text-slate-600 line-clamp-2 mt-1">' + esc(x.aciklama) + '</p>' : '') +
                (x.public_url
                  ? '<p class="text-[11px] text-slate-500 mt-2 font-mono break-all">' + esc(x.public_url) + '</p>'
                  : '') +
                '</div><div class="flex gap-2 shrink-0"><button type="button" data-edit="' +
                x.id +
                '" class="w-10 h-10 rounded-xl bg-slate-50"><i class="fa-solid fa-pen"></i></button><button type="button" data-sil="' +
                x.id +
                '" class="w-10 h-10 rounded-xl bg-slate-50 text-slate-400"><i class="fa-solid fa-trash-can"></i></button></div></div></div>'
              );
            })
            .join('');
    paint(
      il,
      '<div class="flex justify-between gap-4 mb-6"><p class="text-sm text-slate-500">QR menüde banner ve başvuru formu.</p><a href="#/is-basvuru-basvurular" class="px-5 py-3 rounded-2xl bg-white border font-black text-sm">Başvurular' +
        (il.yeni_basvuru ? ' <span class="bg-rose-500 text-white text-[10px] px-2 py-0.5 rounded-full">' + il.yeni_basvuru + '</span>' : '') +
        '</a></div>' +
        '<div class="grid md:grid-cols-3 gap-4 mb-8"><div class="bg-white p-5 rounded-[28px] border"><p class="text-[10px] font-black uppercase text-slate-400">Toplam</p><p class="text-xl font-black">' +
        il.ilanlar.length +
        '</p></div><div class="bg-white p-5 rounded-[28px] border"><p class="text-[10px] font-black uppercase text-slate-400">Aktif</p><p class="text-xl font-black">' +
        il.aktif_say +
        '</p></div><div class="bg-emerald-600 p-5 rounded-[28px] text-white"><p class="text-[10px] font-black uppercase text-white/70">Yeni başvuru</p><p class="text-xl font-black">' +
        il.yeni_basvuru +
        '</p></div></div>' +
        '<div class="grid xl:grid-cols-3 gap-8"><form id="gm-il-form" class="xl:col-span-1 bg-white rounded-[32px] p-6 border space-y-3">' +
        (e.id ? '<input type="hidden" name="duzenle_id" value="' + esc(e.id) + '">' : '') +
        '<h3 class="font-black uppercase">' +
        (e.id ? 'İlanı düzenle' : 'Yeni ilan') +
        '</h3>' +
        '<input name="pozisyon" required maxlength="255" placeholder="Pozisyon *" value="' +
        esc(e.pozisyon || '') +
        '" class="w-full px-4 py-3 bg-slate-50 border rounded-xl text-sm font-bold">' +
        (e.gorsel_url
          ? '<img src="' + esc(absMedia(e.gorsel_url)) + '" class="w-full h-36 object-cover rounded-xl"><label class="text-xs font-bold"><input type="checkbox" name="gorsel_sil" value="1"> Kaldır</label>'
          : '') +
        '<input type="file" id="gm-il-file" accept="image/jpeg,image/png,image/webp" class="w-full text-xs">' +
        '<textarea name="aciklama" rows="3" placeholder="İş tanımı" class="w-full px-4 py-3 bg-slate-50 border rounded-xl text-sm">' +
        esc(e.aciklama || '') +
        '</textarea>' +
        '<textarea name="aranan_ozellikler" rows="3" placeholder="Aranan özellikler" class="w-full px-4 py-3 bg-slate-50 border rounded-xl text-sm">' +
        esc(e.aranan_ozellikler || '') +
        '</textarea>' +
        '<input name="yas_araligi" maxlength="120" placeholder="Yaş aralığı" value="' +
        esc(e.yas_araligi || '') +
        '" class="w-full px-4 py-3 bg-slate-50 border rounded-xl text-sm font-bold">' +
        '<div class="grid grid-cols-2 gap-2">' +
        tipKeys
          .map(function (k) {
            return (
              '<label class="flex items-center gap-2 p-3 rounded-xl border text-xs font-bold"><input type="checkbox" name="calisma_tipleri[]" value="' +
              esc(k) +
              '" ' +
              chk(secili[k]) +
              '> ' +
              esc(il.tipler[k]) +
              '</label>'
            );
          })
          .join('') +
        '</div>' +
        '<input name="banner_baslik" placeholder="Banner başlık" value="' +
        esc(e.banner_baslik || '') +
        '" class="w-full px-4 py-3 bg-slate-50 border rounded-xl text-sm font-bold">' +
        '<input name="banner_metin" placeholder="Banner metin" value="' +
        esc(e.banner_metin || '') +
        '" class="w-full px-4 py-3 bg-slate-50 border rounded-xl text-sm font-bold">' +
        '<div class="grid grid-cols-2 gap-3"><input type="number" name="sira" value="' +
        esc(e.sira || 0) +
        '" class="px-4 py-3 bg-slate-50 border rounded-xl text-sm font-bold text-center"><select name="durum" class="px-4 py-3 bg-slate-50 border rounded-xl text-sm font-bold"><option value="aktif"' +
        ((e.durum || 'aktif') === 'aktif' ? ' selected' : '') +
        '>Aktif</option><option value="pasif"' +
        (e.durum === 'pasif' ? ' selected' : '') +
        '>Pasif</option></select></div>' +
        '<button type="submit" class="w-full py-4 rounded-2xl bg-emerald-600 text-white font-black uppercase">' +
        (e.id ? 'Güncelle' : 'İlan oluştur') +
        '</button>' +
        (e.id ? '<button type="button" data-yeni-form class="w-full text-sm font-bold text-slate-500">Yeni ilan formuna dön</button>' : '') +
        '</form><div class="xl:col-span-2 bg-white rounded-[32px] p-6 border space-y-4">' +
        list +
        '</div></div>'
    );
    var file = document.getElementById('gm-il-file');
    if (file) {
      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        if (!f || !L().fileToDataUrl) return;
        L()
          .fileToDataUrl(f)
          .then(function (url) {
            il.pendingFile = url;
          });
      });
    }
  }
  function ilLoad() {
    ilPost({ islem: 'liste' }).then(function (d) {
      if (il.destroyed) return;
      il.ilanlar = (d && d.ilanlar) || [];
      il.tipler = (d && d.calisma_tipleri) || {};
      il.yeni_basvuru = (d && d.yeni_basvuru) || 0;
      il.aktif_say = (d && d.aktif_say) || 0;
      ilPaint();
    });
  }
  il.onClick = function (e) {
    if (e.target.closest('[data-yeni-form]')) {
      il.edit = null;
      il.pendingFile = null;
      ilPaint();
      return;
    }
    var ed = e.target.closest('[data-edit]');
    if (ed) {
      var id = parseInt(ed.getAttribute('data-edit'), 10);
      il.edit = (il.ilanlar || []).filter(function (x) {
        return parseInt(x.id, 10) === id;
      })[0] || null;
      il.pendingFile = null;
      ilPaint();
      return;
    }
    var sil = e.target.closest('[data-sil]');
    if (sil) {
      if (!window.confirm('Bu ilanı silmek istediğinize emin misiniz?')) return;
      ilPost({ islem: 'sil', sil_id: sil.getAttribute('data-sil') }).then(function (r) {
        toast((r && r.mesaj) || 'Silindi', ok(r) ? 'success' : 'error');
        il.edit = null;
        ilLoad();
      });
    }
  };
  il.onChange = noop;
  il.onSubmit = function (e) {
    var form = e.target.closest('#gm-il-form');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'kaydet';
    f.calisma_tipleri = Array.isArray(f.calisma_tipleri) ? f.calisma_tipleri.join(',') : f.calisma_tipleri || '';
    if (il.pendingFile) f.gorsel_base64 = il.pendingFile;
    ilPost(f).then(function (r) {
      if (ok(r)) {
        toast(r.mesaj || 'Kaydedildi', 'success');
        if (r.public_url) copyText(r.public_url);
        il.edit = null;
        il.pendingFile = null;
        ilLoad();
      } else toast((r && r.mesaj) || 'Kaydedilemedi', 'error');
    });
  };
  var ilLife = bindPage(il, ilLoad);

  /* ——— BAŞVURULAR ——— */
  var bv = {
    destroyed: false,
    rootEl: null,
    tick: null,
    title: 'BAŞVURULAR',
    back: '#/is-basvuru-ilanlar',
    liste: [],
    detay: null,
    notlar: [],
    etiket: {},
    filtre: '',
    secId: 0,
  };
  function bvPost(f) {
    return L().posPost('/islem/is-basvuru-basvuru-islem.php', f || {});
  }
  function bvPaint() {
    var chips =
      '<button type="button" data-filtre="" class="text-xs font-bold px-3 py-1.5 rounded-full ' +
      (bv.filtre === '' ? 'bg-emerald-600 text-white' : 'bg-white border') +
      '">Tümü</button>' +
      Object.keys(bv.etiket)
        .map(function (k) {
          return (
            '<button type="button" data-filtre="' +
            esc(k) +
            '" class="text-xs font-bold px-3 py-1.5 rounded-full ' +
            (bv.filtre === k ? 'bg-emerald-600 text-white' : 'bg-white border') +
            '">' +
            esc(bv.etiket[k]) +
            '</button>'
          );
        })
        .join('');
    var list =
      bv.liste.length === 0
        ? '<p class="p-8 text-center text-slate-500 text-sm">Henüz başvuru yok.</p>'
        : bv.liste
            .map(function (b) {
              return (
                '<button type="button" data-bv="' +
                b.id +
                '" class="block w-full text-left p-4 border-b ' +
                (bv.secId === parseInt(b.id, 10) ? 'bg-emerald-50' : '') +
                '"><p class="font-bold text-sm">' +
                esc(b.ad_soyad) +
                ' <span class="text-[10px] uppercase px-2 py-0.5 rounded-full bg-slate-100">' +
                esc(bv.etiket[b.durum] || b.durum) +
                '</span></p><p class="text-[11px] text-slate-500">' +
                esc(b.ilan_pozisyon || b.pozisyon || '') +
                '</p></button>'
              );
            })
            .join('');
    var d = bv.detay;
    var detayHtml = !d
      ? '<div class="bg-white rounded-[32px] border p-12 text-center text-slate-500">Detay için soldan bir başvuru seçin.</div>'
      : '<div class="bg-white rounded-[32px] border overflow-hidden"><div class="p-6 flex gap-4">' +
        (d.foto_url ? '<img src="' + esc(absMedia(d.foto_url)) + '" class="w-24 h-24 rounded-2xl object-cover">' : '') +
        '<div class="flex-1"><h2 class="text-xl font-black">' +
        esc(d.ad_soyad) +
        '</h2><p class="text-sm text-emerald-700 font-bold">' +
        esc(d.ilan_pozisyon || d.pozisyon || '') +
        '</p><p class="text-sm mt-2">' +
        esc(d.telefon || '') +
        ' · ' +
        esc(d.email || '') +
        '</p></div><select id="gm-bv-durum" class="px-4 py-2.5 bg-slate-50 border rounded-xl text-sm font-bold">' +
        Object.keys(bv.etiket)
          .map(function (k) {
            return '<option value="' + esc(k) + '"' + (d.durum === k ? ' selected' : '') + '>' + esc(bv.etiket[k]) + '</option>';
          })
          .join('') +
        '</select></div><div class="p-6 space-y-4">' +
        (d.cv_url ? '<a href="' + esc(absMedia(d.cv_url)) + '" target="_blank" class="inline-flex px-4 py-2 bg-slate-100 rounded-xl text-sm font-bold">CV aç</a>' : '') +
        (d.on_yazi ? '<div><p class="text-[10px] font-black uppercase text-slate-400">Ön yazı</p><p class="text-sm whitespace-pre-wrap">' + esc(d.on_yazi) + '</p></div>' : '') +
        (d.deneyim ? '<div><p class="text-[10px] font-black uppercase text-slate-400">Deneyim</p><p class="text-sm whitespace-pre-wrap">' + esc(d.deneyim) + '</p></div>' : '') +
        '<form id="gm-bv-not" class="flex gap-2"><input name="not_metni" required placeholder="İç not ekle…" class="flex-1 px-4 py-2.5 bg-slate-50 border rounded-xl text-sm"><button class="px-4 py-2.5 bg-emerald-600 text-white font-bold rounded-xl text-sm">Ekle</button></form>' +
        (bv.notlar.length
          ? bv.notlar
              .map(function (n) {
                return '<div class="p-3 bg-slate-50 rounded-xl text-sm">' + esc(n.not_metni) + '<p class="text-[10px] text-slate-400 mt-1">' + esc(n.olusturma_tarihi || '') + '</p></div>';
              })
              .join('')
          : '<p class="text-xs text-slate-400">Henüz not yok.</p>') +
        '</div></div>';
    paint(
      bv,
      '<a href="#/is-basvuru-ilanlar" class="inline-flex mb-4 px-5 py-3 bg-white border rounded-2xl font-black text-sm">İlanlar</a>' +
        '<div class="grid xl:grid-cols-3 gap-8"><div class="space-y-4"><div class="flex flex-wrap gap-2">' +
        chips +
        '</div><div class="bg-white rounded-[28px] border overflow-hidden max-h-[70vh] overflow-y-auto">' +
        list +
        '</div></div><div class="xl:col-span-2">' +
        detayHtml +
        '</div></div>'
    );
  }
  function bvLoadListe() {
    return bvPost({ islem: 'liste', durum_filtre: bv.filtre }).then(function (d) {
      if (bv.destroyed) return;
      bv.liste = (d && d.liste) || [];
      bv.etiket = (d && d.durum_etiket) || bv.etiket;
      bvPaint();
    });
  }
  function bvLoadDetay(id) {
    bv.secId = parseInt(id, 10) || 0;
    if (!bv.secId) {
      bv.detay = null;
      bvPaint();
      return;
    }
    bvPost({ islem: 'detay', id: bv.secId }).then(function (d) {
      if (bv.destroyed) return;
      bv.detay = (d && d.detay) || null;
      bv.notlar = (d && d.notlar) || [];
      if (d && d.durum_etiket) bv.etiket = d.durum_etiket;
      bvPaint();
    });
  }
  function bvBoot() {
    bv.secId = parseInt((bv.query && bv.query.id) || '0', 10) || 0;
    bvLoadListe().then(function () {
      if (bv.secId) bvLoadDetay(bv.secId);
    });
  }
  bv.onClick = function (e) {
    var f = e.target.closest('[data-filtre]');
    if (f) {
      bv.filtre = f.getAttribute('data-filtre') || '';
      bvLoadListe();
      return;
    }
    var row = e.target.closest('[data-bv]');
    if (row) bvLoadDetay(row.getAttribute('data-bv'));
  };
  bv.onChange = function (e) {
    if (e.target && e.target.id === 'gm-bv-durum' && bv.secId) {
      bvPost({ islem: 'durum_guncelle', basvuru_id: bv.secId, durum: e.target.value }).then(function (r) {
        toast((r && r.mesaj) || 'Güncellendi', ok(r) ? 'success' : 'error');
        bvLoadListe();
        bvLoadDetay(bv.secId);
      });
    }
  };
  bv.onSubmit = function (e) {
    var form = e.target.closest('#gm-bv-not');
    if (!form) return;
    e.preventDefault();
    var f = fdFields(form);
    f.islem = 'not_ekle';
    f.basvuru_id = bv.secId;
    bvPost(f).then(function (r) {
      toast((r && r.mesaj) || 'Not eklendi', ok(r) ? 'success' : 'error');
      bvLoadDetay(bv.secId);
    });
  };
  var bvLife = bindPage(bv, bvBoot);

  /* ——— AI VIDEO ——— */
  var av = {
    destroyed: false,
    rootEl: null,
    tick: null,
    poll: null,
    title: 'AI VIDEO OLUŞTUR',
    back: '#/urunler',
    urunler: [],
    items: [],
    tab: 'islemde',
    q: '',
    kota: null,
    aramaTimer: null,
  };
  function avPost(f) {
    return L().posPost('/islem/urun-ai-video-islem.php', f || {});
  }
  function avBadge(d) {
    var map = {
      kuyruk_bekliyor: ['Sırada', 'bg-amber-100 text-amber-800'],
      isleniyor: ['İşleniyor', 'bg-violet-100 text-violet-800'],
      tamamlandi: ['Hazır', 'bg-emerald-100 text-emerald-800'],
      hata: ['Hata', 'bg-rose-100 text-rose-800'],
    };
    var m = map[d] || [d, 'bg-slate-100'];
    return '<span class="text-xs font-bold px-2.5 py-1 rounded-full ' + m[1] + '">' + m[0] + '</span>';
  }
  function avPaint() {
    var urunHtml =
      av.urunler.length === 0
        ? '<p class="col-span-2 text-sm text-slate-400 text-center py-8">Görseli olan ürün yok.</p>'
        : av.urunler
            .map(function (u) {
              var busy = u.aktif_talep_id;
              return (
                '<button type="button" data-urun="' +
                u.id +
                '" data-adi="' +
                esc(u.urun_adi) +
                '" class="text-left p-3 rounded-2xl border ' +
                (busy ? 'opacity-60' : '') +
                '"><img src="' +
                esc(absMedia(u.gorsel_url)) +
                '" class="w-full aspect-square object-contain rounded-xl bg-slate-50 mb-2" alt=""><p class="text-xs font-bold line-clamp-2">' +
                esc(u.urun_adi) +
                '</p>' +
                (u.aktif_durum ? '<div class="mt-1">' + avBadge(u.aktif_durum) + '</div>' : '<p class="text-[10px] text-fuchsia-600 font-semibold mt-1">Video oluştur</p>') +
                '</button>'
              );
            })
            .join('');
    var itemsHtml =
      av.items.length === 0
        ? '<p class="text-sm text-slate-400 text-center py-10">Kayıt yok.</p>'
        : av.items
            .map(function (t) {
              var body = '';
              if (t.durum === 'tamamlandi' && t.video_url) {
                body =
                  '<video class="w-full rounded-2xl bg-slate-900 max-h-[420px]" controls playsinline src="' +
                  esc(absMedia(t.video_url)) +
                  '"></video><a href="' +
                  esc(absMedia(t.video_url)) +
                  '" download class="inline-flex mt-3 px-4 py-2 rounded-xl bg-fuchsia-600 text-white text-sm font-bold">İndir</a>';
              } else if (t.durum === 'isleniyor') {
                body = '<p class="text-xs font-semibold text-violet-700">' + esc(t.durum_mesaj || 'Video hazırlanıyor…') + '</p>';
              } else if (t.durum === 'kuyruk_bekliyor') {
                body =
                  '<p class="text-xs font-semibold text-amber-800">' +
                  esc(t.durum_mesaj || 'Sırada') +
                  '</p><button type="button" data-iptal="' +
                  t.id +
                  '" class="mt-3 px-3 py-1.5 rounded-lg border text-xs font-bold">Sıradan iptal</button>';
              } else if (t.durum === 'hata') {
                body =
                  '<p class="text-sm text-red-600">' +
                  esc(t.hata_mesaj || 'Video üretilemedi') +
                  '</p><button type="button" data-hata-sil="' +
                  t.id +
                  '" class="mt-2 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-bold text-red-600">Sil</button>';
              }
              return (
                '<div class="p-4 rounded-2xl border"><div class="flex gap-4"><img src="' +
                esc(absMedia(t.kaynak_url)) +
                '" class="w-20 h-20 object-contain rounded-xl bg-slate-50"><div class="flex-1"><div class="flex gap-2 mb-1"><h3 class="font-bold">' +
                esc(t.urun_adi) +
                '</h3>' +
                avBadge(t.durum) +
                '</div><p class="text-xs text-slate-400">#' +
                t.id +
                '</p><div class="mt-3">' +
                body +
                '</div></div></div></div>'
              );
            })
            .join('');
    var tabs = ['islemde', 'tamamlandi', 'hata']
      .map(function (t) {
        var lab = { islemde: 'İşlemde', tamamlandi: 'Hazır', hata: 'Hatalı' };
        var on = av.tab === t;
        return (
          '<button type="button" data-av-tab="' +
          t +
          '" class="px-4 py-2 rounded-xl text-sm font-bold ' +
          (on ? 'bg-fuchsia-100 text-fuchsia-700' : 'text-slate-500') +
          '">' +
          lab[t] +
          '</button>'
        );
      })
      .join('');
    paint(
      av,
      '<p class="text-sm text-slate-500 mb-2">Ürün fotoğrafından sosyal medya videosu. ' +
        (av.kota ? '<span class="text-fuchsia-600 font-semibold">Günlük: ' + av.kota.gunluk_kullanim + '/' + av.kota.gunluk_limit + '</span>' : '') +
        '</p>' +
        (av.kota && av.kota.engelli && av.kota.engel_mesaj
          ? '<p class="text-sm text-amber-700 mb-4">' + esc(av.kota.engel_mesaj) + '</p>'
          : '') +
        '<div class="grid lg:grid-cols-5 gap-6"><div class="lg:col-span-2 bg-white rounded-2xl border p-5"><h2 class="font-bold mb-3">Ürün Seç</h2><input id="gm-av-ara" type="search" placeholder="Ürün ara…" value="' +
        esc(av.q) +
        '" class="w-full mb-4 px-4 py-2.5 rounded-xl border text-sm"><div class="grid grid-cols-2 gap-3 max-h-[520px] overflow-y-auto">' +
        urunHtml +
        '</div></div><div class="lg:col-span-3 bg-white rounded-2xl border p-5"><div class="flex gap-2 mb-4 flex-wrap">' +
        tabs +
        '</div><div class="space-y-4">' +
        itemsHtml +
        '</div></div></div>'
    );
    var ara = document.getElementById('gm-av-ara');
    if (ara) {
      ara.addEventListener('input', function () {
        av.q = ara.value.trim();
        window.clearTimeout(av.aramaTimer);
        av.aramaTimer = window.setTimeout(avLoadUrun, 300);
      });
    }
  }
  function avLoadUrun() {
    return avPost({ islem: 'urunler', q: av.q }).then(function (d) {
      if (av.destroyed) return;
      av.urunler = (d && d.urunler) || [];
      if (d && d.kota) av.kota = d.kota;
      avPaint();
    });
  }
  function avLoadTalepler() {
    return avPost({ islem: 'liste', durum: av.tab }).then(function (d) {
      if (av.destroyed) return;
      av.items = (d && d.items) || [];
      avPaint();
    });
  }
  function avBoot() {
    avPost({ islem: 'kota' }).then(function (d) {
      if (d && d.kota) av.kota = d.kota;
      return avLoadUrun();
    }).then(avLoadTalepler);
    av.poll = window.setInterval(function () {
      if (av.destroyed) return;
      var needs = (av.items || []).some(function (t) {
        return t.durum === 'isleniyor' || t.durum === 'kuyruk_bekliyor';
      });
      if (needs || av.tab === 'islemde') avLoadTalepler();
    }, 5000);
  }
  av.onUnmount = function () {
    if (av.poll) window.clearInterval(av.poll);
    av.poll = null;
    window.clearTimeout(av.aramaTimer);
  };
  av.onClick = function (e) {
    var tab = e.target.closest('[data-av-tab]');
    if (tab) {
      av.tab = tab.getAttribute('data-av-tab');
      avLoadTalepler();
      return;
    }
    var urun = e.target.closest('[data-urun]');
    if (urun) {
      if (!window.confirm('"' + urun.getAttribute('data-adi') + '" için AI video oluşturulsun mu?')) return;
      avPost({ islem: 'olustur', urun_id: urun.getAttribute('data-urun') }).then(function (d) {
        if (!ok(d)) {
          toast((d && d.mesaj) || 'Gönderilemedi', 'error');
          return;
        }
        av.tab = 'islemde';
        avLoadTalepler();
        avLoadUrun();
      });
      return;
    }
    var iptal = e.target.closest('[data-iptal]');
    if (iptal) {
      if (!window.confirm('Sıradaki talebi iptal etmek istiyor musunuz?')) return;
      avPost({ islem: 'iptal', talep_id: iptal.getAttribute('data-iptal') }).then(function () {
        avLoadTalepler();
        avLoadUrun();
      });
      return;
    }
    var hs = e.target.closest('[data-hata-sil]');
    if (hs) {
      avPost({ islem: 'hata_temizle', talep_id: hs.getAttribute('data-hata-sil') }).then(function () {
        avLoadTalepler();
      });
    }
  };
  av.onChange = noop;
  av.onSubmit = function (e) {
    e.preventDefault();
  };
  var avLife = bindPage(av, avBoot);

  window.GmPages = window.GmPages || {};
  window.GmPages.sosyalMedya = { name: 'sosyal-medya', path: '/sosyal-medya', mount: smLife.mount, unmount: smLife.unmount };
  window.GmPages.isBasvuruIlanlar = {
    name: 'is-basvuru-ilanlar',
    path: '/is-basvuru-ilanlar',
    mount: ilLife.mount,
    unmount: ilLife.unmount,
  };
  window.GmPages.isBasvuruBasvurular = {
    name: 'is-basvuru-basvurular',
    path: '/is-basvuru-basvurular',
    mount: bvLife.mount,
    unmount: bvLife.unmount,
  };
  window.GmPages.urunAiVideo = {
    name: 'urun-ai-video',
    path: '/urun-ai-video',
    mount: avLife.mount,
    unmount: avLife.unmount,
  };
})(window, document);
