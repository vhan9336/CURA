#!/usr/bin/env bash
# Build the CURA Android APK with the Android SDK tools only (no Gradle).
# Output: web/download/cura.apk
set -euo pipefail
cd "$(dirname "$0")/.."

SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/AppData/Local/Android/Sdk}}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
OUT="build/android"
APP_URL="${CURA_APP_URL:-https://bitter-ties-love.loca.lt}"
KEYSTORE="$OUT/cura.jks"
STOREPASS="curacura"

for tool in "$BT/aapt2.exe" "$BT/d8.bat" "$BT/zipalign.exe" "$BT/apksigner.bat" "$PLATFORM"; do
  if [ ! -e "$tool" ]; then
    echo "Missing Android tool: $tool"
    echo "Set ANDROID_SDK_ROOT to your Android SDK folder."
    exit 1
  fi
done

rm -rf "$OUT"
mkdir -p "$OUT/res" "$OUT/gen" "$OUT/classes" "$OUT/dex" "$OUT/apk" web/download

cp -r android/res/. "$OUT/res/"
sed -i "s|__CURA_APP_URL__|$APP_URL|" "$OUT/res/values/strings.xml"

echo "Packaging resources..."
"$BT/aapt2.exe" compile --dir "$OUT/res" -o "$OUT/res.zip"
"$BT/aapt2.exe" link \
  -o "$OUT/apk/base.apk" \
  -I "$PLATFORM" \
  --manifest android/AndroidManifest.xml \
  -R "$OUT/res.zip" \
  --java "$OUT/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 34 \
  --auto-add-overlay

echo "Compiling Java..."
find android/src "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
javac --release 11 -Xlint:-options -classpath "$PLATFORM" -d "$OUT/classes" @"$OUT/sources.txt"

echo "Building dex..."
find "$OUT/classes" -name '*.class' > "$OUT/classes.txt"
"$BT/d8.bat" --release --min-api 26 --lib "$PLATFORM" --output "$OUT/dex" @"$OUT/classes.txt"

python android/add-dex.py "$OUT/apk/base.apk" "$OUT/dex/classes.dex" "$OUT/apk/unsigned.apk"

echo "Aligning..."
"$BT/zipalign.exe" -f -p 4 "$OUT/apk/unsigned.apk" "$OUT/apk/aligned.apk"

if [ ! -f "$KEYSTORE" ]; then
  echo "Creating a signing key..."
  keytool -genkeypair -noprompt \
    -keystore "$KEYSTORE" \
    -alias cura \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass "$STOREPASS" \
    -keypass "$STOREPASS" \
    -dname "CN=CURA, O=CURA, C=US" >/dev/null
fi

echo "Signing..."
"$BT/apksigner.bat" sign \
  --ks "$KEYSTORE" \
  --ks-pass "pass:$STOREPASS" \
  --key-pass "pass:$STOREPASS" \
  --out web/download/cura.apk \
  "$OUT/apk/aligned.apk"

"$BT/apksigner.bat" verify web/download/cura.apk
echo "APK ready: web/download/cura.apk ($(du -h web/download/cura.apk | cut -f1))"
echo "Default server address: $APP_URL"
