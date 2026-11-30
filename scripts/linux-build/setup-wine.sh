#!/bin/sh
# One-time setup: Ubuntu wine (6.0.3, 32+64 bit) extracted without root, plus a `wine` shim.
# electron-builder 26.x needs wine ONLY to run the NSIS build-time uninstaller stub,
# which is a 32-bit PE - so wine64 alone fails with "not supported on this system";
# wine32 + an i386 loader are required. electron-builder's own downloadable wine
# toolset (wine-11.0-linux-x86_64) is broken (missing builtin PE files:
# ntdll/wineboot/start), so we use Ubuntu's packages instead.
set -e
R=/tmp/syswine/root
mkdir -p /tmp/syswine/debs /tmp/aptlists/partial /tmp/syswine/bin
apt-get -o Dir::State::Lists=/tmp/aptlists -o APT::Architectures::=i386 update -qq || true
cd /tmp/syswine/debs
for p in wine64 libwine fonts-wine; do
  apt-get -o Dir::State::Lists=/tmp/aptlists -o Dir::Cache=/tmp/aptcache download "$p"
done
for p in wine32:i386 libwine:i386 zlib1g:i386 libc6:i386 libgcc-s1:i386; do
  apt-get -o Dir::State::Lists=/tmp/aptlists -o Dir::Cache=/tmp/aptcache -o APT::Architecture=i386 download "$p"
done
cd /tmp/syswine
for d in debs/*.deb; do dpkg -x "$d" root; done

# The host has no 32-bit ELF loader (/lib/ld-linux.so.2). Point wine's .interp at
# the extracted i386 loader through a short symlink path (must fit the old string).
mkdir -p /tmp/w
ln -sfn "$R/lib/i386-linux-gnu/ld-linux.so.2" /tmp/w/ld.so.2
python3 - <<'PYEOF'
p = '/tmp/syswine/root/usr/lib/wine/wine'
data = open(p, 'rb').read()
old = b'/lib/ld-linux.so.2\x00'
new = b'/tmp/w/ld.so.2\x00'
assert old in data and len(new) <= len(old), 'interp patch failed'
open(p, 'wb').write(data.replace(old, new + b'\x00' * (len(old) - len(new)), 1))
PYEOF

# The wineserver wrapper hardcodes /usr/lib/wine; rewrite to the extracted root.
sed -i 's|/usr/lib/wine/|/tmp/syswine/root/usr/lib/wine/|g' "$R/usr/lib/wine/wineserver"

cat > /tmp/syswine/bin/wine <<'EOS'
#!/bin/sh
R=/tmp/syswine/root
export LD_LIBRARY_PATH=$R/usr/lib/i386-linux-gnu:$R/usr/lib/x86_64-linux-gnu:$R/lib/i386-linux-gnu
export PATH=$R/usr/lib/wine:$R/usr/bin:$PATH
export WINEPREFIX=${WINEPREFIX:-/tmp/wine-eb-prefix}
exec $R/usr/lib/wine/wine "$@"
EOS
chmod +x /tmp/syswine/bin/wine
echo "wine shim ready at /tmp/syswine/bin/wine (32+64 bit)"
