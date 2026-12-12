<?php
declare(strict_types=1);

namespace App\Services\PersonelGorev;

/**
 * Netgsm SMS API (XML send + balance).
 *
 * @see https://www.netgsm.com.tr/dokuman/#api-dokumani
 */
final class NetgsmSmsClient implements SmsClientInterface
{
    private string $usercode;
    private string $password;
    private string $msgheader;
    private string $apiBase;
    private string $appname;

    public function __construct(
        ?string $usercode = null,
        ?string $password = null,
        ?string $msgheader = null,
        ?string $apiBase = null,
        ?string $appname = null
    ) {
        $this->usercode = trim($usercode ?? (string) (getenv('NETGSM_USERNAME') ?: getenv('NETGSM_USERCODE') ?: ''));
        $this->password = trim($password ?? (string) (getenv('NETGSM_PASSWORD') ?: ''));
        $this->msgheader = trim($msgheader ?? (string) (getenv('NETGSM_MSGHEADER') ?: getenv('NETGSM_ORIGINATOR') ?: ''));
        $this->apiBase = rtrim(trim($apiBase ?? (string) (getenv('NETGSM_API_BASE') ?: 'https://api.netgsm.com.tr')), '/');
        $this->appname = trim($appname ?? (string) (getenv('NETGSM_APPNAME') ?: 'GaziMenu'));
    }

    public function isConfigured(): bool
    {
        return $this->usercode !== '' && $this->password !== '' && $this->msgheader !== '';
    }

    public function send(string $phone, string $message): array
    {
        if (!$this->isConfigured()) {
            return ['ok' => false, 'error' => 'Netgsm yapılandırması eksik.', 'ref' => ''];
        }
        $no = self::normalizePhone($phone);
        if ($no === '') {
            return ['ok' => false, 'error' => 'Geçersiz telefon numarası.', 'ref' => ''];
        }

        $xml = '<?xml version="1.0" encoding="UTF-8"?>'
            . '<mainbody>'
            . '<header>'
            . '<company dil="TR">Netgsm</company>'
            . '<usercode>' . htmlspecialchars($this->usercode, ENT_XML1 | ENT_QUOTES, 'UTF-8') . '</usercode>'
            . '<password>' . htmlspecialchars($this->password, ENT_XML1 | ENT_QUOTES, 'UTF-8') . '</password>'
            . '<type>1:n</type>'
            . '<msgheader>' . htmlspecialchars($this->msgheader, ENT_XML1 | ENT_QUOTES, 'UTF-8') . '</msgheader>'
            . ($this->appname !== '' ? '<appname>' . htmlspecialchars($this->appname, ENT_XML1 | ENT_QUOTES, 'UTF-8') . '</appname>' : '')
            . '</header>'
            . '<body>'
            . '<msg><![CDATA[' . $message . ']]></msg>'
            . '<no>' . htmlspecialchars($no, ENT_XML1 | ENT_QUOTES, 'UTF-8') . '</no>'
            . '</body>'
            . '</mainbody>';

        $resp = $this->postXml($this->apiBase . '/sms/send/xml', $xml);
        if ($resp === null) {
            return ['ok' => false, 'error' => 'Netgsm bağlantı hatası.', 'ref' => ''];
        }

        $resp = trim($resp);
        // Başarı: "00 123456789" veya yalnızca "00"
        if (preg_match('/^00(?:\s+(\S+))?/', $resp, $m)) {
            return ['ok' => true, 'error' => '', 'ref' => (string) ($m[1] ?? $resp)];
        }

        return ['ok' => false, 'error' => 'Netgsm: ' . $resp . ' (' . self::errorLabel($resp) . ')', 'ref' => ''];
    }

    public function getPlatformBalanceTl(): ?float
    {
        if (!$this->isConfigured()) {
            return null;
        }

        // stip=2 → kredi bakiyesi
        $url = $this->apiBase . '/balance/list/xml'
            . '?usercode=' . rawurlencode($this->usercode)
            . '&password=' . rawurlencode($this->password)
            . '&stip=2';

        $resp = $this->httpGet($url);
        if ($resp === null || trim($resp) === '') {
            // Alternatif GET endpoint
            $url2 = $this->apiBase . '/balance'
                . '?usercode=' . rawurlencode($this->usercode)
                . '&password=' . rawurlencode($this->password)
                . '&stip=2';
            $resp = $this->httpGet($url2);
        }
        if ($resp === null || trim($resp) === '') {
            return null;
        }

        $resp = trim($resp);
        if (preg_match('/<balance[^>]*>([^<]+)<\/balance>/i', $resp, $m)) {
            return (float) str_replace(',', '.', trim($m[1]));
        }
        // Düz metin: "00 15.50" veya yalnızca sayı
        if (preg_match('/^00\s+([\d.,]+)/', $resp, $m)) {
            return (float) str_replace(',', '.', $m[1]);
        }
        if (is_numeric($resp)) {
            return (float) $resp;
        }
        if (preg_match('/([\d]+[.,][\d]+|\d+)/', $resp, $m)) {
            return (float) str_replace(',', '.', $m[1]);
        }

        return null;
    }

    /**
     * Netgsm örnekleri genelde 5xxxxxxxxx (10 hane) kullanır.
     */
    public static function normalizePhone(string $phone): string
    {
        $d = preg_replace('/\D+/', '', $phone) ?? '';
        if ($d === '') {
            return '';
        }
        if (str_starts_with($d, '90') && strlen($d) >= 12) {
            $d = substr($d, 2);
        }
        if (str_starts_with($d, '0') && strlen($d) === 11) {
            $d = substr($d, 1);
        }
        if (strlen($d) === 10 && str_starts_with($d, '5')) {
            return $d;
        }

        return $d;
    }

    private static function errorLabel(string $code): string
    {
        $c = trim(explode(' ', $code)[0] ?? $code);
        return match ($c) {
            '20' => 'Mesaj metni hatası / karakter limiti',
            '30' => 'Geçersiz kullanıcı / şifre / API izni',
            '40' => 'Mesaj başlığı (msgheader) tanımlı değil',
            '50' => 'IYS kontrollü gönderim yapılamıyor',
            '51' => 'IYS marka bilgisi bulunamadı',
            '70' => 'Hatalı sorgu / eksik parametre',
            '80' => 'Gönderim limiti aşıldı',
            '85' => 'Mükerrer gönderim limiti',
            default => 'bilinmeyen kod',
        };
    }

    private function postXml(string $url, string $xml): ?string
    {
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $xml,
                CURLOPT_HTTPHEADER => ['Content-Type: text/xml; charset=UTF-8'],
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 20,
                CURLOPT_SSL_VERIFYPEER => true,
            ]);
            $body = curl_exec($ch);
            curl_close($ch);

            return $body === false ? null : (string) $body;
        }

        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: text/xml; charset=UTF-8\r\n",
                'content' => $xml,
                'timeout' => 20,
            ],
        ]);
        $body = @file_get_contents($url, false, $ctx);

        return $body === false ? null : $body;
    }

    private function httpGet(string $url): ?string
    {
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 15,
                CURLOPT_SSL_VERIFYPEER => true,
            ]);
            $body = curl_exec($ch);
            curl_close($ch);

            return $body === false ? null : (string) $body;
        }
        $body = @file_get_contents($url);

        return $body === false ? null : $body;
    }
}
