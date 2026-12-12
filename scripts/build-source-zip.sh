#!/usr/bin/env bash
# GaziMenu Setup kaynak zip — node_modules haric, guncel dist dahil.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
VERSION="$(node -p "require('./package.json').version")"
OUT="/var/www/vhosts/gazimenu.com.tr/setupyeni/GaziMenu-Setup-Source-${VERSION}.zip"

echo "Bundle olusturuluyor..."
npm run build:bundle

echo "Zip paketleniyor: $OUT"
rm -f "$OUT"
zip -rq "$OUT" . \
  -x 'node_modules/*' \
  -x 'release/*' \
  -x '.git/*' \
  -x '*.zip' \
  -x 'installers/*' \
  -x 'SumatraPDF.exe' \
  -x '*/SumatraPDF.exe'

echo "Tamam: $OUT ($(du -h "$OUT" | cut -f1))"
