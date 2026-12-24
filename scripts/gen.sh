#!/bin/sh
# gen.sh  Builds the package and every sample into out/.
# Then: sh checks/verify.sh, and node checks/verify.mjs out chromium, and again with webkit.
set -e
S="$(cd "$(dirname "$0")/.." && pwd)"; O="$S/out"; M="$S/checks/samples"; ZD="$S/packages/deck/dist/cli.js"
cd "$S"; npm run build --workspace packages/deck | tail -1
DECK_HOME="$(mktemp -d -t zz-deck-gen-home.XXXXXX)"; export DECK_HOME; trap 'rm -rf "$DECK_HOME"' EXIT INT TERM
rm -rf "$O/work"; mkdir -p "$O/work"
zd() { node "$ZD" "$@"; }
for l in zh-CN en-US; do for s in talk product; do zd example $s --lang $l --out "$O/work/$s.$l" >/dev/null; done; done
zd deck build "$O/work/talk.zh-CN/slides.html" --doc "$O/work/talk.zh-CN/article.md" --lang zh-CN --out "$O/sample.html" --audience-out "$O/share.html" >/dev/null
zd deck build "$O/work/talk.en-US/slides.html" --doc "$O/work/talk.en-US/article.md" --lang en-US --out "$O/en.html" >/dev/null
zd deck build "$O/work/product.zh-CN/slides.html" --doc "$O/work/product.zh-CN/article.md" --lang zh-CN --template "$M/tessimer" --out "$O/Tessimer.html" >/dev/null
zd deck build "$O/work/product.en-US/slides.html" --doc "$O/work/product.en-US/article.md" --lang en-US --template "$M/tessimer" --out "$O/Tessimer-EN.html" >/dev/null
zd deck build "$M/plain.html" --lang en-US --doc "$M/memo.md" --out "$O/Memo.html" >/dev/null
zd deck build "$M/plain.html" --title "Handbook" --lang en-US --doc "$M/big.md" --out "$O/Big.html" >/dev/null
zd deck build "$M/plain.html" --lang en-US --out "$O/SlidesOnly.html" >/dev/null
zd deck build "$M/plain.html" --doc "$M/memo.md" --lang en-US --template "$M/templates/dark" --out "$O/Dark.html" >/dev/null
for h in a b c e; do H=$(printf '%s' "$h" | tr a-z A-Z); zd deck build "$O/work/product.en-US/slides.html" --doc "$O/work/product.en-US/article.md" --lang en-US --template "$M/templates/hostile-svg-$h" --out "$O/HostileSvg$H.html" >/dev/null; done
cp "$S/packages/deck/payload/deck-guidebook.html" "$O/Guidebook.html"
echo generated
