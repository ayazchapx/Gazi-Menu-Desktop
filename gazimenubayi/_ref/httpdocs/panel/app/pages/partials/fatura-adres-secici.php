<?php
/**
 * Fatura ayarları — il / ilçe / mahalle seçici.
 *
 * @var string $adres_prefix kurumsal|sahis
 * @var array<string,mixed>|null $fatura
 */
$adres_prefix = (string) ($adres_prefix ?? 'kurumsal');
if (!in_array($adres_prefix, ['kurumsal', 'sahis'], true)) {
    $adres_prefix = 'kurumsal';
}
$fatura = is_array($fatura ?? null) ? $fatura : [];
$p = $adres_prefix;
$ilVal = (string) ($fatura[$p . '_il'] ?? '');
$ilceVal = (string) ($fatura[$p . '_ilce'] ?? '');
$mahalleVal = (string) ($fatura[$p . '_mahalle'] ?? '');
$sokakVal = (string) ($fatura[$p . '_sokak'] ?? '');
?>
<div class="gm-fatura-adres contents" data-adres-prefix="<?= htmlspecialchars($p, ENT_QUOTES, 'UTF-8') ?>">
    <div class="ay-inv-full">
        <label class="ay-label">Ülke</label>
        <select class="ay-form-input gm-adres-ulke" disabled>
            <option selected>Türkiye</option>
        </select>
    </div>
    <div>
        <label class="ay-label">İl</label>
        <select
            id="<?= htmlspecialchars($p, ENT_QUOTES, 'UTF-8') ?>_il_select"
            class="ay-form-input gm-adres-il"
            data-name-field="<?= htmlspecialchars($p . '_il', ENT_QUOTES, 'UTF-8') ?>"
            data-selected-name="<?= htmlspecialchars($ilVal, ENT_QUOTES, 'UTF-8') ?>"
        >
            <option value="">İl seçin</option>
        </select>
        <input type="hidden" name="<?= htmlspecialchars($p . '_il', ENT_QUOTES, 'UTF-8') ?>" id="<?= htmlspecialchars($p, ENT_QUOTES, 'UTF-8') ?>_il" value="<?= htmlspecialchars($ilVal, ENT_QUOTES, 'UTF-8') ?>">
    </div>
    <div>
        <label class="ay-label">İlçe</label>
        <select
            id="<?= htmlspecialchars($p, ENT_QUOTES, 'UTF-8') ?>_ilce_select"
            class="ay-form-input gm-adres-ilce"
            data-name-field="<?= htmlspecialchars($p . '_ilce', ENT_QUOTES, 'UTF-8') ?>"
            data-selected-name="<?= htmlspecialchars($ilceVal, ENT_QUOTES, 'UTF-8') ?>"
            disabled
        >
            <option value="">Önce il seçin</option>
        </select>
        <input type="hidden" name="<?= htmlspecialchars($p . '_ilce', ENT_QUOTES, 'UTF-8') ?>" id="<?= htmlspecialchars($p, ENT_QUOTES, 'UTF-8') ?>_ilce" value="<?= htmlspecialchars($ilceVal, ENT_QUOTES, 'UTF-8') ?>">
    </div>
    <div>
        <label class="ay-label">Mahalle / Köy</label>
        <select
            id="<?= htmlspecialchars($p, ENT_QUOTES, 'UTF-8') ?>_mahalle_select"
            class="ay-form-input gm-adres-mahalle"
            data-name-field="<?= htmlspecialchars($p . '_mahalle', ENT_QUOTES, 'UTF-8') ?>"
            data-selected-name="<?= htmlspecialchars($mahalleVal, ENT_QUOTES, 'UTF-8') ?>"
            disabled
        >
            <option value="">Önce ilçe seçin</option>
        </select>
        <input type="hidden" name="<?= htmlspecialchars($p . '_mahalle', ENT_QUOTES, 'UTF-8') ?>" id="<?= htmlspecialchars($p, ENT_QUOTES, 'UTF-8') ?>_mahalle" value="<?= htmlspecialchars($mahalleVal, ENT_QUOTES, 'UTF-8') ?>">
    </div>
    <div class="ay-inv-full">
        <label class="ay-label">Sokak / Bina no / Daire</label>
        <input
            type="text"
            name="<?= htmlspecialchars($p . '_sokak', ENT_QUOTES, 'UTF-8') ?>"
            value="<?= htmlspecialchars($sokakVal, ENT_QUOTES, 'UTF-8') ?>"
            class="ay-form-input"
        placeholder="Örn: Atatürk Cd. No:12 D:3"
    >
</div>
</div>
