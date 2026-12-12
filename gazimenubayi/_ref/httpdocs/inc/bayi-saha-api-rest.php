<?php
declare(strict_types=1);

/**
 * Saha mobil API — oturum sonrası işlemler (web bayi paneli ile eşdeğer).
 *
 * @param callable(array,int=):void $jsonOut
 */
function gmBayiSahaApiRestHandle(
    string $islem,
    array $body,
    array $bayi,
    PDO $db,
    PDO $bayidb,
    callable $jsonOut
): bool {
    $bayiId = (int) ($bayi['id'] ?? 0);
    if ($bayiId <= 0) {
        return false;
    }
    require_once __DIR__ . '/bayi-bildirim-helper.php';
    gmBayiBildirimSchemaEnsure($bayidb);

    $kart = static function (array $b): array {
        return [
            'id' => (int) ($b['id'] ?? 0),
            'ad_soyad' => (string) ($b['ad_soyad'] ?? ''),
            'unvan' => (string) ($b['unvan'] ?? ''),
            'kullanici_adi' => (string) ($b['kullanici_adi'] ?? ''),
            'davet_kodu' => (string) ($b['davet_kodu'] ?? ''),
            'telefon' => (string) ($b['telefon'] ?? ''),
            'email' => (string) ($b['email'] ?? ''),
        ];
    };

    $logoUrl = static function (?string $logo, string $slug): string {
        $logo = trim((string) $logo);
        if ($logo === '') {
            return '';
        }
        if (preg_match('#^https?://#i', $logo) || str_starts_with($logo, '/')) {
            return $logo;
        }
        $slug = trim($slug);
        if ($slug !== '' && preg_match('/^[a-z0-9-]+$/i', $slug)) {
            return 'https://gazimenu.com.tr/img/logolar/' . rawurlencode($slug) . '/' . rawurlencode($logo);
        }

        return 'https://gazimenu.com.tr/img/logolar/' . rawurlencode($logo);
    };

    $dosyaSatir = static function (array $row): array {
        return [
            'id' => (int) ($row['id'] ?? 0),
            'tur' => (string) ($row['tur'] ?? ''),
            'belge_tipi' => (string) ($row['belge_tipi'] ?? ''),
            'dosya_adi' => (string) ($row['dosya_adi'] ?? ''),
            'mime' => (string) ($row['mime'] ?? ''),
        ];
    };

    if ($islem === 'bolge_aktar') {
        $il = trim((string) ($body['il'] ?? ''));
        $ilce = trim((string) ($body['ilce'] ?? ''));
        if ($il === '') {
            $jsonOut(['ok' => false, 'mesaj' => 'İl gerekli'], 400);
        }
        $n = gmBayiSahaBolgesiniAdayaAl($bayidb, $bayiId, $il, $ilce);
        $jsonOut([
            'ok' => true,
            'eklenen' => $n,
            'mesaj' => $n > 0
                ? ($n . ' işletme rotanıza eklendi.')
                : 'Bu bölgede eklenecek yeni nokta yok.',
        ]);
    }

    if ($islem === 'sehir_listesi' || $islem === 'sehir_tarama_baslat' || $islem === 'sehir_tarama_durum') {
        require_once __DIR__ . '/bayi-sehir-tarama-helper.php';
        gmBayiSehirTaramaSchemaEnsure($bayidb);
    }

    if ($islem === 'sehir_listesi') {
        $jsonOut([
            'ok' => true,
            'iller' => gmTurkiyeIlleri(),
        ]);
    }

    if ($islem === 'sehir_tarama_baslat') {
        $sonuc = gmBayiSehirTaramaBaslat($bayidb, $bayiId, (string) ($body['sehir'] ?? $body['il'] ?? ''));
        if (empty($sonuc['ok'])) {
            $jsonOut(['ok' => false, 'mesaj' => (string) ($sonuc['mesaj'] ?? 'Başlatılamadı')], 400);
        }
        $payload = [
            'ok' => true,
            'mesaj' => (string) ($sonuc['mesaj'] ?? ''),
            'is' => $sonuc['is'] ?? null,
        ];
        // Yanıtı hemen gönder, arka planda 1 adım (cron da devam eder)
        http_response_code(200);
        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (function_exists('gmBayiSehirTaramaYanitSonrasi')) {
            gmBayiSehirTaramaYanitSonrasi($bayidb);
        }
        exit;
    }

    if ($islem === 'sehir_tarama_durum') {
        $tid = (int) ($body['id'] ?? 0);
        $row = gmBayiSehirTaramaSatir($bayidb, $bayiId, $tid);
        $jsonOut([
            'ok' => true,
            'is' => $row ? gmBayiSehirTaramaApiSatir($row) : null,
            'iller' => gmTurkiyeIlleri(),
        ]);
    }

    if ($islem === 'saha_kiti') {
        require_once __DIR__ . '/../panel/app/includes/paket-helper.php';
        $paket_sor = $db->query('SELECT * FROM paketler');
        $paketler = array_values(array_filter(
            gmPaketSiralaListe($paket_sor->fetchAll(PDO::FETCH_ASSOC) ?: []),
            static fn (array $p): bool => !gmPaketIletisimTeklifMi($p)
        ));
        $paketJs = [];
        foreach ($paketler as $p) {
            $aylik = function_exists('gmPaketAylikFiyat') ? gmPaketAylikFiyat($p, 1) : (float) ($p['fiyat'] ?? 0);
            $paketJs[] = [
                'id' => (int) ($p['id'] ?? 0),
                'ad' => (string) ($p['paket_adi'] ?? ''),
                'aylik' => round((float) $aylik, 2),
            ];
        }
        $demoMenuUrl = gmBayiDemoMenuUrl();
        $kayitLink = 'https://gazimenu.com.tr/kayit?ref=' . rawurlencode((string) ($bayi['davet_kodu'] ?? ''));
        $jsonOut([
            'ok' => true,
            'demo_menu_url' => $demoMenuUrl,
            'kayit_link' => $kayitLink,
            'davet_kodu' => (string) ($bayi['davet_kodu'] ?? ''),
            'paketler' => $paketJs,
            'sablonlar' => [
                ['baslik' => 'Kapı önü', 'metin' => 'Merhaba, GaziMenu saha ekibindenim. QR menü + adisyon + POS’u 10 dakikada gösterebilirim.'],
                ['baslik' => 'Demo menü', 'metin' => 'Menüyü buradan deneyin: ' . $demoMenuUrl],
                ['baslik' => 'Teklif', 'metin' => 'Paketi birlikte seçelim. Kayıt linkiniz: ' . $kayitLink],
                ['baslik' => 'Kurulum', 'metin' => 'Hesabınız açıldı. Logo, ürün ve masaları işletme panelinden tamamlayın. Giriş: https://gazimenu.com.tr/panel/giris — saha ekibi sizin panele girmez.'],
            ],
        ]);
    }

    if ($islem === 'demo_panel_token') {
        $demoId = gmBayiDemoIsletmeId();
        $chk = $db->prepare("SELECT id, kullanici_adi FROM isletmeler WHERE id = ? AND durum = 'aktif' LIMIT 1");
        $chk->execute([$demoId]);
        $row = $chk->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            $jsonOut(['ok' => false, 'mesaj' => 'Demo işletme bulunamadı'], 404);
        }
        $user = gmBayiIsletmeAdminKullaniciAdi($db, $demoId);
        if ($user === '') {
            $user = trim((string) ($row['kullanici_adi'] ?? 'demo'));
        }
        try {
            $token = gmSignedAccessIssueToken([
                'scope' => 'admin_panel_login',
                'isletme_id' => $demoId,
                'user' => $user,
                'admin_id' => 0,
                'bayi_id' => $bayiId,
                'demo' => 1,
            ], 180);
        } catch (Throwable $e) {
            $jsonOut(['ok' => false, 'mesaj' => 'Demo panel anahtarı üretilemedi'], 503);
        }
        $jsonOut([
            'ok' => true,
            'url' => 'https://gazimenu.com.tr/panel/admin-panel-login.php?auth_token=' . rawurlencode($token),
        ]);
    }

    if ($islem === 'isletme_panel_token') {
        $jsonOut(['ok' => false, 'mesaj' => 'Bayi işletme paneline giremez'], 403);
    }

    if ($islem === 'saha_gunu') {
        $jsonOut(['ok' => true] + gmBayiSahaGunuOzet($db, $bayidb, $bayiId));
    }

    if ($islem === 'bildirimler') {
        $jsonOut([
            'ok' => true,
            'okunmamis' => gmBayiBildirimOkunmamis($bayidb, $bayiId),
            'bildirimler' => gmBayiBildirimListe($bayidb, $bayiId),
        ]);
    }

    if ($islem === 'bildirim_okundu') {
        gmBayiBildirimOkundu($bayidb, $bayiId, (int) ($body['id'] ?? 0));
        $jsonOut(['ok' => true, 'okunmamis' => gmBayiBildirimOkunmamis($bayidb, $bayiId)]);
    }

    if ($islem === 'cihaz_token') {
        gmBayiCihazTokenKaydet(
            $bayidb,
            $bayiId,
            (string) ($body['token'] ?? ''),
            (string) ($body['platform'] ?? 'android')
        );
        $jsonOut(['ok' => true]);
    }

    if ($islem === 'isletmeler') {
        require_once __DIR__ . '/bayi-komisyon-helper.php';
        require_once __DIR__ . '/bayi-market-helper.php';
        gmBayiMarketSchemaEnsure($db);
        $tab = (string) ($body['tab'] ?? 'all');
        $q = mb_strtolower(trim((string) ($body['q'] ?? '')), 'UTF-8');
        $st = $db->prepare(
            'SELECT i.id, i.isletme_adi, i.durum, i.paket_bitis_tarihi, i.kayit_tarihi, i.subdomain_slug,
                    i.isletme_email, i.whatsapp, i.adres, i.hub_sehir, i.hub_ilce, i.enlem, i.boylam, i.logo, i.paket_id,
                    f.telefon AS kayit_telefon,
                    p.paket_adi,
                    (SELECT MAX(o.odeme_tarihi) FROM odemeler o WHERE o.isletme_id = i.id AND o.paket_id > 0) AS son_odeme,
                    (SELECT COUNT(*) FROM odemeler o2 WHERE o2.isletme_id = i.id AND o2.paket_id > 0) AS odeme_sayisi
             FROM isletmeler i
             LEFT JOIN isletme_fatura_bilgileri f ON f.isletme_id = i.id
             LEFT JOIN paketler p ON p.id = i.paket_id
             WHERE i.referans_bayi_id = ?
             ORDER BY i.kayit_tarihi DESC'
        );
        $st->execute([$bayiId]);
        $ham = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        $komisyonMap = [];
        try {
            $komSt = $bayidb->prepare(
                "SELECT isletme_id, COALESCE(SUM(CASE WHEN bloke_durumu != 'iptal' THEN bayi_kazanci ELSE 0 END), 0) AS aktif_komisyon
                 FROM bayi_hareketleri WHERE bayi_id = ? GROUP BY isletme_id"
            );
            $komSt->execute([$bayiId]);
            foreach ($komSt->fetchAll(PDO::FETCH_ASSOC) as $row) {
                $komisyonMap[(int) ($row['isletme_id'] ?? 0)] = (float) ($row['aktif_komisyon'] ?? 0);
            }
        } catch (Throwable $e) {
            $komisyonMap = [];
        }
        $now = time();
        $liste = [];
        $sayac = ['all' => 0, 'aktif' => 0, 'yakinda' => 0, 'suresi_doldu' => 0, 'askida' => 0, 'iptal' => 0, 'odeme_yapan' => 0, 'odeme_yok' => 0];
        foreach ($ham as $row) {
            $id = (int) ($row['id'] ?? 0);
            $durum = (string) ($row['durum'] ?? '');
            $bitisTs = !empty($row['paket_bitis_tarihi']) ? (int) strtotime((string) $row['paket_bitis_tarihi']) : null;
            $isAktif = $durum === 'aktif' && $bitisTs !== null && $bitisTs > $now;
            $isYakinda = $isAktif && $bitisTs <= $now + 14 * 86400;
            $isDoldu = $bitisTs !== null && $bitisTs > 0 && $bitisTs <= $now;
            $odemeSayisi = (int) ($row['odeme_sayisi'] ?? 0);
            $hasOdeme = $odemeSayisi > 0 || trim((string) ($row['son_odeme'] ?? '')) !== '';
            $sayac['all']++;
            if ($isAktif) {
                $sayac['aktif']++;
            }
            if ($isYakinda) {
                $sayac['yakinda']++;
            }
            if ($isDoldu) {
                $sayac['suresi_doldu']++;
            }
            if ($durum === 'askida') {
                $sayac['askida']++;
            }
            if ($durum === 'iptal') {
                $sayac['iptal']++;
            }
            if ($hasOdeme) {
                $sayac['odeme_yapan']++;
            } else {
                $sayac['odeme_yok']++;
            }
            $ok = match ($tab) {
                'aktif' => $isAktif,
                'yakinda' => $isYakinda,
                'suresi_doldu' => $isDoldu,
                'askida' => $durum === 'askida',
                'iptal' => $durum === 'iptal',
                'odeme_yapan' => $hasOdeme,
                'odeme_yok' => !$hasOdeme,
                default => true,
            };
            if (!$ok) {
                continue;
            }
            if ($q !== '') {
                $hay = mb_strtolower(
                    (string) ($row['isletme_adi'] ?? '') . ' ' . (string) ($row['isletme_email'] ?? '') . ' '
                    . (string) ($row['hub_sehir'] ?? '') . ' ' . (string) ($row['hub_ilce'] ?? ''),
                    'UTF-8'
                );
                if (!str_contains($hay, $q)) {
                    continue;
                }
            }
            $slug = (string) ($row['subdomain_slug'] ?? '');
            $aramaTel = gmIsletmeAramaTelefonu(
                (string) ($row['kayit_telefon'] ?? ''),
                (string) ($row['whatsapp'] ?? '')
            );
            $liste[] = [
                'id' => $id,
                'isletme_adi' => (string) ($row['isletme_adi'] ?? ''),
                'durum' => $durum,
                'paket_adi' => (string) ($row['paket_adi'] ?? ''),
                'paket_bitis' => (string) ($row['paket_bitis_tarihi'] ?? ''),
                'kayit_tarihi' => (string) ($row['kayit_tarihi'] ?? ''),
                'slug' => $slug,
                'email' => (string) ($row['isletme_email'] ?? ''),
                'whatsapp' => (string) ($row['whatsapp'] ?? ''),
                'kayit_telefon' => $aramaTel,
                'telefon' => $aramaTel,
                'tel_url' => $aramaTel !== '' ? ('tel:+' . ltrim($aramaTel, '+')) : '',
                'adres' => (string) ($row['adres'] ?? ''),
                'il' => (string) ($row['hub_sehir'] ?? ''),
                'ilce' => (string) ($row['hub_ilce'] ?? ''),
                'logo' => $logoUrl($row['logo'] ?? '', $slug),
                'menu_url' => gmBayiMenuUrl($slug),
                'wa_url' => gmBayiWhatsappLink(
                    $aramaTel !== '' ? $aramaTel : (string) ($row['whatsapp'] ?? ''),
                    ($isYakinda || $isDoldu)
                        ? 'Merhaba, GaziMenu üyeliğiniz yakında bitiyor. Yenileme için kısaca görüşelim.'
                        : ''
                ),
                'maps_url' => gmIsletmeMapsUrl(
                    (string) ($row['enlem'] ?? ''),
                    (string) ($row['boylam'] ?? ''),
                    (string) ($row['adres'] ?? '')
                ),
                'komisyon' => round($komisyonMap[$id] ?? 0, 2),
                'odeme_sayisi' => $odemeSayisi,
                'aktif_uyelik' => $isAktif,
                'yakinda' => $isYakinda,
                'suresi_doldu' => $isDoldu,
            ];
        }
        $jsonOut(['ok' => true, 'sayac' => $sayac, 'isletmeler' => $liste]);
    }

    if ($islem === 'kurulum') {
        $st = $db->prepare(
            'SELECT id, isletme_adi, durum, paket_id, paket_bitis_tarihi, subdomain_slug, logo, kayit_tarihi, whatsapp, isletme_email
             FROM isletmeler WHERE referans_bayi_id = ? ORDER BY kayit_tarihi DESC'
        );
        $st->execute([$bayiId]);
        $isletmeler = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        $checkMap = gmBayiKurulumToplu($db, $isletmeler, $bayidb, $bayiId);
        $belgeTipleri = [];
        foreach (gmBayiSahaBelgeTipleri() as $k => $v) {
            $belgeTipleri[] = ['id' => $k, 'etiket' => $v];
        }
        $out = [];
        foreach ($isletmeler as $i) {
            $iid = (int) ($i['id'] ?? 0);
            $slug = (string) ($i['subdomain_slug'] ?? '');
            $ck = $checkMap[$iid] ?? ['maddeler' => [], 'tamam' => 0, 'toplam' => 6, 'oran' => 0];
            $fotolar = array_map($dosyaSatir, gmBayiIsletmeDosyalar($bayidb, $bayiId, $iid, 'foto'));
            $belgeler = array_map($dosyaSatir, gmBayiIsletmeDosyalar($bayidb, $bayiId, $iid, 'belge'));
            $out[] = [
                'id' => $iid,
                'isletme_adi' => (string) ($i['isletme_adi'] ?? ''),
                'email' => (string) ($i['isletme_email'] ?? ''),
                'menu_url' => gmBayiMenuUrl($slug),
                'wa_url' => gmBayiWhatsappLink((string) ($i['whatsapp'] ?? ''), 'GaziMenu kurulum'),
                'checklist' => $ck,
                'fotolar' => $fotolar,
                'belgeler' => $belgeler,
            ];
        }
        $jsonOut(['ok' => true, 'isletmeler' => $out, 'belge_tipleri' => $belgeTipleri]);
    }

    if ($islem === 'kurulum_dosya_sil') {
        $ok = gmBayiIsletmeDosyaSil($bayidb, $bayiId, (int) ($body['dosya_id'] ?? 0));
        $jsonOut(['ok' => $ok, 'mesaj' => $ok ? 'Dosya silindi' : 'Dosya silinemedi'], $ok ? 200 : 400);
    }

    if ($islem === 'kurulum_pos_isaret') {
        $iid = (int) ($body['isletme_id'] ?? 0);
        $teslim = !empty($body['teslim']);
        $chk = $db->prepare('SELECT id FROM isletmeler WHERE id = ? AND referans_bayi_id = ? LIMIT 1');
        $chk->execute([$iid, $bayiId]);
        if (!$chk->fetchColumn()) {
            $jsonOut(['ok' => false, 'mesaj' => 'İşletme bulunamadı'], 404);
        }
        gmBayiKurulumPosIsaret($bayidb, $bayiId, $iid, $teslim);
        $jsonOut(['ok' => true]);
    }

    if ($islem === 'kayit_meta') {
        require_once __DIR__ . '/../panel/app/includes/paket-helper.php';
        require_once __DIR__ . '/market-helpers.php';
        $paket_sor = $db->query('SELECT * FROM paketler');
        $paketler = array_values(array_filter(
            gmPaketSiralaListe($paket_sor->fetchAll(PDO::FETCH_ASSOC) ?: []),
            static fn (array $p): bool => !gmPaketIletisimTeklifMi($p)
        ));
        $paketJs = [];
        foreach ($paketler as $p) {
            $aylik = function_exists('gmPaketAylikFiyat') ? gmPaketAylikFiyat($p, 1) : (float) ($p['fiyat'] ?? 0);
            $paketJs[] = [
                'id' => (int) ($p['id'] ?? 0),
                'ad' => (string) ($p['paket_adi'] ?? ''),
                'aylik' => round((float) $aylik, 2),
            ];
        }
        $st = $bayidb->prepare('SELECT * FROM bayi_adaylar WHERE bayi_id = ? ORDER BY id DESC');
        $st->execute([$bayiId]);
        $adaylar = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            if (!gmBayiAdayKaydaUygunMu((string) ($row['durum'] ?? ''))) {
                continue;
            }
            $adaylar[] = gmBayiAdayApiSatir($row);
        }
        $vitrin = gmMarketVitrinPaket($db);
        $urunler = [];
        foreach ($vitrin['tum_urunler'] ?? [] as $u) {
            $uid = (int) ($u['id'] ?? 0);
            if ($uid <= 0) {
                continue;
            }
            $urunler[] = [
                'id' => $uid,
                'ad' => (string) ($u['ad'] ?? ''),
                'fiyat' => round((float) ($u['fiyat'] ?? 0), 2),
                'kategori' => (string) ($u['kategori_baslik'] ?? ''),
                'resim' => function_exists('gmMarketImageUrl') ? gmMarketImageUrl($u['resim'] ?? '') : '',
            ];
        }
        $jsonOut([
            'ok' => true,
            'hizli_kayit' => function_exists('gmBayiHizliKayitMi') && gmBayiHizliKayitMi($bayi),
            'paketler' => $paketJs,
            'adaylar' => $adaylar,
            'donanim' => $urunler,
            'kargo_esik' => 500,
            'kargo_ucret' => 50,
            'kvkk_url' => 'https://gazimenu.com.tr/belge/kvkk.php',
            'sozlesme_url' => 'https://gazimenu.com.tr/belge/sozlesme.php',
        ]);
    }

    if ($islem === 'kayit_olustur') {
        require_once __DIR__ . '/kayit-helper.php';
        require_once __DIR__ . '/bayi-market-helper.php';
        $post = $body;
        $post['referans_kodu'] = (string) ($bayi['davet_kodu'] ?? '');
        $post['onay_kvkk'] = !empty($body['onay_kvkk']) ? '1' : '';
        $post['onay_sozlesme'] = !empty($body['onay_sozlesme']) ? '1' : '';
        if (empty($post['isletme_email']) && !empty($post['email'])) {
            $post['isletme_email'] = $post['email'];
        }
        if (empty($post['kullanici_adi'])) {
            $post['kullanici_adi'] = $post['subdomain_slug'] ?? '';
        }
        $adayId = (int) ($post['aday_id'] ?? 0);
        $adayKayit = null;
        if ($adayId > 0) {
            $adayKayit = gmBayiAdayGetir($bayidb, $bayiId, $adayId);
            if (!$adayKayit) {
                $adayId = 0;
                $post['aday_id'] = 0;
            }
        }
        $hizliKayit = function_exists('gmBayiHizliKayitMi') && gmBayiHizliKayitMi($bayi);
        if (!$hizliKayit) {
            if ($adayId <= 0 || $adayKayit === null) {
                $jsonOut(['ok' => false, 'mesaj' => 'Hızlı kayıt kapalı. Önce saha adayı seçin.'], 400);
            }
            if (!gmBayiAdayKayitIzinliMi($bayidb, $adayKayit)) {
                $jsonOut(['ok' => false, 'mesaj' => 'Saha ziyareti tamamlanmadan kayıt açılamaz (fotoğraf ve konum). Belge zorunlu değil.'], 400);
            }
        }
        $sepetRaw = $post['sepet_json'] ?? $post['sepet'] ?? [];
        $sepetDogru = null;
        if (is_array($sepetRaw) && $sepetRaw !== []) {
            $sepetRaw = json_encode($sepetRaw, JSON_UNESCAPED_UNICODE);
        }
        if (is_string($sepetRaw) && $sepetRaw !== '' && $sepetRaw !== '[]') {
            try {
                $sepetDogru = gmBayiMarketSepetDogula($db, $sepetRaw);
            } catch (Throwable $e) {
                $jsonOut(['ok' => false, 'mesaj' => 'Market sepeti geçersiz: ' . $e->getMessage()], 400);
            }
        }
        $sonuc = gmKayitIslemiCalistir($db, $bayidb, $post, [
            'oturum_ac' => false,
            'zorla_bayi_id' => $bayiId,
            'deneme_gun' => 10,
            'recaptcha' => false,
        ]);
        if (!($sonuc['ok'] ?? false)) {
            $jsonOut(['ok' => false, 'mesaj' => (string) ($sonuc['mesaj'] ?? 'Kayıt başarısız'), 'durum' => $sonuc['durum'] ?? ''], 400);
        }
        $isletmeId = (int) ($sonuc['isletme_id'] ?? 0);
        if ($adayId > 0 && $isletmeId > 0) {
            gmBayiAdayIsletmeyeBagla($bayidb, $bayiId, $adayId, $isletmeId);
        }
        $out = [
            'ok' => true,
            'mesaj' => 'İşletme kaydı oluşturuldu. Giriş bilgileri sözleşmelerle birlikte işletme e-postasına gönderildi. Panele siz girmeyin; şifreyi işletmeye iletmeyin — mail gitti.',
            'isletme_id' => $isletmeId,
            'isletme_adi' => (string) ($sonuc['isletme_adi'] ?? ''),
            'kullanici_adi' => (string) ($sonuc['kullanici_adi'] ?? ''),
            'subdomain' => (string) ($sonuc['subdomain'] ?? ''),
            'deneme_bitis' => (string) ($sonuc['deneme_bitis'] ?? ''),
            'menu_url' => gmBayiMenuUrl((string) ($sonuc['subdomain'] ?? '')),
            'sifre_gosterildi' => false,
            'mail_ok' => !empty($sonuc['mail_ok']),
            'mail_mesaj' => (string) ($sonuc['mail_mesaj'] ?? ''),
        ];
        if (empty($sonuc['mail_ok'])) {
            $out['mesaj'] = 'Kayıt oluştu ama e-posta gidemedi. Şifreyi siz görmezsiniz; mail tekrar ile işletmeye yeni şifre gönderin.';
        }
        if (is_array($sepetDogru) && ($sepetDogru['sepet'] ?? []) !== []) {
            $out['market'] = [
                'sepet' => $sepetDogru['sepet'],
                'ara_toplam' => $sepetDogru['ara_toplam'],
                'kargo_ucreti' => $sepetDogru['kargo_ucreti'],
                'odenecek_tutar' => $sepetDogru['odenecek_tutar'],
            ];
        }
        $jsonOut($out);
    }

    if ($islem === 'kayit_mail_tekrar') {
        require_once __DIR__ . '/kayit-helper.php';
        require_once __DIR__ . '/bayi-bildirim-helper.php';
        require_once __DIR__ . '/../panel/app/includes/mail-helper.php';
        $iid = (int) ($body['isletme_id'] ?? 0);
        $st = $db->prepare(
            "SELECT id, isletme_adi, isletme_email, kullanici_adi FROM isletmeler
             WHERE id = ? AND referans_bayi_id = ? LIMIT 1"
        );
        $st->execute([$iid, $bayiId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            $jsonOut(['ok' => false, 'mesaj' => 'İşletme bulunamadı'], 404);
        }
        $yeniSifre = gmBayiIsletmeSifreUret();
        $hash = password_hash($yeniSifre, PASSWORD_DEFAULT);
        $db->prepare("UPDATE kullanicilar SET sifre = ? WHERE isletme_id = ? AND rol = 'admin'")
            ->execute([$hash, $iid]);
        $mail = gmKayitOnayEpostasiGonder(
            $db,
            (string) ($row['isletme_email'] ?? ''),
            (string) ($row['isletme_adi'] ?? ''),
            date('Y-m-d H:i:s'),
            function_exists('gmClientIp') ? gmClientIp() : '',
            [],
            [
                'kullanici_adi' => (string) ($row['kullanici_adi'] ?? ''),
                'sifre' => $yeniSifre,
                'panel_url' => 'https://gazimenu.com.tr/panel/giris',
            ]
        );
        $jsonOut([
            'ok' => !empty($mail['ok']),
            'mail_ok' => !empty($mail['ok']),
            'mesaj' => !empty($mail['ok'])
                ? 'Yeni şifre işletme e-postasına gönderildi. Panele siz girmeyin.'
                : ('Mail gönderilemedi: ' . (string) ($mail['message'] ?? '')),
        ], !empty($mail['ok']) ? 200 : 400);
    }

    if ($islem === 'market_katalog') {
        require_once __DIR__ . '/bayi-market-helper.php';
        require_once __DIR__ . '/market-helpers.php';
        gmBayiMarketSchemaEnsure($db);
        $vitrin = gmMarketVitrinPaket($db);
        $urunler = [];
        foreach ($vitrin['tum_urunler'] ?? [] as $u) {
            $uid = (int) ($u['id'] ?? 0);
            if ($uid <= 0) {
                continue;
            }
            $urunler[] = [
                'id' => $uid,
                'ad' => (string) ($u['ad'] ?? ''),
                'fiyat' => round((float) ($u['fiyat'] ?? 0), 2),
                'kategori' => (string) ($u['kategori_baslik'] ?? ''),
                'resim' => function_exists('gmMarketImageUrl') ? gmMarketImageUrl($u['resim'] ?? '') : '',
            ];
        }
        $isSt = $db->prepare(
            "SELECT id, isletme_adi, isletme_email, whatsapp, adres, hub_sehir, hub_ilce
             FROM isletmeler WHERE referans_bayi_id = ? AND durum != 'iptal' ORDER BY isletme_adi ASC"
        );
        $isSt->execute([$bayiId]);
        $isletmeler = [];
        foreach ($isSt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $isletmeler[] = [
                'id' => (int) ($row['id'] ?? 0),
                'isletme_adi' => (string) ($row['isletme_adi'] ?? ''),
                'email' => (string) ($row['isletme_email'] ?? ''),
                'telefon' => (string) ($row['whatsapp'] ?? ''),
                'adres' => (string) ($row['adres'] ?? ''),
                'il' => (string) ($row['hub_sehir'] ?? ''),
                'ilce' => (string) ($row['hub_ilce'] ?? ''),
            ];
        }
        require_once __DIR__ . '/sanal-pos-gateway.php';
        $pos = function_exists('gmSanalPosAktifSaglayici') ? (string) gmSanalPosAktifSaglayici($db) : '';
        $jsonOut([
            'ok' => true,
            'urunler' => $urunler,
            'isletmeler' => $isletmeler,
            'kargo_esik' => 500,
            'kargo_ucret' => 50,
            'odeme_provider' => $pos,
            'kart_gerekli' => $pos !== 'paynkolay',
        ]);
    }

    if ($islem === 'market_sepet') {
        require_once __DIR__ . '/bayi-market-helper.php';
        try {
            $paket = gmBayiMarketSepetDogula($db, $body['sepet'] ?? $body['sepet_json'] ?? []);
        } catch (Throwable $e) {
            $jsonOut(['ok' => false, 'mesaj' => $e->getMessage()], 400);
        }
        require_once __DIR__ . '/sanal-pos-gateway.php';
        $pos = function_exists('gmSanalPosAktifSaglayici') ? (string) gmSanalPosAktifSaglayici($db) : '';
        $jsonOut(['ok' => true, 'odeme_provider' => $pos, 'kart_gerekli' => $pos !== 'paynkolay'] + $paket);
    }

    if ($islem === 'market_siparisler') {
        require_once __DIR__ . '/bayi-market-helper.php';
        gmBayiMarketSchemaEnsure($db);
        $st = $db->prepare(
            "SELECT s.id, s.siparis_no, s.isletme_id, s.tutar, s.tarih, s.durum, s.kargo_alici, i.isletme_adi
             FROM isletme_fiziki_siparisler s
             LEFT JOIN isletmeler i ON i.id = s.isletme_id
             WHERE s.bayi_id = ? AND s.kaynak = 'bayi'
             ORDER BY s.id DESC
             LIMIT 80"
        );
        $st->execute([$bayiId]);
        $liste = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $liste[] = [
                'id' => (int) ($row['id'] ?? 0),
                'siparis_no' => (string) ($row['siparis_no'] ?? ''),
                'isletme_id' => (int) ($row['isletme_id'] ?? 0),
                'isletme_adi' => (string) ($row['isletme_adi'] ?? ''),
                'tutar' => round((float) ($row['tutar'] ?? 0), 2),
                'tarih' => (string) ($row['tarih'] ?? ''),
                'durum' => (string) ($row['durum'] ?? ''),
                'alici' => (string) ($row['kargo_alici'] ?? ''),
            ];
        }
        $jsonOut(['ok' => true, 'siparisler' => $liste]);
    }

    if ($islem === 'market_odeme_baslat') {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }
        $_SESSION['bayi_id'] = $bayiId;
        gmBayiSahaApiMarketOdemeBaslat($db, $bayidb, $bayiId, $body, $jsonOut);
    }

    if ($islem === 'kazanclar') {
        require_once __DIR__ . '/bayi-komisyon-helper.php';
        $bloke = gmBayiBlokeOzet($bayidb, $bayiId);
        $st = $bayidb->prepare(
            'SELECT id, tarih, isletme_adi, bayi_kazanci, bloke_durumu FROM bayi_hareketleri WHERE bayi_id = ? ORDER BY tarih DESC LIMIT 120'
        );
        $st->execute([$bayiId]);
        $hareket = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $h) {
            $hareket[] = [
                'id' => (int) ($h['id'] ?? 0),
                'tarih' => (string) ($h['tarih'] ?? ''),
                'isletme_adi' => (string) ($h['isletme_adi'] ?? ''),
                'aciklama' => '',
                'tutar' => round((float) ($h['bayi_kazanci'] ?? 0), 2),
                'bloke' => (string) ($h['bloke_durumu'] ?? ''),
            ];
        }
        $jsonOut([
            'ok' => true,
            'cekilebilir' => round((float) ($bloke['cekilebilir_bakiye'] ?? 0), 2),
            'bloke' => round((float) ($bloke['bloke_bakiye'] ?? 0), 2),
            'oran' => (int) round((float) ($bayi['kazanc_orani'] ?? 0)),
            'hareketler' => $hareket,
        ]);
    }

    if ($islem === 'gelecek') {
        require_once __DIR__ . '/bayi-komisyon-helper.php';
        $ozet = gmBayiGelecekHakedisOzet($bayidb, $bayiId);
        $liste = [];
        foreach (gmBayiGelecekHakedisListe($bayidb, $bayiId, 80) as $row) {
            $liste[] = [
                'id' => (int) ($row['id'] ?? 0),
                'isletme_adi' => (string) ($row['isletme_adi'] ?? ''),
                'tutar' => round((float) ($row['aylik_komisyon'] ?? 0), 2),
                'tarih' => (string) ($row['planlanan_tarih'] ?? ''),
                'durum' => (string) ($row['durum'] ?? ''),
            ];
        }
        $jsonOut(['ok' => true, 'ozet' => $ozet, 'liste' => $liste]);
    }

    if ($islem === 'para_cek_meta') {
        require_once __DIR__ . '/bayi-komisyon-helper.php';
        $bloke = gmBayiBlokeOzet($bayidb, $bayiId);
        $bekleyen = null;
        try {
            $st = $bayidb->prepare(
                "SELECT id, tutar, banka_adi, iban_no, durum, talep_tarihi
                 FROM odeme_talepleri WHERE bayi_id = ? AND durum = 'beklemede' ORDER BY id DESC LIMIT 1"
            );
            $st->execute([$bayiId]);
            $row = $st->fetch(PDO::FETCH_ASSOC);
            if ($row) {
                $bekleyen = [
                    'id' => (int) $row['id'],
                    'tutar' => round((float) $row['tutar'], 2),
                    'banka_adi' => (string) $row['banka_adi'],
                    'iban' => (string) $row['iban_no'],
                    'tarih' => (string) ($row['talep_tarihi'] ?? ''),
                ];
            }
        } catch (Throwable $e) {
            $bekleyen = null;
        }
        $jsonOut([
            'ok' => true,
            'bakiye' => round((float) ($bloke['cekilebilir_bakiye'] ?? 0), 2),
            'bekleyen' => $bekleyen,
        ]);
    }

    if ($islem === 'para_cek') {
        require_once __DIR__ . '/iban-odeme-helper.php';
        $bankaAdi = mb_substr(trim((string) ($body['banka_adi'] ?? '')), 0, 80);
        $ibanNo = gmIbanNormalize((string) ($body['iban'] ?? $body['iban_no'] ?? ''));
        if ($bankaAdi === '' || mb_strlen($bankaAdi) < 3) {
            $jsonOut(['ok' => false, 'mesaj' => 'Banka adını girin'], 400);
        }
        if (!gmIbanGecerli($ibanNo)) {
            $jsonOut(['ok' => false, 'mesaj' => 'IBAN geçersiz'], 400);
        }
        try {
            $bayidb->beginTransaction();
            $bayicek = $bayidb->prepare('SELECT bakiye FROM bayiler WHERE id = ? FOR UPDATE');
            $bayicek->execute([$bayiId]);
            $satir = $bayicek->fetch(PDO::FETCH_ASSOC);
            $mevcutBakiye = round((float) ($satir['bakiye'] ?? 0), 2);
            $bekleyen = $bayidb->prepare(
                "SELECT id FROM odeme_talepleri WHERE bayi_id = ? AND durum = 'beklemede' LIMIT 1 FOR UPDATE"
            );
            $bekleyen->execute([$bayiId]);
            if ($bekleyen->fetch()) {
                $bayidb->rollBack();
                $jsonOut(['ok' => false, 'mesaj' => 'Bekleyen bir çekim talebiniz var'], 409);
            }
            if ($mevcutBakiye <= 0) {
                $bayidb->rollBack();
                $jsonOut(['ok' => false, 'mesaj' => 'Çekilebilir bakiye yok'], 400);
            }
            $talep = $bayidb->prepare(
                'INSERT INTO odeme_talepleri (bayi_id, tutar, banka_adi, iban_no, durum) VALUES (?, ?, ?, ?, ?)'
            );
            $talep->execute([$bayiId, $mevcutBakiye, $bankaAdi, $ibanNo, 'beklemede']);
            $bayidb->prepare('UPDATE bayiler SET bakiye = 0 WHERE id = ? AND bakiye = ?')->execute([$bayiId, $mevcutBakiye]);
            $bayidb->commit();
            $jsonOut(['ok' => true, 'mesaj' => 'Çekim talebi oluşturuldu', 'tutar' => $mevcutBakiye]);
        } catch (Throwable $e) {
            if ($bayidb->inTransaction()) {
                $bayidb->rollBack();
            }
            error_log('saha para_cek: ' . $e->getMessage());
            $jsonOut(['ok' => false, 'mesaj' => 'Talep kaydedilemedi'], 500);
        }
    }

    if ($islem === 'profil_get') {
        require_once __DIR__ . '/iki-asamali-dogrulama-helper.php';
        $jsonOut([
            'ok' => true,
            'profil' => array_merge($kart($bayi), [
                'onay_durumu' => (string) ($bayi['onay_durumu'] ?? ''),
                'sirket_tipi' => (string) ($bayi['sirket_tipi'] ?? ''),
                'iki_asamali_mod' => gmIkiAsamaliModOku($bayi),
            ]),
        ]);
    }

    if ($islem === 'profil_guncelle') {
        $adSoyad = mb_substr(trim((string) ($body['ad_soyad'] ?? '')), 0, 190);
        $email = mb_substr(trim((string) ($body['email'] ?? '')), 0, 190);
        $telefon = mb_substr(trim((string) ($body['telefon'] ?? '')), 0, 32);
        $yeniSifre = (string) ($body['sifre'] ?? '');
        $mevcutSifre = (string) ($body['mevcut_sifre'] ?? '');
        if ($adSoyad === '') {
            $jsonOut(['ok' => false, 'mesaj' => 'Ad soyad gerekli'], 400);
        }
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $jsonOut(['ok' => false, 'mesaj' => 'E-posta geçersiz'], 400);
        }
        if ($yeniSifre !== '') {
            if ($mevcutSifre === '' || !password_verify($mevcutSifre, (string) ($bayi['sifre'] ?? ''))) {
                $jsonOut(['ok' => false, 'mesaj' => 'Mevcut şifre hatalı'], 400);
            }
            if (strlen($yeniSifre) < 6) {
                $jsonOut(['ok' => false, 'mesaj' => 'Yeni şifre en az 6 karakter'], 400);
            }
        }
        if ($email !== '') {
            $dup = $bayidb->prepare('SELECT id FROM bayiler WHERE email = ? AND id != ? LIMIT 1');
            $dup->execute([$email, $bayiId]);
            if ($dup->fetch()) {
                $jsonOut(['ok' => false, 'mesaj' => 'Bu e-posta başka hesapta kayıtlı'], 409);
            }
        }
        if ($yeniSifre !== '') {
            $hash = password_hash($yeniSifre, PASSWORD_BCRYPT);
            $bayidb->prepare('UPDATE bayiler SET ad_soyad = ?, email = ?, telefon = ?, sifre = ? WHERE id = ?')
                ->execute([$adSoyad, $email !== '' ? $email : null, $telefon !== '' ? $telefon : null, $hash, $bayiId]);
        } else {
            $bayidb->prepare('UPDATE bayiler SET ad_soyad = ?, email = ?, telefon = ? WHERE id = ?')
                ->execute([$adSoyad, $email !== '' ? $email : null, $telefon !== '' ? $telefon : null, $bayiId]);
        }
        $jsonOut(['ok' => true, 'mesaj' => 'Profil güncellendi']);
    }

    if ($islem === 'guvenlik_get') {
        require_once __DIR__ . '/iki-asamali-dogrulama-helper.php';
        $mod = gmIkiAsamaliModOku($bayi);
        $jsonOut([
            'ok' => true,
            'mod' => $mod,
            'email' => (string) ($bayi['email'] ?? ''),
            'totp_aktif' => $mod === GM_IKI_ASAMALI_TOTP && trim((string) ($bayi['iki_asamali_secret'] ?? '')) !== '',
        ]);
    }

    if ($islem === 'guvenlik_ayarla') {
        require_once __DIR__ . '/iki-asamali-dogrulama-helper.php';
        require_once __DIR__ . '/bayi-auth-helper.php';
        $yeniMod = (string) ($body['mod'] ?? GM_IKI_ASAMALI_KAPALI);
        if (!gmIkiAsamaliModGecerli($yeniMod)) {
            $jsonOut(['ok' => false, 'mesaj' => 'Geçersiz yöntem'], 400);
        }
        if ($yeniMod === GM_IKI_ASAMALI_KAPALI) {
            gmBayiUpdateIkiAsamali($bayidb, $bayiId, GM_IKI_ASAMALI_KAPALI, null);
            $jsonOut(['ok' => true, 'mesaj' => 'İki aşamalı doğrulama kapatıldı', 'mod' => 'kapali']);
        }
        if ($yeniMod === GM_IKI_ASAMALI_EPOSTA) {
            $email = trim((string) ($bayi['email'] ?? ''));
            if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $jsonOut(['ok' => false, 'mesaj' => 'Önce profilde geçerli e-posta kaydedin'], 400);
            }
            gmBayiUpdateIkiAsamali($bayidb, $bayiId, GM_IKI_ASAMALI_EPOSTA, null);
            $jsonOut(['ok' => true, 'mesaj' => 'E-posta doğrulama açıldı', 'mod' => 'eposta']);
        }
        if ($yeniMod === GM_IKI_ASAMALI_TOTP) {
            if (gmIkiAsamaliModOku($bayi) === GM_IKI_ASAMALI_TOTP && trim((string) ($bayi['iki_asamali_secret'] ?? '')) !== '') {
                $jsonOut(['ok' => true, 'mesaj' => 'Authenticator zaten açık', 'mod' => 'totp']);
            }
            $secret = gmTotpGenerateSecret();
            $setup = gmSignedAccessIssueToken([
                'scope' => 'bayi_saha_totp_setup',
                'bayi_id' => $bayiId,
                'secret' => $secret,
            ], 600);
            $jsonOut([
                'ok' => true,
                'mod' => 'totp_kurulum',
                'secret' => $secret,
                'otpauth' => gmTotpOtpauthUri($secret, (string) ($bayi['kullanici_adi'] ?? 'bayi'), 'GaziMenu Saha'),
                'setup_token' => $setup,
                'mesaj' => 'Authenticator uygulamasına ekleyip kodu onaylayın.',
            ]);
        }
        $jsonOut(['ok' => false, 'mesaj' => 'Desteklenmeyen yöntem'], 400);
    }

    if ($islem === 'totp_onayla') {
        require_once __DIR__ . '/iki-asamali-dogrulama-helper.php';
        require_once __DIR__ . '/bayi-auth-helper.php';
        $setup = trim((string) ($body['setup_token'] ?? ''));
        $kod = trim((string) ($body['kod'] ?? ''));
        $claims = gmSignedAccessVerifyToken($setup, 'bayi_saha_totp_setup');
        if ($claims === false || (int) ($claims['bayi_id'] ?? 0) !== $bayiId) {
            $jsonOut(['ok' => false, 'mesaj' => 'Kurulum süresi doldu, yeniden başlatın'], 400);
        }
        $secret = (string) ($claims['secret'] ?? '');
        if ($secret === '' || !gmTotpVerify($secret, $kod)) {
            $jsonOut(['ok' => false, 'mesaj' => 'Kod hatalı'], 400);
        }
        gmBayiUpdateIkiAsamali($bayidb, $bayiId, GM_IKI_ASAMALI_TOTP, gmIkiAsamaliSecretSifrele($secret));
        $jsonOut(['ok' => true, 'mesaj' => 'Authenticator açıldı', 'mod' => 'totp']);
    }

    if ($islem === 'belgeler') {
        require_once __DIR__ . '/referans-kod-helper.php';
        require_once __DIR__ . '/bayi-onay-helper.php';
        $sirketTipi = (string) ($bayi['sirket_tipi'] ?? 'sirketsiz');
        $tips = gmBayiBelgeTipleri($sirketTipi);
        $st = $bayidb->prepare('SELECT * FROM bayi_belgeler WHERE bayi_id = ?');
        $st->execute([$bayiId]);
        $byTip = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $b) {
            $byTip[(string) ($b['belge_tipi'] ?? '')] = $b;
        }
        $liste = [];
        foreach ($tips as $tip) {
            $row = $byTip[$tip] ?? null;
            $durum = is_array($row) ? (string) ($row['onay_durumu'] ?? 'beklemede') : '';
            $liste[] = [
                'tip' => $tip,
                'etiket' => gmBayiBelgeTipEtiket($tip),
                'yuklendi' => is_array($row),
                'durum' => $durum,
                'durum_etiket' => is_array($row) ? gmBayiBelgeDurumEtiket($durum !== '' ? $durum : 'beklemede') : 'Yüklenmedi',
                'dosya_adi' => is_array($row) ? (string) ($row['dosya_adi'] ?? '') : '',
                'red_nedeni' => is_array($row) ? (string) ($row['red_nedeni'] ?? '') : '',
            ];
        }
        $jsonOut([
            'ok' => true,
            'sirket_tipi' => $sirketTipi,
            'sirket_etiket' => gmBayiSirketTipEtiket($sirketTipi),
            'onay_durumu' => (string) ($bayi['onay_durumu'] ?? ''),
            'yukleyebilir' => gmBayiBelgeYukleyebilirMi((string) ($bayi['onay_durumu'] ?? '')),
            'belgeler' => $liste,
        ]);
    }

    if ($islem === 'teklif_gonder') {
        require_once __DIR__ . '/bayi-teklif-helper.php';
        $son = gmBayiTeklifOlusturVeSms($db, $bayidb, $bayi, $body);
        $jsonOut($son, !empty($son['ok']) ? 200 : 400);
    }

    if ($islem === 'teklif_pdf') {
        gmBayiSahaApiTeklifPdf($db, $bayi, $body, $jsonOut);
    }

    return false;
}

/**
 * @param callable(array,int=):void $jsonOut
 */
function gmBayiSahaApiTeklifPdf(PDO $db, array $bayi, array $body, callable $jsonOut): void
{
    require_once __DIR__ . '/../panel/app/includes/paket-helper.php';
    require_once __DIR__ . '/market-helpers.php';
    $paketId = (int) ($body['paket_id'] ?? 0);
    $ay = (int) ($body['ay'] ?? 12);
    if (!in_array($ay, [1, 3, 6, 12, 24], true)) {
        $ay = 12;
    }
    $musteriAd = trim((string) ($body['musteri_adi'] ?? ''));
    $hwRaw = $body['hw'] ?? $body['hw_json'] ?? [];
    if (is_string($hwRaw)) {
        $hwRaw = json_decode($hwRaw, true);
    }
    if (!is_array($hwRaw)) {
        $hwRaw = [];
    }
    $paket_sor = $db->query('SELECT * FROM paketler');
    $paketler = array_values(array_filter(
        gmPaketSiralaListe($paket_sor->fetchAll(PDO::FETCH_ASSOC) ?: []),
        static fn (array $p): bool => !gmPaketIletisimTeklifMi($p)
    ));
    $paket = null;
    foreach ($paketler as $p) {
        if ((int) ($p['id'] ?? 0) === $paketId) {
            $paket = $p;
            break;
        }
    }
    if ($paket === null && $paketler !== []) {
        $paket = $paketler[0];
    }
    if ($paket === null) {
        $jsonOut(['ok' => false, 'mesaj' => 'Paket bulunamadı'], 400);
    }
    $aylik = function_exists('gmPaketAylikFiyat') ? gmPaketAylikFiyat($paket, 1) : (float) ($paket['fiyat'] ?? 0);
    $yillikEsik = function_exists('gmPaketYillikIndirimEsigiAy') ? gmPaketYillikIndirimEsigiAy() : 12;
    $yillikOran = function_exists('gmPaketYillikIndirimOrani') ? gmPaketYillikIndirimOrani() : 0.05;
    $paketTutar = $aylik * $ay;
    if ($ay >= $yillikEsik && $yillikOran > 0) {
        $paketTutar *= (1 - $yillikOran);
    }
    $vitrin = gmMarketVitrinPaket($db);
    $katalog = [];
    foreach ($vitrin['tum_urunler'] ?? [] as $u) {
        $uid = (int) ($u['id'] ?? 0);
        if ($uid > 0) {
            $katalog[$uid] = [
                'ad' => (string) ($u['ad'] ?? ''),
                'fiyat' => round((float) ($u['fiyat'] ?? 0), 2),
            ];
        }
    }
    $donanim = [];
    $hwToplam = 0.0;
    foreach ($hwRaw as $row) {
        if (!is_array($row)) {
            continue;
        }
        $uid = (int) ($row['id'] ?? 0);
        $adet = (int) ($row['adet'] ?? 0);
        if ($uid <= 0 || $adet <= 0 || !isset($katalog[$uid])) {
            continue;
        }
        $adet = min(99, $adet);
        $satir = $katalog[$uid]['fiyat'] * $adet;
        $hwToplam += $satir;
        $donanim[] = [
            'ad' => $katalog[$uid]['ad'],
            'adet' => $adet,
            'birim' => $katalog[$uid]['fiyat'],
            'tutar' => $satir,
        ];
    }
    $toplam = $paketTutar + $hwToplam;
    $fmt = static fn (float $n): string => number_format($n, 2, ',', '.') . ' ₺';
    $h = static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $gecerlilik = date('d.m.Y H:i', strtotime('+24 hours'));
    $teklifNo = 'GM-' . date('Ymd') . '-' . strtoupper(substr(bin2hex(random_bytes(2)), 0, 4));
    $bayiAd = trim((string) ($bayi['ad_soyad'] ?? $bayi['unvan'] ?? 'GaziMenu Bayi'));
    $paketAd = (string) ($paket['paket_adi'] ?? 'Paket');
    $html = '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><style>
body{font-family:DejaVu Sans,sans-serif;font-size:11px;color:#0f172a;margin:0;}
.top{background:#0f172a;color:#fff;padding:18px 22px;border-radius:8px;}
.brand{font-size:18px;font-weight:700;} table.items{width:100%;border-collapse:collapse;margin-top:12px;}
.items th,.items td{border-bottom:1px solid #e2e8f0;padding:8px;text-align:left;} .r{text-align:right;}
.tot td{font-weight:700;} .note{margin-top:16px;color:#64748b;font-size:9px;}
</style></head><body>';
    $html .= '<div class="top"><div class="brand">GAZİMENU</div><div>Teklif ' . $h($teklifNo) . ' · ' . $h(date('d.m.Y')) . '</div></div>';
    $html .= '<p><strong>Müşteri:</strong> ' . $h($musteriAd !== '' ? $musteriAd : '—') . '<br><strong>Bayi:</strong> ' . $h($bayiAd) . '</p>';
    $html .= '<table class="items"><thead><tr><th>Açıklama</th><th>Adet</th><th class="r">Birim</th><th class="r">Tutar</th></tr></thead><tbody>';
    $html .= '<tr><td><strong>' . $h($paketAd) . '</strong><br>' . (int) $ay . ' ay</td><td>1</td><td class="r">' . $h($fmt((float) $paketTutar)) . '</td><td class="r">' . $h($fmt((float) $paketTutar)) . '</td></tr>';
    foreach ($donanim as $d) {
        $html .= '<tr><td>' . $h((string) $d['ad']) . '</td><td>' . (int) $d['adet'] . '</td><td class="r">' . $h($fmt((float) $d['birim'])) . '</td><td class="r">' . $h($fmt((float) $d['tutar'])) . '</td></tr>';
    }
    $html .= '<tr class="tot"><td colspan="3">Toplam</td><td class="r">' . $h($fmt((float) $toplam)) . '</td></tr></tbody></table>';
    $html .= '<p class="note">Ön teklif · ' . $h($gecerlilik) . ' tarihine kadar (24 saat) geçerlidir. Fiyatlar anlık değişebilir.</p></body></html>';

    $dompdfRoot = realpath(__DIR__ . '/../dompdf');
    if ($dompdfRoot === false || !is_file($dompdfRoot . '/vendor/autoload.php')) {
        $jsonOut(['ok' => true, 'html' => $html, 'pdf_base64' => '', 'dosya' => 'teklif.html']);
    }
    require_once $dompdfRoot . '/vendor/autoload.php';
    $options = new \Dompdf\Options();
    $options->set('defaultFont', 'DejaVu Sans');
    $options->set('isRemoteEnabled', false);
    $options->set('isHtml5ParserEnabled', true);
    $dompdf = new \Dompdf\Dompdf($options);
    $dompdf->loadHtml($html, 'UTF-8');
    $dompdf->setPaper('A4', 'portrait');
    $dompdf->render();
    $slug = preg_replace('/[^a-z0-9]+/i', '-', $musteriAd !== '' ? $musteriAd : $paketAd) ?: 'teklif';
    $dosya = 'GaziMenu-Teklif-' . trim($slug, '-') . '-' . date('Ymd') . '.pdf';
    $jsonOut([
        'ok' => true,
        'pdf_base64' => base64_encode($dompdf->output()),
        'dosya' => $dosya,
        'mime' => 'application/pdf',
    ]);
}

/**
 * @param callable(array,int=):void $jsonOut
 */
function gmBayiSahaApiMarketOdemeBaslat(PDO $db, PDO $bayidb, int $bayiId, array $body, callable $jsonOut): void
{
    require_once __DIR__ . '/bayi-market-helper.php';
    require_once __DIR__ . '/sanal-pos-gateway.php';
    require_once __DIR__ . '/../panel/app/includes/panel-param-odeme-pending.php';
    require_once __DIR__ . '/../panel/app/includes/panel-param-odeme-tamamla-trait.php';
    require_once __DIR__ . '/../panel/app/includes/panel-paycell-odeme-helper.php';
    require_once __DIR__ . '/../panel/app/includes/panel-tosla-odeme-helper.php';
    require_once __DIR__ . '/../panel/app/includes/panel-paynkolay-odeme-helper.php';

    gmParamOdemeEnsureSchema($db);
    gmPanelParamOdemePendingEnsureSchema($db);
    gmBayiMarketSchemaEnsure($db);

    $fail = static function (string $mesaj) use ($jsonOut): void {
        $jsonOut(['ok' => false, 'mesaj' => $mesaj], 400);
    };

    $provider = gmSanalPosRequireConfigured($db, static function (string $durum, string $mesaj = '') use ($fail): void {
        $fail($mesaj !== '' ? $mesaj : $durum);
    });
    if ($provider === 'iban') {
        $fail('Bayi market yalnızca kredi kartı ile ödeme kabul eder.');
    }

    $isletmeId = (int) ($body['isletme_id'] ?? 0);
    $isSt = $db->prepare(
        "SELECT id, isletme_adi, isletme_email FROM isletmeler
         WHERE id = ? AND referans_bayi_id = ? AND durum != 'iptal' LIMIT 1"
    );
    $isSt->execute([$isletmeId, $bayiId]);
    $isletme = $isSt->fetch(PDO::FETCH_ASSOC);
    if (!is_array($isletme)) {
        $fail('İşletme bulunamadı veya size ait değil.');
    }
    try {
        $paket = gmBayiMarketSepetDogula($db, $body['sepet'] ?? $body['sepet_data'] ?? []);
    } catch (Throwable $e) {
        $fail($e->getMessage());
    }
    $kargo = [
        'kargo_alici' => trim((string) ($body['kargo_alici'] ?? '')),
        'kargo_telefon' => trim((string) ($body['kargo_telefon'] ?? '')),
        'kargo_email' => trim((string) ($body['kargo_email'] ?? '')),
        'kargo_il' => trim((string) ($body['kargo_il'] ?? '')),
        'kargo_ilce' => trim((string) ($body['kargo_ilce'] ?? '')),
        'kargo_adres' => trim((string) ($body['kargo_adres'] ?? '')),
        'siparis_notu' => trim((string) ($body['siparis_notu'] ?? '')),
    ];
    foreach (['kargo_alici', 'kargo_telefon', 'kargo_il', 'kargo_ilce', 'kargo_adres'] as $alan) {
        if ($kargo[$alan] === '') {
            $fail('Teslimat bilgilerini eksiksiz doldurun.');
        }
    }
    $amount = (float) $paket['odenecek_tutar'];
    if ($amount <= 0) {
        $fail('Geçersiz tutar.');
    }
    $kartGerekli = $provider !== 'paynkolay';
    $card_owner = trim((string) ($body['card_owner'] ?? ''));
    $card_no = preg_replace('/\D+/', '', (string) ($body['card_no'] ?? '')) ?? '';
    $card_month = preg_replace('/\D+/', '', (string) ($body['card_month'] ?? '')) ?? '';
    $card_year = preg_replace('/\D+/', '', (string) ($body['card_year'] ?? '')) ?? '';
    $card_cvv = preg_replace('/\D+/', '', (string) ($body['card_cvv'] ?? '')) ?? '';
    if ($kartGerekli) {
        if (strlen($card_owner) < 3) {
            $fail('Kart sahibi adı geçersiz.');
        }
        if (strlen($card_no) < 13 || strlen($card_no) > 19) {
            $fail('Kart numarası geçersiz.');
        }
        if (strlen($card_month) < 1 || (int) $card_month < 1 || (int) $card_month > 12) {
            $fail('Kart ay bilgisi geçersiz.');
        }
        if (strlen($card_year) < 2) {
            $fail('Kart yıl bilgisi geçersiz.');
        }
        if (strlen($card_cvv) < 3 || strlen($card_cvv) > 4) {
            $fail('CVV geçersiz.');
        }
        $card_month = str_pad($card_month, 2, '0', STR_PAD_LEFT);
        $card_year = gmParamNormalizeCardYear($card_year);
    }
    $phoneNorm = gmParamNormalizeTrPhone($kargo['kargo_telefon']);
    if ($phoneNorm === '') {
        $fail('Ödeme için geçerli telefon numarası gerekli.');
    }
    $host = trim((string) ($_SERVER['HTTP_HOST'] ?? 'gazimenu.com.tr'));
    $returnUrl = 'https://' . $host . '/bayi/market-odeme-sonuc.php';
    $orderId = gmBayiMarketSiparisNoUret($bayiId);
    $email = trim((string) $kargo['kargo_email']);
    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $email = 'bilgi@gazimenu.com';
    }
    $urunSayisi = count($paket['sepet']);
    $pendingBase = [
        'amount' => $amount,
        'ara_toplam' => (float) $paket['ara_toplam'],
        'kargo_ucreti' => (float) $paket['kargo_ucreti'],
        'sepet' => $paket['sepet'],
        'kargo' => $kargo,
        'isletme_id' => $isletmeId,
        'bayi_id' => $bayiId,
        'created_at' => time(),
        'echo' => 'bayi_market',
    ];
    $ok3d = static function (string $orderId, string $html, string $provider) use ($jsonOut): void {
        $jsonOut([
            'ok' => true,
            'siparis_id' => $orderId,
            'html_3d' => $html,
            'provider' => $provider,
            'kart_gerekli' => $provider !== 'paynkolay',
            'mesaj' => 'Ödeme başlatıldı.',
        ]);
    };

    if ($provider === 'tosla') {
        $orderId = gmToslaOrderId($isletmeId);
        $callbackUrl = gmToslaCallbackUrl($host, ['tip' => 'bayi_market', 'orderId' => $orderId]);
        $pay = gmToslaStart3dPayment([
            'siparis_id' => $orderId,
            'tutar' => $amount,
            'kk_sahibi' => $card_owner,
            'kk_no' => $card_no,
            'kk_sk_ay' => $card_month,
            'kk_sk_yil' => $card_year,
            'kk_cvc' => $card_cvv,
            'kk_sahibi_gsm' => $phoneNorm,
            'callback_url' => $callbackUrl,
            'taksit' => 1,
            'echo' => 'bayi_market',
            'aciklama' => 'GaziMenu bayi market',
        ], gmToslaResolveConfig($db));
        if (empty($pay['ok'])) {
            $fail((string) ($pay['message'] ?? 'Ödeme başlatılamadı.'));
        }
        $orderId = (string) ($pay['siparis_id'] ?? $orderId);
        $sid = (string) ($pay['three_d_session_id'] ?? '');
        $pendingRow = array_merge($pendingBase, [
            'siparis_id' => $orderId, 'provider' => 'tosla', 'islem_guid' => $sid, 'three_d_session_id' => $sid, 'ucd_md' => $sid, 'taksit' => 1,
        ]);
        $_SESSION['pending_bayi_market_odeme'] = $pendingRow;
        gmPanelParamOdemePendingSave($db, 'bayi_market', $orderId, $isletmeId, $amount, $pendingRow, $sid, $sid);
        $ok3d($orderId, (string) ($pay['html_3d'] ?? ''), 'tosla');
    }
    if ($provider === 'paynkolay') {
        $successUrl = gmPaynkolayCallbackUrl($host, ['tip' => 'bayi_market', 'orderId' => $orderId, 'durum' => 'ok']);
        $failUrl = gmPaynkolayCallbackUrl($host, ['tip' => 'bayi_market', 'orderId' => $orderId, 'durum' => 'hata']);
        $pay = gmPaynkolayStart3dPayment([
            'siparis_id' => $orderId, 'tutar' => $amount,
            'success_url' => $successUrl, 'fail_url' => $failUrl, 'taksit' => 1, 'isletme_id' => $isletmeId,
            'embed' => true, 'standalone' => true,
        ], gmPaynkolayResolveConfig($db));
        if (empty($pay['ok'])) {
            $fail((string) ($pay['message'] ?? 'Ödeme başlatılamadı.'));
        }
        $clientRef = (string) ($pay['client_ref_code'] ?? '');
        $orderId = (string) ($pay['siparis_id'] ?? $orderId);
        $pendingRow = array_merge($pendingBase, [
            'siparis_id' => $orderId, 'provider' => 'paynkolay', 'islem_guid' => $clientRef, 'client_ref_code' => $clientRef, 'ucd_md' => $clientRef, 'taksit' => 1,
        ]);
        $_SESSION['pending_bayi_market_odeme'] = $pendingRow;
        gmPanelParamOdemePendingSave($db, 'bayi_market', $orderId, $isletmeId, $amount, $pendingRow, $clientRef, $clientRef);
        $ok3d($orderId, (string) ($pay['html_3d'] ?? ''), 'paynkolay');
    }
    if ($provider === 'paycell') {
        $callbackUrl = gmPaycellCallbackUrl($host, ['tip' => 'bayi_market', 'orderId' => $orderId]);
        $pay = gmPaycellStart3dPayment([
            'siparis_id' => $orderId, 'tutar' => $amount, 'kk_sahibi' => $card_owner, 'kk_no' => $card_no,
            'kk_sk_ay' => $card_month, 'kk_sk_yil' => $card_year, 'kk_cvc' => $card_cvv,
            'kk_sahibi_gsm' => $phoneNorm, 'callback_url' => $callbackUrl, 'taksit' => 1,
        ], gmPaycellResolveConfig($db));
        if (empty($pay['ok'])) {
            $fail((string) ($pay['message'] ?? 'Ödeme başlatılamadı.'));
        }
        $sid = (string) ($pay['three_d_session_id'] ?? '');
        $pendingRow = array_merge($pendingBase, [
            'siparis_id' => $orderId, 'provider' => 'paycell', 'islem_guid' => $sid, 'three_d_session_id' => $sid,
            'card_token' => (string) ($pay['card_token'] ?? ''), 'msisdn' => (string) ($pay['msisdn'] ?? ''), 'ucd_md' => $sid, 'taksit' => 1,
        ]);
        $_SESSION['pending_bayi_market_odeme'] = $pendingRow;
        gmPanelParamOdemePendingSave($db, 'bayi_market', $orderId, $isletmeId, $amount, $pendingRow, $sid, $sid);
        $ok3d($orderId, (string) ($pay['html_3d'] ?? ''), 'paycell');
    }
    $param = gmParamTpWmdUcd([
        'siparis_id' => $orderId, 'tutar' => $amount, 'taksit' => 1,
        'kk_sahibi' => $card_owner, 'kk_no' => $card_no, 'kk_sk_ay' => $card_month, 'kk_sk_yil' => $card_year, 'kk_cvc' => $card_cvv,
        'kk_sahibi_gsm' => $phoneNorm, 'basarili_url' => $returnUrl, 'hata_url' => $returnUrl . '?durum=hata',
        'siparis_aciklama' => 'Bayi market (' . $urunSayisi . ' kalem)', 'ref_url' => gmParamSiteBaseUrl(),
        'data1' => $email, 'data2' => 'Bayi ID: ' . $bayiId . ' / İşletme: ' . $isletmeId, 'data4' => 'bayi_market',
    ]);
    if (empty($param['ok'])) {
        $fail((string) ($param['message'] ?? 'Ödeme başlatılamadı.'));
    }
    $pendingRow = array_merge($pendingBase, [
        'siparis_id' => $orderId, 'provider' => 'param',
        'islem_guid' => (string) ($param['islem_guid'] ?? ''), 'ucd_md' => (string) ($param['ucd_md'] ?? ''),
    ]);
    $_SESSION['pending_bayi_market_odeme'] = $pendingRow;
    gmPanelParamOdemePendingSave($db, 'bayi_market', $orderId, $isletmeId, $amount, $pendingRow, (string) ($param['islem_guid'] ?? ''), (string) ($param['ucd_md'] ?? ''));
    $ok3d($orderId, (string) ($param['html_3d'] ?? ''), 'param');
}
