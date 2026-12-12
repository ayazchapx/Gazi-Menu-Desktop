/**
 * Platform menü eşleştirme — urunler sekmesi
 */
(function (window) {
  'use strict';
  function L() {
    return window.GmProLight || {};
  }
  function esc(s) {
    return L().esc(s);
  }
  function posPost(p, f) {
    return L().posPost(p, f);
  }

  function iconFor(id) {
    if (id === 'getir') return 'fa-motorcycle';
    if (id === 'trendyol') return 'fa-bag-shopping';
    if (id === 'migros') return 'fa-cart-shopping';
    return 'fa-utensils';
  }

  function rowHtml(u, baglantiAktif) {
    var pid = String(u.platform_product_id || '').trim();
    var eslesti = pid !== '';
    return (
      '<tr class="hover:bg-slate-50/80" data-urun-row="' +
      u.id +
      '"><td class="px-6 py-4"><p class="font-bold text-slate-800">' +
      esc(u.urun_adi) +
      '</p>' +
      (Number(u.stokta_mi) === 0 ? '<span class="text-[10px] font-bold text-rose-500">Stokta yok</span>' : '') +
      '</td><td class="px-4 py-4 font-bold text-slate-600">₺' +
      esc(String(u.fiyat)) +
      '</td><td class="px-4 py-4"><span class="text-[10px] font-black px-2 py-0.5 rounded-lg ' +
      (eslesti ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-amber-50 text-amber-800 border border-amber-100') +
      '">' +
      (eslesti ? 'Eşleşti' : 'Eksik') +
      '</span></td><td class="px-4 py-4"><input type="text" class="map-input w-full px-3 py-2 rounded-xl border bg-slate-50 text-xs font-bold" data-urun-id="' +
      u.id +
      '" value="' +
      esc(pid) +
      '" placeholder="Platform ürün ID"></td><td class="px-6 py-4 text-right"><div class="inline-flex gap-2">' +
      (baglantiAktif
        ? '<button type="button" class="btn-push-one px-3 py-2 bg-orange-50 text-orange-700 rounded-xl text-xs font-black" data-urun-id="' +
          u.id +
          '"' +
          (eslesti ? '' : ' disabled') +
          '>Gönder</button>'
        : '') +
      '<button type="button" class="btn-save-map px-3 py-2 bg-indigo-600 text-white rounded-xl text-xs font-black" data-urun-id="' +
      u.id +
      '">Kaydet</button></div></td></tr>'
    );
  }

  function html(boot) {
    var p = boot.panel || {};
    var platform = p.platform || '';
    var liste = p.liste || [];
    var baglantiAktif = !!p.baglantiAktif;
    var baglanti = !!p.baglanti;
    var tabs = (boot.platformlar || [])
      .map(function (x) {
        return (
          '<button type="button" class="pme-platform-tab' +
          (x.id === platform ? ' active' : '') +
          '" data-platform="' +
          esc(x.id) +
          '"><i class="fa-solid ' +
          iconFor(x.id) +
          '"></i><span>' +
          esc(x.label) +
          '</span></button>'
        );
      })
      .join('');
    var table =
      !baglanti
        ? '<div class="p-6 text-center py-10 rounded-3xl border border-dashed border-amber-200 bg-amber-50/50"><i class="fa-solid fa-plug-circle-xmark text-3xl text-amber-500 mb-3"></i><p class="font-bold text-amber-900">Bağlantı tanımlı değil</p><p class="text-xs text-amber-800/80 mt-1">Eşleştirme için önce API bilgilerini kaydedin.</p><a href="#/ayarlar" class="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-bold">Entegrasyona git</a></div>'
        : '<div class="hidden md:block pme-table-scroll"><table class="w-full text-sm min-w-[640px]"><thead class="bg-slate-50 text-left text-[10px] font-black uppercase text-slate-400 sticky top-0"><tr><th class="px-6 py-4">Ürün</th><th class="px-4 py-4">Fiyat</th><th class="px-4 py-4">Durum</th><th class="px-4 py-4">Platform ürün ID</th><th class="px-6 py-4 text-right">İşlem</th></tr></thead><tbody class="divide-y divide-slate-50">' +
          liste.map(function (u) {
            return rowHtml(u, baglantiAktif);
          }).join('') +
          '</tbody></table></div>';
    return (
      '<div class="p-6 lg:p-10 space-y-6" data-pme-root data-platform="' +
      esc(platform) +
      '"><div class="grid grid-cols-2 xl:grid-cols-4 gap-4">' +
      '<div class="bg-white p-5 rounded-[32px] border flex items-center gap-4 col-span-2 xl:col-span-1"><div class="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><i class="fa-solid ' +
      esc(p.platformIcon || 'fa-utensils') +
      '"></i></div><div><p class="text-[10px] font-black text-slate-400 uppercase">Platform</p><p class="text-sm font-black ' +
      (baglantiAktif ? 'text-emerald-700' : 'text-amber-700') +
      '">' +
      (baglantiAktif ? 'Bağlantı aktif' : baglanti ? 'Bağlantı pasif' : 'Bağlantı yok') +
      '</p></div></div>' +
      '<div class="bg-white p-5 rounded-[32px] border"><p class="text-[10px] font-black text-slate-400 uppercase">Toplam ürün</p><p class="text-2xl font-black">' +
      (p.toplamUrun || 0) +
      '</p></div><div class="bg-white p-5 rounded-[32px] border"><p class="text-[10px] font-black text-slate-400 uppercase">Eşleşen</p><p class="text-2xl font-black text-emerald-700">' +
      (p.eslesenUrun || 0) +
      '</p></div><div class="p-5 rounded-[32px] text-white pme-gradient"><p class="text-[10px] font-black uppercase opacity-70">Tamamlanma</p><p class="text-2xl font-black">%' +
      (p.eslesmeYuzde || 0) +
      ' <span class="text-base opacity-80">(' +
      (p.eslesmeyenUrun || 0) +
      ' eksik)</span></p></div></div>' +
      '<div class="grid grid-cols-1 xl:grid-cols-3 gap-6"><div class="xl:col-span-2 space-y-4">' +
      (baglantiAktif
        ? '<div class="bg-white rounded-[32px] border p-4 flex flex-wrap gap-3"><button type="button" id="btn-sync-all" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-xs font-black uppercase"><i class="fa-solid fa-cloud-arrow-up"></i> Tüm menüyü senkronize et</button><p class="text-[11px] text-slate-500 font-medium">Eşleşmiş ürünlerin fiyat ve stok bilgisi gönderilir.</p></div>'
        : '') +
      '<section class="bg-white rounded-[32px] border overflow-hidden"><div class="px-6 py-5 border-b flex justify-between"><div><h2 class="font-black text-sm uppercase">Ürün eşleştirme</h2><p class="text-xs text-slate-500">Platform ürün ID</p></div><span class="text-[10px] font-black text-slate-400 uppercase bg-slate-100 px-3 py-1 rounded-full">' +
      liste.length +
      ' ürün</span></div>' +
      table +
      '</section></div>' +
      '<div class="pme-sidebar-rail space-y-4"><div class="bg-white rounded-[32px] border p-6"><h3 class="font-black text-sm uppercase mb-4">Platform seç</h3><nav class="pme-platform-nav">' +
      tabs +
      '</nav><a href="#/ayarlar" class="mt-4 w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-bold">Entegrasyon ayarları</a></div></div></div></div>'
    );
  }

  function bind(root, onPlatform) {
    if (!root) return;
    var platform = root.getAttribute('data-platform') || '';
    function swal(ok, title, text) {
      if (window.Swal) {
        Swal.fire({
          icon: ok ? 'success' : 'error',
          title: title,
          text: text || '',
          confirmButtonColor: '#4f46e5',
          customClass: { popup: 'rounded-[24px]' },
        });
      } else L().toast(text || title, ok ? 'success' : 'error');
    }
    var btnSync = root.querySelector('#btn-sync-all');
    if (btnSync) {
      btnSync.addEventListener('click', function () {
        btnSync.disabled = true;
        posPost('/islem/platform-islem.php', { islem: 'menu_sync_all', platform: platform }).then(function (r) {
          btnSync.disabled = false;
          swal(!!(r && r.ok), r && r.ok ? 'Tamamlandı' : 'Hata', (r && (r.message || r.mesaj)) || '');
        });
      });
    }
    root.querySelectorAll('.btn-save-map').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var urunId = btn.getAttribute('data-urun-id');
        var row = root.querySelector('[data-urun-row="' + urunId + '"]');
        var input = row ? row.querySelector('.map-input') : null;
        btn.disabled = true;
        posPost('/islem/platform-islem.php', {
          islem: 'urun_eslestir',
          platform: platform,
          urun_id: urunId,
          platform_product_id: input ? input.value.trim() : '',
        }).then(function (r) {
          btn.disabled = false;
          swal(!!(r && r.ok), r && r.ok ? 'Kaydedildi' : 'Hata', (r && (r.message || r.mesaj)) || '');
          if (r && r.ok && typeof onPlatform === 'function') onPlatform(platform);
        });
      });
    });
    root.querySelectorAll('.btn-push-one').forEach(function (btn) {
      btn.addEventListener('click', function () {
        btn.disabled = true;
        posPost('/islem/platform-islem.php', {
          islem: 'menu_sync_one',
          platform: platform,
          urun_id: btn.getAttribute('data-urun-id'),
        }).then(function (r) {
          btn.disabled = false;
          swal(!!(r && r.ok), r && r.ok ? 'Gönderildi' : 'Hata', (r && (r.message || r.mesaj)) || '');
        });
      });
    });
    root.querySelectorAll('[data-platform]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        if (typeof onPlatform === 'function') onPlatform(tab.getAttribute('data-platform'));
      });
    });
  }

  window.GmPlatformEslestir = {
    html: html,
    bind: bind,
    load: function (platform) {
      return posPost('/islem/urun-islem.php', { islem: 'platform_eslestir_boot', platform: platform || '' });
    },
  };
})(window);
