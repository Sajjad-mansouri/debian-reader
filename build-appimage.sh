#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
BUILD="$ROOT/build-appimage"
APPDIR="$BUILD/FarsiTechReader.AppDir"
mkdir -p "$BUILD"
rm -rf "$APPDIR"
python3 -m venv "$BUILD/venv"
"$BUILD/venv/bin/pip" install --upgrade pip
"$BUILD/venv/bin/pip" install -r "$ROOT/requirements.txt" pyinstaller==6.12.0

"$BUILD/venv/bin/pyinstaller" --noconfirm --clean --windowed \
  --name farsitech-reader \
  --collect-all PySide6 \
  --collect-all shiboken6 \
  --collect-all PySide6.QtWebEngineCore \
  --collect-all PySide6.QtWebEngineWidgets \
  --add-data "$ROOT/reader_assets:reader_assets" \
  --distpath "$BUILD/dist" --workpath "$BUILD/work" \
  "$ROOT/app/main.py"

mkdir -p "$APPDIR/usr/bin" "$APPDIR/usr/share/applications" "$APPDIR/usr/share/icons/hicolor/scalable/apps"
cp -a "$BUILD/dist/farsitech-reader/." "$APPDIR/usr/bin/"
cp "$ROOT/appimage/AppRun" "$APPDIR/AppRun"
cp "$ROOT/appimage/farsitech-reader.desktop" "$APPDIR/"
cp "$ROOT/appimage/farsitech-reader.desktop" "$APPDIR/usr/share/applications/"
cp "$ROOT/appimage/farsitech-reader.svg" "$APPDIR/farsitech-reader.svg"
cp "$ROOT/appimage/farsitech-reader.svg" "$APPDIR/usr/share/icons/hicolor/scalable/apps/farsitech-reader.svg"
chmod +x "$APPDIR/AppRun"

# appimagetool is downloaded from the official AppImage project release.
TOOL="$BUILD/appimagetool-x86_64.AppImage"
if [ ! -x "$TOOL" ]; then
  curl -L --fail --retry 3 \
    https://github.com/AppImage/AppImageKit/releases/download/continuous/appimagetool-x86_64.AppImage \
    -o "$TOOL"
  chmod +x "$TOOL"
fi
ARCH=x86_64 "$TOOL" "$APPDIR" "$ROOT/FarsiTechReader-x86_64.AppImage"
echo "Created $ROOT/FarsiTechReader-x86_64.AppImage"
