#!/bin/sh
# install.sh  npm packs packages/deck, installs the tarball into an empty temp project, and runs example, deck build, deck check and skill from it.
set -e
S="$(cd "$(dirname "$0")/.." && pwd)"
T="$(mktemp -d -t zz-deck-install.XXXXXX)"
trap 'rm -rf "$T"' EXIT INT TERM
DECK_HOME="$T/deck-home"; mkdir -p "$DECK_HOME"; export DECK_HOME
P="$T/project"; mkdir -p "$P"
TGZ_NAME="$(cd "$S/packages/deck" && npm pack --pack-destination "$T" 2>/dev/null | tail -1)"
[ -f "$T/$TGZ_NAME" ] || { echo "npm pack did not write $TGZ_NAME" >&2; exit 1; }
printf '{"name":"zz-deck-install-check","private":true}\n' > "$P/package.json"
(cd "$P" && npm install --no-audit --no-fund "$T/$TGZ_NAME" >/dev/null)
(cd "$P" && npx --no-install zz-deck example talk --lang en-US --out "$P/example" >/dev/null)
(cd "$P" && npx --no-install zz-deck deck build "$P/example/slides.html" --doc "$P/example/article.md" --lang en-US --out "$P/example/talk.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck deck check "$P/example/talk.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck example product --lang en-US --out "$P/product-example" >/dev/null)
(cd "$P" && npx --no-install zz-deck template check "$P/product-example/template" >/dev/null)
(cd "$P" && npx --no-install zz-deck template seal "$P/product-example/template" --by install --at 2026-12-22T00:00:00Z >/dev/null)
(cd "$P" && npx --no-install zz-deck template check "$P/product-example/template" >/dev/null)
(cd "$P" && npx --no-install zz-deck deck build "$P/product-example/slides.html" --doc "$P/product-example/article.md" --lang en-US --template "$P/product-example/template" --out "$P/product-example/talk.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck deck check "$P/product-example/talk.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck template read "$S/checks/samples/templates/read-sample.pptx" --pages "$S/checks/samples/templates/read-one-page.pdf" --out "$P/read-look" >/dev/null)
[ -f "$P/read-look/look.json" ] && [ -f "$P/read-look/theirs/page-1.png" ] || { echo "missing template read output after install" >&2; exit 1; }
(cd "$P" && npx --no-install zz-deck template read "$S/checks/samples/companies/hadrevin/hadrevin-template.pptx" --out "$P/read-alone" >/dev/null)
(cd "$P" && npx --no-install zz-deck template check "$P/read-alone" >/dev/null)
(cd "$P" && npx --no-install zz-deck template seal "$P/read-alone" --by install --at 2026-12-22T00:00:00Z >/dev/null)
(cd "$P" && npx --no-install zz-deck template proof "$P/read-alone" --lang en-US --out "$P/proof-alone.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck example talk --lang en-US --out "$P/example-alone" >/dev/null)
(cd "$P" && npx --no-install zz-deck deck build "$P/example-alone/slides.html" --doc "$P/example-alone/article.md" --lang en-US --template "$P/read-alone" --out "$P/example-alone/talk.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck deck check "$P/example-alone/talk.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck template proof "$P/product-example/template" --lang en-US --out "$P/proof-en.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck template proof "$P/product-example/template" --lang zh-CN --out "$P/proof-zh.html" >/dev/null)
[ -s "$P/proof-en.html" ] && [ -s "$P/proof-zh.html" ] || { echo "missing template proof after install" >&2; exit 1; }
(cd "$P" && npx --no-install zz-deck skill >/dev/null)
for d in .agents/skills/zz-deck .claude/skills/zz-deck; do
  for f in SKILL.md article.md figures.md; do
    [ -f "$P/$d/$f" ] || { echo "missing $d/$f after skill install" >&2; exit 1; }
  done
done
echo "install: all pass"
