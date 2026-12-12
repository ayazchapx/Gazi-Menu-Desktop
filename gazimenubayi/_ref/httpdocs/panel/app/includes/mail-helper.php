<?php
declare(strict_types=1);

use PHPMailer\PHPMailer\Exception as MailException;
use PHPMailer\PHPMailer\PHPMailer;

/**
 * genel_ayarlar satırı (SMTP + site bilgileri).
 */
function gmGenelAyarlarGetir(PDO $db): ?array
{
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    require_once __DIR__ . '/genel-ayarlar-helper.php';
    $row = gmGenelAyarlarEnsure($db);
    $cache = $row !== [] ? $row : null;

    return $cache;
}

/**
 * Port + şifreleme uyumu (465=SSL, 587=TLS). Yanlış kombinasyon PHPMailer'da takılmaya yol açar.
 *
 * @return array{secure:string, port:int} secure: ssl|tls|''
 */
function gmMailSmtpSecureForPort(int $port, string $encryption): array
{
    $encryption = strtolower(trim($encryption));
    if ($port === 465) {
        return ['secure' => 'ssl', 'port' => 465];
    }
    if ($port === 587) {
        return ['secure' => 'tls', 'port' => 587];
    }
    if ($encryption === 'ssl') {
        return ['secure' => 'ssl', 'port' => $port];
    }
    if ($encryption === 'tls') {
        return ['secure' => 'tls', 'port' => $port];
    }

    return ['secure' => '', 'port' => $port];
}

/**
 * E-posta adresini maskele (ör. a***@ornek.com).
 */
function gmEpostaMaskele(string $email): string
{
    $email = trim($email);
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        return '***@***';
    }
    [$local, $domain] = explode('@', $email, 2);
    $len = strlen($local);
    if ($len <= 1) {
        $masked = $local . '***';
    } elseif ($len <= 3) {
        $masked = $local[0] . '***';
    } else {
        $masked = substr($local, 0, 2) . str_repeat('*', min(4, $len - 3)) . substr($local, -1);
    }

    return $masked . '@' . $domain;
}

/**
 * SMTP üzerinden HTML e-posta gönderir.
 *
 * @return array{ok:bool, message:string}
 */
/**
 * @param list<array{path?:string,name?:string,string?:string}> $attachments path veya string (binary) ile ek
 */
function gmMailGonder(PDO $db, string $to, string $subject, string $htmlBody, ?string $textBody = null, array $attachments = []): array
{
    $to = trim($to);
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return ['ok' => false, 'message' => 'Geçersiz alıcı e-postası.'];
    }

    $ayar = gmGenelAyarlarGetir($db);
    if ($ayar === null) {
        return ['ok' => false, 'message' => 'Sistem e-posta ayarları bulunamadı.'];
    }

    $host = trim((string) ($ayar['smtp_host'] ?? ''));
    $port = (int) preg_replace('/\D+/', '', (string) ($ayar['smtp_port'] ?? '0'));
    $user = trim((string) ($ayar['smtp_user'] ?? ''));
    $pass = (string) ($ayar['smtp_pass'] ?? '');
    $encryption = strtolower(trim((string) ($ayar['smtp_encryption'] ?? 'tls')));
    $smtpSecure = gmMailSmtpSecureForPort($port, $encryption);
    $port = (int) $smtpSecure['port'];

    if ($host === '' || $port <= 0 || $user === '') {
        return ['ok' => false, 'message' => 'SMTP yapılandırması eksik. Yönetici panelinden e-posta ayarlarını tamamlayın.'];
    }

    $fromEmail = trim((string) ($ayar['site_email'] ?? ''));
    if ($fromEmail === '' || !filter_var($fromEmail, FILTER_VALIDATE_EMAIL)) {
        $fromEmail = $user;
    }
    $fromName = trim((string) ($ayar['site_title'] ?? 'GaziMenu'));

    $autoload = dirname(__DIR__, 2) . '/vendor/autoload.php';
    if (!is_file($autoload)) {
        return ['ok' => false, 'message' => 'E-posta kütüphanesi yüklenemedi.'];
    }
    require_once $autoload;

    try {
        $mail = new PHPMailer(true);
        $mail->CharSet = PHPMailer::CHARSET_UTF8;
        $mail->isSMTP();
        $mail->Host = $host;
        $mail->Port = $port;
        $mail->SMTPAuth = true;
        $mail->Username = $user;
        $mail->Password = $pass;
        $mail->Timeout = 8;
        $mail->SMTPKeepAlive = false;
        $mail->SMTPOptions = [
            'ssl' => [
                'verify_peer' => true,
                'verify_peer_name' => true,
                'allow_self_signed' => false,
            ],
        ];

        $secure = (string) $smtpSecure['secure'];
        if ($secure === 'ssl') {
            $mail->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
        } elseif ($secure === 'tls') {
            $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
        } else {
            $mail->SMTPSecure = '';
            $mail->SMTPAutoTLS = false;
        }

        $mail->setFrom($fromEmail, $fromName);
        $mail->addAddress($to);
        $mail->isHTML(true);
        $mail->Subject = $subject;
        $mail->Body = $htmlBody;
        $mail->AltBody = $textBody ?? strip_tags(str_replace(['<br>', '<br/>', '<br />'], "\n", $htmlBody));

        foreach ($attachments as $att) {
            $name = trim((string) ($att['name'] ?? 'ek.pdf'));
            if ($name === '') {
                $name = 'ek.pdf';
            }
            if (!empty($att['string'])) {
                $mail->addStringAttachment((string) $att['string'], $name);
            } elseif (!empty($att['path']) && is_file((string) $att['path'])) {
                $mail->addAttachment((string) $att['path'], $name);
            }
        }

        $mail->send();

        return ['ok' => true, 'message' => 'E-posta gönderildi.'];
    } catch (MailException $e) {
        if (function_exists('gmObsLog')) {
            gmObsLog('warning', 'mail_send_failed', [
                'to' => $to,
                'error' => $e->getMessage(),
            ]);
        }

        return ['ok' => false, 'message' => 'E-posta gönderilemedi. Lütfen daha sonra tekrar deneyin.'];
    }
}

/**
 * Şifre sıfırlama doğrulama kodu e-postası.
 *
 * @return array{ok:bool, message:string}
 */
function gmSifreSifirlamaKoduGonder(PDO $db, string $to, string $adSoyad, int $kod, int $gecerlilikDakika = 10): array
{
    $adSoyad = trim($adSoyad) !== '' ? trim($adSoyad) : 'Kullanıcı';
    $kodStr = (string) $kod;
    $ayar = gmGenelAyarlarGetir($db);
    $siteTitle = trim((string) ($ayar['site_title'] ?? 'GaziMenu'));

    $subject = $siteTitle . ' — Şifre sıfırlama kodunuz';

    $html = '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,Arial,sans-serif;">'
        . '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:32px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">'
        . '<tr><td style="background:linear-gradient(135deg,#1e3a8a,#2563eb);padding:28px 32px;">'
        . '<h1 style="margin:0;color:#fff;font-size:20px;">Şifre sıfırlama</h1>'
        . '<p style="margin:8px 0 0;color:#bfdbfe;font-size:13px;">' . htmlspecialchars($siteTitle, ENT_QUOTES, 'UTF-8') . '</p>'
        . '</td></tr>'
        . '<tr><td style="padding:32px;">'
        . '<p style="margin:0 0 16px;color:#334155;font-size:15px;">Merhaba <strong>' . htmlspecialchars($adSoyad, ENT_QUOTES, 'UTF-8') . '</strong>,</p>'
        . '<p style="margin:0 0 24px;color:#64748b;font-size:14px;line-height:1.6;">Şifre sıfırlama talebiniz alındı. Aşağıdaki 6 haneli kodu giriş ekranında kullanın. Bu kodu kimseyle paylaşmayın.</p>'
        . '<div style="text-align:center;margin:0 0 24px;">'
        . '<span style="display:inline-block;padding:16px 32px;background:#eff6ff;border:2px dashed #2563eb;border-radius:12px;font-size:32px;font-weight:800;letter-spacing:8px;color:#1d4ed8;">'
        . htmlspecialchars($kodStr, ENT_QUOTES, 'UTF-8')
        . '</span></div>'
        . '<p style="margin:0;color:#94a3b8;font-size:12px;text-align:center;">Kod <strong>' . (int) $gecerlilikDakika . ' dakika</strong> geçerlidir.</p>'
        . '</td></tr>'
        . '<tr><td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;">'
        . '<p style="margin:0;color:#94a3b8;font-size:11px;">Bu talebi siz yapmadıysanız bu e-postayı yok sayabilirsiniz.</p>'
        . '</td></tr></table></body></html>';


    $text = "Merhaba {$adSoyad},\n\n"
        . "{$siteTitle} sifre sifirlama kodunuz: {$kodStr}\n\n"
        . "Kod {$gecerlilikDakika} dakika gecerlidir.\n"
        . "Bu talebi siz yapmadiysaniz bu e-postayi yok sayin.\n";

    return gmMailGonder($db, $to, $subject, $html, $text);
}

/**
 * Profil e-posta doğrulama kodu.
 *
 * @return array{ok:bool, message:string}
 */
function gmEpostaDogrulamaKoduGonder(
    PDO $db,
    string $to,
    string $adSoyad,
    int $kod,
    int $gecerlilikDakika = 10
): array {
    $adSoyad = trim($adSoyad) !== '' ? trim($adSoyad) : 'Kullanıcı';
    $kodStr = (string) $kod;
    $ayar = gmGenelAyarlarGetir($db);
    $siteTitle = trim((string) ($ayar['site_title'] ?? 'GaziMenu'));

    $subject = $siteTitle . ' — E-posta doğrulama kodunuz';

    $html = '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,Arial,sans-serif;">'
        . '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:32px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">'
        . '<tr><td style="background:linear-gradient(135deg,#312e81,#4f46e5);padding:28px 32px;">'
        . '<h1 style="margin:0;color:#fff;font-size:20px;">E-posta doğrulama</h1>'
        . '<p style="margin:8px 0 0;color:#c7d2fe;font-size:13px;">' . htmlspecialchars($siteTitle, ENT_QUOTES, 'UTF-8') . '</p>'
        . '</td></tr>'
        . '<tr><td style="padding:32px;">'
        . '<p style="margin:0 0 16px;color:#334155;font-size:15px;">Merhaba <strong>' . htmlspecialchars($adSoyad, ENT_QUOTES, 'UTF-8') . '</strong>,</p>'
        . '<p style="margin:0 0 24px;color:#64748b;font-size:14px;line-height:1.6;">Profilinizdeki e-posta adresini doğrulamak için aşağıdaki 6 haneli kodu kullanın. Bu kodu kimseyle paylaşmayın.</p>'
        . '<div style="text-align:center;margin:0 0 24px;">'
        . '<span style="display:inline-block;padding:16px 32px;background:#eef2ff;border:2px dashed #4f46e5;border-radius:12px;font-size:32px;font-weight:800;letter-spacing:8px;color:#4338ca;">'
        . htmlspecialchars($kodStr, ENT_QUOTES, 'UTF-8')
        . '</span></div>'
        . '<p style="margin:0;color:#94a3b8;font-size:12px;text-align:center;">Kod <strong>' . (int) $gecerlilikDakika . ' dakika</strong> geçerlidir.</p>'
        . '</td></tr>'
        . '<tr><td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;">'
        . '<p style="margin:0;color:#94a3b8;font-size:11px;">Bu işlemi siz yapmadıysanız bu e-postayı yok sayabilirsiniz.</p>'
        . '</td></tr></table></body></html>';

    $text = "Merhaba {$adSoyad},\n\n"
        . "{$siteTitle} e-posta dogrulama kodunuz: {$kodStr}\n\n"
        . "Kod {$gecerlilikDakika} dakika gecerlidir.\n";

    return gmMailGonder($db, $to, $subject, $html, $text);
}

/**
 * İki aşamalı doğrulama giriş kodu e-postası.
 *
 * @return array{ok:bool, message:string}
 */
function gmIkiAsamaliKoduGonder(
    PDO $db,
    string $to,
    string $adSoyad,
    int $kod,
    int $gecerlilikDakika = 10,
    bool $bayi = false
): array {
    $adSoyad = trim($adSoyad) !== '' ? trim($adSoyad) : 'Kullanıcı';
    $kodStr = (string) $kod;
    $ayar = gmGenelAyarlarGetir($db);
    $siteTitle = trim((string) ($ayar['site_title'] ?? 'GaziMenu'));
    $yuzey = $bayi ? 'Bayi paneli' : 'İşletme paneli';

    $subject = $siteTitle . ' — Giriş doğrulama kodunuz';

    $html = '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"></head><body style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,Arial,sans-serif;">'
        . '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:32px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">'
        . '<tr><td style="background:linear-gradient(135deg,#1e3a8a,#2563eb);padding:28px 32px;">'
        . '<h1 style="margin:0;color:#fff;font-size:20px;">İki aşamalı doğrulama</h1>'
        . '<p style="margin:8px 0 0;color:#bfdbfe;font-size:13px;">' . htmlspecialchars($siteTitle, ENT_QUOTES, 'UTF-8') . ' · ' . htmlspecialchars($yuzey, ENT_QUOTES, 'UTF-8') . '</p>'
        . '</td></tr>'
        . '<tr><td style="padding:32px;">'
        . '<p style="margin:0 0 16px;color:#334155;font-size:15px;">Merhaba <strong>' . htmlspecialchars($adSoyad, ENT_QUOTES, 'UTF-8') . '</strong>,</p>'
        . '<p style="margin:0 0 24px;color:#64748b;font-size:14px;line-height:1.6;">Girişinizi tamamlamak için aşağıdaki 6 haneli kodu kullanın. Bu kodu kimseyle paylaşmayın.</p>'
        . '<div style="text-align:center;margin:0 0 24px;">'
        . '<span style="display:inline-block;padding:16px 32px;background:#eff6ff;border:2px dashed #2563eb;border-radius:12px;font-size:32px;font-weight:800;letter-spacing:8px;color:#1d4ed8;">'
        . htmlspecialchars($kodStr, ENT_QUOTES, 'UTF-8')
        . '</span></div>'
        . '<p style="margin:0;color:#94a3b8;font-size:12px;text-align:center;">Kod <strong>' . (int) $gecerlilikDakika . ' dakika</strong> geçerlidir.</p>'
        . '</td></tr>'
        . '<tr><td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;">'
        . '<p style="margin:0;color:#94a3b8;font-size:11px;">Bu girişi siz yapmadıysanız şifrenizi değiştirin ve destek ile iletişime geçin.</p>'
        . '</td></tr></table></body></html>';

    $text = "Merhaba {$adSoyad},\n\n"
        . "{$siteTitle} giris dogrulama kodunuz ({$yuzey}): {$kodStr}\n\n"
        . "Kod {$gecerlilikDakika} dakika gecerlidir.\n";

    return gmMailGonder($db, $to, $subject, $html, $text);
}

/**
 * Kayıt sonrası onaylanan KVKK ve mesafeli satış belgelerini PDF ekleriyle gönderir.
 *
 * @param list<array{string:string,name:string}> $pdfEkleri
 * @return array{ok:bool, message:string}
 */
 * @param array{kullanici_adi?:string,sifre?:string,panel_url?:string}|null $giris
 */
function gmKayitOnayEpostasiGonder(
    PDO $db,
    string $to,
    string $isletmeAdi,
    string $onayZamani,
    string $ipAdresi,
    array $pdfEkleri,
    ?array $giris = null
): array {
    $ayar = gmGenelAyarlarGetir($db);
    $siteTitle = trim((string) ($ayar['site_title'] ?? 'GaziMenu'));
    $onayTr = date('d.m.Y H:i', strtotime($onayZamani));

    $subject = $siteTitle . ' — Kayıt onayı ve sözleşme belgeleriniz';

    $html = '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"></head>'
        . '<body style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,Arial,sans-serif;">'
        . '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:32px auto;background:#fff;border-radius:16px;border:1px solid #e2e8f0;">'
        . '<tr><td style="background:linear-gradient(135deg,#312e81,#4f46e5);padding:28px 32px;">'
        . '<h1 style="margin:0;color:#fff;font-size:20px;">Kaydınız alındı</h1>'
        . '<p style="margin:8px 0 0;color:#c7d2fe;font-size:13px;">' . htmlspecialchars($siteTitle, ENT_QUOTES, 'UTF-8') . '</p>'
        . '</td></tr><tr><td style="padding:32px;">'
        . '<p style="margin:0 0 16px;color:#334155;font-size:15px;">Merhaba <strong>'
        . htmlspecialchars($isletmeAdi, ENT_QUOTES, 'UTF-8')
        . '</strong>,</p>'
        . '<p style="margin:0 0 16px;color:#64748b;font-size:14px;line-height:1.6;">'
        . 'Kayıt işleminiz tamamlandı. Onayladığınız belgelerin PDF kopyaları bu e-postanın ekinde yer almaktadır.</p>';
    if (is_array($giris) && trim((string) ($giris['sifre'] ?? '')) !== '') {
        $html .= '<p style="margin:0 0 16px;color:#334155;font-size:14px;line-height:1.6;">Panel girişi size aittir. Kullanıcı adı ve şifreniz aşağıdadır; saha ekibi sizin panelinize girmez.</p>'
            . '<table width="100%" style="background:#eef2ff;border-radius:12px;padding:16px;font-size:13px;color:#312e81;margin-bottom:16px;">'
            . '<tr><td style="padding:8px 16px;"><strong>Kullanıcı adı:</strong> ' . htmlspecialchars((string) ($giris['kullanici_adi'] ?? ''), ENT_QUOTES, 'UTF-8') . '</td></tr>'
            . '<tr><td style="padding:8px 16px;"><strong>Şifre:</strong> ' . htmlspecialchars((string) ($giris['sifre'] ?? ''), ENT_QUOTES, 'UTF-8') . '</td></tr>'
            . '<tr><td style="padding:8px 16px;"><strong>Giriş:</strong> ' . htmlspecialchars((string) ($giris['panel_url'] ?? 'https://gazimenu.com.tr/panel/giris'), ENT_QUOTES, 'UTF-8') . '</td></tr>'
            . '</table>';
    }
    $html .= '<table width="100%" style="background:#f8fafc;border-radius:12px;padding:16px;font-size:13px;color:#475569;">'
        . '<tr><td style="padding:8px 16px;"><strong>Onay zamanı:</strong> ' . htmlspecialchars($onayTr, ENT_QUOTES, 'UTF-8') . '</td></tr>'
        . '<tr><td style="padding:8px 16px;"><strong>IP adresi:</strong> ' . htmlspecialchars($ipAdresi, ENT_QUOTES, 'UTF-8') . '</td></tr>'
        . '</table>'
        . '<p style="margin:24px 0 0;color:#94a3b8;font-size:12px;">Ekler: KVKK Aydınlatma Metni, Mesafeli Satış Sözleşmesi</p>'
        . '</td></tr></table></body></html>';

    $text = "Merhaba {$isletmeAdi},\n\n"
        . "{$siteTitle} kaydiniz tamamlandi.\n"
        . "Onay zamani: {$onayTr}\n"
        . "IP: {$ipAdresi}\n\n";
    if (is_array($giris) && trim((string) ($giris['sifre'] ?? '')) !== '') {
        $text .= "Panel kullanici adi: " . (string) ($giris['kullanici_adi'] ?? '') . "\n"
            . "Sifre: " . (string) ($giris['sifre'] ?? '') . "\n"
            . "Giris: " . (string) ($giris['panel_url'] ?? 'https://gazimenu.com.tr/panel/giris') . "\n\n";
    }
    $text .= "Eklerde KVKK ve Mesafeli Satis Sozlesmesi PDF kopyalari bulunmaktadir.\n";

    $sonuc = gmMailGonder($db, $to, $subject, $html, $text, $pdfEkleri);

    $adminMail = trim((string) ($ayar['site_email'] ?? ''));
    if ($sonuc['ok'] && $adminMail !== '' && strcasecmp($adminMail, $to) !== 0 && filter_var($adminMail, FILTER_VALIDATE_EMAIL)) {
        $adminSubject = $siteTitle . ' — Yeni kayıt onay kaydı: ' . $isletmeAdi;
        $adminHtml = '<p style="font-family:sans-serif;font-size:14px;">'
            . htmlspecialchars($isletmeAdi, ENT_QUOTES, 'UTF-8')
            . ' (' . htmlspecialchars($to, ENT_QUOTES, 'UTF-8') . ') kayıt oldu.<br>'
            . 'Onay: ' . htmlspecialchars($onayTr, ENT_QUOTES, 'UTF-8') . '<br>IP: '
            . htmlspecialchars($ipAdresi, ENT_QUOTES, 'UTF-8')
            . '</p>';
        gmMailGonder($db, $adminMail, $adminSubject, $adminHtml, strip_tags($adminHtml), $pdfEkleri);
    }

    return $sonuc;
}

/**
 * Bayi başvurusu sonrası onaylanan KVKK ve bayi sözleşmesi PDF ekleriyle gönderilir.
 *
 * @param list<array{string:string,name:string}> $pdfEkleri
 * @return array{ok:bool, message:string}
 */
function gmBayiKayitOnayEpostasiGonder(
    PDO $db,
    string $to,
    string $bayiAdi,
    string $onayZamani,
    string $ipAdresi,
    array $pdfEkleri
): array {
    $ayar = gmGenelAyarlarGetir($db);
    $siteTitle = trim((string) ($ayar['site_title'] ?? 'GaziMenu'));
    $onayTr = date('d.m.Y H:i', strtotime($onayZamani));

    $subject = $siteTitle . ' — Bayi başvurunuz ve sözleşme belgeleriniz';

    $html = '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"></head>'
        . '<body style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,Arial,sans-serif;">'
        . '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:32px auto;background:#fff;border-radius:16px;border:1px solid #e2e8f0;">'
        . '<tr><td style="background:linear-gradient(135deg,#312e81,#4f46e5);padding:28px 32px;">'
        . '<h1 style="margin:0;color:#fff;font-size:20px;">Bayi başvurunuz alındı</h1>'
        . '<p style="margin:8px 0 0;color:#c7d2fe;font-size:13px;">' . htmlspecialchars($siteTitle, ENT_QUOTES, 'UTF-8') . '</p>'
        . '</td></tr><tr><td style="padding:32px;">'
        . '<p style="margin:0 0 16px;color:#334155;font-size:15px;">Merhaba <strong>'
        . htmlspecialchars($bayiAdi, ENT_QUOTES, 'UTF-8')
        . '</strong>,</p>'
        . '<p style="margin:0 0 16px;color:#64748b;font-size:14px;line-height:1.6;">'
        . 'Bayi başvurunuz kaydedildi. Onayladığınız belgelerin PDF kopyaları bu e-postanın ekinde yer almaktadır. '
        . 'Ekibimiz sizinle iletişime geçecektir.</p>'
        . '<table width="100%" style="background:#f8fafc;border-radius:12px;padding:16px;font-size:13px;color:#475569;">'
        . '<tr><td style="padding:8px 16px;"><strong>Onay zamanı:</strong> ' . htmlspecialchars($onayTr, ENT_QUOTES, 'UTF-8') . '</td></tr>'
        . '<tr><td style="padding:8px 16px;"><strong>IP adresi:</strong> ' . htmlspecialchars($ipAdresi, ENT_QUOTES, 'UTF-8') . '</td></tr>'
        . '</table>'
        . '<p style="margin:24px 0 0;color:#94a3b8;font-size:12px;">Ekler: KVKK Aydınlatma Metni, Bayi ve Satış Temsilciliği Sözleşmesi</p>'
        . '</td></tr></table></body></html>';

    $text = "Merhaba {$bayiAdi},\n\n"
        . "{$siteTitle} bayi basvurunuz alindi.\n"
        . "Onay zamani: {$onayTr}\n"
        . "IP: {$ipAdresi}\n\n"
        . "Eklerde KVKK ve Bayi Sozlesmesi PDF kopyalari bulunmaktadir.\n";

    $sonuc = gmMailGonder($db, $to, $subject, $html, $text, $pdfEkleri);

    $adminMail = trim((string) ($ayar['site_email'] ?? ''));
    if ($sonuc['ok'] && $adminMail !== '' && strcasecmp($adminMail, $to) !== 0 && filter_var($adminMail, FILTER_VALIDATE_EMAIL)) {
        $adminSubject = $siteTitle . ' — Yeni bayi başvurusu: ' . $bayiAdi;
        $adminHtml = '<p style="font-family:sans-serif;font-size:14px;">'
            . htmlspecialchars($bayiAdi, ENT_QUOTES, 'UTF-8')
            . ' (' . htmlspecialchars($to, ENT_QUOTES, 'UTF-8') . ') bayi başvurusu yaptı.<br>'
            . 'Onay: ' . htmlspecialchars($onayTr, ENT_QUOTES, 'UTF-8') . '<br>IP: '
            . htmlspecialchars($ipAdresi, ENT_QUOTES, 'UTF-8')
            . '</p>';
        gmMailGonder($db, $adminMail, $adminSubject, $adminHtml, strip_tags($adminHtml), $pdfEkleri);
    }

    return $sonuc;
}

/**
 * Admin ön onay sonrası bayiye belge yükleme daveti.
 *
 * @return array{ok:bool, message:string}
 */
function gmBayiOnOnayEpostasiGonder(PDO $db, string $to, string $bayiAdi): array
{
    $ayar = gmGenelAyarlarGetir($db);
    $siteTitle = trim((string) ($ayar['site_title'] ?? 'GaziMenu'));
    require_once __DIR__ . '/site-config.php';
    $base = rtrim(gmSiteBaseUrl(), '/');
    $loginUrl = $base . '/bayi/login';
    $belgeUrl = $base . '/bayi/belgeler';

    $subject = $siteTitle . ' — Bayi ön onayınız tamamlandı';
    $adHtml = htmlspecialchars($bayiAdi, ENT_QUOTES, 'UTF-8');
    $loginHtml = htmlspecialchars($loginUrl, ENT_QUOTES, 'UTF-8');
    $belgeHtml = htmlspecialchars($belgeUrl, ENT_QUOTES, 'UTF-8');

    $html = '<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"></head>'
        . '<body style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,Arial,sans-serif;">'
        . '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:32px auto;background:#fff;border-radius:16px;border:1px solid #e2e8f0;">'
        . '<tr><td style="background:linear-gradient(135deg,#312e81,#4f46e5);padding:28px 32px;">'
        . '<h1 style="margin:0;color:#fff;font-size:20px;">Ön onayınız verildi</h1>'
        . '<p style="margin:8px 0 0;color:#c7d2fe;font-size:13px;">' . htmlspecialchars($siteTitle, ENT_QUOTES, 'UTF-8') . ' Bayi Ağı</p>'
        . '</td></tr><tr><td style="padding:32px;">'
        . '<p style="margin:0 0 16px;color:#334155;font-size:15px;">Merhaba <strong>' . $adHtml . '</strong>,</p>'
        . '<p style="margin:0 0 16px;color:#64748b;font-size:14px;line-height:1.6;">'
        . 'Bayi başvurunuz ön onaylandı. Artık panele giriş yapıp şirket tipinize göre zorunlu belgeleri yükleyebilirsiniz. Belgeler incelendikten sonra panelin tamamı açılacaktır.</p>'
        . '<p style="margin:0 0 24px;">'
        . '<a href="' . $belgeHtml . '" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:12px;">Belgelerimi yükle</a>'
        . '</p>'
        . '<p style="margin:0;color:#94a3b8;font-size:12px;line-height:1.55;">Giriş: <a href="' . $loginHtml . '" style="color:#4f46e5;">' . $loginHtml . '</a></p>'
        . '</td></tr></table></body></html>';

    $text = "Merhaba {$bayiAdi},\n\n"
        . "{$siteTitle} bayi basvurunuz on onaylandi.\n"
        . "Panele giris yapip belgelerinizi yukleyebilirsiniz:\n"
        . "{$belgeUrl}\n\n"
        . "Giris: {$loginUrl}\n";

    return gmMailGonder($db, $to, $subject, $html, $text);
}
