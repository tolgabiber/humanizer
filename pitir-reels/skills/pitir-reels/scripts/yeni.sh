#!/usr/bin/env bash
# Yeni bir Pıtır Reels projesi açar.
# Kullanım: yeni.sh <kisa-ad> [ana-klasör=reels]
set -euo pipefail
AD="$1"; ANA="${2:-reels}"
SK="$(cd "$(dirname "$0")/.." && pwd)"
LAUNCHER=$(ls -d "$HOME"/.claude/plugins/cache/hyperframes/hyperframes/*/skills/hyperframes/scripts/plugin-cli.mjs 2>/dev/null | tail -1 || true)
[ -n "$LAUNCHER" ] || { echo "HyperFrames eklentisi yok: claude plugin install hyperframes@hyperframes"; exit 1; }
mkdir -p "$ANA" && cd "$ANA"
[ -e "$AD" ] && { echo "$ANA/$AD zaten var"; exit 1; }
node "$LAUNCHER" init "$AD" --skip-skills >/dev/null 2>&1
cd "$AD"
mkdir -p assets/vendor assets/vo compositions tools
npm install --no-audit --no-fund --silent gsap@3.15.0
cp node_modules/gsap/dist/gsap.min.js assets/vendor/
cp "$SK/assets/pitir.svg" assets/
cp "$SK/scripts/reels_kit.py" tools/
cp "$SK/sablon/yap.py" tools/yap.py
printf 'node_modules/\n.hyperframes/\n__pycache__/\nassets/vo/*.wav\n*.mp4\n!*-final.mp4\n' > .gitignore
echo "Hazır: $ANA/$AD"
echo "Sıradaki: assets/vo/metin.txt (her satır bir cümle) yaz."
