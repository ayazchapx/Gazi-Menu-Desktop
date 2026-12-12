<?php
declare(strict_types=1);

use App\Services\PersonelGorev\NetgsmSmsClient;
use App\Services\PersonelGorev\SmsClientInterface;

require_once __DIR__ . '/modul-yonetim.php';

$gmNetgsmIsletmeAutoload = dirname(__DIR__) . '/Core/Autoloader.php';
if (is_file($gmNetgsmIsletmeAutoload)) {
    require_once $gmNetgsmIsletmeAutoload;
}

if (!function_exists('gmIsletmeNetgsmExtraKeys')) {
    /** @return list<string> */
    function gmIsletmeNetgsmExtraKeys(): array
    {
        return [
            'netgsm_usercode',
            'netgsm_password',
            'netgsm_msgheader',
            'netgsm_api_base',
            'netgsm_appname',
        ];
    }
}

if (!function_exists('gmIsletmeNetgsmAyarlar')) {
    /**
     * İşletmenin kendi Netgsm hesabı (modül extras).
     *
     * @return array{
     *   usercode:string,
     *   password:string,
     *   msgheader:string,
     *   api_base:string,
     *   appname:string,
     *   hazir:bool,
     *   modul_acik:bool
     * }
     */
    function gmIsletmeNetgsmAyarlar(PDO $db, int $isletmeId): array
    {
        $out = [
            'usercode' => '',
            'password' => '',
            'msgheader' => '',
            'api_base' => 'https://api.netgsm.com.tr',
            'appname' => 'GaziMenu',
            'hazir' => false,
            'modul_acik' => false,
        ];
        if ($isletmeId <= 0) {
            return $out;
        }

        $out['modul_acik'] = function_exists('gmIsModuleEnabled')
            && gmIsModuleEnabled($db, $isletmeId, 'netgsm_sms');

        $extras = gmGetIsletmeModuleExtras($db, $isletmeId);
        $out['usercode'] = trim((string) ($extras['netgsm_usercode'] ?? ''));
        $out['password'] = trim((string) ($extras['netgsm_password'] ?? ''));
        $out['msgheader'] = trim((string) ($extras['netgsm_msgheader'] ?? ''));
        $apiBase = trim((string) ($extras['netgsm_api_base'] ?? ''));
        if ($apiBase !== '') {
            $out['api_base'] = rtrim($apiBase, '/');
        }
        $app = trim((string) ($extras['netgsm_appname'] ?? ''));
        if ($app !== '') {
            $out['appname'] = $app;
        }

        $out['hazir'] = $out['modul_acik']
            && $out['usercode'] !== ''
            && $out['password'] !== ''
            && $out['msgheader'] !== '';

        return $out;
    }
}

if (!function_exists('gmIsletmeNetgsmKaydet')) {
    /**
     * @param array{usercode?:mixed,password?:mixed,msgheader?:mixed,api_base?:mixed,appname?:mixed} $input
     * @return array{ok:bool,message:string,ayar?:array<string,mixed>}
     */
    function gmIsletmeNetgsmKaydet(PDO $db, int $isletmeId, array $input): array
    {
        if ($isletmeId <= 0) {
            return ['ok' => false, 'message' => 'İşletme bulunamadı.'];
        }
        if (!gmIsModuleEnabled($db, $isletmeId, 'netgsm_sms')) {
            return ['ok' => false, 'message' => 'Netgsm SMS modülü kapalı. Modüllerden açın.'];
        }

        $mevcut = gmIsletmeNetgsmAyarlar($db, $isletmeId);
        $usercode = trim((string) ($input['usercode'] ?? ''));
        $password = trim((string) ($input['password'] ?? ''));
        $msgheader = trim((string) ($input['msgheader'] ?? ''));
        $apiBase = trim((string) ($input['api_base'] ?? ''));
        $appname = trim((string) ($input['appname'] ?? ''));

        if ($usercode === '') {
            $usercode = $mevcut['usercode'];
        }
        if ($password === '') {
            $password = $mevcut['password'];
        }
        if ($msgheader === '') {
            $msgheader = $mevcut['msgheader'];
        }
        if ($apiBase === '') {
            $apiBase = $mevcut['api_base'];
        }
        if ($appname === '') {
            $appname = $mevcut['appname'] !== '' ? $mevcut['appname'] : 'GaziMenu';
        }

        if ($usercode === '' || $password === '' || $msgheader === '') {
            return ['ok' => false, 'message' => 'Usercode, şifre ve mesaj başlığı zorunludur.'];
        }

        gmMergeIsletmeModuleExtras($db, $isletmeId, [
            'netgsm_usercode' => $usercode,
            'netgsm_password' => $password,
            'netgsm_msgheader' => $msgheader,
            'netgsm_api_base' => rtrim($apiBase, '/') ?: 'https://api.netgsm.com.tr',
            'netgsm_appname' => $appname,
        ]);

        return [
            'ok' => true,
            'message' => 'Netgsm ayarları kaydedildi.',
            'ayar' => gmIsletmeNetgsmAyarlar($db, $isletmeId),
        ];
    }
}

if (!function_exists('gmIsletmeNetgsmClient')) {
    function gmIsletmeNetgsmClient(PDO $db, int $isletmeId): ?SmsClientInterface
    {
        $ayar = gmIsletmeNetgsmAyarlar($db, $isletmeId);
        if (!$ayar['hazir']) {
            return null;
        }

        return new NetgsmSmsClient(
            $ayar['usercode'],
            $ayar['password'],
            $ayar['msgheader'],
            $ayar['api_base'],
            $ayar['appname']
        );
    }
}

if (!function_exists('gmIsletmeNetgsmMaskeli')) {
    /** @return array{usercode:string,msgheader:string,api_base:string,appname:string,has_password:bool,hazir:bool,modul_acik:bool} */
    function gmIsletmeNetgsmMaskeli(PDO $db, int $isletmeId): array
    {
        $a = gmIsletmeNetgsmAyarlar($db, $isletmeId);
        $user = $a['usercode'];
        if (strlen($user) > 4) {
            $user = substr($user, 0, 3) . str_repeat('*', max(0, strlen($user) - 5)) . substr($user, -2);
        }

        return [
            'usercode' => $user,
            'msgheader' => $a['msgheader'],
            'api_base' => $a['api_base'],
            'appname' => $a['appname'],
            'has_password' => $a['password'] !== '',
            'hazir' => $a['hazir'],
            'modul_acik' => $a['modul_acik'],
        ];
    }
}
