<?php
ob_start();
session_start();
require_once './bayi/baglan.php';
require_once __DIR__ . '/inc/kayit-helper.php';
require_once __DIR__ . '/inc/referans-kod-helper.php';

/**
 * Türkçe karakterleri temizleyen ve URL uyumlu hale getiren fonksiyon
 */
function temizle($metin) {
    return gmKayitTemizleSlug((string) $metin);
}

require_once __DIR__ . '/inc/gm-schema.php';

// --- 1. AJAX SORGULARI (KAYIT.PHP İÇİN ANLIK KONTROLLER) ---
if (isset($_POST['islem']) && $_POST['islem'] == 'anlik_kontrol') {
    $tipParsed = gmSchemaParse($_POST, [
        'tip' => ['type' => 'enum', 'required' => true, 'values' => ['subdomain', 'username', 'email']],
    ]);
    if (!$tipParsed['ok']) {
        echo 'dolu';
        exit;
    }
    $tip = (string) $tipParsed['data']['tip'];
    $degerParsed = $tip === 'email'
        ? gmSchemaParse($_POST, ['deger' => ['type' => 'email', 'required' => true, 'max' => 190]])
        : gmSchemaParse($_POST, ['deger' => ['type' => 'slug', 'required' => true, 'max' => 40]]);
    if (!$degerParsed['ok']) {
        echo 'dolu';
        exit;
    }
    $deger = (string) $degerParsed['data']['deger'];

    if ($tip == 'subdomain') {
        $deger = temizle($deger);
        if ($deger === '') {
            echo 'dolu';
            exit;
        }
        $sorgu = $db->prepare('SELECT id FROM isletmeler WHERE subdomain_slug = ? OR kullanici_adi = ? LIMIT 1');
        $sorgu->execute([$deger, $deger]);
        if ($sorgu->rowCount() > 0) {
            echo 'dolu';
            exit;
        }
        $sorgu2 = $db->prepare('SELECT id FROM kullanicilar WHERE kullanici_adi = ? LIMIT 1');
        $sorgu2->execute([$deger]);
        echo ($sorgu2->rowCount() > 0) ? 'dolu' : 'ok';
    }
    elseif ($tip == 'username') {
        $deger = temizle($deger);
        $sorgu = $db->prepare('SELECT id FROM kullanicilar WHERE kullanici_adi = ? LIMIT 1');
        $sorgu->execute([$deger]);
        if ($sorgu->rowCount() > 0) {
            echo 'dolu';
            exit;
        }
        $sorgu2 = $db->prepare('SELECT id FROM isletmeler WHERE subdomain_slug = ? OR kullanici_adi = ? LIMIT 1');
        $sorgu2->execute([$deger, $deger]);
        echo ($sorgu2->rowCount() > 0) ? 'dolu' : 'ok';
    }
    elseif ($tip == 'email') {
        $sorgu = $db->prepare("SELECT id FROM isletmeler WHERE isletme_email = ?");
        $sorgu->execute([$deger]);
        echo ($sorgu->rowCount() > 0) ? "dolu" : "ok";
    }
    exit;
}

// --- 2. REFERANS KODU KONTROLÜ ---
if (isset($_POST['islem']) && $_POST['islem'] == 'referans_kontrol') {
    $kodParsed = gmSchemaParse($_POST, [
        'kod' => ['type' => 'string', 'required' => false, 'max' => 64, 'strip_tags' => true],
    ]);
    $kod = (string) ($kodParsed['data']['kod'] ?? '');
    echo gmReferansKodKontrolSonuc($db, $bayidb, $kod);
    exit;
}

// --- 3. KAYIT OLMA İŞLEMİ ---
if (isset($_POST['kayit_ol'])) {
    $sonuc = gmKayitIslemiCalistir($db, $bayidb, $_POST);

    if (!$sonuc['ok']) {
        $durum = $sonuc['durum'] ?? 'hata';
        $mesaj = isset($sonuc['mesaj']) ? urlencode($sonuc['mesaj']) : '';
        header('Location: /kayit?durum=' . rawurlencode($durum) . ($mesaj !== '' ? '&mesaj=' . $mesaj : ''));
        exit;
    }

    $redirect = (string) ($sonuc['redirect'] ?? '/panel/index');
    if ($redirect !== '' && !str_starts_with($redirect, '/') && !preg_match('#^https?://#i', $redirect)) {
        $redirect = '/' . ltrim($redirect, '/');
    }
    $redirect = (string) preg_replace('#^/panel/(index|paket)\.php#i', '/panel/$1', $redirect);
    header('Location: ' . $redirect);
    exit;
}

// Doğrudan /islem açılırsa veya eksik POST gelirse boş sayfa yerine kayıt formuna dön
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    header('Location: /kayit');
    exit;
}

header('Location: /kayit?durum=hata&mesaj=' . rawurlencode('Kayıt isteği eksik veya geçersiz. Lütfen tekrar deneyin.'));
exit;