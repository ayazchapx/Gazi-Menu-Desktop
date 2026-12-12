/**
 * Web urun-duzenle.php müşteri seçenekleri (varyasyon) paneli — native POS
 */
(function (window, document) {
  'use strict';

  function posPost(path, fields) {
    var api = window.GmLocalApi;
    if (api && typeof api.postForm === 'function') {
      return api.postForm(path, fields || {}, { timeoutMs: 25000 });
    }
    return Promise.reject(new Error('api_yok'));
  }

  function init(urunId) {
    urunId = Number(urunId) || 0;
    if (urunId <= 0) return;
    if (!document.getElementById('varyasyonlar')) return;
    var varyasyonUrunId = urunId;
    var varyasyonApiUrl = '/islem/urun-varyasyon-islem.php';
    var varyasyonSablonApiUrl = '/islem/normal-varyasyon-islem.php';
        
        
        
        function varyasyonListeKok() {
            return document.getElementById('varyasyon-liste');
        }
        function varyasyonModalArkaplanBul() {
            return document.getElementById('varyasyon-modal-arkaplan');
        }
        function varyasyonDurumTamam(data) {
            return data && String(data.durum == null ? '' : data.durum).trim() === 'tamam';
        }
        const varyasyonDurumEl = document.getElementById('varyasyon-durum');
        const varyasyonModalForm = document.getElementById('varyasyon-modal-form');
        const varyasyonModalTipInput = document.getElementById('varyasyon-modal-tip');
        const varyasyonModalGrupIdInput = document.getElementById('varyasyon-modal-grup-id');
        const varyasyonModalSecenekIdInput = document.getElementById('varyasyon-modal-secenek-id');
        const varyasyonModalBaslik = document.getElementById('varyasyon-modal-baslik');
        const varyasyonModalGrupAlani = document.getElementById('varyasyon-modal-grup-alani');
        const varyasyonModalSecenekAlani = document.getElementById('varyasyon-modal-secenek-alani');
        const varyasyonModalSilAlani = document.getElementById('varyasyon-modal-sil-alani');
        const varyasyonModalSilMesaj = document.getElementById('varyasyon-modal-sil-mesaj');
        const varyasyonModalKaydetBtn = document.getElementById('varyasyon-modal-kaydet-btn');
        const varyasyonModalGrupBaslikInput = document.getElementById('varyasyon-modal-grup-baslik');
        const varyasyonModalSecenekAdInput = document.getElementById('varyasyon-modal-secenek-ad');
        const varyasyonModalSecenekTipInput = document.getElementById('varyasyon-modal-secenek-tip');
        const varyasyonModalSecenekFiyatInput = document.getElementById('varyasyon-modal-secenek-fiyat');
        const varyasyonModalSecenekAciklama = document.getElementById('varyasyon-modal-secenek-aciklama');

        function varyasyonDurumGoster(mesaj, tip) {
            if (!varyasyonDurumEl) return;
            varyasyonDurumEl.textContent = mesaj;
            varyasyonDurumEl.className = 'uv-durum ' + (tip === 'hata' ? 'is-hata' : 'is-ok');
            varyasyonDurumEl.classList.remove('hidden');
        }

        function varyasyonFiyatHint(tip) {
            const t = olcumTipiniNormalize(tip);
            if (t === 'secenek') return 'Ürün fiyatına eklenir';
            if (t === 'porsiyon') return 'Bu boyutun toplam fiyatı';
            return 'Siparişte hesaplanır';
        }

        function secenekTipSecenekleriHtml(aktifTip) {
            const tip = olcumTipiniNormalize(aktifTip);
            const opts = [
                ['secenek', 'Normal — ürüne eklenir'],
                ['porsiyon', 'Porsiyon — toplam fiyat'],
                ['adet', 'Adet ile hesaplanır'],
                ['gram', 'Gram / kilo ile hesaplanır'],
                ['litre', 'Litre ile hesaplanır']
            ];
            return opts.map(function (row) {
                return '<option value="' + row[0] + '"' + (tip === row[0] ? ' selected' : '') + '>' + row[1] + '</option>';
            }).join('');
        }

        function varyasyonSecenekHtml(secenek, grupId) {
            const tip = olcumTipiniNormalize(secenek.olcum_tipi || 'secenek');
            const fiyatAktif = varyasyonFiyatGirilebilir(tip);
            const fiyatDegeri = fiyatAktif ? escapeHtml(secenek.ek_fiyat || 0) : '0';
            const fiyatDisabled = fiyatAktif ? '' : ' disabled';
            const fiyatGizli = fiyatAktif ? '' : ' hidden';
            const fiyatArti = tip === 'porsiyon' ? '' : '+';
            const fiyatBaslik = tip === 'porsiyon' ? 'Toplam fiyat' : 'Ek fiyat';
            return '<div class="uv-secenek-simple-wrap" data-secenek-row="' + secenek.id + '">'
                + '<div class="uv-secenek-simple">'
                + '<input type="text" data-secenek-ad="' + secenek.id + '" value="' + escapeHtml(secenek.ad || '') + '" class="uv-input uv-input-lg" placeholder="Seçenek adı (ör. Küçük)">'
                + '<div class="uv-secenek-fiyat-kutu' + fiyatGizli + '" data-secenek-fiyat-wrap="' + secenek.id + '">'
                + (fiyatArti ? '<span class="uv-fiyat-arti">' + fiyatArti + '</span>' : '')
                + '<input type="number" step="0.01" min="0" data-secenek-fiyat="' + secenek.id + '" value="' + fiyatDegeri + '" class="uv-input" placeholder="0"' + fiyatDisabled + '>'
                + '<span class="uv-fiyat-tl">₺</span>'
                + '</div>'
                + '<button type="button" data-secenek-sil="' + secenek.id + '" data-grup-id="' + grupId + '" class="uv-sil-link">Sil</button>'
                + '</div>'
                + '<details class="uv-gelismis-tip">'
                + '<summary>Gelişmiş (fiyat türü)</summary>'
                + '<select data-secenek-tip="' + secenek.id + '" class="uv-input" title="' + fiyatBaslik + '">' + secenekTipSecenekleriHtml(tip) + '</select>'
                + '</details>'
                + '</div>';
        }

        function varyasyonGrupAramaMetni(grup) {
            const parcalar = [String(grup.baslik || '').toLowerCase()];
            (grup.secenekler || []).forEach(function (s) {
                parcalar.push(String(s.ad || '').toLowerCase());
            });
            return parcalar.join(' ');
        }

        function varyasyonGrupBaslikMetni(grup) {
            const b = String(grup.baslik || '').trim();
            return b !== '' ? b : 'İsimsiz grup';
        }

        function varyasyonGrupHtml(grup, index, acikMi) {
            const secenekler = Array.isArray(grup.secenekler) ? grup.secenekler : [];
            const kutuphaneden = parseInt(grup.kaynak_sablon_grup_id || '0', 10) > 0;
            const sablonBtnLabel = kutuphaneden ? 'Kütüphanede güncelle' : 'Kütüphaneye kaydet';
            const secimTipi = grup.secim_tipi === 'coklu' ? 'Çoklu seçim' : 'Tek seçim';
            const zorunlu = String(grup.zorunlu) === '1' ? 'Zorunlu' : 'İsteğe bağlı';
            const baslikMetin = varyasyonGrupBaslikMetni(grup);
            let secenekHtml = '';
            secenekler.forEach(function (secenek) {
                secenekHtml += varyasyonSecenekHtml(secenek, grup.id);
            });
            const secenekIcerik = secenekHtml
                ? '<p class="uv-secenek-liste-baslik">Seçenekler — ad yazın, fiyat varsa ekleyin</p>' + secenekHtml
                : '<p class="uv-secenek-empty" data-secenek-bos="' + grup.id + '">Henüz seçenek yok. Aşağıdaki <strong>Seçenek ekle</strong> butonuna tıklayın.</p>';
            const openCls = acikMi ? ' is-open' : '';
            return '<article class="uv-grup' + openCls + '" data-grup-id="' + grup.id + '" data-search="' + escapeHtml(varyasyonGrupAramaMetni(grup)) + '"' + (kutuphaneden ? ' data-kaynak-sablon="' + grup.kaynak_sablon_grup_id + '"' : '') + '>'
                + '<div class="uv-grup-bar">'
                + '<button type="button" class="uv-grup-toggle" data-grup-toggle="' + grup.id + '" aria-expanded="' + (acikMi ? 'true' : 'false') + '">'
                + '<i class="fa-solid fa-chevron-right uv-grup-chevron"></i>'
                + '<span class="uv-grup-num">' + (index + 1) + '</span>'
                + '<span class="uv-grup-title-preview" data-grup-preview="' + grup.id + '">' + escapeHtml(baslikMetin) + '</span>'
                + '<span class="uv-grup-meta-inline">' + secenekler.length + ' seçenek · ' + secimTipi + '</span>'
                + '</button>'
                + '<div class="uv-grup-bar-actions">'
                + '<button type="button" data-grup-sil="' + grup.id + '" class="uv-bar-sil" title="Grubu sil"><i class="fa-solid fa-trash-can"></i>Sil</button>'
                + '</div>'
                + '</div>'
                + '<div class="uv-grup-body">'
                + '<div class="uv-grup-icerik">'
                + '<label class="uv-label">Bu grubun adı (müşteri bunu görür)</label>'
                + '<input type="text" data-grup-baslik="' + grup.id + '" value="' + escapeHtml(grup.baslik || '') + '" class="uv-input uv-input-lg" placeholder="Örnek: Boyut, Porsiyon, Sos">'
                + '<div class="uv-grup-ayar">'
                + '<div class="uv-field"><label class="uv-label">Müşteri kaç tane seçsin?</label>'
                + '<select data-grup-tip="' + grup.id + '" class="uv-input uv-input-lg"><option value="tekli"' + (grup.secim_tipi === 'tekli' ? ' selected' : '') + '>Bir tane seçsin</option><option value="coklu"' + (grup.secim_tipi === 'coklu' ? ' selected' : '') + '>Birden fazla seçebilir</option></select></div>'
                + '<div class="uv-field"><label class="uv-label">Seçmesi zorunlu mu?</label>'
                + '<select data-grup-zorunlu="' + grup.id + '" class="uv-input uv-input-lg"><option value="1"' + (String(grup.zorunlu) === '1' ? ' selected' : '') + '>Evet, zorunlu</option><option value="0"' + (String(grup.zorunlu) !== '1' ? ' selected' : '') + '>Hayır, isteğe bağlı</option></select></div>'
                + '</div>'
                + '<div class="uv-grup-toolbar">'
                + '<button type="button" data-secenek-ekle="' + grup.id + '" class="uv-btn uv-btn-outline uv-btn-lg"><i class="fa-solid fa-plus"></i>Seçenek ekle</button>'
                + '<button type="button" data-sablon-kaydet="' + grup.id + '" class="uv-btn uv-btn-amber uv-btn-sm"><i class="fa-solid fa-bookmark"></i>' + sablonBtnLabel + '</button>'
                + (kutuphaneden ? '<span class="uv-badge uv-badge-amber"><i class="fa-solid fa-book"></i> Kütüphaneden</span>' : '')
                + '</div>'
                + '<div class="uv-secenek-table" data-secenek-liste="' + grup.id + '">' + secenekIcerik + '</div>'
                + '</div>'
                + '<div class="uv-grup-footer">'
                + '<button type="button" data-grup-toplu-kaydet="' + grup.id + '" class="uv-btn uv-btn-primary uv-btn-lg uv-grup-kaydet-btn"><i class="fa-solid fa-check"></i> Kaydet</button>'
                + '</div>'
                + '</div></article>';
        }

        function varyasyonBosListeMesaji() {
            return '<div class="uv-empty" data-varyasyon-bos>'
                + '<i class="fa-solid fa-list-check"></i>'
                + '<p>Henüz müşteri seçeneği yok</p>'
                + '<span><strong>Yeni grup</strong> ile başlayın veya <strong>Hazır listeden</strong> ekleyin.</span>'
                + '</div>';
        }

        function escapeHtml(value) {
            return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
        }

        function olcumTipiniNormalize(tip) {
            const t = String(tip || '').toLowerCase();
            return ['secenek', 'adet', 'gram', 'litre', 'porsiyon'].includes(t) ? t : 'secenek';
        }

        function olcumTipiEtiketi(tip) {
            const t = olcumTipiniNormalize(tip);
            if (t === 'adet') return 'Adet';
            if (t === 'gram') return 'Gram/Kg';
            if (t === 'litre') return 'Litre/Ml';
            if (t === 'porsiyon') return 'Porsiyon';
            return 'Secenek';
        }

        function varyasyonFiyatGirilebilir(tip) {
            const t = olcumTipiniNormalize(tip);
            return t === 'secenek' || t === 'porsiyon';
        }

        function varyasyonFiyatPlaceholder(tip) {
            const t = olcumTipiniNormalize(tip);
            if (t === 'porsiyon') return 'Toplam fiyat';
            return 'Ek fiyat';
        }

        async function varyasyonApi(islem, payload) {
            var fields = Object.assign({ islem: islem, urun_id: String(varyasyonUrunId) }, payload || {});
            try { return await posPost(varyasyonApiUrl, fields); }
            catch (e) { return { durum: 'hata', mesaj: 'Sunucu yaniti okunamadi.' }; }
        }

        function varyasyonGrupToggle(grupId, acik) {
            const el = document.querySelector('[data-grup-id="' + grupId + '"]');
            if (!el) return;
            const toggle = el.querySelector('[data-grup-toggle="' + grupId + '"]');
            const hedefAcik = typeof acik === 'boolean' ? acik : !el.classList.contains('is-open');
            el.classList.toggle('is-open', hedefAcik);
            if (toggle) toggle.setAttribute('aria-expanded', hedefAcik ? 'true' : 'false');
        }

        function varyasyonGrupHepsi(acik) {
            document.querySelectorAll('#varyasyon-liste .uv-grup').forEach(function (el) {
                if (el.classList.contains('is-hidden')) return;
                const gid = el.getAttribute('data-grup-id');
                if (gid) varyasyonGrupToggle(gid, acik);
            });
        }

        function varyasyonGrupBaslikOnizlemeGuncelle(grupId) {
            const input = document.querySelector('[data-grup-baslik="' + grupId + '"]');
            const preview = document.querySelector('[data-grup-preview="' + grupId + '"]');
            if (!preview) return;
            const val = input ? String(input.value || '').trim() : '';
            preview.textContent = val !== '' ? val : 'İsimsiz grup';
        }

        function varyasyonGrupAramaVerisiGuncelle(grupId) {
            const el = document.querySelector('[data-grup-id="' + grupId + '"]');
            if (!el) return;
            const parcalar = [];
            const baslik = el.querySelector('[data-grup-baslik="' + grupId + '"]');
            if (baslik) parcalar.push(String(baslik.value || '').toLowerCase());
            el.querySelectorAll('[data-secenek-ad]').forEach(function (inp) {
                parcalar.push(String(inp.value || '').toLowerCase());
            });
            el.setAttribute('data-search', parcalar.join(' '));
        }

        function varyasyonIstatistikGuncelle() {
            const gruplar = document.querySelectorAll('#varyasyon-liste .uv-grup');
            const gorunen = document.querySelectorAll('#varyasyon-liste .uv-grup:not(.is-hidden)');
            let secToplam = 0;
            gruplar.forEach(function (g) {
                secToplam += g.querySelectorAll('[data-secenek-row]').length;
            });
            const stat = document.getElementById('varyasyon-stat');
            const toolbar = document.getElementById('varyasyon-toolbar');
            if (toolbar) toolbar.classList.toggle('hidden', gruplar.length === 0);
            if (!stat) return;
            if (gorunen.length !== gruplar.length) {
                stat.innerHTML = '<strong>' + gorunen.length + '</strong> / ' + gruplar.length + ' grup · <strong>' + secToplam + '</strong> seçenek';
            } else {
                stat.innerHTML = '<strong>' + gruplar.length + '</strong> grup · <strong>' + secToplam + '</strong> seçenek';
            }
        }

        function varyasyonAra(sorgu) {
            const q = String(sorgu || '').toLowerCase().trim();
            const gruplar = document.querySelectorAll('#varyasyon-liste .uv-grup');
            const bosEl = document.getElementById('varyasyon-ara-bos');
            let eslesen = 0;
            gruplar.forEach(function (el) {
                const metin = String(el.getAttribute('data-search') || '');
                const uygun = q === '' || metin.indexOf(q) !== -1;
                el.classList.toggle('is-hidden', !uygun);
                el.classList.remove('is-match-open');
                if (uygun) {
                    eslesen++;
                    if (q !== '') {
                        el.classList.add('is-match-open');
                        el.classList.add('is-open');
                        const gid = el.getAttribute('data-grup-id');
                        const toggle = gid ? el.querySelector('[data-grup-toggle="' + gid + '"]') : null;
                        if (toggle) toggle.setAttribute('aria-expanded', 'true');
                    }
                }
            });
            if (bosEl) bosEl.classList.toggle('is-visible', q !== '' && eslesen === 0);
            varyasyonIstatistikGuncelle();
        }

        function varyasyonSecenekListeKutusu(grupId) {
            return document.querySelector('[data-secenek-liste="' + grupId + '"]');
        }

        function varyasyonGrupEkle(grup) {
            const kok = varyasyonListeKok();
            if (!kok || !grup || !grup.id) return;
            const bos = kok.querySelector('[data-varyasyon-bos]');
            if (bos) bos.remove();
            if (!kok.querySelector('[data-grup-id]')) {
                kok.innerHTML = '';
            }
            const index = kok.querySelectorAll('[data-grup-id]').length;
            kok.insertAdjacentHTML('beforeend', varyasyonGrupHtml(grup, index, true));
            varyasyonIstatistikGuncelle();
        }

        function varyasyonGrupKaldir(grupId) {
            const grupEl = document.querySelector('[data-grup-id="' + grupId + '"]');
            if (grupEl) grupEl.remove();
            const kok = varyasyonListeKok();
            if (!kok) return;
            if (!kok.querySelector('[data-grup-id]')) {
                kok.innerHTML = varyasyonBosListeMesaji();
            }
            varyasyonIstatistikGuncelle();
            varyasyonAra(document.getElementById('varyasyon-ara')?.value || '');
        }

        function varyasyonSecenekEkle(grupId, secenek) {
            const kutusu = varyasyonSecenekListeKutusu(grupId);
            if (!kutusu || !secenek || !secenek.id) return;
            const bos = kutusu.querySelector('[data-secenek-bos="' + grupId + '"]');
            if (bos) {
                kutusu.innerHTML = '<p class="uv-secenek-liste-baslik">Seçenekler — ad yazın, fiyat varsa ekleyin</p>';
            }
            kutusu.insertAdjacentHTML('beforeend', varyasyonSecenekHtml(secenek, grupId));
            varyasyonGrupAramaVerisiGuncelle(grupId);
            varyasyonIstatistikGuncelle();
        }

        function varyasyonSecenekKaldir(secenekId) {
            const row = document.querySelector('[data-secenek-row="' + secenekId + '"]');
            if (!row) return;
            const kutusu = row.closest('[data-secenek-liste]');
            row.remove();
            if (kutusu && !kutusu.querySelector('[data-secenek-row]')) {
                const grupId = kutusu.getAttribute('data-secenek-liste');
                kutusu.innerHTML = '<p class="uv-secenek-empty" data-secenek-bos="' + grupId + '">Henüz seçenek yok — ekleyin.</p>';
            }
            if (kutusu) {
                const gid = kutusu.getAttribute('data-secenek-liste');
                if (gid) varyasyonGrupAramaVerisiGuncelle(gid);
            }
            varyasyonIstatistikGuncelle();
        }

        function varyasyonSecenekTipGuncelle(secenekId) {
            const tipEl = document.querySelector('[data-secenek-tip="' + secenekId + '"]');
            const fiyatInput = document.querySelector('[data-secenek-fiyat="' + secenekId + '"]');
            const fiyatWrap = document.querySelector('[data-secenek-fiyat-wrap="' + secenekId + '"]');
            if (!tipEl) return;
            const tip = olcumTipiniNormalize(tipEl.value);
            if (fiyatInput) {
                if (varyasyonFiyatGirilebilir(tip)) {
                    fiyatInput.disabled = false;
                    fiyatInput.placeholder = tip === 'porsiyon' ? 'Toplam' : '0';
                } else {
                    fiyatInput.value = '0';
                    fiyatInput.disabled = true;
                }
            }
            if (fiyatWrap) {
                fiyatWrap.classList.toggle('hidden', !varyasyonFiyatGirilebilir(tip));
                const arti = fiyatWrap.querySelector('.uv-fiyat-arti');
                if (arti) arti.textContent = tip === 'porsiyon' ? '' : '+';
            }
        }

        async function varyasyonGrupTopluKaydet(grupId) {
            const baslikEl = document.querySelector('[data-grup-baslik="' + grupId + '"]');
            const tipEl = document.querySelector('[data-grup-tip="' + grupId + '"]');
            const zorunluEl = document.querySelector('[data-grup-zorunlu="' + grupId + '"]');
            if (!baslikEl || !tipEl || !zorunluEl) return;
            const baslik = String(baslikEl.value || '').trim();
            if (!baslik) {
                varyasyonDurumGoster('Grup adı boş olamaz.', 'hata');
                baslikEl.focus();
                return;
            }
            const btn = document.querySelector('[data-grup-toplu-kaydet="' + grupId + '"]');
            const btnHtml = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Kaydediliyor…';
            }
            try {
                const grupData = await varyasyonApi('grup_kaydet', {
                    grup_id: grupId,
                    baslik: baslik,
                    secim_tipi: tipEl.value,
                    zorunlu: zorunluEl.value,
                    sira: '0',
                    durum: '1'
                });
                if (!varyasyonDurumTamam(grupData)) {
                    varyasyonDurumGoster(grupData.mesaj || 'Grup kaydedilemedi', 'hata');
                    return;
                }
                const grupEl = document.querySelector('[data-grup-id="' + grupId + '"]');
                const rows = grupEl ? grupEl.querySelectorAll('[data-secenek-row]') : [];
                for (let i = 0; i < rows.length; i++) {
                    const sid = rows[i].getAttribute('data-secenek-row');
                    if (!sid) continue;
                    const adEl = document.querySelector('[data-secenek-ad="' + sid + '"]');
                    const secTipEl = document.querySelector('[data-secenek-tip="' + sid + '"]');
                    const fiyatEl = document.querySelector('[data-secenek-fiyat="' + sid + '"]');
                    const ad = adEl ? String(adEl.value || '').trim() : '';
                    if (!ad) {
                        varyasyonDurumGoster('Tüm seçeneklerin adını yazın veya boş olanları silin.', 'hata');
                        return;
                    }
                    const olcumTipi = olcumTipiniNormalize(secTipEl ? secTipEl.value : 'secenek');
                    const secData = await varyasyonApi('secenek_kaydet', {
                        grup_id: grupId,
                        secenek_id: sid,
                        ad: ad,
                        olcum_tipi: olcumTipi,
                        ek_fiyat: varyasyonFiyatGirilebilir(olcumTipi) && fiyatEl ? (fiyatEl.value || '0') : '0',
                        sira: '0',
                        durum: '1'
                    });
                    if (!varyasyonDurumTamam(secData)) {
                        varyasyonDurumGoster(secData.mesaj || ('Seçenek kaydedilemedi: ' + ad), 'hata');
                        return;
                    }
                }
                varyasyonDurumGoster('Kaydedildi.', 'ok');
                varyasyonGrupBaslikOnizlemeGuncelle(grupId);
                varyasyonGrupAramaVerisiGuncelle(grupId);
                await varyasyonlariYukle().catch(function () {});
            } catch (err) {
                varyasyonDurumGoster('Kayıt sırasında hata oluştu.', 'hata');
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = btnHtml || '<i class="fa-solid fa-check"></i> Kaydet';
                }
            }
        }

        function varyasyonModalTipAciklamaGuncelle() {
            const tip = olcumTipiniNormalize(varyasyonModalSecenekTipInput?.value || 'secenek');
            const fiyatLabel = document.getElementById('varyasyon-modal-fiyat-label');
            if (!varyasyonModalSecenekAciklama || !varyasyonModalSecenekFiyatInput) return;
            if (tip === 'secenek') {
                if (fiyatLabel) fiyatLabel.textContent = 'Ek fiyat (₺)';
                varyasyonModalSecenekAciklama.textContent = 'Ürün fiyatına eklenecek tutarı girin.';
                varyasyonModalSecenekFiyatInput.disabled = false;
                varyasyonModalSecenekFiyatInput.placeholder = '0';
                return;
            }
            if (tip === 'porsiyon') {
                if (fiyatLabel) fiyatLabel.textContent = 'Toplam fiyat (₺)';
                varyasyonModalSecenekAciklama.textContent = 'Bu porsiyonun sabit fiyatını girin. Boş bırakırsanız sipariş ekranında personel girer.';
                varyasyonModalSecenekFiyatInput.disabled = false;
                varyasyonModalSecenekFiyatInput.placeholder = '0';
                return;
            }
            if (tip === 'gram') {
                if (fiyatLabel) fiyatLabel.textContent = '100g fiyatı (₺) — opsiyonel';
                varyasyonModalSecenekAciklama.textContent =
                    '100g birim fiyatı girin; siparişte istenen gram otomatik hesaplanır. Boş bırakırsanız ürün fiyatı 1 kg kabul edilir.';
                varyasyonModalSecenekFiyatInput.disabled = false;
                varyasyonModalSecenekFiyatInput.placeholder = 'örn. 85';
                return;
            }
            if (fiyatLabel) fiyatLabel.textContent = 'Fiyat (₺)';
            varyasyonModalSecenekAciklama.textContent = 'Bu tipte fiyat sipariş ekranında miktar girilerek otomatik hesaplanır.';
            varyasyonModalSecenekFiyatInput.value = '0';
            varyasyonModalSecenekFiyatInput.disabled = true;
        }

        function varyasyonModalKapat() {
            const el = varyasyonModalArkaplanBul();
            if (!el) return;
            el.classList.add('hidden');
            el.style.setProperty('display', 'none', 'important');
            el.style.setProperty('visibility', 'hidden', 'important');
            el.setAttribute('aria-hidden', 'true');
            document.body?.classList?.remove('overflow-hidden');
            document.documentElement?.classList?.remove('overflow-hidden');
        }

        function varyasyonModalAc(config) {
            const el = varyasyonModalArkaplanBul();
            if (!el) return;
            const tip = config && config.tip ? config.tip : 'grup';
            varyasyonModalTipInput.value = tip;
            varyasyonModalGrupIdInput.value = String(config && config.grupId ? config.grupId : '');
            if (varyasyonModalSecenekIdInput) varyasyonModalSecenekIdInput.value = String(config && config.secenekId ? config.secenekId : '');
            
            varyasyonModalGrupAlani.classList.add('hidden');
            varyasyonModalSecenekAlani.classList.add('hidden');
            if (varyasyonModalSilAlani) varyasyonModalSilAlani.classList.add('hidden');
            
            if (varyasyonModalKaydetBtn) {
                varyasyonModalKaydetBtn.style.background = '';
                varyasyonModalKaydetBtn.style.borderColor = '';
                varyasyonModalKaydetBtn.className = 'uv-btn uv-btn-primary';
                varyasyonModalKaydetBtn.textContent = 'Kaydet';
            }

            if (tip === 'grup') {
                varyasyonModalBaslik.textContent = 'Yeni seçenek grubu';
                varyasyonModalGrupAlani.classList.remove('hidden');
                varyasyonModalGrupBaslikInput.value = config && config.baslik ? config.baslik : '';
                varyasyonModalGrupBaslikInput.focus();
            } else if (tip === 'secenek') {
                varyasyonModalBaslik.textContent = 'Yeni seçenek';
                varyasyonModalSecenekAlani.classList.remove('hidden');
                varyasyonModalSecenekAdInput.value = '';
                varyasyonModalSecenekTipInput.value = 'secenek';
                varyasyonModalSecenekFiyatInput.value = '0';
                varyasyonModalTipAciklamaGuncelle();
                varyasyonModalSecenekAdInput.focus();
            } else if (tip === 'grup_sil') {
                varyasyonModalBaslik.textContent = 'Grubu sil';
                if (varyasyonModalSilAlani) varyasyonModalSilAlani.classList.remove('hidden');
                if (varyasyonModalSilMesaj) varyasyonModalSilMesaj.textContent = 'Bu grubu ve içindeki tüm seçenekleri silmek istediğinize emin misiniz?';
                if (varyasyonModalKaydetBtn) {
                    varyasyonModalKaydetBtn.className = 'uv-btn uv-btn-primary';
                    varyasyonModalKaydetBtn.style.background = '#e11d48';
                    varyasyonModalKaydetBtn.style.borderColor = '#e11d48';
                    varyasyonModalKaydetBtn.textContent = 'Sil';
                }
            } else if (tip === 'secenek_sil') {
                varyasyonModalBaslik.textContent = 'Seçeneği sil';
                if (varyasyonModalSilAlani) varyasyonModalSilAlani.classList.remove('hidden');
                if (varyasyonModalSilMesaj) varyasyonModalSilMesaj.textContent = 'Bu seçeneği silmek istediğinize emin misiniz?';
                if (varyasyonModalKaydetBtn) {
                    varyasyonModalKaydetBtn.className = 'uv-btn uv-btn-primary';
                    varyasyonModalKaydetBtn.style.background = '#e11d48';
                    varyasyonModalKaydetBtn.style.borderColor = '#e11d48';
                    varyasyonModalKaydetBtn.textContent = 'Sil';
                }
            }
            
            el.style.removeProperty('visibility');
            el.classList.remove('hidden');
            el.style.setProperty('display', 'block', 'important');
            el.setAttribute('aria-hidden', 'false');
            document.body?.classList?.add('overflow-hidden');
            document.documentElement?.classList?.add('overflow-hidden');
        }

        async function varyasyonlariYukle() {
            const data = await varyasyonApi('listele', {});
            if (!varyasyonDurumTamam(data)) {
                varyasyonDurumGoster(data.mesaj || 'Varyasyonlar yuklenemedi', 'hata');
                return;
            }
            const gruplar = data.gruplar || [];
            const kok = varyasyonListeKok();
            if (!kok) return;
            if (gruplar.length === 0) {
                kok.innerHTML = varyasyonBosListeMesaji();
                varyasyonIstatistikGuncelle();
                return;
            }
            try {
                const hepsiKapali = gruplar.length > 1;
                kok.innerHTML = gruplar.map(function (g, i) {
                    return varyasyonGrupHtml(g, i, !hepsiKapali && i === 0);
                }).join('');
                varyasyonIstatistikGuncelle();
                varyasyonAra(document.getElementById('varyasyon-ara')?.value || '');
            } catch (e) {
                varyasyonDurumGoster('Varyasyon listesi cizilemedi. Sayfayi yenileyin.', 'hata');
            }
        }

        document.getElementById('varyasyon-grup-ekle')?.addEventListener('click', function () {
            varyasyonModalAc({ tip: 'grup' });
        });

        document.getElementById('varyasyon-ara')?.addEventListener('input', function (e) {
            varyasyonAra(e.target.value);
        });
        document.getElementById('varyasyon-hepsini-ac')?.addEventListener('click', function () {
            varyasyonGrupHepsi(true);
        });
        document.getElementById('varyasyon-hepsini-kapat')?.addEventListener('click', function () {
            varyasyonGrupHepsi(false);
        });

        varyasyonModalSecenekTipInput?.addEventListener('change', varyasyonModalTipAciklamaGuncelle);
        document.getElementById('varyasyon-modal-kapat')?.addEventListener('click', varyasyonModalKapat);
        document.getElementById('varyasyon-modal-iptal')?.addEventListener('click', varyasyonModalKapat);
        varyasyonModalArkaplanBul()?.addEventListener('click', function (e) {
            if (e.target === e.currentTarget) varyasyonModalKapat();
        });

        varyasyonModalForm?.addEventListener('submit', async function (e) {
            e.preventDefault();
            const tip = (varyasyonModalTipInput && varyasyonModalTipInput.value) || '';
            if (tip === 'grup') {
                const baslik = (varyasyonModalGrupBaslikInput && varyasyonModalGrupBaslikInput.value || '').trim();
                if (!baslik) {
                    varyasyonDurumGoster('Grup adı boş olamaz.', 'hata');
                    return;
                }
                let data;
                try {
                    data = await varyasyonApi('grup_kaydet', { baslik: baslik, secim_tipi: 'tekli', zorunlu: '1', sira: '0', durum: '1' });
                } catch (err) {
                    varyasyonDurumGoster('Sunucuya baglanilamadi.', 'hata');
                    return;
                }
                if (!varyasyonDurumTamam(data)) {
                    varyasyonDurumGoster(data.mesaj || 'Grup eklenemedi', 'hata');
                    return;
                }
                varyasyonDurumGoster(data.mesaj || 'Grup eklendi', 'ok');
                varyasyonModalKapat();
                window.setTimeout(function () {
                    window.location.reload();
                }, 120);
                return;
            }
            if (tip === 'secenek') {
                const grupId = varyasyonModalGrupIdInput.value;
                const ad = (varyasyonModalSecenekAdInput.value || '').trim();
                const olcumTipi = olcumTipiniNormalize(varyasyonModalSecenekTipInput.value);
                const ekFiyat = varyasyonFiyatGirilebilir(olcumTipi) ? (varyasyonModalSecenekFiyatInput.value || '0') : '0';
                if (!grupId || !ad) {
                    varyasyonDurumGoster('Seçenek adını yazın.', 'hata');
                    return;
                }
                const data = await varyasyonApi('secenek_kaydet', {
                    grup_id: grupId,
                    ad: ad,
                    olcum_tipi: olcumTipi,
                    ek_fiyat: ekFiyat,
                    sira: '0',
                    durum: '1'
                });
                if (data.durum !== 'tamam') {
                    varyasyonDurumGoster(data.mesaj || 'Secenek eklenemedi', 'hata');
                    return;
                }
                varyasyonDurumGoster(data.mesaj || 'Seçenek eklendi', 'ok');
                varyasyonModalKapat();
                if (data.secenek && grupId) {
                    varyasyonGrupToggle(grupId, true);
                    varyasyonSecenekEkle(grupId, data.secenek);
                }
                return;
            }
            if (tip === 'grup_sil') {
                const grupId = varyasyonModalGrupIdInput.value;
                if (!grupId) return;
                const data = await varyasyonApi('grup_sil', { grup_id: grupId });
                varyasyonDurumGoster(data.mesaj || 'Silindi', data.durum === 'tamam' ? 'ok' : 'hata');
                varyasyonModalKapat();
                if (data.durum === 'tamam') varyasyonGrupKaldir(grupId);
                return;
            }
            if (tip === 'secenek_sil') {
                const grupId = varyasyonModalGrupIdInput.value;
                const secenekId = varyasyonModalSecenekIdInput ? varyasyonModalSecenekIdInput.value : '';
                if (!grupId || !secenekId) return;
                const data = await varyasyonApi('secenek_sil', { grup_id: grupId, secenek_id: secenekId });
                varyasyonDurumGoster(data.mesaj || 'Silindi', data.durum === 'tamam' ? 'ok' : 'hata');
                varyasyonModalKapat();
                if (data.durum === 'tamam') varyasyonSecenekKaldir(secenekId);
                return;
            }
        });

        varyasyonListeKok()?.addEventListener('input', function (e) {
            const baslikInp = e.target.closest('input[data-grup-baslik]');
            if (baslikInp) {
                const gid = baslikInp.getAttribute('data-grup-baslik');
                if (gid) {
                    varyasyonGrupBaslikOnizlemeGuncelle(gid);
                    varyasyonGrupAramaVerisiGuncelle(gid);
                    varyasyonAra(document.getElementById('varyasyon-ara')?.value || '');
                }
                return;
            }
            const secAdInp = e.target.closest('input[data-secenek-ad]');
            if (secAdInp) {
                const row = secAdInp.closest('[data-grup-id]');
                const gid = row ? row.getAttribute('data-grup-id') : '';
                if (gid) varyasyonGrupAramaVerisiGuncelle(gid);
                varyasyonAra(document.getElementById('varyasyon-ara')?.value || '');
            }
        });

        varyasyonListeKok()?.addEventListener('change', function (e) {
            const secenekTipEl = e.target.closest('select[data-secenek-tip]');
            if (!secenekTipEl) return;
            const sid = secenekTipEl.getAttribute('data-secenek-tip');
            if (sid) varyasyonSecenekTipGuncelle(sid);
        });

        varyasyonListeKok()?.addEventListener('click', async function (e) {
            const toggleBtn = e.target.closest('[data-grup-toggle]');
            if (toggleBtn) {
                const gid = toggleBtn.getAttribute('data-grup-toggle');
                if (gid) varyasyonGrupToggle(gid);
                return;
            }
            const btn = e.target.closest('button');
            if (!btn) return;
            const grupId = btn.getAttribute('data-grup-id') || btn.getAttribute('data-grup-toplu-kaydet') || btn.getAttribute('data-grup-sil') || btn.getAttribute('data-secenek-ekle');
            if (btn.hasAttribute('data-grup-toplu-kaydet')) {
                await varyasyonGrupTopluKaydet(btn.getAttribute('data-grup-toplu-kaydet'));
                return;
            }
            if (btn.hasAttribute('data-grup-sil')) {
                varyasyonModalAc({ tip: 'grup_sil', grupId: btn.getAttribute('data-grup-sil') });
                return;
            }
            if (btn.hasAttribute('data-secenek-ekle')) {
                const ekleGid = btn.getAttribute('data-secenek-ekle');
                varyasyonGrupToggle(ekleGid, true);
                varyasyonModalAc({ tip: 'secenek', grupId: ekleGid });
                return;
            }
            if (btn.hasAttribute('data-secenek-sil')) {
                varyasyonModalAc({ tip: 'secenek_sil', grupId: grupId, secenekId: btn.getAttribute('data-secenek-sil') });
                return;
            }
        });

        varyasyonlariYukle();

        (function varyasyonSablonPicker() {
            const modal = document.getElementById('varyasyon-sablon-modal');
            const listeEl = document.getElementById('varyasyon-sablon-liste');
            if (!modal || !listeEl) return;

            async function sablonApi(islem, payload) {
                var fields = Object.assign({ islem: islem }, payload || {});
                try { return await posPost(varyasyonSablonApiUrl, fields); }
                catch (e) { return { durum: 'hata', mesaj: 'Sunucu yaniti okunamadi.' }; }
            }

            function modalKapat() {
                modal.classList.add('hidden');
                document.body.classList.remove('overflow-hidden');
            }
            function modalAc() {
                modal.classList.remove('hidden');
                document.body.classList.add('overflow-hidden');
            }

            function sablonSatirHtml(grup) {
                const secSay = (grup.secenekler || []).length;
                const tip = grup.secim_tipi === 'coklu' ? 'Çoklu' : 'Tekli';
                const zor = String(grup.zorunlu) === '1' ? 'Zorunlu' : 'İsteğe bağlı';
                return '<label class="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 cursor-pointer transition-colors">'
                    + '<input type="checkbox" class="mt-1 rounded border-slate-300 text-indigo-600" name="sablon_grup_id" value="' + grup.id + '">'
                    + '<div class="min-w-0 flex-1">'
                    + '<span class="block font-bold text-slate-800 text-sm">' + escapeHtml(grup.baslik || '') + '</span>'
                    + '<span class="text-[11px] text-slate-500 font-medium">' + secSay + ' seçenek · ' + tip + ' · ' + zor + '</span>'
                    + '</div></label>';
            }

            async function sablonlariGoster() {
                listeEl.innerHTML = '<p class="text-sm text-slate-500 p-4 text-center">Yukleniyor...</p>';
                const data = await sablonApi('listele', {});
                if (!varyasyonDurumTamam(data)) {
                    listeEl.innerHTML = '<p class="text-sm text-rose-600 p-4">' + escapeHtml(data.mesaj || 'Sablonlar yuklenemedi') + '</p>';
                    return;
                }
                const gruplar = data.gruplar || [];
                if (!gruplar.length) {
                    listeEl.innerHTML = '<p class="text-sm text-slate-500 p-4 text-center">Henüz şablon yok. <a href="#/normal-varyasyonlar" class="text-indigo-600 font-bold">Normal Varyasyonlar</a> sayfasından ekleyin.</p>';
                    return;
                }
                listeEl.innerHTML = gruplar.map(sablonSatirHtml).join('');
            }

            document.getElementById('varyasyon-sablon-ekle')?.addEventListener('click', async function () {
                modalAc();
                await sablonlariGoster();
            });
            document.getElementById('varyasyon-sablon-kapat')?.addEventListener('click', modalKapat);
            document.getElementById('varyasyon-sablon-iptal')?.addEventListener('click', modalKapat);
            modal.addEventListener('click', function (e) { if (e.target === modal) modalKapat(); });

            document.getElementById('varyasyon-sablon-uygula')?.addEventListener('click', async function () {
                const checked = modal.querySelectorAll('input[name="sablon_grup_id"]:checked');
                const ids = Array.from(checked).map(function (el) { return el.value; });
                if (!ids.length) {
                    varyasyonDurumGoster('En az bir sablon secin.', 'hata');
                    return;
                }
                const data = await sablonApi('urune_kopyala', {
                    urun_id: String(varyasyonUrunId),
                    sablon_grup_ids: JSON.stringify(ids)
                });
                varyasyonDurumGoster(data.mesaj || 'Eklendi', varyasyonDurumTamam(data) ? 'ok' : 'hata');
                if (varyasyonDurumTamam(data)) {
                    modalKapat();
                    await varyasyonlariYukle().catch(function () {});
                }
            });
        })();

        varyasyonListeKok()?.addEventListener('click', async function sablonKaydetHandler(e) {
            const btn = e.target.closest('button[data-sablon-kaydet]');
            if (!btn) return;
            const urunGrupId = btn.getAttribute('data-sablon-kaydet');
            if (!urunGrupId) return;
            btn.disabled = true;
            try {
                let data;
                try { data = await posPost(varyasyonSablonApiUrl, { islem: 'urunden_olustur', urun_grup_id: urunGrupId }); }
                catch (err) { data = { durum: 'hata', mesaj: 'Sunucu yaniti okunamadi.' }; }
                varyasyonDurumGoster(data.mesaj || 'Kaydedildi', varyasyonDurumTamam(data) ? 'ok' : 'hata');
            } finally {
                btn.disabled = false;
            }
        }, true);
  }

  function destroy() {}

  window.GmUrunVaryasyon = { init: init, destroy: destroy };
})(window, document);
