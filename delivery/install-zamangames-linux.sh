#!/usr/bin/env bash
# Zaman Games - Linux edition 1.0.22-linux.1 (تجريبي)
# Downloads the parts from the project Drive folder, joins them, checks sha256,
# and leaves a runnable AppImage (or the portable tar.gz with --tar).
#
#   bash install-zamangames-linux.sh            # AppImage
#   bash install-zamangames-linux.sh --tar      # portable tar.gz
#   bash install-zamangames-linux.sh --dir /opt/zg
#
# No root needed. Needs curl and sha256sum (any normal Linux).
set -euo pipefail

APPIMAGE_SHA="bf486a20c081e07229efb6b1a24983aade084f33c69667c637cac0e68a259e09"
APPIMAGE_SIZE=200153592
TGZ_SHA="401c6a2a664c17d53a223c241e0467701d60f3f158551545bbe6ca4d4f760338"
TGZ_SIZE=209359942

# Drive file ids, in order. 25 MB parts (the uploader refuses larger files).
APPIMAGE_IDS=(
  1MnCcG9EGjlzqUHl35MBL8SbjJk-bHRMA
  1V3wirS_g5gOvdZrBGADuV497OUDtR66v
  1pASOzvni_BRslHEHwhaxqNW1x1LgQrwQ
  1qpJ1hr00JyWHD4a2Ye0lIHxl10znNhLB
  1pY-Op_avvPHCFCSGFN7GyoXCGwNcgTJR
  1DF_BZdISe1cShx9efCiikGIj6_IvlkfF
  1diG2WCmXMqVZHu5ffXiEYXnB4_dZwhgP
  1c7wyxFZH4D5mFcrrp7R80GiI6LBF5dM-
  1glrl-1KuAQldlyy6kZvuwE2FLRisTXCG
)
TGZ_IDS=(
  1Os7RTff3tOlBiGskljWCyOgTr0S1IG8h
  1no-p7TX5eDe6HMy5h0VImPD-Xxenim0y
  1-VQuTczvJkoJW2l2C_uZHmlGVKvsAsDX
  1a7LPwnoupY4aKfKoICUDKVYzXuWfcWNk
  15BhuzwhH6z6ro0tdhSdacz_BmoWquaJo
  1fJ7XQCH-6sPLmAwy1Js-hphgeT7SYISW
  14TjKRtKOXVnmWTPYUXCpKgF7Z3PWJ1zs
  1tyLs3GuVsmZp___qRa2VuYHBxr9j5SFB
  1d8FkyKS_WPsTqWPktCmX-KkFIClH4_Te
)

MODE=appimage
DIR="$PWD/zamangames-linux"
while [ $# -gt 0 ]; do
  case "$1" in
    --tar) MODE=tar; shift ;;
    --appimage) MODE=appimage; shift ;;
    --dir) DIR="$2"; shift 2 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

command -v curl >/dev/null || { echo "curl is required" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "sha256sum is required" >&2; exit 1; }

if [ "$MODE" = tar ]; then
  NAME="ZamanGames-Linux-1.0.22-linux.1-x86_64.tar.gz"
  WANT_SHA="$TGZ_SHA"; WANT_SIZE=$TGZ_SIZE
  PREFIX="tgz"; IDS=("${TGZ_IDS[@]}")
else
  NAME="ZamanGames-Linux-1.0.22-linux.1-x86_64.AppImage"
  WANT_SHA="$APPIMAGE_SHA"; WANT_SIZE=$APPIMAGE_SIZE
  PREFIX="appimage"; IDS=("${APPIMAGE_IDS[@]}")
fi

mkdir -p "$DIR"
cd "$DIR"

echo "== Zaman Games - Linux (تجريبي) =="
echo "downloading ${#IDS[@]} parts into $DIR"

i=0
for id in "${IDS[@]}"; do
  part=$(printf '%s.%02d.part' "$PREFIX" "$i")
  if [ -s "$part" ]; then
    echo "  $part already here, skipping"
  else
    echo "  $part ..."
    # Drive serves an HTML "virus scan warning" page for big files on the old
    # uc?export=download URL; the usercontent endpoint with confirm=t returns the bytes.
    curl -fL --retry 3 --retry-delay 2 --connect-timeout 20 -o "$part" \
      "https://drive.usercontent.google.com/download?id=$id&export=download&confirm=t" \
      || { echo "download failed for $part - open the Drive folder and download it by hand, keep the same names, then re-run this script" >&2; exit 1; }
    if head -c 300 "$part" | grep -qi '<!DOCTYPE html'; then
      echo "got an HTML page instead of data for $part - Drive blocked the direct download." >&2
      echo "open the Drive folder, download the parts by hand with the same names, then re-run." >&2
      rm -f "$part"; exit 1
    fi
  fi
  i=$((i+1))
done

echo "joining parts"
: > "$NAME"
for part in "$PREFIX".*.part; do cat "$part" >> "$NAME"; done

size=$(wc -c < "$NAME" | tr -d ' ')
if [ "$size" != "$WANT_SIZE" ]; then
  echo "size mismatch: got $size bytes, expected $WANT_SIZE - one part is incomplete. Delete the .part files and re-run." >&2
  exit 1
fi

echo "checking sha256"
echo "$WANT_SHA  $NAME" | sha256sum -c - || { echo "sha256 mismatch - do not run this file. Delete the .part files and re-run." >&2; exit 1; }

if [ "$MODE" = tar ]; then
  tar -xzf "$NAME"
  echo
  echo "done: $DIR/ZamanGames-Linux-1.0.22-linux.1-x86_64"
  echo "run:  cd \"$DIR/ZamanGames-Linux-1.0.22-linux.1-x86_64\" && ./zamangames"
else
  chmod +x "$NAME"
  # A double-click on the AppImage fails on machines without a usable FUSE
  # ("Cannot mount AppImage, please check your FUSE setup"). This wrapper runs it
  # directly when FUSE works and falls back to the extract-and-run path when it doesn't.
  cat > zamangames.sh <<'LAUNCH'
#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
APP="ZamanGames-Linux-1.0.22-linux.1-x86_64.AppImage"
if [ -e /dev/fuse ] && ( : < /dev/fuse ) 2>/dev/null; then
  exec "./$APP" "$@"
fi
echo "FUSE is not usable here, starting the extracted copy instead..."
exec "./$APP" --appimage-extract-and-run "$@"
LAUNCH
  chmod +x zamangames.sh
  echo
  echo "done: $DIR/$NAME"
  echo "run:  \"$DIR/zamangames.sh\"      (FUSE when it works, extracted copy otherwise)"
  echo "or:   \"$DIR/$NAME\""
  echo "if the window refuses to start with a sandbox error, add --no-sandbox"
fi
echo
echo "التطبيق تجريبي. لا يحتوي على BIOS أو ألعاب - بتحط ملفاتك أنت."
