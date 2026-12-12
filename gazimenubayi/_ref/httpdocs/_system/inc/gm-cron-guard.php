<?php
declare(strict_types=1);

/**
 * Cron: CLI serbest; HTTP için GM_CRON_SECRET.
 * Tercih: Authorization: Bearer <secret> veya X-CRON-KEY.
 * Geçiş: ?key= hâlâ kabul (crontab kırılmasın).
 * Rotation: GM_CRON_SECRET_PREVIOUS ile çift pencere.
 */
function gmCronBearerFromAuthorization(): string
{
    $auth = trim((string) ($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? ''));
    if ($auth === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (is_array($headers)) {
            foreach ($headers as $name => $value) {
                if (strtolower((string) $name) === 'authorization') {
                    $auth = trim((string) $value);
                    break;
                }
            }
        }
    }
    if (stripos($auth, 'Bearer ') === 0) {
        return trim(substr($auth, 7));
    }

    return '';
}

function gmCronProvidedSecret(): string
{
    $got = trim((string) ($_SERVER['HTTP_X_CRON_KEY'] ?? ''));
    if ($got !== '') {
        return $got;
    }
    $bearer = gmCronBearerFromAuthorization();
    if ($bearer !== '') {
        return $bearer;
    }

    return trim((string) ($_GET['key'] ?? ''));
}

function gmCronSecretMatches(string $got): bool
{
    if ($got === '') {
        return false;
    }
    $candidates = [
        trim((string) (getenv('GM_CRON_SECRET') ?: '')),
        trim((string) (getenv('GM_CRON_SECRET_PREVIOUS') ?: '')),
    ];
    foreach ($candidates as $expected) {
        if ($expected === '' || strlen($expected) < 16) {
            continue;
        }
        if (hash_equals($expected, $got)) {
            return true;
        }
    }

    return false;
}

function gmCronEnsureRunnable(): void
{
    if (PHP_SAPI === 'cli') {
        return;
    }

    $dotenv = dirname(__DIR__, 2) . '/inc/gm-dotenv.php';
    if (is_file($dotenv)) {
        require_once $dotenv;
    }

    $expected = trim((string) (getenv('GM_CRON_SECRET') ?: ''));
    if ($expected === '' || strlen($expected) < 16) {
        http_response_code(503);
        header('Content-Type: text/plain; charset=utf-8');
        exit('Cron HTTP kapalı: .env dosyasına GM_CRON_SECRET ekleyin (en az 16 karakter).');
    }

    $got = gmCronProvidedSecret();
    if (!gmCronSecretMatches($got)) {
        http_response_code(403);
        header('Content-Type: text/plain; charset=utf-8');
        exit('Forbidden');
    }

    header('Content-Type: application/json; charset=utf-8');
}
