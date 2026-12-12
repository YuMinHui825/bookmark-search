#!/usr/bin/env bash
#
# tools/build.sh — 把扩展打包成 dist/ 下的 .crx 和 .zip
#
#   bash tools/build.sh
#
# 产物写在扩展目录**外面**的 ../bookmark-search-dist/：
#   bookmark-search-<version>.crx   带签名的扩展包
#   bookmark-search-<version>.zip   解压后可在开发者模式「加载已解压的扩展程序」
#   bookmark-search.pem             签名私钥，首次生成后一直复用（决定扩展 ID）
#
# 放外面的原因：私钥绝不能留在扩展目录里——手动压缩整个文件夹时会被一起打出去。
# 私钥也千万别提交到任何仓库：拿到它就能给同一个扩展 ID 签任意更新。

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$(cd "$ROOT/.." && pwd)/bookmark-search-dist"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
KEY="$DIST/bookmark-search.pem"

[ -x "$CHROME" ] || { echo "找不到 Chrome：$CHROME" >&2; exit 1; }

VERSION="$(python3 -c "import json;print(json.load(open('$ROOT/manifest.json'))['version'])")"
NAME="bookmark-search-$VERSION"

mkdir -p "$DIST"

# 在临时目录里只放运行时需要的文件，避免把 dist/、tools/、私钥打进包里
STAGE="$(mktemp -d)"
cleanup() { rm -rf "$STAGE"; }
trap cleanup EXIT

cp "$ROOT/manifest.json" "$ROOT/popup.html" "$ROOT/popup.css" \
   "$ROOT/popup.js" "$ROOT/search-core.js" "$STAGE/"
cp -R "$ROOT/icons" "$STAGE/icons"

# --- .crx -------------------------------------------------------------
if [ -f "$KEY" ]; then
  "$CHROME" --pack-extension="$STAGE" --pack-extension-key="$KEY" --no-message-box
else
  "$CHROME" --pack-extension="$STAGE" --no-message-box
  mv "${STAGE}.pem" "$KEY"
  chmod 600 "$KEY"
fi
mv "${STAGE}.crx" "$DIST/$NAME.crx"

# --- .zip -------------------------------------------------------------
rm -f "$DIST/$NAME.zip"
(cd "$STAGE" && zip -qr "$DIST/$NAME.zip" .)

echo
echo "打包完成（版本 ${VERSION}）："
ls -lh "$DIST"
echo
echo "扩展 ID 由 bookmark-search.pem 决定，换机器重建时记得把这个文件带上。"
