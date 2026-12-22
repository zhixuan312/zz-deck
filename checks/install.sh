#!/bin/sh
# install.sh  npm packs packages/deck, installs the tarball into an empty temp project, and runs example, deck build, deck check and skill from it.
set -e
S="$(cd "$(dirname "$0")/.." && pwd)"
T="$(mktemp -d -t zz-deck-install.XXXXXX)"
trap 'rm -rf "$T"' EXIT INT TERM
P="$T/project"; mkdir -p "$P"
TGZ_NAME="$(cd "$S/packages/deck" && npm pack --pack-destination "$T" 2>/dev/null | tail -1)"
[ -f "$T/$TGZ_NAME" ] || { echo "npm pack did not write $TGZ_NAME" >&2; exit 1; }
printf '{"name":"zz-deck-install-check","private":true}\n' > "$P/package.json"
(cd "$P" && npm install --no-audit --no-fund "$T/$TGZ_NAME" >/dev/null)
(cd "$P" && npx --no-install zz-deck example talk --lang en-US --out "$P/example" >/dev/null)
(cd "$P" && npx --no-install zz-deck deck build "$P/example/slides.html" --doc "$P/example/article.md" --lang en-US --out "$P/example/talk.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck deck check "$P/example/talk.html" >/dev/null)
(cd "$P" && npx --no-install zz-deck skill >/dev/null)
for d in .agents/skills/zz-deck .claude/skills/zz-deck; do
  for f in SKILL.md article.md figures.md; do
    [ -f "$P/$d/$f" ] || { echo "missing $d/$f after skill install" >&2; exit 1; }
  done
done
echo "install: all pass"
