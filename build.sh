#!/bin/bash
set -e
app="文枢.app/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
cat > "$app/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>studio.wenshu.preview</string>
<key>CFBundleName</key><string>文枢</string>
<key>CFBundleExecutable</key><string>Wenshu</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
EOF
if [[ ! -f "$app/Resources/icon.icns" ]]; then
 mkdir -p icon.iconset
 for n in 16 32 128 256 512; do
 sips -z $n $n web/icon.png --out icon.iconset/icon_${n}x${n}.png >/dev/null
 sips -z $((2*n)) $((2*n)) web/icon.png --out icon.iconset/icon_${n}x${n}@2x.png >/dev/null
 done
 iconutil -c icns icon.iconset -o "$app/Resources/icon.icns"
fi
if [[ App.swift -nt "$app/MacOS/Wenshu" ]]; then swiftc -parse-as-library App.swift -o "$app/MacOS/Wenshu"; fi
if [[ -f main.js ]]; then
node_modules/.bin/esbuild main.js --bundle --minify --outfile=web/main.js
cp web/* "$app/Resources/"
codesign --force -s - 文枢.app
fi
