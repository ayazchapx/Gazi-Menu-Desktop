<?php
declare(strict_types=1);

/**
 * Paynkolay 3D tamamlama — success/fail callback sonrası.
 * Dok.: https://paynkolay.com.tr/entegrasyon/06-payment-result.php
 */

require_once dirname(__DIR__, 3) . '/inc/sanal-pos-gateway.php';

if (!function_exists('gmPanelPendingProviderIsPaynkolay')) {
    /** @param array<string,mixed>|null $pending */
    function gmPanelPendingProviderIsPaynkolay(?array $pending): bool
    {
        if (!is_array($pending)) {
            return false;
        }
        return strtolower(trim((string) ($pending['provider'] ?? ''))) === 'paynkolay';
    }
}

if (!function_exists('gmPanelPaynkolayOdemeTamamlaBaslangic')) {
    /**
     * @param array<string,mixed>|null $pending
     * @return array{
     *   orderId:string,amount:float,authCode:string,referenceCode:string,
     *   clientRefCode:string,responseCode:int,hashOk:bool
     * }|null
     */
    function gmPanelPaynkolayOdemeTamamlaBaslangic(
        callable $jsonCikis,
        PDO $db,
        ?array $pending,
        string $sessionKey,
        int $isletmeId
    ): ?array {
        if (!is_array($pending) || empty($pending['siparis_id'])) {
            $jsonCikis('error', 'Bekleyen ödeme kaydı bulunamadı.');
            return null;
        }

        $pendingIsletme = (int) ($pending['isletme_id'] ?? 0);
        if ($pendingIsletme <= 0) {
            $jsonCikis('error', 'İşletme bilgisi çözümlenemedi.');
            return null;
        }
        $_SESSION['isletme_id'] = $pendingIsletme;
        if ($isletmeId > 0 && $pendingIsletme !== $isletmeId) {
            $jsonCikis('error', 'Ödeme oturumu geçersiz.');
            return null;
        }

        $orderId = (string) $pending['siparis_id'];
        $postOrder = trim((string) ($_POST['orderId'] ?? $_POST['CLIENT_REFERENCE_CODE'] ?? ''));
        // CLIENT_REFERENCE_CODE may be "orderId|rand" — accept prefix match
        if ($postOrder !== '' && $postOrder !== $orderId && strpos($postOrder, $orderId) !== 0) {
            $pendingRef = trim((string) ($pending['client_ref_code'] ?? ''));
            if ($pendingRef === '' || $postOrder !== $pendingRef) {
                $jsonCikis('error', 'Sipariş numarası eşleşmiyor.');
                return null;
            }
        }

        $amount = round((float) ($pending['amount'] ?? $pending['tutar'] ?? 0), 2);
        $payload = function_exists('gmPaynkolayNormalizeCallbackPayload')
            ? gmPaynkolayNormalizeCallbackPayload($_POST)
            : $_POST;
        $hashOk = gmPaynkolayValidateResponseHash($payload, gmPaynkolayResolveConfig($db));
        if (!$hashOk) {
            $jsonCikis('error', 'Paynkolay yanıt hash doğrulanamadı.');
            return null;
        }
        if (!gmPaynkolayCallbackIsSuccess($payload)) {
            $msg = trim((string) ($payload['RESPONSE_DATA'] ?? 'Ödeme başarısız.'));
            $jsonCikis('error', $msg !== '' ? $msg : 'Ödeme başarısız.');
            return null;
        }
        if ($amount <= 0) {
            $jsonCikis('error', 'Geçersiz tutar.');
            return null;
        }

        $authAmtRaw = trim((string) ($payload['AUTHORIZATION_AMOUNT'] ?? $payload['TRANSACTION_AMOUNT'] ?? ''));
        if ($authAmtRaw !== '') {
            $authAmt = round((float) str_replace(',', '.', $authAmtRaw), 2);
            if ($authAmt + 0.02 < $amount) {
                $jsonCikis('error', 'Ödeme tutarı eşleşmiyor.');
                return null;
            }
        }

        return [
            'orderId' => $orderId,
            'amount' => $amount,
            'authCode' => trim((string) ($payload['AUTH_CODE'] ?? '')),
            'referenceCode' => trim((string) ($payload['REFERENCE_CODE'] ?? '')),
            'clientRefCode' => trim((string) ($payload['CLIENT_REFERENCE_CODE'] ?? $pending['client_ref_code'] ?? '')),
            'responseCode' => (int) ($payload['RESPONSE_CODE'] ?? 0),
            'hashOk' => true,
        ];
    }
}

if (!function_exists('gmPanelPaynkolayOdemeFinalize')) {
    /**
     * @return array{ok:bool,islem_id?:string,dekont_id?:string,message?:string}
     */
    function gmPanelPaynkolayOdemeFinalize(array $bas): array
    {
        $ref = trim((string) ($bas['referenceCode'] ?? ''));
        $auth = trim((string) ($bas['authCode'] ?? ''));
        if ($ref === '' && $auth === '') {
            return ['ok' => false, 'message' => 'Paynkolay referans bilgisi eksik'];
        }
        return [
            'ok' => true,
            'islem_id' => $ref !== '' ? $ref : $auth,
            'dekont_id' => $auth !== '' ? $auth : $ref,
        ];
    }
}

if (!function_exists('gmPanelPaynkolayUygulaPaketOdeme')) {
    /**
     * Kart çekimi sonrası paket süresini uzatır (idempotent).
     *
     * @param array<string,mixed> $pending
     * @param array{ok?:bool,islem_id?:string,dekont_id?:string} $pay
     * @return array{ok:bool,message:string,redirect?:string,paket_bitis_tarihi?:string,uzatilan_ay?:int}
     */
    function gmPanelPaynkolayUygulaPaketOdeme(PDO $db, array $pending, array $pay, string $orderId): array
    {
        $pid = (int) ($pending['paket_id'] ?? 0);
        $iid = (int) ($pending['isletme_id'] ?? 0);
        $amt = round((float) ($pending['amount'] ?? $pending['tutar'] ?? 0), 2);
        $satilan_ay = max(1, (int) ($pending['satilan_ay'] ?? 0));
        if ($pid <= 0 || $iid <= 0 || $orderId === '') {
            return ['ok' => false, 'message' => 'Ödeme oturumu geçersiz.'];
        }

        try {
            $dup = $db->prepare('SELECT id FROM odemeler WHERE isletme_id = ? AND islem_no = ? LIMIT 1');
            $dup->execute([$iid, $orderId]);
            if ($dup->fetchColumn()) {
                if (function_exists('gmParamOdemeCallbackComplete')) {
                    gmParamOdemeCallbackComplete($db, $orderId);
                }
                if (function_exists('gmPanelParamOdemePendingMark')) {
                    gmPanelParamOdemePendingMark($db, $orderId, 'completed');
                }
                unset($_SESSION['pending_panel_paket_odeme']);
                return ['ok' => true, 'message' => 'Ödeme zaten işlendi.', 'redirect' => 'paket'];
            }
        } catch (Throwable $eDup) {
        }

        $paketInc = dirname(__DIR__) . '/includes/paket-helper.php';
        if (is_file($paketInc)) {
            require_once $paketInc;
        }
        $modulInc = dirname(__DIR__) . '/includes/modul-yonetim.php';
        if (is_file($modulInc)) {
            require_once $modulInc;
        }

        if (!function_exists('gmPaketYukleIsletmeIcin')) {
            return ['ok' => false, 'message' => 'Paket yardımcısı yüklenemedi.'];
        }
        $paketRow = gmPaketYukleIsletmeIcin($db, $pid, $iid);
        if (!is_array($paketRow)) {
            return ['ok' => false, 'message' => 'Paket bulunamadı.'];
        }
        if (function_exists('gmPaketSatilanAyDogrula')) {
            $satilan_ay = gmPaketSatilanAyDogrula($paketRow, $satilan_ay > 0 ? $satilan_ay : (int) ($paketRow['sure_ay'] ?? 1));
        }
        $sure = max(1, (int) $satilan_ay);
        $gmIncRoot = dirname(__DIR__, 3) . '/inc';

        try {
            $db->beginTransaction();
            $db->prepare(
                "UPDATE isletmeler SET paket_id = ?, durum = 'aktif', paket_bitis_tarihi = DATE_ADD(IF(paket_bitis_tarihi > NOW(), paket_bitis_tarihi, NOW()), INTERVAL ? MONTH) WHERE id = ?"
            )->execute([$pid, $sure, $iid]);

            $tutar = $amt > 0
                ? $amt
                : (function_exists('gmPaketToplamFiyat') ? gmPaketToplamFiyat($paketRow, $sure, $db) : $amt);
            $db->prepare(
                'INSERT INTO odemeler (isletme_id, paket_id, tutar, satilan_ay, islem_no, pos_saglayici, param_islem_id, param_dekont_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $iid,
                $pid,
                $tutar,
                $sure,
                $orderId,
                'paynkolay',
                (string) ($pay['islem_id'] ?? $orderId),
                (string) ($pay['dekont_id'] ?? ''),
            ]);
            $odemeId = (int) $db->lastInsertId();
            $db->commit();
        } catch (Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            if (function_exists('gmParamOdemeCallbackFail')) {
                gmParamOdemeCallbackFail($db, $orderId, $e->getMessage());
            }
            if (function_exists('gmPanelParamOdemePendingMark')) {
                gmPanelParamOdemePendingMark($db, $orderId, 'failed');
            }
            return ['ok' => false, 'message' => $e->getMessage()];
        }

        if ($odemeId > 0) {
            try {
                require_once $gmIncRoot . '/bifatura-helper.php';
                if (function_exists('gmBifaturaOdemeSonrasiKayit')) {
                    gmBifaturaOdemeSonrasiKayit($db, $odemeId);
                }
            } catch (Throwable $bfEx) {
                error_log('bifatura odeme kayit: ' . $bfEx->getMessage());
            }
        }
        try {
            require_once $gmIncRoot . '/referans-kod-helper.php';
            if (function_exists('gmEnsureIsletmeReferansOdulSchema')) {
                gmEnsureIsletmeReferansOdulSchema($db);
            }
            if (function_exists('gmIsletmeReferansOduluIlkPaketOdemeSonrasi')) {
                $refOdul = gmIsletmeReferansOduluIlkPaketOdemeSonrasi($db, $iid);
                if (!($refOdul['ok'] ?? false)) {
                    error_log('paket referans odul: ' . ($refOdul['message'] ?? 'bilinmiyor'));
                }
            }
        } catch (Throwable $refEx) {
            error_log('paket referans odul exception: ' . $refEx->getMessage());
        }
        try {
            require_once $gmIncRoot . '/bayi-komisyon-helper.php';
            require_once $gmIncRoot . '/gm-pdo-factory.php';
            if (function_exists('gm_pdo_get') && function_exists('gmBayiKomisyonIsle')) {
                $bayidbKom = gm_pdo_get('bayi');
                $komTutar = $amt > 0
                    ? $amt
                    : (function_exists('gmPaketToplamFiyat') ? gmPaketToplamFiyat($paketRow, $sure, $db) : $amt);
                $komSonuc = gmBayiKomisyonIsle($db, $bayidbKom, $iid, $orderId, (float) $komTutar, $pid, $sure, date('Y-m-d H:i:s'));
                if (!$komSonuc['ok'] && ($komSonuc['mesaj'] ?? '') !== 'Bayi referansı yok.') {
                    error_log('paket komisyon: ' . ($komSonuc['mesaj'] ?? ''));
                }
            }
        } catch (Throwable $komEx) {
            error_log('paket komisyon exception: ' . $komEx->getMessage());
        }

        if (function_exists('gmApplyPaketModulSablonu')) {
            gmApplyPaketModulSablonu($db, $iid, $pid);
        }
        if (function_exists('gmParamOdemeCallbackComplete')) {
            gmParamOdemeCallbackComplete($db, $orderId);
        }
        if (function_exists('gmPanelParamOdemePendingMark')) {
            gmPanelParamOdemePendingMark($db, $orderId, 'completed');
        }
        unset($_SESSION['pending_panel_paket_odeme']);

        $yeniBitis = '';
        try {
            $bitisSt = $db->prepare('SELECT paket_bitis_tarihi FROM isletmeler WHERE id = ? LIMIT 1');
            $bitisSt->execute([$iid]);
            $yeniBitis = (string) $bitisSt->fetchColumn();
        } catch (Throwable $eBitis) {
        }

        return [
            'ok' => true,
            'message' => 'Ödeme alındı, üyeliğiniz güncellendi.',
            'redirect' => 'paket',
            'paket_bitis_tarihi' => $yeniBitis,
            'uzatilan_ay' => $sure,
        ];
    }
}

if (!function_exists('gmPanelPaynkolayCallbackServerApply')) {
    /**
     * Callback sayfasında JS beklemeden paket ödemesini işler.
     *
     * @param array<string,mixed> $payload
     * @param array<string,mixed>|null $pending
     * @return array{ok:bool,message:string,redirect?:string}
     */
    function gmPanelPaynkolayCallbackServerApply(PDO $db, array $payload, ?array $pending, string $tip): array
    {
        $payload = function_exists('gmPaynkolayNormalizeCallbackPayload')
            ? gmPaynkolayNormalizeCallbackPayload($payload)
            : $payload;
        if (!gmPaynkolayValidateResponseHash($payload, gmPaynkolayResolveConfig($db))) {
            return ['ok' => false, 'message' => 'Güvenlik doğrulaması başarısız (hash).'];
        }
        if (!gmPaynkolayCallbackIsSuccess($payload)) {
            $msg = trim((string) ($payload['RESPONSE_DATA'] ?? 'Ödeme banka tarafından reddedildi.'));
            return ['ok' => false, 'message' => $msg !== '' ? $msg : 'Ödeme başarısız.'];
        }
        if (!is_array($pending) || empty($pending['siparis_id'])) {
            return ['ok' => false, 'message' => 'Bekleyen ödeme kaydı bulunamadı.'];
        }

        $oldPost = $_POST;
        $_POST = array_merge(is_array($oldPost) ? $oldPost : [], $payload, [
            'orderId' => (string) $pending['siparis_id'],
            'provider' => 'paynkolay',
        ]);
        $caught = null;
        $jsonCikis = static function (string $durum, string $mesaj = '', array $ekstra = []) use (&$caught): void {
            $caught = array_merge(['status' => $durum, 'message' => $mesaj], $ekstra);
            throw new RuntimeException('gm-pnk-json');
        };
        try {
            $bas = gmPanelPaynkolayOdemeTamamlaBaslangic(
                $jsonCikis,
                $db,
                $pending,
                'pending_panel_paket_odeme',
                0
            );
        } catch (RuntimeException $e) {
            $_POST = $oldPost;
            if ($caught) {
                $already = (($caught['status'] ?? '') === 'success') || (($caught['status'] ?? '') === 'tamam');
                return [
                    'ok' => $already,
                    'message' => (string) ($caught['message'] ?? $e->getMessage()),
                    'redirect' => (string) ($caught['redirect'] ?? 'paket'),
                ];
            }
            return ['ok' => false, 'message' => $e->getMessage()];
        }
        $_POST = $oldPost;
        if (!is_array($bas)) {
            return ['ok' => false, 'message' => 'Ödeme doğrulanamadı.'];
        }

        $orderId = (string) $bas['orderId'];
        $islemGuid = trim((string) ($bas['referenceCode'] ?? '')) !== ''
            ? (string) $bas['referenceCode']
            : (trim((string) ($bas['clientRefCode'] ?? '')) !== '' ? (string) $bas['clientRefCode'] : $orderId);

        if (function_exists('gmParamOdemeCallbackClaim')) {
            if (!gmParamOdemeCallbackClaim($db, $orderId, $islemGuid)) {
                return ['ok' => true, 'message' => 'Ödeme zaten işlendi.', 'redirect' => 'paket'];
            }
        } elseif (is_file(dirname(__DIR__, 3) . '/inc/param-pos-client.php')) {
            require_once dirname(__DIR__, 3) . '/inc/param-pos-client.php';
            if (function_exists('gmParamOdemeCallbackClaim') && !gmParamOdemeCallbackClaim($db, $orderId, $islemGuid)) {
                return ['ok' => true, 'message' => 'Ödeme zaten işlendi.', 'redirect' => 'paket'];
            }
        }

        $pay = gmPanelPaynkolayOdemeFinalize($bas);
        if (empty($pay['ok'])) {
            if (function_exists('gmParamOdemeCallbackFail')) {
                gmParamOdemeCallbackFail($db, $orderId, (string) ($pay['message'] ?? ''));
            }
            if (function_exists('gmPanelParamOdemePendingMark')) {
                gmPanelParamOdemePendingMark($db, $orderId, 'failed');
            }
            return ['ok' => false, 'message' => (string) ($pay['message'] ?? 'Ödeme tamamlanamadı.')];
        }

        $tip = strtolower(trim($tip));
        if ($tip === '' || $tip === 'paket' || $tip === 'panel') {
            return gmPanelPaynkolayUygulaPaketOdeme($db, $pending, $pay, $orderId);
        }

        return [
            'ok' => true,
            'message' => 'Ödeme doğrulandı, işlem tamamlanıyor.',
            'redirect' => '',
            'needs_js' => true,
        ];
    }
}
