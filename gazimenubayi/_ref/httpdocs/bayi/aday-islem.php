<?php
declare(strict_types=1);

ob_start();
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
require_once __DIR__ . '/baglan.php';
require_once __DIR__ . '/inc/csrf.php';
require_once dirname(__DIR__) . '/inc/bayi-onay-helper.php';
require_once dirname(__DIR__) . '/inc/bayi-saha-helper.php';

if (!isset($_SESSION['bayi_id'])) {
    header('Location: login');
    exit;
}

$bayi_id = (int) $_SESSION['bayi_id'];
$bayi_st = $bayidb->prepare('SELECT * FROM bayiler WHERE id = ?');
$bayi_st->execute([$bayi_id]);
$bayi = $bayi_st->fetch(PDO::FETCH_ASSOC);
if (!$bayi || !gmBayiTamErisimMi((string) ($bayi['onay_durumu'] ?? ''), (string) ($bayi['durum'] ?? ''))) {
    header('Location: belgeler');
    exit;
}

gmBayiSahaSchemaEnsure($bayidb);

$redirAday = static function (int $id, array $flash): void {
    $_SESSION['bayi_saha_flash'] = $flash;
    $geri = (string) ($_POST['geri'] ?? '');
    if ($geri === 'liste' || $id <= 0) {
        header('Location: ' . ($id <= 0 && $geri !== 'liste' && ($flash['ok'] ?? false) === false && (string) ($_POST['islem'] ?? '') === 'kaydet' ? 'aday-yeni' : 'adaylar'));
        exit;
    }
    header('Location: aday?id=' . $id);
    exit;
};

if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !gmBayiCsrfValidate($_POST['csrf_token'] ?? null)) {
    $redirAday((int) ($_POST['aday_id'] ?? 0), ['ok' => false, 'mesaj' => 'Güvenlik doğrulaması başarısız.']);
}

$islem = trim((string) ($_POST['islem'] ?? 'kaydet'));
$adayId = (int) ($_POST['aday_id'] ?? 0);

if ($islem === 'bolge_aktar') {
    $il = trim((string) ($_POST['il'] ?? ''));
    $ilce = trim((string) ($_POST['ilce'] ?? ''));
    $n = gmBayiSahaBolgesiniAdayaAl($bayidb, $bayi_id, $il, $ilce);
    $_SESSION['bayi_saha_flash'] = [
        'ok' => $n > 0,
        'mesaj' => $n > 0
            ? ($n . ' işletme rotanıza eklendi.')
            : 'Bu bölgede eklenecek yeni nokta yok (havuz boş veya hepsi zaten listede).',
    ];
    $qs = 'adaylar?sort=rota';
    if ($il !== '') {
        $qs .= '&il=' . rawurlencode($il);
    }
    if ($ilce !== '') {
        $qs .= '&ilce=' . rawurlencode($ilce);
    }
    header('Location: ' . $qs);
    exit;
}

if ($islem === 'kaydet') {
    $isletmeAdi = trim((string) ($_POST['isletme_adi'] ?? ''));
    if ($isletmeAdi === '') {
        $redirAday($adayId, ['ok' => false, 'mesaj' => 'İşletme adı zorunlu.']);
    }
    $fields = [
        'isletme_adi' => mb_substr($isletmeAdi, 0, 190),
        'yetkili' => mb_substr(trim((string) ($_POST['yetkili'] ?? '')), 0, 190),
        'telefon' => mb_substr(trim((string) ($_POST['telefon'] ?? '')), 0, 32),
        'email' => mb_substr(trim((string) ($_POST['email'] ?? '')), 0, 190),
        'notlar' => trim((string) ($_POST['notlar'] ?? '')),
        'adres' => trim((string) ($_POST['adres'] ?? '')),
        'il' => mb_substr(trim((string) ($_POST['il'] ?? '')), 0, 80),
        'ilce' => mb_substr(trim((string) ($_POST['ilce'] ?? '')), 0, 80),
    ];
    $latPost = isset($_POST['enlem']) && is_numeric($_POST['enlem']) ? (float) $_POST['enlem'] : null;
    $lngPost = isset($_POST['boylam']) && is_numeric($_POST['boylam']) ? (float) $_POST['boylam'] : null;
    if ($adayId > 0) {
        $aday = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
        if ($aday === null) {
            $redirAday(0, ['ok' => false, 'mesaj' => 'Aday bulunamadı.']);
        }
        if ($latPost !== null && $lngPost !== null) {
            $st = $bayidb->prepare(
                'UPDATE bayi_adaylar SET
                    isletme_adi = ?, yetkili = ?, telefon = ?, email = ?, notlar = ?,
                    adres = ?, il = ?, ilce = ?, enlem = ?, boylam = ?, konum_dogrulandi = 1,
                    konum_dogrulama_tarihi = NOW(), updated_at = NOW()
                 WHERE id = ? AND bayi_id = ?'
            );
            $st->execute([
                $fields['isletme_adi'], $fields['yetkili'], $fields['telefon'], $fields['email'],
                $fields['notlar'], $fields['adres'], $fields['il'], $fields['ilce'],
                $latPost, $lngPost, $adayId, $bayi_id,
            ]);
        } else {
            $st = $bayidb->prepare(
                'UPDATE bayi_adaylar SET
                    isletme_adi = ?, yetkili = ?, telefon = ?, email = ?, notlar = ?,
                    adres = ?, il = ?, ilce = ?, updated_at = NOW()
                 WHERE id = ? AND bayi_id = ?'
            );
            $st->execute([
                $fields['isletme_adi'], $fields['yetkili'], $fields['telefon'], $fields['email'],
                $fields['notlar'], $fields['adres'], $fields['il'], $fields['ilce'],
                $adayId, $bayi_id,
            ]);
        }
        $guncel = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
        if ($guncel) {
            gmBayiAdayZiyaretSenkron($bayidb, $guncel);
        }
        $redirAday($adayId, ['ok' => true, 'mesaj' => 'Aday güncellendi.']);
    }

    try {
        if ($latPost !== null && $lngPost !== null) {
            $st = $bayidb->prepare(
                'INSERT INTO bayi_adaylar
                 (bayi_id, durum, isletme_adi, yetkili, telefon, email, notlar, adres, il, ilce, enlem, boylam, konum_dogrulandi, konum_dogrulama_tarihi, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW(), NOW())'
            );
            $st->execute([
                $bayi_id, 'yeni', $fields['isletme_adi'], $fields['yetkili'], $fields['telefon'],
                $fields['email'], $fields['notlar'], $fields['adres'], $fields['il'], $fields['ilce'],
                $latPost, $lngPost,
            ]);
        } else {
            $st = $bayidb->prepare(
                'INSERT INTO bayi_adaylar
                 (bayi_id, durum, isletme_adi, yetkili, telefon, email, notlar, adres, il, ilce, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())'
            );
            $st->execute([
                $bayi_id, 'yeni', $fields['isletme_adi'], $fields['yetkili'], $fields['telefon'],
                $fields['email'], $fields['notlar'], $fields['adres'], $fields['il'], $fields['ilce'],
            ]);
        }
    } catch (Throwable $e) {
        $redirAday(0, ['ok' => false, 'mesaj' => 'Aday kaydedilemedi.']);
    }
    $yeniId = (int) $bayidb->lastInsertId();
    if ($yeniId <= 0) {
        $redirAday(0, ['ok' => false, 'mesaj' => 'Aday kaydedilemedi.']);
    }
    $yeniId = (int) $bayidb->lastInsertId();
    $_SESSION['bayi_saha_flash'] = ['ok' => true, 'mesaj' => 'Aday eklendi. Saha ziyaretini detaydan tamamlayın.'];
    header('Location: adaylar?yeni=' . $yeniId);
    exit;
}

$aday = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
if ($aday === null) {
    $redirAday(0, ['ok' => false, 'mesaj' => 'Aday bulunamadı.']);
}

if ($islem === 'durum') {
    $durum = trim((string) ($_POST['durum'] ?? ''));
    if (!in_array($durum, gmBayiAdayDurumlari(), true)) {
        $redirAday($adayId, ['ok' => false, 'mesaj' => 'Geçersiz durum.']);
    }
    $randevuAt = gmBayiAdayRandevuPostAl($_POST['randevu_tarihi'] ?? '');
    if ($durum === 'randevu' && $randevuAt === null) {
        $redirAday($adayId, ['ok' => false, 'mesaj' => 'Randevu için tarih ve saat girin.']);
    }
    if ($durum !== 'randevu') {
        $randevuAt = $randevuAt ?? (string) ($aday['randevu_tarihi'] ?? '');
        if ($randevuAt === '' || str_starts_with($randevuAt, '0000-00-00')) {
            $randevuAt = null;
        }
    }
    $kayip = in_array($durum, ['kayip', 'ilgilenmedi'], true)
        ? trim((string) ($_POST['kayip_nedeni'] ?? ''))
        : (string) ($aday['kayip_nedeni'] ?? '');
    $st = $bayidb->prepare(
        'UPDATE bayi_adaylar SET durum = ?, kayip_nedeni = ?, randevu_tarihi = ?, updated_at = NOW()
         WHERE id = ? AND bayi_id = ?'
    );
    $st->execute([
        $durum,
        $kayip !== '' ? $kayip : null,
        $durum === 'randevu' ? $randevuAt : ($randevuAt ?: null),
        $adayId,
        $bayi_id,
    ]);
    $mesaj = $durum === 'randevu'
        ? ('Randevu: ' . date('d.m.Y H:i', strtotime((string) $randevuAt)))
        : 'Durum güncellendi.';
    if (($_POST['geri'] ?? '') === 'liste') {
        $_SESSION['bayi_saha_flash'] = ['ok' => true, 'mesaj' => $mesaj];
        header('Location: adaylar');
        exit;
    }
    $redirAday($adayId, ['ok' => true, 'mesaj' => $mesaj]);
}

if ($islem === 'konum') {
    $adres = trim((string) ($_POST['adres'] ?? ''));
    $enlem = trim((string) ($_POST['enlem'] ?? ''));
    $boylam = trim((string) ($_POST['boylam'] ?? ''));
    $lat = is_numeric($enlem) ? (float) $enlem : null;
    $lng = is_numeric($boylam) ? (float) $boylam : null;
    if ($adres === '' || $lat === null || $lng === null) {
        $redirAday($adayId, ['ok' => false, 'mesaj' => 'Tam adres ve GPS konumu gerekli.']);
    }
    if ($lat < 35.5 || $lat > 42.4 || $lng < 25.5 || $lng > 45.2) {
        $redirAday($adayId, ['ok' => false, 'mesaj' => 'Konum Türkiye sınırları dışında görünüyor. Sahada konumu tekrar alın.']);
    }
    $st = $bayidb->prepare(
        'UPDATE bayi_adaylar SET
            adres = ?, enlem = ?, boylam = ?, konum_dogrulandi = 1, konum_dogrulama_tarihi = NOW(), updated_at = NOW()
         WHERE id = ? AND bayi_id = ?'
    );
    $st->execute([$adres, $lat, $lng, $adayId, $bayi_id]);
    $guncel = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
    if ($guncel) {
        gmBayiAdayZiyaretSenkron($bayidb, $guncel);
    }
    $redirAday($adayId, ['ok' => true, 'mesaj' => 'Konum ve adres doğrulandı.']);
}

if ($islem === 'foto_yukle') {
    $files = $_FILES['fotolar'] ?? null;
    if (!is_array($files) || empty($files['name'])) {
        $redirAday($adayId, ['ok' => false, 'mesaj' => 'Fotoğraf seçin.']);
    }
    $names = $files['name'];
    $okSay = 0;
    $hata = '';
    if (!is_array($names)) {
        $one = [
            'name' => $files['name'],
            'type' => $files['type'] ?? '',
            'tmp_name' => $files['tmp_name'] ?? '',
            'error' => $files['error'] ?? UPLOAD_ERR_NO_FILE,
            'size' => $files['size'] ?? 0,
        ];
        $r = gmBayiSahaDosyaKaydet($bayidb, $bayi_id, $adayId, $one, 'foto');
        if ($r['ok']) {
            $okSay = 1;
        } else {
            $hata = $r['mesaj'];
        }
    } else {
        $n = count($names);
        for ($i = 0; $i < $n; $i++) {
            $one = [
                'name' => $files['name'][$i] ?? '',
                'type' => $files['type'][$i] ?? '',
                'tmp_name' => $files['tmp_name'][$i] ?? '',
                'error' => $files['error'][$i] ?? UPLOAD_ERR_NO_FILE,
                'size' => $files['size'][$i] ?? 0,
            ];
            $r = gmBayiSahaDosyaKaydet($bayidb, $bayi_id, $adayId, $one, 'foto');
            if ($r['ok']) {
                $okSay++;
            } elseif ($hata === '') {
                $hata = $r['mesaj'];
            }
        }
    }
    $guncel = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
    if ($guncel) {
        gmBayiAdayZiyaretSenkron($bayidb, $guncel);
    }
    if ($okSay === 0) {
        $redirAday($adayId, ['ok' => false, 'mesaj' => $hata !== '' ? $hata : 'Fotoğraf yüklenemedi.']);
    }
    $redirAday($adayId, ['ok' => true, 'mesaj' => $okSay . ' fotoğraf yüklendi.']);
}

if ($islem === 'belge_yukle') {
    $tip = trim((string) ($_POST['belge_tipi'] ?? 'diger'));
    if (!array_key_exists($tip, gmBayiSahaBelgeTipleri())) {
        $tip = 'diger';
    }
    $file = $_FILES['belge'] ?? null;
    if (!is_array($file)) {
        $redirAday($adayId, ['ok' => false, 'mesaj' => 'Belge seçin.']);
    }
    $r = gmBayiSahaDosyaKaydet($bayidb, $bayi_id, $adayId, $file, 'belge', $tip);
    $guncel = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
    if ($guncel) {
        gmBayiAdayZiyaretSenkron($bayidb, $guncel);
    }
    $redirAday($adayId, $r['ok']
        ? ['ok' => true, 'mesaj' => 'Belge yüklendi.']
        : ['ok' => false, 'mesaj' => $r['mesaj']]);
}

if ($islem === 'dosya_sil') {
    $dosyaId = (int) ($_POST['dosya_id'] ?? 0);
    gmBayiSahaDosyaSil($bayidb, $bayi_id, $dosyaId);
    $guncel = gmBayiAdayGetir($bayidb, $bayi_id, $adayId);
    if ($guncel) {
        gmBayiAdayZiyaretSenkron($bayidb, $guncel);
    }
    $redirAday($adayId, ['ok' => true, 'mesaj' => 'Dosya silindi.']);
}

$redirAday($adayId, ['ok' => false, 'mesaj' => 'Bilinmeyen işlem.']);
