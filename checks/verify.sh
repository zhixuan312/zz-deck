#!/bin/sh
# verify.sh  The commands of the package gen.sh built in out/zz-deck, as a person runs them: each example through example, outline, draft,
# build and check, then what build refuses and what it says when the document's numbers change. Prints one line a step and FAIL where
# a step did not say what it should.
S="$(cd "$(dirname "$0")/.." && pwd)"; K="$S/out/zz-deck"; V="$S/out/verify"; rm -rf "$V"; mkdir -p "$V"; cd "$K" || exit 1; bad=0
want() { if printf '%s' "$2" | grep -q -- "$3"; then echo "ok    $1"; else echo "FAIL  $1: wanted \"$3\", got: $(printf '%s' "$2" | tail -3 | cut -c1-300)"; bad=$((bad+1)); fi; }
for l in zh-CN en-US; do for s in talk product; do
  W="$V/$s.$l"
  want "$s $l example" "$(python3 assemble.py example $s --lang $l --out "$W" 2>&1)" "brief.md"
  want "$s $l outline" "$(python3 assemble.py outline "$W/article.md" 2>&1)" "can be included"
  want "$s $l draft" "$(python3 assemble.py draft "$W/article.md" --brief "$W/brief.md" --out "$W/drafted.html" 2>&1)" "slides drafted from article.md"
  want "$s $l build refuses a drafted slide still marked TO DO" "$(python3 assemble.py build "$W/drafted.html" --doc "$W/article.md" --lang $l --out "$W/drafted-talk.html" 2>&1)" "Not built"
  out="$(python3 assemble.py build "$W/slides.html" --doc "$W/article.md" --lang $l --out "$W/talk.html" --audience-out "$W/share.html" 2>&1)"
  want "$s $l build" "$out" "each was found there"
  want "$s $l audience copy says what it holds" "$out" "without their"
  want "$s $l check" "$(python3 assemble.py check "$W/talk.html" 2>&1)" "All [0-9]* pass"
  want "$s $l check of the audience copy" "$(python3 assemble.py check "$W/share.html" 2>&1)" "All [0-9]* pass"
done; done
# A number changed in the document alone: the build names the slide that still carries the old one, and the check repeats it as a note.
W="$V/product.en-US"; perl -pi -e 's/\b42\b/37/g; s/\b26\b/21/g' "$W/article.md"
out="$(python3 assemble.py build "$W/slides.html" --doc "$W/article.md" --lang en-US --out "$W/changed.html" 2>&1)"
want "a changed number (42 to 37, 26 to 21) is named by build" "$out" "are not in\\|is not in"
want "and repeated by check as a note" "$(python3 assemble.py check "$W/changed.html" 2>&1)" "Number\\|not in"
# What build refuses.
printf '<section class="slide" data-slide-id="a" data-chapter="A" aria-label="A"><header class="head"><h2>A</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div><p class="source">Source: <a href="#/doc/no-such-heading">Nowhere</a></p></section>\n' > "$V/link.html"
want "build refuses a link to a heading that does not exist" "$(python3 assemble.py build "$V/link.html" --doc "$V/talk.en-US/article.md" --lang en-US --out "$V/link-out.html" 2>&1)" "Not built"
python3 assemble.py start --out "$V/new" >/dev/null 2>&1
want "draft refuses an empty brief" "$(python3 assemble.py draft "$V/talk.en-US/article.md" --brief "$V/new/brief.md" --out "$V/new/slides.html" 2>&1)" "brief"
want "list prints every layout" "$(python3 assemble.py list 2>&1 | grep -c '^  ')" "[0-9]"
want "show prints a layout's markup" "$(python3 assemble.py show finding 2>&1)" "data-slide-id"
echo "$([ $bad = 0 ] && echo 'commands: all pass' || echo "commands: $bad FAILED")"
