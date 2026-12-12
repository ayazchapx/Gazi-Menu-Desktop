#!/usr/bin/env bash
# panel-ui paketini setupyeni'ye koyar — masaüstü açılışta hot-update alır.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$(cd "$ROOT/../setupyeni" && pwd)"
VERSION="$(node -p "require('$ROOT/package.json').version")"
UI_SRC="$ROOT/panel-ui"
ZIP_LATEST="$OUT_DIR/GaziMenu-ui-latest.zip"
ZIP_VER="$OUT_DIR/GaziMenu-ui-${VERSION}.zip"
META="$OUT_DIR/GaziMenu-ui-latest.json"

if [[ ! -d "$UI_SRC" ]]; then
  echo "panel-ui yok: $UI_SRC" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -a "$UI_SRC" "$TMP/panel-ui"

# Önce geçici rev (cache-bust query için), sonra stamp, sonra gerçek rev
REV_TMP="$(
  cd "$TMP/panel-ui" && find . -type f ! -path '*/.*' -print0 \
    | sort -z \
    | xargs -0 sha256sum \
    | sha256sum \
    | awk '{print $1}'
)"
REV12="${REV_TMP:0:12}"

# Electron Chromium eski CSS/JS cache'ini ezmesin diye index linklerine ?v=rev
IDX="$TMP/panel-ui/index.html"
if [[ -f "$IDX" ]]; then
  python3 - "$IDX" "$REV12" <<'PY'
import re, sys
path, rev = sys.argv[1], sys.argv[2]
text = open(path, encoding='utf-8').read()
def stamp(m):
    url = m.group(1)
    if url.startswith(('http://', 'https://', '//', 'data:')):
        return m.group(0)
    base = url.split('?', 1)[0]
    return m.group(0).replace(url, f'{base}?v={rev}', 1)
text = re.sub(r'(?:href|src)="([^"]+\.(?:css|js))"', stamp, text)
open(path, 'w', encoding='utf-8').write(text)
PY
fi

# Gerçek rev: stamp sonrası içerik (istemci yeni zip'i çeksin)
REV="$(
  cd "$TMP/panel-ui" && find . -type f ! -path '*/.*' -print0 \
    | sort -z \
    | xargs -0 sha256sum \
    | sha256sum \
    | awk '{print $1}'
)"

rm -f "$ZIP_LATEST" "$ZIP_VER"
( cd "$TMP" && zip -r -q "$ZIP_LATEST" panel-ui )
cp -f "$ZIP_LATEST" "$ZIP_VER"
SHA="$(sha256sum "$ZIP_LATEST" | awk '{print $1}')"

cat > "$META" <<EOF
{
  "version": "${VERSION}",
  "ui_rev": "${REV}",
  "ui_sha256": "${SHA}",
  "ui_download_url": "https://gazimenu.com.tr/setupyeni/GaziMenu-ui-latest.zip",
  "published_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF

chmod 644 "$ZIP_LATEST" "$ZIP_VER" "$META"
echo "UI update yayinlandi:"
echo "  $ZIP_LATEST"
echo "  version=$VERSION rev=${REV:0:12} sha=${SHA:0:12}"
echo "Not: Tam Electron guncellemesi icin Windows'ta npm run dist sonrasi"
echo "     release/GaziMenu-Setup-${VERSION}.exe dosyasini setupyeni/ altina kopyalayin."
