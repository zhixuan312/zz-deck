#!/bin/sh
# verify.sh  The commands of the built package, as a person runs them: each example through example, outline, draft,
# build and check, then the template commands and their refusals, what build refuses and what it says when the
# document's numbers change. Prints one line a step and FAIL where a step did not say what it should.
S="$(cd "$(dirname "$0")/.." && pwd)"; V="$S/out/verify"; rm -rf "$V"; mkdir -p "$V/bin"; cd "$V" || exit 1; bad=0; allout=""
# zz-deck is the package bin built in packages/deck/dist.
printf '#!/bin/sh\nexec node "%s/packages/deck/dist/cli.js" "$@"\n' "$S" > "$V/bin/zz-deck"; chmod +x "$V/bin/zz-deck"; PATH="$V/bin:$PATH"; export PATH
want() { if printf '%s' "$2" | grep -q -- "$3"; then echo "ok    $1"; else echo "FAIL  $1: wanted \"$3\", got: $(printf '%s' "$2" | tail -3 | cut -c1-300)"; bad=$((bad+1)); fi; }
keep() { allout="$allout$1
"; }
refused() { # name dir pattern
  out="$(zz-deck template check "$2" 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q -- "$3"; then echo "ok    $1"; else echo "FAIL  $1: exit $rc, wanted \"$3\", got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
}
for l in zh-CN en-US; do for s in talk product; do
  W="$V/$s.$l"
  out="$(zz-deck example $s --lang $l --out "$W" 2>&1)"; keep "$out"
  want "$s $l example" "$out" "brief.md"
  tpl=""; if [ "$s" = product ]; then tpl="--template $W/template"; fi
  if [ "$s" = product ] && { [ ! -f "$W/template/look.json" ] || [ -f "$W/brand.json" ]; }; then echo "FAIL  $s $l example has a template and no brand.json"; bad=$((bad+1)); fi
  out="$(zz-deck deck outline "$W/article.md" 2>&1)"; keep "$out"
  want "$s $l outline" "$out" "can be included"
  out="$(zz-deck deck draft "$W/article.md" --brief "$W/brief.md" --out "$W/drafted.html" 2>&1)"; keep "$out"
  want "$s $l draft" "$out" "slides drafted from article.md"
  out="$(zz-deck deck build "$W/drafted.html" --doc "$W/article.md" --lang $l $tpl --out "$W/drafted-talk.html" 2>&1)"; keep "$out"
  want "$s $l build refuses a drafted slide still marked TO DO" "$out" "Not built"
  out="$(zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang $l $tpl --out "$W/talk.html" --audience-out "$W/share.html" 2>&1)"; keep "$out"
  want "$s $l build" "$out" "each was found there"
  want "$s $l audience copy says what it holds" "$out" "without their"
  out="$(zz-deck deck check "$W/talk.html" 2>&1)"; keep "$out"
  want "$s $l check" "$out" "All [0-9]* pass"
  out="$(zz-deck deck check "$W/share.html" 2>&1)"; keep "$out"
  want "$s $l check of the audience copy" "$out" "All [0-9]* pass"
done; done
# The built deck records its template and seal.
out="$(grep -F '<meta name="zz-template" content="general">' "$V/talk.en-US/talk.html")"; keep "$out"
want "a deck built with no --template records general" "$out" 'content="general"'
out="$(grep -F '<meta name="zz-template" content="tessimer">' "$V/product.en-US/talk.html")"; keep "$out"
want "a deck built with --template records its template" "$out" 'content="tessimer"'
out="$(grep -F '<meta name="zz-template-seal"' "$V/product.en-US/talk.html")"; keep "$out"
want "a deck records its template's seal" "$out" 'zz-deck 2026-12-22'
# A number changed in the document alone: the build names the slide that still carries the old one, and the check repeats it as a note.
W="$V/product.en-US"; perl -pi -e 's/\b42\b/37/g; s/\b26\b/21/g' "$W/article.md"
out="$(zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang en-US --template "$W/template" --out "$W/changed.html" 2>&1)"; keep "$out"
want "a changed number (42 to 37, 26 to 21) is named by build" "$out" "are not in\\|is not in"
out="$(zz-deck deck check "$W/changed.html" 2>&1)"; keep "$out"
want "and repeated by check as a note" "$out" "Number\\|not in"
# Every template in the package, ours and each preset converted, passes check.
for d in "$S"/packages/deck/assets/templates/*; do
  out="$(zz-deck template check "$d" 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'passes check'; then echo "ok    $(basename "$d") passes template check"; else echo "FAIL  $(basename "$d") template check: exit $rc, $(printf '%s' "$out" | head -1)"; bad=$((bad+1)); fi
done
# Every family preset's accent colours must equal its family.json entry, so no preset can drift from the family.
family_bad="$(node -e '
const fs = require("fs"), path = require("path");
const root = process.argv[1];
const family = JSON.parse(fs.readFileSync(path.join(root, "packages/deck/assets/family.json"), "utf8")).family;
const templates = path.join(root, "packages/deck/assets/templates");
const pairs = [
  ["material.colors.accent", "pigment"], ["material.colors.focus", "pigment-text"], ["material.colors.mist", "pigment-soft"],
  ["material.colors.part-1", "part-1"], ["material.colors.part-2", "part-2"], ["material.colors.part-3", "part-3"],
  ["material.colors.part-4", "part-4"], ["material.colors.part-line", "part-line"], ["material.colors.whisper", "whisper"],
  ["material.shell.bar.focus", "pigment-text"], ["material.shell.bar.mist", "pigment-soft"], ["material.shell.bar.primaryHover", "pigment"],
  ["material.shell.doc.accent", "pigment"], ["material.shell.doc.focus", "pigment-text"], ["material.shell.doc.mist", "pigment-soft"],
  ["material.shell.doc.whisper", "whisper"], ["material.shell.door.wayHover", "pigment-soft"]
];
const get = (o, p) => p.split(".").reduce((v, k) => v && v[k], o);
const bad = [];
for (const name of Object.keys(family)) {
  const file = path.join(templates, name, "look.json");
  if (!fs.existsSync(file)) { bad.push("templates/" + name + " has no look.json"); continue; }
  const look = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [p, k] of pairs) {
    const value = get(look, p)?.value, want = family[name][k];
    if (typeof want !== "string" || String(value).toLowerCase() !== want.toLowerCase()) bad.push(name + " " + p + " " + value + " != family." + name + "." + k + " " + want);
  }
}
for (const name of fs.readdirSync(templates)) {
  if (!(name in family)) bad.push("templates/" + name + " has no family.json entry");
}
console.log(bad.join("; "));
' "$S")"
if [ -z "$family_bad" ]; then echo "ok    every family preset's accent colours equal its family.json entry"; else echo "FAIL  a family preset's accent colours drift from family.json: $(printf '%s' "$family_bad" | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template check "$V/product.en-US/template" 2>&1)"; keep "$out"
want "the product example template passes template check" "$out" "passes check"
# The refusal rules, each with its sample template.
T="$S/checks/samples/templates"
refused "refuses a look.json fingerprint that does not match" "$T/fingerprint" "look.json: source.fingerprint:.*does not match"
refused "refuses a frame changed since it was written" "$T/frame-hash" "look.json: source.frameHash:.*hash differs"
refused "refuses a box outside the canvas" "$T/frame-box" "look.json: frame.content.title:.*outside the 1440 x 810 canvas"
refused "refuses a body box smaller than the engine's layouts need" "$T/frame-body" "look.json: frame.content.body:.*smaller than the smallest box"
refused "refuses a material name not in the schema" "$T/material-name" "look.json: material.forms.numbers:.*not in the schema"
refused "refuses an ours contrast pair below the standard" "$T/contrast" "look.json: material.textPairs.content.body:.*below 4.5:1"
refused "refuses a face with no file" "$T/face-file" "look.json: material.faces.0 .*the face has no file"
refused "refuses a chosen item that names no page of theirs" "$T/chosen-page" "look.json: material.parts.title.color:.*names no page of theirs"
refused "refuses house with more than ten lines" "$T/house-lines" "look.json: house.lines:.*at most ten"
refused "refuses house naming a layout the engine does not have" "$T/house-layout" "look.json: house.layout:.*no-such-layout"
refused "refuses a stand-in face with no face it stands in for" "$T/font-standin" "fonts/: stand-in face Sora"
refused "refuses a font file with no licence" "$T/font-licence" "fonts/sora-variable.woff2: licence:"
refused "refuses a learned template with no pictures in theirs/" "$T/theirs-empty" "theirs/: pictures:.*cannot be sealed"
refused "refuses a value that is not a colour" "$T/value-format" "look.json: material.colors.ink:.*not a hex colour"
refused "refuses a picture path outside the look folder" "$T/path-outside" "look.json: material.logos.light:.*inside the look folder"
refused "refuses a symbolic link inside the look folder" "$T/path-outside" "look.json: source.files:.*symbolic link"
refused "refuses a logo that is not a well-formed SVG" "$T/bad-svg" "look.json: material.logos.light:.*not a well-formed SVG"
refused "refuses a face family a writer cannot take" "$T/bad-face-values" "look.json: material.faces.0.family:.*family name must be letters"
refused "refuses a face weight a writer cannot take" "$T/bad-face-values" "look.json: material.faces.0.weights.0.weight:.*weight must be 100 to 900"
refused "refuses a face style a writer cannot take" "$T/bad-face-values" "look.json: material.faces.0.weights.0.style:.*style must be normal or italic"
out="$(zz-deck template check "$T/hostile-svg-a" 2>&1)"; want "a well-formed hostile SVG logo passes check (it is inert as an image)" "$out" "passes check"
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$T/value-format" --out "$V/injection.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'template check refused' && [ ! -f "$V/injection.html" ]; then echo "ok    deck build refuses a template that template check refuses"; else echo "FAIL  deck build template check: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# A read pair under the standard passes with a note, and does not refuse.
out="$(zz-deck template check "$T/contrast-read" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'passes check' && printf '%s' "$out" | grep -q 'note look.json: textPairs.content.title: 3.20:1 is below 4.5:1'; then echo "ok    a read contrast pair under 4.5:1 passes with a note"; else echo "FAIL  read contrast pair: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# The dark test template: passes check, builds a deck, and the deck passes check.
out="$(zz-deck template check "$T/dark" 2>&1)"; keep "$out"
want "the dark test template passes check" "$out" "passes check"
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$T/dark" --out "$V/Dark.html" 2>&1)"; keep "$out"
want "a deck builds with the dark test template" "$out" "5 slides"
out="$(zz-deck deck check "$V/Dark.html" 2>&1)"; keep "$out"
want "the dark test deck passes the file's check" "$out" "All [0-9]* pass"
# Seal: writes fingerprints and a seal; refuses what check refuses.
cp -R "$S/checks/samples/tessimer" "$V/seal-me"
out="$(zz-deck template seal "$V/seal-me" --by verify --at 2026-12-22T00:00:00.000Z 2>&1)"; keep "$out"
want "template seal writes fingerprints and a seal" "$out" "sealed template"
out="$(grep -F '"by": "verify"' "$V/seal-me/look.json")"; keep "$out"
want "sealed look.json names who sealed it" "$out" "verify"
out="$(zz-deck template check "$V/seal-me" 2>&1)"; keep "$out"
want "a sealed template passes check" "$out" "passes check"
cp -R "$T/contrast" "$V/refuse-seal"
out="$(zz-deck template seal "$V/refuse-seal" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'refused'; then echo "ok    template seal refuses a template check refuses"; else echo "FAIL  template seal refusal: exit $rc, got: $(printf '%s' "$out" | head -1)"; bad=$((bad+1)); fi
# What build refuses.
printf '<section class="slide" data-slide-id="a" data-chapter="A" aria-label="A"><header class="head"><h2>A</h2></header><div class="stage"><div class="copy"><p>One.</p></div></div><p class="source">Source: <a href="#/doc/no-such-heading">Nowhere</a></p></section>\n' > "$V/link.html"
out="$(zz-deck deck build "$V/link.html" --doc "$V/talk.en-US/article.md" --lang en-US --out "$V/link-out.html" 2>&1)"; keep "$out"
want "build refuses a link to a heading that does not exist" "$out" "Not built"
out="$(zz-deck deck start --out "$V/new" 2>&1)"; keep "$out"
out="$(cat "$V/new/brief.md")"; keep "$out"
want "deck start writes the brief's Template line" "$out" "^Template:$"
out="$(zz-deck deck draft "$V/talk.en-US/article.md" --brief "$V/new/brief.md" --out "$V/new/slides.html" 2>&1)"; keep "$out"
want "draft refuses an empty brief" "$out" "brief"
out="$(zz-deck layouts 2>&1)"; keep "$out"
want "layouts prints every layout" "$(printf '%s' "$out" | grep -c '^  ')" "[0-9]"
out="$(zz-deck layouts finding 2>&1)"; keep "$out"
want "layouts <name> prints a layout's markup" "$out" "data-slide-id"
out="$(zz-deck --help 2>&1)"; keep "$out"
want "help names the new command surface" "$out" "npx zz-deck deck start"
want "help names template check" "$out" "npx zz-deck template check"
out="$(zz-deck deck --help 2>&1)"; keep "$out"
want "deck help names the deck steps" "$out" "npx zz-deck deck build"
if printf '%s' "$allout" | grep -qE 'npx zz-deck (start|outline|draft|build|check|list|show)( |$)'; then echo "FAIL  no command output names an old top-level command form: $(printf '%s' "$allout" | grep -E 'npx zz-deck (start|outline|draft|build|check|list|show)( |$)' | head -1 | cut -c1-300)"; bad=$((bad+1)); else echo "ok    no command output names an old top-level command form"; fi
out="$(zz-deck start --out "$V/old" 2>&1)"; rc=$?
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'unknown command'; then echo "ok    old form zz-deck start is refused"; else echo "FAIL  old form zz-deck start: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
# --brand and --product are gone.
out="$(zz-deck deck build "$V/talk.en-US/slides.html" --brand "$V/brand.json" --out "$V/brand.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'unrecognized arguments: --brand'; then echo "ok    --brand is refused"; else echo "FAIL  --brand: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck deck build "$V/talk.en-US/slides.html" --product wish --out "$V/product.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'unrecognized arguments: --product'; then echo "ok    --product is refused"; else echo "FAIL  --product: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template read 2>&1)"; rc=$?
if [ "$rc" -ne 0 ] && [ "$(printf '%s\n' "$out" | grep -c .)" -eq 1 ] && printf '%s' "$out" | grep -q 'later version'; then echo "ok    template read is reserved and exits non-zero"; else echo "FAIL  template read: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template proof 2>&1)"; rc=$?
if [ "$rc" -ne 0 ] && [ "$(printf '%s\n' "$out" | grep -c .)" -eq 1 ] && printf '%s' "$out" | grep -q 'later version'; then echo "ok    template proof is reserved and exits non-zero"; else echo "FAIL  template proof: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template 2>&1)"; rc=$?
if [ "$rc" -ne 0 ] && [ "$(printf '%s\n' "$out" | grep -c .)" -eq 1 ] && printf '%s' "$out" | grep -q 'later version'; then echo "ok    template says it comes in a later version and exits non-zero"; else echo "FAIL  template: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
if printf '%s' "$allout" | grep -q 'python3'; then echo "FAIL  no command output names python3: $(printf '%s' "$allout" | grep 'python3' | head -1 | cut -c1-300)"; bad=$((bad+1)); else echo "ok    no command output names python3"; fi
# No colour literal is written into the engine's CSS or scripts outside a template.
# Allow-list: the keywords transparent and currentColor; var(--name) names; white-space and other hyphenated words.
colour_bad="$(node -e '
const fs = require("fs"), path = require("path");
const dir = process.argv[1];
const files = ["deck.css", "viewer.css", "doc.css", "figures.js", "door.js", "remarks.js", "forms.js", "deck.js"];
const colour = /#[0-9a-fA-F]{3,8}\b|(?:rgba?|hsla?)\(\s*[0-9]|(?<![-\w])(white|black|red|blue|green|gray|grey|silver|navy|teal|olive|maroon|purple|orange|yellow|currentColor|transparent)(?![-\w])/g;
const allow = new Set(["transparent", "currentColor"]);
const bad = [];
for (const f of files) {
  const lines = fs.readFileSync(path.join(dir, f), "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const m of line.matchAll(colour)) {
      if (allow.has(m[0])) continue;
      // deck.js canvas colour parser sentinel fillStyle #000 is not a look value
      if (f === "deck.js" && m[0] === "#000" && line.includes("cv.fillStyle=")) continue;
      bad.push(f + ":" + (i + 1) + " " + m[0]);
    }
  });
}
console.log(bad.join("\n"));
' "$S/packages/deck/assets")"
if [ -n "$colour_bad" ]; then echo "FAIL  no colour literals outside templates: $(printf '%s' "$colour_bad" | head -3 | tr '\n' ' ')"; bad=$((bad+1)); else echo "ok    no colour literals outside templates"; fi
pkgver="$(node -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).version' "$S/packages/deck/package.json")"
deckver="$(sed -n 's/.*<!-- Offline presentation \([^ ]*\) .*/\1/p' "$V/talk.en-US/talk.html" | head -1)"
manver="$(grep -o '"version": "[^"]*"' "$V/talk.en-US/talk.html" | head -1 | sed 's/.*"version": "//; s/"$//')"
if [ -n "$pkgver" ] && [ "$deckver" = "$pkgver" ] && [ "$manver" = "$pkgver" ]; then echo "ok    built deck is stamped with the package.json version ($pkgver)"; else echo "FAIL  built deck version: chassis \"$deckver\", manifest \"$manver\", package.json \"$pkgver\""; bad=$((bad+1)); fi
echo "$([ $bad = 0 ] && echo 'commands: all pass' || echo "commands: $bad FAILED")"
