<?php
declare(strict_types=1);

require_once __DIR__ . '/gm-client-ip.php';
require_once __DIR__ . '/gm-schema.php';
require_once __DIR__ . '/referans-kod-helper.php';
require_once __DIR__ . '/../panel/app/includes/fatura-bilgi-helpers.php';

if (!function_exists('gmKayitOnaylariEnsure')) {
    function gmKayitOnaylariEnsure(PDO $db): void
    {
        static $done = false;
        if ($done) {
            return;
        }
        $done = true;

        $check = $db->query("SHOW TABLES LIKE 'isletme_kayit_onaylari'");
        if ($check && $check->fetch(PDO::FETCH_NUM)) {
            return;
        }

        $sqlFile = dirname(__DIR__) . '/panel/docs/migrations/isletme_kayit_onaylari.sql';
        if (!is_file($sqlFile)) {
            throw new RuntimeException('isletme_kayit_onaylari migration dosyası bulunamadı.');
        }
        $sql = (string) file_get_contents($sqlFile);
        $db->exec($sql);
    }
}

if (!function_exists('gmKayitClientUserAgent')) {
    function gmKayitClientUserAgent(): string
    {
        $ua = trim((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''));

        return $ua === '' ? '-' : mb_substr($ua, 0, 512);
    }
}

if (!function_exists('gmKayitBelgeSurum')) {
    function gmKayitBelgeSurum(string $dosyaYolu): string
    {
        if (!is_file($dosyaYolu)) {
            return date('Y-m-d');
        }

        return date('Y-m-d H:i:s', (int) filemtime($dosyaYolu));
    }
}

/**
 * @return array{ok:bool, mesaj:string, alan?:string, post?:array}
 */
if (!function_exists('gmKayitPostDogrula')) {
    function gmKayitPostDogrula(PDO $db, array $post): array
    {
        $parsed = gmSchemaParse($post, [
            'ad_soyad' => ['type' => 'string', 'required' => true, 'min' => 2, 'max' => 120, 'strip_tags' => true],
            'isletme_adi' => ['type' => 'string', 'required' => true, 'min' => 2, 'max' => 160, 'strip_tags' => true],
            'subdomain_slug' => ['type' => 'slug', 'required' => true, 'max' => 40],
            'kullanici_adi' => ['type' => 'slug', 'required' => false, 'max' => 40],
            'isletme_email' => ['type' => 'email', 'required' => true, 'max' => 190],
            'sifre' => ['type' => 'password', 'required' => true, 'min' => 6, 'max' => 256],
            'unvan' => ['type' => 'string', 'required' => true, 'min' => 2, 'max' => 160, 'strip_tags' => true],
            'telefon' => ['type' => 'phone', 'required' => true],
            'il' => ['type' => 'string', 'required' => true, 'min' => 2, 'max' => 80, 'strip_tags' => true],
            'ilce' => ['type' => 'string', 'required' => true, 'min' => 2, 'max' => 80, 'strip_tags' => true],
            'adres' => ['type' => 'string', 'required' => true, 'min' => 5, 'max' => 500, 'strip_tags' => true],
            'fatura_tipi' => ['type' => 'enum', 'required' => false, 'values' => ['bireysel', 'kurumsal'], 'default' => 'bireysel'],
            'tc_no' => ['type' => 'string', 'required' => false, 'max' => 20, 'strip_tags' => true],
            'vergi_no' => ['type' => 'string', 'required' => false, 'max' => 20, 'strip_tags' => true],
            'vergi_dairesi' => ['type' => 'string', 'required' => false, 'max' => 80, 'strip_tags' => true],
            'paket_id' => ['type' => 'int', 'required' => true, 'min' => 1, 'max' => 999999],
            'referans_kodu' => ['type' => 'string', 'required' => false, 'max' => 40, 'strip_tags' => true],
        ]);
        if (!$parsed['ok']) {
            $alan = (string) (array_key_first($parsed['errors']) ?? '');

            return ['ok' => false, 'mesaj' => $parsed['first'] !== '' ? $parsed['first'] : 'Lütfen formu kontrol edin.', 'alan' => $alan];
        }
        foreach ($parsed['data'] as $key => $value) {
            $post[$key] = $value;
        }

        $zorunlu = ['ad_soyad', 'isletme_adi', 'subdomain_slug', 'isletme_email', 'sifre', 'unvan', 'telefon', 'il', 'ilce', 'adres'];
        $sahaHizli = !empty($post['saha_hizli']);
        if ($sahaHizli && trim((string) ($post['unvan'] ?? '')) === '') {
            $post['unvan'] = trim((string) ($post['isletme_adi'] ?? ''));
        }
        foreach ($zorunlu as $alan) {
            if (trim((string) ($post[$alan] ?? '')) === '') {
                return ['ok' => false, 'mesaj' => 'Lütfen tüm zorunlu alanları doldurun.', 'alan' => $alan];
            }
        }

        if (empty($post['onay_kvkk']) || empty($post['onay_sozlesme'])) {
            return ['ok' => false, 'mesaj' => 'KVKK ve Mesafeli Satış Sözleşmesi onayı zorunludur.', 'alan' => 'onay'];
        }

        $email = trim((string) $post['isletme_email']);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return ['ok' => false, 'mesaj' => 'Geçerli bir e-posta adresi girin.', 'alan' => 'isletme_email'];
        }

        $sifre = trim((string) $post['sifre']);
        if (strlen($sifre) < 6) {
            return ['ok' => false, 'mesaj' => 'Şifre en az 6 karakter olmalıdır.', 'alan' => 'sifre'];
        }
        if (array_key_exists('sifre_tekrar', $post) && $sifre !== trim((string) $post['sifre_tekrar'])) {
            return ['ok' => false, 'mesaj' => 'Şifreler eşleşmiyor.', 'alan' => 'sifre_tekrar'];
        }

        $tel = preg_replace('/\D+/', '', (string) $post['telefon']);
        if (strlen($tel) < 10 || strlen($tel) > 11) {
            return ['ok' => false, 'mesaj' => 'Geçerli bir telefon numarası girin.', 'alan' => 'telefon'];
        }

        $faturaTipi = ($post['fatura_tipi'] ?? 'bireysel') === 'kurumsal' ? 'kurumsal' : 'bireysel';
        if ($faturaTipi === 'bireysel') {
            $tc = preg_replace('/\D+/', '', (string) ($post['tc_no'] ?? ''));
            if (strlen($tc) !== 11) {
                return ['ok' => false, 'mesaj' => 'TC Kimlik No 11 haneli olmalıdır.', 'alan' => 'tc_no'];
            }
        } else {
            if (trim((string) ($post['vergi_no'] ?? '')) === '') {
                return ['ok' => false, 'mesaj' => 'Vergi numarası zorunludur.', 'alan' => 'vergi_no'];
            }
            if (trim((string) ($post['vergi_dairesi'] ?? '')) === '') {
                return ['ok' => false, 'mesaj' => 'Vergi dairesi zorunludur.', 'alan' => 'vergi_dairesi'];
            }
        }

        $subdomain = gmKayitTemizleSlug((string) $post['subdomain_slug']);
        // Menü linki = panel giriş kullanıcı adı (anlık senkron)
        $kullaniciAdiHam = trim((string) ($post['kullanici_adi'] ?? ''));
        $kullaniciAdi = gmKayitTemizleSlug($kullaniciAdiHam !== '' ? $kullaniciAdiHam : $subdomain);
        if ($kullaniciAdi === '' || $kullaniciAdi !== $subdomain) {
            $kullaniciAdi = $subdomain;
        }

        if ($subdomain === '' || $kullaniciAdi === '') {
            return ['ok' => false, 'mesaj' => 'Geçersiz menü linki / kullanıcı adı.', 'alan' => 'subdomain_slug'];
        }

        $hubHelper = dirname(__DIR__) . '/panel/app/includes/hub-helpers.php';
        if (is_file($hubHelper)) {
            require_once $hubHelper;
            if (function_exists('gmHubIsReservedSlug') && gmHubIsReservedSlug($subdomain)) {
                return ['ok' => false, 'mesaj' => 'Bu menü linki sistem tarafından ayrılmıştır.', 'alan' => 'subdomain_slug'];
            }
        }

        $kontrol = $db->prepare('SELECT id FROM isletmeler WHERE subdomain_slug = ? OR isletme_email = ? LIMIT 1');
        $kontrol->execute([$subdomain, $email]);
        if ($kontrol->fetch(PDO::FETCH_ASSOC)) {
            return ['ok' => false, 'mesaj' => 'Bu e-posta veya menü linki zaten kayıtlı.', 'alan' => 'mukerrer'];
        }

        $kullaniciKontrol = $db->prepare('SELECT id FROM kullanicilar WHERE kullanici_adi = ? LIMIT 1');
        $kullaniciKontrol->execute([$kullaniciAdi]);
        if ($kullaniciKontrol->fetch(PDO::FETCH_ASSOC)) {
            return ['ok' => false, 'mesaj' => 'Bu kullanıcı adı zaten alınmış.', 'alan' => 'kullanici_adi'];
        }

        $paketId = (int) ($post['paket_id'] ?? 0);
        if ($paketId <= 0) {
            return ['ok' => false, 'mesaj' => 'Lütfen bir paket seçin.', 'alan' => 'paket_id'];
        }
        require_once dirname(__DIR__) . '/panel/app/includes/paket-helper.php';
        $paketKontrol = $db->prepare('SELECT * FROM paketler WHERE id = ? LIMIT 1');
        $paketKontrol->execute([$paketId]);
        $paketRow = $paketKontrol->fetch(PDO::FETCH_ASSOC);
        if (!is_array($paketRow) || gmPaketIletisimTeklifMi($paketRow)) {
            return ['ok' => false, 'mesaj' => 'Seçilen paket online kayıt için uygun değil. Lütfen Standart veya Profesyonel paketi seçin.', 'alan' => 'paket_id'];
        }

        return ['ok' => true, 'mesaj' => '', 'post' => $post];
    }
}

if (!function_exists('gmKayitTemizleSlug')) {
    function gmKayitTemizleSlug(string $metin): string
    {
        $metin = str_replace(
            ['ı', 'ğ', 'ü', 'ş', 'ö', 'ç', 'İ', 'Ğ', 'Ü', 'Ş', 'Ö', 'Ç', ' '],
            ['i', 'g', 'u', 's', 'o', 'c', 'i', 'g', 'u', 's', 'o', 'c', ''],
            $metin
        );
        $metin = preg_replace('/[^A-Za-z0-9-]/', '', $metin) ?? '';

        return strtolower($metin);
    }
}

if (!function_exists('gmKayitFaturaKaydet')) {
    function gmKayitFaturaKaydet(PDO $db, int $isletmeId, array $post): bool
    {
        gmEnsureInvoiceProfileColumns($db);

        $faturaTipi = ($post['fatura_tipi'] ?? 'bireysel') === 'kurumsal' ? 'kurumsal' : 'bireysel';
        $aktifTip = $faturaTipi === 'kurumsal' ? 'kurumsal' : 'sahis';

        $telefon = preg_replace('/\D+/', '', (string) ($post['telefon'] ?? ''));
        $il = trim((string) $post['il']);
        $ilce = trim((string) $post['ilce']);
        $adres = trim((string) $post['adres']);
        $unvan = trim((string) $post['unvan']);

        $kurumsal = ['unvan' => '', 'vd' => '', 'vno' => '', 'adres' => '', 'il' => '', 'ilce' => ''];
        $sahis = ['ad_soyad' => '', 'tc' => '', 'adres' => '', 'il' => '', 'ilce' => ''];

        if ($faturaTipi === 'kurumsal') {
            $kurumsal = [
                'unvan' => $unvan,
                'vd' => trim((string) ($post['vergi_dairesi'] ?? '')),
                'vno' => trim((string) ($post['vergi_no'] ?? '')),
                'adres' => $adres,
                'il' => $il,
                'ilce' => $ilce,
            ];
        } else {
            $sahis = [
                'ad_soyad' => $unvan,
                'tc' => substr(preg_replace('/\D+/', '', (string) ($post['tc_no'] ?? '')), 0, 11),
                'adres' => $adres,
                'il' => $il,
                'ilce' => $ilce,
            ];
        }

        $eff = gmInvoiceEffectiveFromProfiles($aktifTip, $kurumsal, $sahis);

        $stmt = $db->prepare(
            'INSERT INTO isletme_fatura_bilgileri (
              isletme_id,
              kurumsal_unvan, kurumsal_vergi_dairesi, kurumsal_vergi_no, kurumsal_adres, kurumsal_il, kurumsal_ilce,
              sahis_ad_soyad, sahis_tc, sahis_adres, sahis_il, sahis_ilce,
              fatura_aktif_tip,
              unvan, vergi_dairesi, vergi_no, adres, il, ilce, telefon
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        );

        return $stmt->execute([
            $isletmeId,
            $kurumsal['unvan'],
            $kurumsal['vd'],
            $kurumsal['vno'],
            $kurumsal['adres'],
            $kurumsal['il'],
            $kurumsal['ilce'],
            $sahis['ad_soyad'],
            $sahis['tc'],
            $sahis['adres'],
            $sahis['il'],
            $sahis['ilce'],
            $aktifTip,
            $eff['unvan'],
            $eff['vergi_dairesi'],
            $eff['vergi_no'],
            $eff['adres'],
            $eff['il'],
            $eff['ilce'],
            $telefon,
        ]);
    }
}

if (!function_exists('gmKayitBelgeHtml')) {
    function gmKayitBelgeHtml(string $belgePhpDosyasi, string $baslik): string
    {
        ob_start();
        include $belgePhpDosyasi;
        $govde = (string) ob_get_clean();

        return '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>'
            . htmlspecialchars($baslik, ENT_QUOTES, 'UTF-8')
            . '</title><style>body{font-family:"DejaVu Sans",sans-serif;font-size:11px;color:#0f172a;line-height:1.5;padding:24px;} h2,h3{color:#312e81;}</style></head><body>'
            . $govde
            . '</body></html>';
    }
}

/**
 * @return array{ok:bool, path?:string, bytes?:string, message?:string}
 */
if (!function_exists('gmKayitBelgePdfUret')) {
    function gmKayitBelgePdfUret(string $html, string $kayitDosyaAdi): array
    {
        $dompdfRoot = realpath(dirname(__DIR__) . '/dompdf');
        if ($dompdfRoot === false || !is_file($dompdfRoot . '/vendor/autoload.php')) {
            return ['ok' => false, 'message' => 'PDF kütüphanesi bulunamadı.'];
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
        $bytes = $dompdf->output();

        $dir = dirname(__DIR__) . '/storage/kayit-onaylari';
        if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
            return ['ok' => false, 'message' => 'PDF depolama klasörü oluşturulamadı.'];
        }

        $altDir = $dir . '/' . dirname($kayitDosyaAdi);
        if (!is_dir($altDir) && !mkdir($altDir, 0755, true) && !is_dir($altDir)) {
            return ['ok' => false, 'message' => 'PDF alt klasörü oluşturulamadı.'];
        }

        $tamYol = $dir . '/' . $kayitDosyaAdi;
        if (file_put_contents($tamYol, $bytes) === false) {
            return ['ok' => false, 'message' => 'PDF dosyası yazılamadı.'];
        }

        return ['ok' => true, 'path' => $tamYol, 'bytes' => $bytes];
    }
}

if (!function_exists('gmKayitOnayLogla')) {
    /**
     * @param array<string, array{path:string, surum:string}> $belgeler
     */
    function gmKayitOnayLogla(PDO $db, int $isletmeId, array $belgeler, string $ip, string $userAgent, string $onayZamani): void
    {
        gmKayitOnaylariEnsure($db);
        $stmt = $db->prepare(
            'INSERT INTO isletme_kayit_onaylari (isletme_id, belge_tipi, onay_tarihi, ip_adresi, user_agent, belge_surum, pdf_yolu)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );

        foreach ($belgeler as $tip => $meta) {
            $dbTip = $tip === 'kvkk' ? 'kvkk' : 'mesafeli_satis';
            $pdfYolu = trim((string) ($meta['path'] ?? ''));
            $stmt->execute([
                $isletmeId,
                $dbTip,
                $onayZamani,
                $ip,
                $userAgent,
                $meta['surum'],
                $pdfYolu !== '' ? $pdfYolu : null,
            ]);
        }
    }
}

/**
 * Kayıt işlemi: işletme + kullanıcı + fatura + onay log + e-posta.
 *
 * @param array{oturum_ac?:bool, zorla_bayi_id?:int, deneme_gun?:int} $opts
 * @return array{ok:bool, redirect?:string, mesaj?:string, durum?:string, isletme_id?:int, kullanici_adi?:string, subdomain?:string}
 */
if (!function_exists('gmKayitIslemiCalistir')) {
    function gmKayitIslemiCalistir(PDO $db, PDO $bayidb, array $post, array $opts = []): array
    {
        $oturumAc = ($opts['oturum_ac'] ?? true) !== false;
        $zorlaBayiId = (int) ($opts['zorla_bayi_id'] ?? 0);
        $denemeGun = max(1, (int) ($opts['deneme_gun'] ?? 10));
        $duzSifre = '';
        if ($zorlaBayiId > 0) {
            require_once __DIR__ . '/bayi-bildirim-helper.php';
            $duzSifre = gmBayiIsletmeSifreUret();
            $post['sifre'] = $duzSifre;
            $post['sifre_tekrar'] = $duzSifre;
        }

        $dogrulama = gmKayitPostDogrula($db, $post);
        if (!$dogrulama['ok']) {
            $durum = 'hata';
            if (($dogrulama['alan'] ?? '') === 'onay') {
                $durum = 'onay_eksik';
            } elseif (($dogrulama['alan'] ?? '') === 'mukerrer') {
                $durum = 'mukerrer_kayit';
            } elseif (in_array($dogrulama['alan'] ?? '', ['tc_no', 'vergi_no', 'vergi_dairesi', 'telefon'], true)) {
                $durum = 'fatura_eksik';
            }

            return ['ok' => false, 'durum' => $durum, 'mesaj' => $dogrulama['mesaj']];
        }
        if (isset($dogrulama['post']) && is_array($dogrulama['post'])) {
            $post = $dogrulama['post'];
        }

        $isletmeAdi = htmlspecialchars(trim((string) $post['isletme_adi']), ENT_QUOTES, 'UTF-8');
        $adSoyad = htmlspecialchars(trim((string) ($post['ad_soyad'] ?? '')), ENT_QUOTES, 'UTF-8');
        if ($adSoyad === '') {
            $adSoyad = $isletmeAdi;
        }
        $subdomain = gmKayitTemizleSlug((string) $post['subdomain_slug']);
        $kullaniciAdi = $subdomain;
        $isletmeEmail = trim((string) $post['isletme_email']);
        $sifreHash = password_hash(trim((string) ($duzSifre !== '' ? $duzSifre : $post['sifre'])), PASSWORD_DEFAULT);
        $paketId = (int) ($post['paket_id'] ?? 0);
        $referansKodu = trim((string) ($post['referans_kodu'] ?? ''));

        $bayiId = 0;
        $referansIsletmeId = 0;
        $isFree = false;
        $paketBitis = date('Y-m-d H:i:s');
        $referansTip = 'yok';

        if ($zorlaBayiId > 0) {
            $bayiChk = $bayidb->prepare(
                "SELECT id FROM bayiler WHERE id = ? AND durum = 'aktif' AND onay_durumu = 'onaylandi' LIMIT 1"
            );
            $bayiChk->execute([$zorlaBayiId]);
            if (!$bayiChk->fetch(PDO::FETCH_ASSOC)) {
                return ['ok' => false, 'durum' => 'hata', 'mesaj' => 'Bayi hesabı kayıt için uygun değil.'];
            }
            $bayiId = $zorlaBayiId;
            $isFree = true;
            $paketBitis = date('Y-m-d H:i:s', strtotime('+' . $denemeGun . ' days'));
            $referansTip = 'bayi';
        } elseif ($referansKodu !== '') {
            $coz = gmReferansKodCoz($db, $bayidb, $referansKodu);
            $referansTip = $coz['type'];
            if ($coz['type'] === 'bayi') {
                $bayiId = $coz['id'];
                $isFree = true;
                $paketBitis = date('Y-m-d H:i:s', strtotime('+10 days'));
            } elseif ($coz['type'] === 'isletme') {
                $referansIsletmeId = $coz['id'];
            }
        }

        $yeniDavetKodu = gmIsletmeDavetKoduUret($db, $isletmeAdi);

        $ip = gmClientIp();
        $userAgent = gmKayitClientUserAgent();
        $onayZamani = date('Y-m-d H:i:s');

        $belgeKok = dirname(__DIR__) . '/belge';
        $kvkkDosya = $belgeKok . '/kvkk.php';
        $sozDosya = $belgeKok . '/sozlesme.php';
        $ts = date('YmdHis');

        gmEnsureInvoiceProfileColumns($db);
        if (function_exists('gmEnsureIsletmeReferansOdulSchema')) {
            require_once __DIR__ . '/referans-kod-helper.php';
            gmEnsureIsletmeReferansOdulSchema($db);
        }

        try {
            $db->beginTransaction();

            $isletmeEkle = $db->prepare(
                "INSERT INTO isletmeler SET
                    isletme_adi = ?,
                    isletme_email = ?,
                    kullanici_adi = ?,
                    subdomain_slug = ?,
                    paket_id = ?,
                    referans_bayi_id = ?,
                    referans_isletme_id = ?,
                    davet_kodu = ?,
                    paket_bitis_tarihi = ?,
                    durum = 'aktif'"
            );
            $isletmeEkle->execute([
                $isletmeAdi,
                $isletmeEmail,
                $kullaniciAdi,
                $subdomain,
                $paketId,
                $bayiId,
                $referansIsletmeId,
                $yeniDavetKodu,
                $paketBitis,
            ]);
            $yeniIsletmeId = (int) $db->lastInsertId();
            $telHam = preg_replace('/\D+/', '', (string) ($post['telefon'] ?? '')) ?? '';
            if ($telHam !== '') {
                try {
                    $db->prepare('UPDATE isletmeler SET whatsapp = ? WHERE id = ?')->execute([$telHam, $yeniIsletmeId]);
                } catch (Throwable $e) {
                    // whatsapp kolonu yoksa kayıt düşmesin
                }
            }

            $kullaniciEkle = $db->prepare(
                "INSERT INTO kullanicilar SET
                    isletme_id = ?,
                    ad_soyad = ?,
                    kullanici_adi = ?,
                    sifre = ?,
                    rol = 'admin',
                    durum = 1"
            );
            $kullaniciEkle->execute([$yeniIsletmeId, $adSoyad, $kullaniciAdi, $sifreHash]);
            $yeniKullaniciId = (int) $db->lastInsertId();

            if (!gmKayitFaturaKaydet($db, $yeniIsletmeId, $post)) {
                throw new RuntimeException('Fatura bilgileri kaydedilemedi.');
            }

            $db->commit();

            if ($referansIsletmeId > 0) {
                $zincirHelper = dirname(__DIR__) . '/panel/app/includes/zincir-helpers.php';
                if (is_file($zincirHelper)) {
                    require_once $zincirHelper;
                    gmZincirSubeKayitSonrasiBagla($db, $referansIsletmeId, $yeniIsletmeId, $isletmeAdi);
                }
            }
        } catch (Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            error_log('kayit islem: ' . $e->getMessage());

            $mesaj = 'Kayıt sırasında bir hata oluştu.';
            if (function_exists('gm_app_debug') && gm_app_debug()) {
                $mesaj .= ' (' . $e->getMessage() . ')';
            }

            return ['ok' => false, 'durum' => 'hata', 'mesaj' => $mesaj];
        }

        $pdfMeta = [
            'kvkk' => ['path' => '', 'surum' => gmKayitBelgeSurum($kvkkDosya)],
            'mesafeli_satis' => ['path' => '', 'surum' => gmKayitBelgeSurum($sozDosya)],
        ];
        $ekler = [];

        $kvkkHtml = gmKayitBelgeHtml($kvkkDosya, 'KVKK Aydınlatma Metni');
        $kvkkPdf = gmKayitBelgePdfUret($kvkkHtml, $yeniIsletmeId . '/kvkk_' . $ts . '.pdf');
        if ($kvkkPdf['ok']) {
            $pdfMeta['kvkk']['path'] = $kvkkPdf['path'];
            $ekler[] = ['string' => $kvkkPdf['bytes'], 'name' => 'KVKK-Aydinlatma-Metni.pdf'];
        } else {
            error_log('kayit kvkk pdf: ' . ($kvkkPdf['message'] ?? 'bilinmiyor'));
        }

        $sozHtml = gmKayitBelgeHtml($sozDosya, 'Mesafeli Satış Sözleşmesi');
        $sozPdf = gmKayitBelgePdfUret($sozHtml, $yeniIsletmeId . '/mesafeli_satis_' . $ts . '.pdf');
        if ($sozPdf['ok']) {
            $pdfMeta['mesafeli_satis']['path'] = $sozPdf['path'];
            $ekler[] = ['string' => $sozPdf['bytes'], 'name' => 'Mesafeli-Satis-Sozlesmesi.pdf'];
        } else {
            error_log('kayit sozlesme pdf: ' . ($sozPdf['message'] ?? 'bilinmiyor'));
        }

        try {
            gmKayitOnayLogla($db, $yeniIsletmeId, $pdfMeta, $ip, $userAgent, $onayZamani);
        } catch (Throwable $e) {
            error_log('kayit onay log: ' . $e->getMessage());
        }

        $mailOk = false;
        $mailMesaj = '';
        require_once __DIR__ . '/../panel/app/includes/mail-helper.php';
        if ($ekler !== []) {
            $mailSonuc = gmKayitOnayEpostasiGonder(
                $db,
                $isletmeEmail,
                $isletmeAdi,
                $onayZamani,
                $ip,
                $ekler,
                $duzSifre !== '' ? [
                    'kullanici_adi' => $kullaniciAdi,
                    'sifre' => $duzSifre,
                    'panel_url' => 'https://gazimenu.com.tr/panel/giris',
                ] : null
            );
            $mailOk = !empty($mailSonuc['ok']);
            $mailMesaj = (string) ($mailSonuc['message'] ?? '');
            if (!$mailOk) {
                error_log('kayit onay mail: ' . $mailMesaj);
            }
        }

        if ($oturumAc) {
            if (function_exists('gmSessionStart')) {
                gmSessionStart();
            } elseif (session_status() === PHP_SESSION_NONE) {
                session_start();
            }

            $_SESSION['isletme_id'] = $yeniIsletmeId;
            $_SESSION['kullanici_id'] = $yeniKullaniciId;
            $_SESSION['ad_soyad'] = $adSoyad;
            $_SESSION['rol'] = 'admin';
            $_SESSION['subdomain'] = $subdomain;
        }

        $redirect = $isFree
            ? '/panel/index?durum=hosgeldin'
            : '/panel/paket?durum=paket_al';

        return [
            'ok' => true,
            'redirect' => $redirect,
            'isletme_id' => $yeniIsletmeId,
            'kullanici_adi' => $kullaniciAdi,
            'subdomain' => $subdomain,
            'isletme_adi' => $isletmeAdi,
            'deneme_bitis' => $paketBitis,
            'referans_tip' => $referansTip,
            'mail_ok' => $mailOk,
            'mail_mesaj' => $mailMesaj,
        ];
    }
}
