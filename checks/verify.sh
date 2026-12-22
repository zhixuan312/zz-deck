#!/bin/sh
# verify.sh  The commands of the built package, as a person runs them: each example through example, outline, draft,
# build and check, then what build refuses and what it says when the document's numbers change. Prints one line a step and FAIL where
# a step did not say what it should.
S="$(cd "$(dirname "$0")/.." && pwd)"; V="$S/out/verify"; rm -rf "$V"; mkdir -p "$V/bin"; cd "$V" || exit 1; bad=0; allout=""
# zz-deck is the package bin built in packages/deck/dist.
printf '#!/bin/sh\nexec node "%s/packages/deck/dist/cli.js" "$@"\n' "$S" > "$V/bin/zz-deck"; chmod +x "$V/bin/zz-deck"; PATH="$V/bin:$PATH"; export PATH
want() { if printf '%s' "$2" | grep -q -- "$3"; then echo "ok    $1"; else echo "FAIL  $1: wanted \"$3\", got: $(printf '%s' "$2" | tail -3 | cut -c1-300)"; bad=$((bad+1)); fi; }
keep() { allout="$allout$1
"; }
for l in zh-CN en-US; do for s in talk product; do
  W="$V/$s.$l"
  out="$(zz-deck example $s --lang $l --out "$W" 2>&1)"; keep "$out"
  want "$s $l example" "$out" "brief.md"
  out="$(zz-deck deck outline "$W/article.md" 2>&1)"; keep "$out"
  want "$s $l outline" "$out" "can be included"
  out="$(zz-deck deck draft "$W/article.md" --brief "$W/brief.md" --out "$W/drafted.html" 2>&1)"; keep "$out"
  want "$s $l draft" "$out" "slides drafted from article.md"
  out="$(zz-deck deck build "$W/drafted.html" --doc "$W/article.md" --lang $l --out "$W/drafted-talk.html" 2>&1)"; keep "$out"
  want "$s $l build refuses a drafted slide still marked TO DO" "$out" "Not built"
  out="$(zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang $l --out "$W/talk.html" --audience-out "$W/share.html" 2>&1)"; keep "$out"
  want "$s $l build" "$out" "each was found there"
  want "$s $l audience copy says what it holds" "$out" "without their"
  out="$(zz-deck deck check "$W/talk.html" 2>&1)"; keep "$out"
  want "$s $l check" "$out" "All [0-9]* pass"
  out="$(zz-deck deck check "$W/share.html" 2>&1)"; keep "$out"
  want "$s $l check of the audience copy" "$out" "All [0-9]* pass"
done; done
# A number changed in the document alone: the build names the slide that still carries the old one, and the check repeats it as a note.
W="$V/product.en-US"; perl -pi -e 's/\b42\b/37/g; s/\b26\b/21/g' "$W/article.md"
out="$(zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang en-US --out "$W/changed.html" 2>&1)"; keep "$out"
want "a changed number (42 to 37, 26 to 21) is named by build" "$out" "are not in\\|is not in"
out="$(zz-deck deck check "$W/changed.html" 2>&1)"; keep "$out"
want "and repeated by check as a note" "$out" "Number\\|not in"
# What build refuses.
printf '<section class="slide" data-slide-id="a" data-chapter="A" aria-label="A"><header class="head"><h2>A</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div><p class="source">Source: <a href="#/doc/no-such-heading">Nowhere</a></p></section>\n' > "$V/link.html"
out="$(zz-deck deck build "$V/link.html" --doc "$V/talk.en-US/article.md" --lang en-US --out "$V/link-out.html" 2>&1)"; keep "$out"
want "build refuses a link to a heading that does not exist" "$out" "Not built"
out="$(zz-deck deck start --out "$V/new" 2>&1)"; keep "$out"
out="$(zz-deck deck draft "$V/talk.en-US/article.md" --brief "$V/new/brief.md" --out "$V/new/slides.html" 2>&1)"; keep "$out"
want "draft refuses an empty brief" "$out" "brief"
out="$(zz-deck layouts 2>&1)"; keep "$out"
want "list prints every layout" "$(printf '%s' "$out" | grep -c '^  ')" "[0-9]"
out="$(zz-deck layouts finding 2>&1)"; keep "$out"
want "show prints a layout's markup" "$out" "data-slide-id"
out="$(zz-deck --help 2>&1)"; keep "$out"
want "help names the new command surface" "$out" "npx zz-deck deck start"
out="$(zz-deck deck --help 2>&1)"; keep "$out"
want "deck help names the deck steps" "$out" "npx zz-deck deck build"
if printf '%s' "$allout" | grep -qE 'npx zz-deck (start|outline|draft|build|check|list|show)( |$)'; then echo "FAIL  no command output names an old top-level command form: $(printf '%s' "$allout" | grep -E 'npx zz-deck (start|outline|draft|build|check|list|show)( |$)' | head -1 | cut -c1-300)"; bad=$((bad+1)); else echo "ok    no command output names an old top-level command form"; fi
out="$(zz-deck start --out "$V/old" 2>&1)"; rc=$?
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'unknown command'; then echo "ok    old form zz-deck start is refused"; else echo "FAIL  old form zz-deck start: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template 2>&1)"; rc=$?
if [ "$rc" -ne 0 ] && [ "$(printf '%s\n' "$out" | grep -c .)" -eq 1 ] && printf '%s' "$out" | grep -q 'later version'; then echo "ok    template says it comes in a later version and exits non-zero"; else echo "FAIL  template: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
if printf '%s' "$allout" | grep -q 'python3'; then echo "FAIL  no command output names python3: $(printf '%s' "$allout" | grep 'python3' | head -1 | cut -c1-300)"; bad=$((bad+1)); else echo "ok    no command output names python3"; fi
pkgver="$(node -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).version' "$S/packages/deck/package.json")"
deckver="$(sed -n 's/.*<!-- Offline presentation \([^ ]*\) .*/\1/p' "$V/talk.en-US/talk.html" | head -1)"
manver="$(grep -o '"version": "[^"]*"' "$V/talk.en-US/talk.html" | head -1 | sed 's/.*"version": "//; s/"$//')"
if [ -n "$pkgver" ] && [ "$deckver" = "$pkgver" ] && [ "$manver" = "$pkgver" ]; then echo "ok    built deck is stamped with the package.json version ($pkgver)"; else echo "FAIL  built deck version: chassis \"$deckver\", manifest \"$manver\", package.json \"$pkgver\""; bad=$((bad+1)); fi
echo "$([ $bad = 0 ] && echo 'commands: all pass' || echo "commands: $bad FAILED")"
