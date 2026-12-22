#!/bin/sh
# gen.sh  Builds the package from src into out/zz-deck and out/zz-deck.zip, then every sample into out.
# Then: sh checks/verify.sh, and node checks/verify.mjs out chromium, and again with webkit.
set -e
S="$(cd "$(dirname "$0")/.." && pwd)"; K="$S/out/zz-deck"; O="$S/out"; M="$S/checks/samples"
cd "$S/src"; node build.mjs | tail -1
cd "$K"; rm -rf "$O/work"; mkdir -p "$O/work"
for l in zh-CN en-US; do for s in talk product; do python3 assemble.py example $s --lang $l --out "$O/work/$s.$l" >/dev/null; done; done
python3 assemble.py build "$O/work/talk.zh-CN/slides.html" --doc "$O/work/talk.zh-CN/article.md" --lang zh-CN --out "$O/sample.html" --audience-out "$O/share.html" >/dev/null
python3 assemble.py build "$O/work/talk.en-US/slides.html" --doc "$O/work/talk.en-US/article.md" --lang en-US --out "$O/en.html" >/dev/null
for l in zh-CN en-US; do cp "$M/dock/brand.json" "$M/dock/dockline.svg" "$O/work/product.$l/"; done
python3 assemble.py build "$O/work/product.zh-CN/slides.html" --doc "$O/work/product.zh-CN/article.md" --lang zh-CN --brand "$O/work/product.zh-CN/brand.json" --out "$O/Dockline.html" >/dev/null
python3 assemble.py build "$O/work/product.en-US/slides.html" --doc "$O/work/product.en-US/article.md" --lang en-US --brand "$O/work/product.en-US/brand.json" --out "$O/Dockline-EN.html" >/dev/null
python3 assemble.py build "$M/plain.html" --lang en-US --doc "$M/memo.md" --out "$O/Memo.html" >/dev/null
python3 assemble.py build "$M/plain.html" --title "Handbook" --lang en-US --doc "$M/big.md" --out "$O/Big.html" >/dev/null
python3 assemble.py build "$M/plain.html" --lang en-US --out "$O/SlidesOnly.html" >/dev/null
cp "$K/deck-guidebook.html" "$O/Guidebook.html"
echo generated
