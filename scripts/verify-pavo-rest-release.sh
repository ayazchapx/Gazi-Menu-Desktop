#!/usr/bin/env bash
# Pavo REST 2026.08.17 yayin dogrulama — otomatik kontroller + canli POS test listesi.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
FAIL=0

check() {
  local label="$1"
  local cmd="$2"
  if eval "$cmd" >/dev/null 2>&1; then
    echo "[OK] $label"
  else
    echo "[FAIL] $label"
    FAIL=$((FAIL + 1))
  fi
}

VERSION="$(node -p "require('./package.json').version")"
echo "=== GaziMenu Pavo REST yayin dogrulama ($VERSION) ==="

check "package.json surumu 2026.08.17" "test '$VERSION' = '2026.08.17'"
check "dist/main/app.js mevcut" "test -f dist/main/app.js"
check "dist icinde 2026.08.17" "grep -q '2026.08.17' dist/main/app.js"
check "dist icinde AbandonSuspendedSale" "grep -q 'AbandonSuspendedSale' dist/main/app.js"
check "dist icinde frozen GetSaleResult seq" "grep -q '_cardQueryFrozenSequence' dist/main/app.js"
check "dist icinde executeAdvanceSale" "grep -q 'executeAdvanceSale' dist/main/app.js"
check "dist icinde ExternalPayments hata mesaji" "grep -q 'ExternalPayments hazirlanamadi' dist/main/app.js"
check "src OKC_AGENT_VERSION 2026.08.17" "grep -q \"OKC_AGENT_VERSION = '2026.08.17'\" src/okc-agent/config.js"

PHP_HELPER="/var/www/vhosts/gazimenu.com.tr/httpdocs/panel/app/includes/okc-pavo-rest-helper.php"
if [ -f "$PHP_HELPER" ]; then
  check "PHP ExternalPayments CurrencyCode" "grep -q \"'CurrencyCode' => 'TRY'\" $PHP_HELPER"
  check "PHP ExternalPayments ExchangeRate" "grep -q \"'ExchangeRate' => 1.0\" $PHP_HELPER"
  check "PHP ExternalPayments Brand" "grep -q \"'Brand' =>\" $PHP_HELPER"
else
  echo "[SKIP] PHP helper bulunamadi: $PHP_HELPER"
fi

echo ""
echo "=== Canli POS test matrisi (manuel) ==="
cat <<'EOF'
1. 2 TL tam kart odeme -> InitiateSale type1, hata 178/22 yok
2. 2 TL -> 1 TL kismi kart -> StartAdvanceSale + GetSaleResult, hata 73 yok
3. 2 TL -> 1 TL kismi nakit -> Avans Mediator1
4. 1 TL avans + hesabi kapat -> ExternalPayments + InitiateSale
5. Kart poll sirasinda TransactionSequence sabit kalmali
6. Agent heartbeat -> panelde versiyon 2026.08.17 gorunmeli
EOF

echo ""
if [ "$FAIL" -gt 0 ]; then
  echo "SONUC: $FAIL otomatik kontrol basarisiz."
  exit 1
fi
echo "SONUC: Otomatik kontroller gecti. Canli POS testlerini yukaridaki listeye gore calistirin."
