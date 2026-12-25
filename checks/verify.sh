#!/bin/sh
# verify.sh  The commands of the built package, as a person runs them: each example through example, outline, draft,
# build and check, then the template commands and their refusals, what build refuses and what it says when the
# document's numbers change. Prints one line a step and FAIL where a step did not say what it should.
S="$(cd "$(dirname "$0")/.." && pwd)"; V="$S/out/verify"; rm -rf "$V"; mkdir -p "$V/bin"; cd "$V" || exit 1; bad=0; allout=""
# Every run of the package gets an empty DECK_HOME of its own, so a template kept on this computer changes nothing here.
DECK_HOME="$(mktemp -d -t zz-deck-verify-home.XXXXXX)"; export DECK_HOME; trap 'rm -rf "$DECK_HOME"' EXIT INT TERM
# zz-deck is the package bin built in packages/deck/dist.
printf '#!/bin/sh\nexec node "%s/packages/deck/dist/cli.js" "$@"\n' "$S" > "$V/bin/zz-deck"; chmod +x "$V/bin/zz-deck"; PATH="$V/bin:$PATH"; export PATH
# macOS has no timeout command: perl's alarm ends a command that runs past its seconds.
command -v timeout >/dev/null 2>&1 || timeout() { perl -e 'alarm shift; exec @ARGV' "$@"; }
# The real browser the checks use: the fake browsers below fail once and then hand the next launch to it.
REAL_BROWSER="${DECK_BROWSER:-}"
if [ -z "$REAL_BROWSER" ]; then
  for c in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "/Applications/Chromium.app/Contents/MacOS/Chromium" "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"; do
    if [ -x "$c" ]; then REAL_BROWSER="$c"; break; fi
  done
fi
if [ -z "$REAL_BROWSER" ]; then
  for n in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge brave-browser chrome; do
    c="$(command -v "$n" 2>/dev/null || true)"
    if [ -n "$c" ]; then REAL_BROWSER="$c"; break; fi
  done
fi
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
# Every pigment look's accent and deep/mid/pale colours must equal its family.json entry, and general stays on Azurite.
family_bad="$(node -e '
const fs = require("fs"), path = require("path");
const root = process.argv[1];
const family = JSON.parse(fs.readFileSync(path.join(root, "packages/deck/assets/family.json"), "utf8")).family;
const templates = path.join(root, "packages/deck/assets/templates");
const pairs = [
  ["material.colors.accent", "pigment"], ["material.colors.focus", "pigment-text"], ["material.colors.mist", "pigment-soft"],
  ["material.colors.part-1", "part-1"], ["material.colors.part-2", "part-2"], ["material.colors.part-3", "part-3"],
  ["material.colors.part-4", "part-4"], ["material.colors.part-line", "part-line"], ["material.colors.whisper", "whisper"],
  ["material.colors.deep", "deep"], ["material.colors.emphasis", "deep"], ["material.colors.mid", "mid"], ["material.colors.pale", "pale"],
  ["material.shell.bar.focus", "pigment-text"], ["material.shell.bar.mist", "pigment-soft"], ["material.shell.bar.primaryHover", "pigment"],
  ["material.shell.bar.activeInk", "deep"], ["material.shell.bar.mid", "mid"], ["material.shell.bar.pale", "pale"], ["material.shell.bar.primaryGround", "deep"],
  ["material.shell.doc.accent", "pigment"], ["material.shell.doc.focus", "pigment-text"], ["material.shell.doc.mist", "pigment-soft"],
  ["material.shell.doc.whisper", "whisper"], ["material.shell.doc.deep", "deep"], ["material.shell.doc.mid", "mid"], ["material.shell.doc.pale", "pale"], ["material.shell.doc.tileGround", "deep"],
  ["material.shell.door.wayHover", "pigment-soft"], ["material.shell.door.ground", "deep"], ["material.shell.door.plateInk", "deep"], ["material.shell.door.wayInk", "deep"]
];
const get = (o, p) => p.split(".").reduce((v, k) => v && v[k], o);
const bad = [];
for (const name of fs.readdirSync(templates)) {
  const key = name === "general" ? "azurite" : name;
  const file = path.join(templates, name, "look.json");
  if (!fs.existsSync(file)) { bad.push("templates/" + name + " has no look.json"); continue; }
  if (!(key in family)) { bad.push("templates/" + name + " has no family.json entry"); continue; }
  const look = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [p, k] of pairs) {
    const value = get(look, p)?.value, want = family[key][k];
    if (typeof want !== "string" || String(value).toLowerCase() !== want.toLowerCase()) bad.push(name + " " + p + " " + value + " != family." + key + "." + k + " " + want);
  }
}
for (const name of Object.keys(family)) {
  if (name === "azurite") continue;
  if (!fs.existsSync(path.join(templates, name, "look.json"))) bad.push("family." + name + " has no template folder");
}
console.log(bad.join("; "));
' "$S")"
if [ -z "$family_bad" ]; then echo "ok    every pigment look's accent and deep/mid/pale colours equal its family.json entry"; else echo "FAIL  a pigment look's colours drift from family.json: $(printf '%s' "$family_bad" | cut -c1-300)"; bad=$((bad+1)); fi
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
out="$(zz-deck template check "$T/theirs-empty" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'passes check' && printf '%s' "$out" | grep -q "note theirs/: no pictures of their pages were seen; run: zz-deck template read 'their-file.pptx' --pages <their.pdf> --out '"; then echo "ok    a learned template with no pictures in theirs/ passes check with the --pages note"; else echo "FAIL  learned template with no pictures: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
refused "refuses a value that is not a colour" "$T/value-format" "look.json: material.colors.ink:.*not a hex colour"
refused "refuses a picture path outside the look folder" "$T/path-outside" "look.json: material.logos.light:.*inside the look folder"
refused "refuses a symbolic link inside the look folder" "$T/path-outside" "look.json: source.files:.*symbolic link"
refused "refuses a logo that is not a well-formed SVG" "$T/bad-svg" "look.json: material.logos.light:.*not a well-formed SVG"
refused "refuses a face family a writer cannot take" "$T/bad-face-values" "look.json: material.faces.0.family:.*family name must be letters"
refused "refuses a face weight a writer cannot take" "$T/bad-face-values" "look.json: material.faces.0.weights.0.weight:.*weight must be 100 to 900"
refused "refuses a face style a writer cannot take" "$T/bad-face-values" "look.json: material.faces.0.weights.0.style:.*style must be normal or italic"
refused "refuses a font stack with an unbalanced quote" "$T/bad-stack" "look.json: material.stacks.display: the stack is not a plain font-family list"
out="$(zz-deck template check "$T/hash-colour" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'material.parts.title:.*not a hex colour' && printf '%s' "$out" | grep -q 'material.parts.emphasis:.*not a hex colour' && printf '%s' "$out" | grep -q 'material.parts.mark:.*not a hex colour'; then echo "ok    refuses a colour name that begins with # but is not a hex colour"; else echo "FAIL  hash-prefixed colour: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$T/hash-colour" --out "$V/hash-colour.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'template check refused' && [ ! -f "$V/hash-colour.html" ]; then echo "ok    deck build refuses the hash-prefixed colour look and writes no deck"; else echo "FAIL  deck build hash-colour: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# Control characters in a look reach the console only as \xNN on the build refusal path too.
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$T/terminal-build" --out "$V/terminal-build.html" 2>&1)"; rc=$?; keep "$out"
printf '%s' "$out" > "$V/terminal-build.out"
if [ "$rc" -ne 0 ] && [ ! -f "$V/terminal-build.html" ] && printf '%s' "$out" | grep -q 'template check refused' && node -e 'const fs=require("fs"); const s=fs.readFileSync(process.argv[1],"utf8"); const bad=[...s].map(c=>c.codePointAt(0)).filter(c=>(c<0x20&&c!==0x0a)||c===0x7f||(c>=0x80&&c<=0x9f)); if(bad.length) process.exit(1); if(!s.includes("\\x1b[31m")) process.exit(1);' "$V/terminal-build.out"; then echo "ok    deck build refusal shows look controls as text, with no raw escape on the console"; else echo "FAIL  deck build terminal controls: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template check "$T/hostile-svg-a" 2>&1)"; want "a well-formed hostile SVG logo passes check (it is inert as an image)" "$out" "passes check"
refused "refuses an SVG with a quoted attribute directly followed by onload (not well-formed XML)" "$T/hostile-svg-d" "the logo is not a well-formed SVG"
out="$(zz-deck template check "$T/hostile-svg-e" 2>&1)"; want "an SVG with entity-forged comment text and a script passes check as an inert image" "$out" "passes check"
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$T/value-format" --out "$V/injection.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'template check refused' && [ ! -f "$V/injection.html" ]; then echo "ok    deck build refuses a template that template check refuses"; else echo "FAIL  deck build template check: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# A read pair under the standard passes with a note, and does not refuse; a read cover title at 3.29:1 needs only 3:1.
out="$(zz-deck template check "$T/contrast-read" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'passes check' && printf '%s' "$out" | grep -q 'note look.json: textPairs.content.title: 3.55:1' && printf '%s' "$out" | grep -q 'note look.json: textPairs.cover.body: 3.29:1' && printf '%s' "$out" | grep -q 'note look.json: textPairs.cover.footer: 3.29:1' && ! printf '%s' "$out" | grep -q 'note look.json: textPairs.cover.title'; then echo "ok    read pairs under the standard pass with a note, and a 60 px cover title needs only 3:1"; else echo "FAIL  read contrast pair: exit $rc, got: $(printf '%s' "$out" | head -5 | cut -c1-300)"; bad=$((bad+1)); fi
refused "refuses a chosen part under the standard, naming the part, ground, page kind and ratio" "$T/chosen-part" "look.json: material.emphasis.color: part emphasis.color, ground content.ground, page kind content: 1.61:1 is below 4.5:1"
refused "refuses a chosen part on a section ground at 3:1 for the 168 px section number" "$T/chosen-part" "look.json: material.emphasis.color: part emphasis.color, ground section.ground, page kind section: 1.34:1 is below 3:1"
out="$(zz-deck template check "$T/part-read" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'passes check' && printf '%s' "$out" | grep -q 'note look.json: material.contrast key card on white: 2.85:1 is below 4.5:1 (read from their file; a person decides)' && printf '%s' "$out" | grep -q 'note look.json: material.contrast table head on white: 2.85:1 is below 4.5:1 (read from their file; a person decides)'; then echo "ok    read key card and table head pairs under the standard pass with notes"; else echo "FAIL  read part pairs: exit $rc, got: $(printf '%s' "$out" | head -5 | cut -c1-300)"; bad=$((bad+1)); fi
# A table-header pair read from their file is a note; a chosen table-header pair under 4.5:1 stays flagged.
cat > "$V/table-slide.html" <<'EOF'
<section class="slide" data-slide-id="records" data-chapter="Decision" aria-label="Five pieces of work, one still open">
<header class="head"><h2>Five pieces of work, one still open</h2></header>
<div class="stage"><table class="table table--fill table--data"><thead><tr><th>Work</th><th>Owner</th><th>Ready by</th><th>State</th><th class="n">Hours</th></tr></thead><tbody><tr><th>Evening rota</th><td>Lin</td><td>18 March</td><td>Ready</td><td class="n">6</td></tr><tr><th>Lobby lighting</th><td>Omar</td><td>20 March</td><td>Ready</td><td class="n">3</td></tr><tr><th>Handover list</th><td>Mei</td><td>24 March</td><td>Ready</td><td class="n">4</td></tr><tr><th>Security cover</th><td>Jonas</td><td>27 March</td><td>Open</td><td class="n">2</td></tr><tr><th>Notice to readers</th><td>Ana</td><td>1 April</td><td>Ready</td><td class="n">2</td></tr></tbody></table></div>
<p class="source">Illustrative figures for a fictional library.</p>
</section>
EOF
table_look() { # dir chosen|read
  rm -rf "$1"; cp -R "$T/part-read" "$1"
  node --input-type=module -e '
    const { readFileSync, writeFileSync } = await import("node:fs");
    const { frameHash, stableJson } = await import(process.argv[1]);
    const dir = process.argv[2], mode = process.argv[3];
    const p = dir + "/look.json"; const l = JSON.parse(readFileSync(p, "utf8")); const m = l.material;
    m.forms.table = { from: "ours", value: "fill" };
    m.textPairs.content.title = { color: { from: "ours", value: "ink" }, ground: { from: "ours", value: "white" }, from: "ours" };
    if (mode === "chosen") {
      m.parts.tableHead.color = { from: "chosen", value: "#999999", page: "page-1.png" };
      m.parts.tableHead.ground = { from: "chosen", value: "transparent", page: "page-1.png" };
      l.frame.kinds.content.shapes.push({ rect: { box: [600, 400, 240, 100], from: "ours" }, fill: { from: "ours", value: "#000000" } });
    } else {
      m.parts.tableHead.color = { from: "read", value: "#999999" };
      m.parts.tableHead.ground = { from: "read", value: "white" };
    }
    l.source.frameHash = frameHash(l.frame); l.source.fingerprint = {}; l.source.sealed = { by: "", at: "" };
    writeFileSync(p, stableJson(l));
  ' "$S/packages/deck/dist/template/load.js" "$1" "$2"
}
table_look "$V/look-read-table" read
out="$(zz-deck deck build "$V/table-slide.html" --lang en-US --template "$V/look-read-table" --out "$V/read-table.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/read-table.html" 2>&1)"; rc=$?; keep "$out"; fi
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'Their pair: words are #999999 on #ffffff, 2.8:1, under 4.5:1: "Work" (read from their file; a person decides).' && ! printf '%s' "$out" | grep -q 'Contrast: Words are #999999 on #ffffff'; then echo "ok    a read table-header pair under the standard is a Their pair note, not a flag"; else echo "FAIL  read table-header pair: exit $rc, got: $(printf '%s' "$out" | grep -E 'Contrast|Their pair|flagged|Not run' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
table_look "$V/look-chosen-table" chosen
out="$(zz-deck deck build "$V/table-slide.html" --lang en-US --template "$V/look-chosen-table" --out "$V/chosen-table.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/chosen-table.html" 2>&1)"; rc=$?; keep "$out"; fi
if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -qF 'Contrast: Words are #999999 on #ffffff, 2.8:1, under 4.5:1: "Work".' && ! printf '%s' "$out" | grep -qF 'Their pair: words are #999999 on #ffffff'; then echo "ok    a chosen table-header pair under the standard is still flagged"; else echo "FAIL  chosen table-header pair: exit $rc, got: $(printf '%s' "$out" | grep -E 'Contrast|Their pair|flagged|Not run|refused' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# A seven-column table with long headers wraps in the document at 1180 and 820 wide and on paper, and passes check in both languages.
mkdir -p "$V/doc-table7"
cat > "$V/doc-table7/article.md" <<'EOF'
# Seven measured columns

## Quarterly reliability

A table of seven columns with long headers.

| Quarter | Median failover time | Automated recovery share | Pageable on-call alerts each month | Planned maintenance without unplanned failure | Customer-reported incidents per thousand | Training sessions completed by teams |
|---|---|---|---|---|---|---|
| Q1 2026 | 41 seconds | 48 percent | 610 alerts | 94.2 percent | 12.4 incidents | 14 sessions |
| Q2 2026 | 33 seconds | 61 percent | 420 alerts | 96.0 percent | 9.8 incidents | 18 sessions |
| Q3 2026 | 19 seconds | 79 percent | 260 alerts | 97.4 percent | 7.1 incidents | 21 sessions |
| Q4 2026 | 9 seconds | 92 percent | 140 alerts | 98.6 percent | 4.9 incidents | 26 sessions |
EOF
cat > "$V/doc-table7/article.zh.md" <<'EOF'
# 七列数据

## 季度可靠性

一张七列、表头较长的表格。

| 季度 | 故障切换时间的中位数 | 自动恢复所占比例 | 每月需要人工响应的告警数量 | 计划内维护且未发生意外故障的比例 | 每千名客户报告的事件数 | 已完成培训的团队场次 |
|---|---|---|---|---|---|---|
| 2026 年第一季度 | 41 秒 | 48% | 610 次 | 94.2% | 12.4 起 | 14 场 |
| 2026 年第二季度 | 33 秒 | 61% | 420 次 | 96.0% | 9.8 起 | 18 场 |
| 2026 年第三季度 | 19 秒 | 79% | 260 次 | 97.4% | 7.1 起 | 21 场 |
| 2026 年第四季度 | 9 秒 | 92% | 140 次 | 98.6% | 4.9 起 | 26 场 |
EOF
cat > "$V/doc-table7/slides.html" <<'EOF'
<section class="slide" data-slide-id="table7" data-chapter="Table" aria-label="Quarterly reliability">
<header class="head"><h2>Quarterly reliability</h2></header>
<div class="stage"><div class="copy"><p>Seven columns, every header and cell visible.</p></div></div>
</section>
EOF
for l in en-US zh-CN; do
  f="$V/doc-table7/article.md"; [ "$l" = zh-CN ] && f="$V/doc-table7/article.zh.md"
  out="$(zz-deck deck build "$V/doc-table7/slides.html" --doc "$f" --lang $l --out "$V/doc-table7/$l.html" 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/doc-table7/$l.html" 2>&1)"; rc=$?; keep "$out"; fi
  if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 1 pass' && ! printf '%s' "$out" | grep -q 'Fit:'; then echo "ok    a 7-column document table with long headers passes check in $l"; else echo "FAIL  7-column document table $l: exit $rc, got: $(printf '%s' "$out" | grep -E 'Fit:|flagged|Not run|error|refused' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
done
# A source line that runs across other words or is covered by a shape is flagged; a clear source line is not.
mkdir -p "$V/source-check"
cat > "$V/source-check/words.html" <<'EOF'
<section class="slide" data-slide-id="words" data-chapter="Decision" aria-label="The desk stays open later">
<header class="head"><h2>The desk stays open later</h2></header>
<div class="stage"><div class="copy"><p class="lede" style="position:absolute;left:80px;top:360px;width:800px;margin:0">Four people, three months to hire</p></div></div>
<p class="source" style="position:absolute;left:80px;top:360px;width:1100px;margin:0;white-space:nowrap">Source: Three ways to shorten the wait · estimates</p>
</section>
EOF
cat > "$V/source-check/shape.html" <<'EOF'
<section class="slide" data-slide-id="shape" data-chapter="Decision" aria-label="The desk stays open later">
<header class="head"><h2>The desk stays open later</h2></header>
<div class="stage"><div class="copy"><p class="lede">The pickup desk opens at noon and closes at eight.</p><p>Readers who reserved a book can collect it later in the day.</p></div></div>
<p class="source">Source: Library desk rota · proposed hours</p>
<div style="position:absolute;left:80px;top:752px;width:500px;height:30px;background:#000000;z-index:2"></div>
</section>
EOF
cat > "$V/source-check/clear.html" <<'EOF'
<section class="slide" data-slide-id="clear" data-chapter="Decision" aria-label="The desk stays open later">
<header class="head"><h2>The desk stays open later</h2></header>
<div class="stage"><div class="copy"><p class="figure-no">12<small>hours</small></p><p class="lede">The pickup desk opens at noon and closes at eight.</p><p>Readers who reserved a book can collect it later in the day.</p></div></div>
<p class="source">Source: Library desk rota · proposed hours</p>
</section>
EOF
cat > "$V/source-check/nosource.html" <<'EOF'
<section class="slide full" data-slide-id="open" data-chapter="Open" aria-label="One desk, one arch, two people">
<div class="visual"><svg viewBox="0 0 1440 810" width="1440" height="810" role="img" aria-label="A desk under an arch"><rect width="1440" height="810" fill="#cccccc"/></svg></div>
<div class="stage"><div class="panel"><h3>One desk, one arch, two people</h3><p>The rest of the building stays closed.</p></div></div>
</section>
EOF
for name in words shape clear nosource; do
  out="$(zz-deck deck build "$V/source-check/$name.html" --lang en-US --out "$V/source-check/$name-deck.html" 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/source-check/$name-deck.html" 2>&1)"; rc=$?; keep "$out"; fi
  case "$name" in
    words) if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -qF 'the source line overlaps text "Four people, three months to h"' && printf '%s' "$out" | grep -qF 'Source: Three ways to shorten'; then echo "ok    a source line over other words is flagged"; else echo "FAIL  source line over words: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi;;
    shape) if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -qF 'the source line is covered by a shape #000000' && printf '%s' "$out" | grep -qF 'Source: Library desk rota'; then echo "ok    a source line covered by a shape is flagged"; else echo "FAIL  source line behind a shape: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi;;
    clear) if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 1 pass' && printf '%s' "$out" | grep -qF 'Handout: this deck has no document, so no printed handout was checked.' && ! printf '%s' "$out" | grep -q 'source line'; then echo "ok    a clear source line is not flagged and check says no printed handout was checked"; else echo "FAIL  clear source line: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi;;
    nosource) if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 1 pass' && ! printf '%s' "$out" | grep -q 'source line'; then echo "ok    a footer with only a chapter name under a full picture is not flagged"; else echo "FAIL  no-source footer under a picture: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi;;
  esac
done
# A source line the author wrote that the slide does not show is flagged, on a slide whose footer a style hides.
sed 's~</head>~<style>.slide>.foot{visibility:hidden!important}</style></head>~' "$V/source-check/clear-deck.html" > "$V/source-check/hidden-deck.html"
out="$(zz-deck deck check "$V/source-check/hidden-deck.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -qF 'the source line is not shown' && printf '%s' "$out" | grep -qF 'Source: Library desk rota'; then echo "ok    a source line hidden by a style is flagged as not shown"; else echo "FAIL  hidden source line: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# Printed handout overlap: a tight two-line Chinese title (line height 1.06, different faces per line) is one block;
# overlapping 28 px lines 18 px apart still flag, whatever faces they use.
mkdir -p "$V/print-overlap"
cat > "$V/print-overlap/article-zh.md" <<'EOF'
# 让 AI agent 先接一线工单

A short document.
EOF
cat > "$V/print-overlap/article-en.md" <<'EOF'
# Overlap test

A short document.
EOF
cat > "$V/print-overlap/zh-title.html" <<'EOF'
<section class="slide" data-slide-id="cover" data-chapter="Test" data-ground="paper" aria-label="Overlap test">
<div class="stage"><div class="cover">
<h1 style="font-family:'PingFang SC','Noto Sans SC',sans-serif;font-size:60px;line-height:1.06;margin:0;font-weight:400"><span style="font-weight:700">让 AI agent</span><br>先接一线工单</h1>
</div></div>
</section>
EOF
cat > "$V/print-overlap/arial-bold.html" <<'EOF'
<section class="slide" data-slide-id="cover" data-chapter="Test" data-ground="paper" aria-label="Overlap test">
<div class="stage"><div class="cover">
<h1 style="font-family:Arial;font-size:28px;line-height:18px;margin:0;font-weight:400"><span style="font-weight:400">First line</span><br><span style="font-weight:700">Second line</span></h1>
</div></div>
</section>
EOF
cat > "$V/print-overlap/arial-verdana.html" <<'EOF'
<section class="slide" data-slide-id="cover" data-chapter="Test" data-ground="paper" aria-label="Overlap test">
<div class="stage"><div class="cover">
<h1 style="font-family:Arial;font-size:28px;line-height:18px;margin:0;font-weight:400"><span style="font-family:Arial">First line</span><br><span style="font-family:Verdana">Second line</span></h1>
</div></div>
</section>
EOF
cat > "$V/print-overlap/pingfang-bold.html" <<'EOF'
<section class="slide" data-slide-id="cover" data-chapter="Test" data-ground="paper" aria-label="Overlap test">
<div class="stage"><div class="cover">
<h1 style="font-family:'PingFang SC','Noto Sans SC',sans-serif;font-size:28px;line-height:18px;margin:0;font-weight:400"><span style="font-weight:400">客服支持</span><br><span style="font-weight:700">试点计划</span></h1>
</div></div>
</section>
EOF
out="$(zz-deck deck build "$V/print-overlap/zh-title.html" --doc "$V/print-overlap/article-zh.md" --lang zh-CN --out "$V/print-overlap/zh-title-deck.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/print-overlap/zh-title-deck.html" 2>&1)"; rc=$?; keep "$out"; fi
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 1 pass' && ! printf '%s' "$out" | grep -q 'two pieces of text overlap'; then echo "ok    a tight two-line Chinese title is not flagged as overlapping itself in the printed handout"; else echo "FAIL  zh title printed overlap: exit $rc, got: $(printf '%s' "$out" | grep -iE 'overlap|flagged|All |Not run' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
for name in arial-bold arial-verdana pingfang-bold; do
  out="$(zz-deck deck build "$V/print-overlap/$name.html" --doc "$V/print-overlap/article-en.md" --lang en-US --out "$V/print-overlap/$name-deck.html" 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/print-overlap/$name-deck.html" 2>&1)"; rc=$?; keep "$out"; fi
  if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -q 'In the printed handout, two pieces of text overlap'; then echo "ok    printed handout flags overlapping 28 px lines 18 px apart: $name"; else echo "FAIL  printed overlap $name: exit $rc, got: $(printf '%s' "$out" | grep -iE 'overlap|flagged|All |Not run' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
done
# Repetition is flagged by composition, both over a third of the content slides and on three in a row; a short varied deck passes.
mkdir -p "$V/variety"
node -e '
const fs=require("fs"),dir=process.argv[1];
const row=(id)=>`<section class="slide" data-slide-id="${id}" data-chapter="Points" aria-label="${id}"><header class="head"><h2>${id}</h2></header><div class="stage"><div class="rows"><div class="row"><span class="no">1</span><h3>First</h3><p>The first point.</p></div><div class="row"><span class="no">2</span><h3>Second</h3><p>The second point.</p></div><div class="row"><span class="no">3</span><h3>Third</h3><p>The third point.</p></div></div></div></section>`;
const copy=(id)=>`<section class="slide" data-slide-id="${id}" data-chapter="Points" aria-label="${id}"><header class="head"><h2>${id}</h2></header><div class="stage"><div class="copy"><p>The pickup desk opens at noon and closes at eight.</p><p>Readers who reserved a book can collect it later in the day.</p><p>Another line of explanation follows here.</p></div></div></section>`;
const cover=`<section class="slide" data-slide-id="cover" data-chapter="Open" data-ground="paper" aria-label="Several points on the desk"><header class="head"><h2>Several points on the desk</h2></header><div class="stage"><div class="copy"><p class="lede">A short talk.</p></div></div></section>`;
const close=`<section class="slide" data-slide-id="close" data-chapter="Points" data-ground="paper" aria-label="Close"><div class="stage"><div class="statement"><h1>Close</h1></div></div></section>`;
fs.writeFileSync(dir+"/short.html",[cover,row("a"),row("b"),close].join("\n\n")+"\n");
fs.writeFileSync(dir+"/row.html",[cover,row("a"),row("b"),row("c")].join("\n\n")+"\n");
fs.writeFileSync(dir+"/many.html",[cover,row("a"),copy("b"),row("c"),copy("d"),row("e"),copy("f"),close].join("\n\n")+"\n");
' "$V/variety"
for name in short row many; do
  out="$(zz-deck deck build "$V/variety/$name.html" --lang en-US --out "$V/variety/$name-deck.html" 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/variety/$name-deck.html" 2>&1)"; rc=$?; keep "$out"; fi
  case "$name" in
    short) if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 4 pass' && ! printf '%s' "$out" | grep -q 'Repeat'; then echo "ok    a short varied deck is not flagged for repetition"; else echo "FAIL  short varied deck: exit $rc, got: $(printf '%s' "$out" | grep -E 'Repeat|flagged|All |Not run' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi;;
    row) if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -qF 'Repeat: Slides 2, 3 and 4 use the same composition (reasons) on three slides in a row' && printf '%s' "$out" | grep -qF 'npx zz-deck layouts'; then echo "ok    three slides in a row of one composition are flagged and name layouts"; else echo "FAIL  repeated row: exit $rc, got: $(printf '%s' "$out" | grep -E 'Repeat|flagged|Not run' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi;;
    many) if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -qF 'Repeat: Slides 2, 4 and 6 use the same composition (reasons) on 3 of 6 content slides' && printf '%s' "$out" | grep -qF 'npx zz-deck layouts'; then echo "ok    one composition on too many slides is flagged and names the slides and layouts"; else echo "FAIL  repeated many: exit $rc, got: $(printf '%s' "$out" | grep -E 'Repeat|flagged|Not run' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi;;
  esac
done
# A deck of six chapters with six section pages and varied content is not flagged for repetition.
mkdir -p "$V/variety-sections"
node -e '
const fs=require("fs"),dir=process.argv[1];
const cover=`<section class="slide" data-slide-id="cover" data-chapter="Open" data-ground="paper" aria-label="Six chapters"><div class="stage"><div class="cover"><h1>Six chapters</h1><p class="lede">A short talk.</p></div></div></section>`;
const section=(n)=>`<section class="slide" data-slide-id="s${n}" data-chapter="Chapter ${n}" data-ground="mist" aria-label="Chapter ${n}"><div class="stage"><div class="section"><span class="no">${n}</span><h1>Chapter ${n}</h1></div></div></section>`;
const row=(id,n)=>`<section class="slide" data-slide-id="${id}" data-chapter="Chapter ${n}" aria-label="${id}"><header class="head"><h2>${id}</h2></header><div class="stage"><div class="rows"><div class="row"><span class="no">1</span><h3>First</h3><p>The first point.</p></div><div class="row"><span class="no">2</span><h3>Second</h3><p>The second point.</p></div><div class="row"><span class="no">3</span><h3>Third</h3><p>The third point.</p></div></div></div></section>`;
const copy=(id,n)=>`<section class="slide" data-slide-id="${id}" data-chapter="Chapter ${n}" aria-label="${id}"><header class="head"><h2>${id}</h2></header><div class="stage"><div class="copy"><p>The pickup desk opens at noon and closes at eight.</p><p>Readers who reserved a book can collect it later in the day.</p><p>Another line of explanation follows here.</p></div></div></section>`;
const quote=(id,n)=>`<section class="slide" data-slide-id="${id}" data-chapter="Chapter ${n}" data-ground="paper" aria-label="${id}"><div class="stage"><div class="quote"><blockquote>“I finish work at six. So does the library.”</blockquote><p class="lede">A reader with three reservations</p></div></div></section>`;
const close=`<section class="slide" data-slide-id="close" data-chapter="Close" data-ground="paper" aria-label="Close"><div class="stage"><div class="statement"><h1>Close</h1></div></div></section>`;
const slides=[cover];
for(let n=1;n<=6;n++){slides.push(section(n)); const kind=n%3, id="c"+n; slides.push(kind===0?quote(id,n):kind===1?row(id,n):copy(id,n));}
slides.push(close);
fs.writeFileSync(dir+"/six.html",slides.join("\n\n")+"\n");
' "$V/variety-sections"
out="$(zz-deck deck build "$V/variety-sections/six.html" --lang en-US --out "$V/variety-sections/six-deck.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/variety-sections/six-deck.html" 2>&1)"; rc=$?; keep "$out"; fi
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 14 pass' && ! printf '%s' "$out" | grep -q 'Repeat'; then echo "ok    a six-chapter deck with section pages and varied content is not flagged"; else echo "FAIL  section repetition: exit $rc, got: $(printf '%s' "$out" | grep -E 'Repeat|flagged|All |Not run' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# Only the closing page joins cover and section pages outside the repetition count: statements in a row are flagged.
mkdir -p "$V/variety-statements"
node -e '
const fs=require("fs"),dir=process.argv[1]; let s=`<section class="slide" data-slide-id="cover" data-chapter="Open" data-ground="paper" aria-label="Statements"><div class="stage"><div class="cover"><h1>Statements</h1><p class="lede">A short talk.</p></div></div></section>\n`;
for(let n=1;n<=7;n++) s+=`<section class="slide" data-slide-id="s${n}" data-chapter="Body" data-ground="night" aria-label="Statement ${n}"><div class="stage"><div class="statement"><h1>Statement ${n}</h1><p class="lede">One line below the title.</p></div></div></section>\n`;
fs.writeFileSync(dir+"/statements.html",s);
' "$V/variety-statements"
out="$(zz-deck deck build "$V/variety-statements/statements.html" --lang en-US --out "$V/variety-statements/statements-deck.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/variety-statements/statements-deck.html" 2>&1)"; rc=$?; keep "$out"; fi
if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -q 'Repeat:.*statement' && printf '%s' "$out" | grep -q 'Slides 2, 3, 4, 5, 6 and 7'; then echo "ok    a cover and seven statement slides are flagged for repetition, leaving only the closing page out"; else echo "FAIL  statement repetition: exit $rc, got: $(printf '%s' "$out" | grep -E 'Repeat|flagged|All |Not run' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# An article table no slide cites, and a deck with no figure beside side-by-side numbers, are notes without a flag.
mkdir -p "$V/article-notes"
cat > "$V/article-notes/article.md" <<'EOF'
# Weekly parcels

## Returns

Parcels returned unclaimed each week: 212, 198, 224 and 231.

| Depot | Parcels returned |
|---|---|
| Central | 42 |
| Harbour | 31 |
| North | 27 |
EOF
cat > "$V/article-notes/slides.html" <<'EOF'
<section class="slide" data-slide-id="one" data-chapter="Points" aria-label="One">
<header class="head"><h2>One</h2></header>
<div class="stage"><div class="copy"><p class="figure-no">12<small>hours</small></p><p class="lede">The pickup desk opens at noon and closes at eight.</p><p>Readers who reserved a book can collect it later in the day.</p></div></div>
</section>
EOF
out="$(zz-deck deck build "$V/article-notes/slides.html" --doc "$V/article-notes/article.md" --lang en-US --out "$V/article-notes/deck.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/article-notes/deck.html" 2>&1)"; rc=$?; keep "$out"; fi
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 1 pass' && printf '%s' "$out" | grep -qF 'Table note: the article table under "Returns" has 3 rows with numbers, and no slide cites this section.' && printf '%s' "$out" | grep -qF 'Figure note: the deck has no figure, and the article gives three or more numbers in one unit side by side: 212, 198, 224 and 231.'; then echo "ok    an uncited article table and a missing figure beside side-by-side numbers are notes, not flags"; else echo "FAIL  article notes: exit $rc, got: $(printf '%s' "$out" | grep -E 'note:|flagged|All |Not run' | head -4 | cut -c1-300)"; bad=$((bad+1)); fi
# deck draft turns a two-column table in one unit into a bar or column figure when it has three to seven rows.
mkdir -p "$V/draft-table"
cat > "$V/draft-table/article.md" <<'EOF'
# Parcels return each week

## Returns by week

| Week | Parcels returned |
|---|---|
| Week 1 | 1,212 parcels |
| Week 2 | 1,198 parcels |
| Week 3 | 1,224 parcels |

## Returns by depot

| Depot | Parcels returned |
|---|---|
| Central | 42 km |
| Harbour | 31 km |
| North | 27 km |
EOF
cat > "$V/draft-table/brief.md" <<'EOF'
Audience: Depot managers
Point: Parcels return each week
Ask: none
Time: 5
Language: en-US
EOF
out="$(zz-deck deck draft "$V/draft-table/article.md" --brief "$V/draft-table/brief.md" --out "$V/draft-table/slides.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'is drawn as columns (columns)' && printf '%s' "$out" | grep -qF 'is drawn as bars (ranking)' && grep -q 'data-fig="columns"' "$V/draft-table/slides.html" && grep -q 'data-fig="bars"' "$V/draft-table/slides.html"; then echo "ok    deck draft draws a one-unit two-column table as columns or bars and says so"; else echo "FAIL  draft table figure: exit $rc, got: $(printf '%s' "$out" | head -4 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck deck build "$V/draft-table/slides.html" --doc "$V/draft-table/article.md" --lang en-US --out "$V/draft-table/talk.html" 2>&1)"; rc=$?; keep "$out"
bout="$out"
if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/draft-table/talk.html" 2>&1)"; rc=$?; keep "$out"; fi
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 4 pass' && ! printf '%s' "$bout" | grep -q 'Labels:' && ! printf '%s' "$bout" | grep -q 'Numbers:.*does not'; then echo "ok    the drafted table figures agree with their cited tables and pass check"; else echo "FAIL  drafted table figures: exit $rc, got: $(printf '%s' "$bout" | grep -E 'Labels|Numbers|not in' | head -3 | cut -c1-300) / $(printf '%s' "$out" | grep -E 'Fit|flagged|All |Not run|refused' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# A label changed on a table-derived figure, and a number changed on it, each give a note against the cited table.
node -e 'const fs=require("fs"),s=fs.readFileSync(process.argv[1],"utf8"); fs.writeFileSync(process.argv[2],s.replace("[\"Central\", 42]","[\"Central depot\", 42]")); fs.writeFileSync(process.argv[3],s.replace("[\"Central\", 42]","[\"Central\", 43]"));' "$V/draft-table/slides.html" "$V/draft-table/label.html" "$V/draft-table/number.html"
out="$(zz-deck deck build "$V/draft-table/label.html" --doc "$V/draft-table/article.md" --lang en-US --out "$V/draft-table/talk-label.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Labels:' && printf '%s' "$out" | grep -q '"Central depot" (bars figure)' && printf '%s' "$out" | grep -qF 'is not in "Returns by depot"' ; then echo "ok    a table-derived figure with a changed label is noted against its table"; else echo "FAIL  table label drift: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|not in' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck deck build "$V/draft-table/number.html" --doc "$V/draft-table/article.md" --lang en-US --out "$V/draft-table/talk-number.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Numbers:' && printf '%s' "$out" | grep -q '43 (figure) is not in' && printf '%s' "$out" | grep -qF '"Returns by depot"'; then echo "ok    a table-derived figure with a changed number is noted against its table"; else echo "FAIL  table number drift: exit $rc, got: $(printf '%s' "$out" | grep -E 'Numbers|not in' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# Figure labels and values pair with the cited table by row or by column; swapped values and a renamed label get a note.
mkdir -p "$V/pairing"
cat > "$V/pairing/row.md" <<'EOF'
# Pairing

## Table

| Team | Tickets |
|---|---:|
| A | 120 |
| B | 95 |
| C | 40 |
EOF
cat > "$V/pairing/col.md" <<'EOF'
# Pairing

## Table

| Quarter | A | B | C |
|---|---|---:|---:|
| Tickets | 120 | 95 | 40 |
EOF
cat > "$V/pairing/two.md" <<'EOF'
# Pairing

## Table

| Team | Q1 | Q2 |
|---|---:|---:|
| A | 10 | 20 |
| B | 30 | 40 |
EOF
pair_build() { # name doc kind json
  cat > "$V/pairing/$1.html" <<HTML
<section class="slide" data-slide-id="tickets" data-chapter="Tickets" aria-label="Tickets by team">
<header class="head"><h2>Tickets by team</h2></header>
<div class="stage"><figure class="fig" data-fig="$3" aria-label="Tickets by team."><script type="application/json">$4</script></figure></div>
<p class="source">Source: <a href="#/doc/table">Table</a></p>
</section>
HTML
  zz-deck deck build "$V/pairing/$1.html" --doc "$V/pairing/$2.md" --lang en-US --out "$V/pairing/$1-deck.html" 2>&1
}
out="$(pair_build row-ok row bars '{"items":[["A",120],["B",95],["C",40]]}')"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -q 'Labels:'; then echo "ok    figure values that stand in the table's rows pair with it"; else echo "FAIL  figure pairing by row: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|figure\)' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(pair_build row-swapped row bars '{"items":[["A",95],["B",120],["C",40]]}')"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Labels:' && printf '%s' "$out" | grep -q '"A" (bars figure) has 95 on the slide, but the table gives 120'; then echo "ok    two rows' values swapped get a note naming each label, slide value and table value"; else echo "FAIL  figure pairing swapped: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|figure\)' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(pair_build row-renamed row bars '{"items":[["A",120],["B",95],["Tickets",40]]}')"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Labels:' && printf '%s' "$out" | grep -q '"Tickets" (bars figure) has 40 on the slide, but the table gives 120, 95, 40'; then echo "ok    a bar label renamed to a column heading gets a note naming its slide and table values"; else echo "FAIL  figure pairing renamed: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|figure\)' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(pair_build col-ok col bars '{"items":[["A",120],["B",95],["C",40]]}')"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -q 'Labels:'; then echo "ok    figure values that stand in the table's columns pair with it"; else echo "FAIL  figure pairing by column: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|figure\)' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(pair_build two-series two grouped '{"series":["Q1","Q2"],"items":[["A",[10,20]],["B",[30,40]]]}')"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -q 'Labels:'; then echo "ok    a figure with two series pairs each value at its label's row and series' column"; else echo "FAIL  figure pairing two series: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|figure\)' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# Words a cited table's heading holds (a count word in brackets) are known to the label check, and pairing still runs.
cat > "$V/pairing/parcels.md" <<'EOF2'
# Pairing

## Table

| Team | Volume (parcels) |
|---|---:|
| A | 120 |
| B | 95 |
| C | 40 |
EOF2
out="$(pair_build parcels-swapped parcels bars '{"unit":"parcels","items":[["A",95],["B",120],["C",40]]}')"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Labels:' && printf '%s' "$out" | grep -q '"A" (bars figure) has 95 on the slide, but the table gives 120' && ! printf '%s' "$out" | grep -q 'is not in'; then echo "ok    a heading's count word is known to the label check and swapped values still pair with the table"; else echo "FAIL  figure pairing parcels: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|not in|figure\)' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
cat > "$V/pairing/people.md" <<'EOF2'
# Pairing

## Table

| Team | People (people) |
|---|---:|
| A | 120 |
| B | 95 |
| C | 40 |
EOF2
out="$(pair_build people-ok people bars '{"unit":"people","items":[["A",120],["B",95],["C",40]]}')"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -q 'Labels:'; then echo "ok    an agreeing figure that names people as its unit gets no false label note"; else echo "FAIL  figure pairing people: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|figure\)' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
cat > "$V/pairing/rent.md" <<'EOF2'
# Pairing

## Table

| Item | Cost |
|---|---:|
| Rent | 120 |
| Rent | 180 |
| Rates | 80 |
EOF2
out="$(pair_build rent-repeat rent bars '{"items":[["Rent",120],["Rent",180],["Rates",80]]}')"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -q 'Labels:'; then echo "ok    a row label that stands on more than one row pairs every value, with no false note"; else echo "FAIL  figure pairing repeated row label: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|figure\)' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(pair_build rent-second rent bars '{"items":[["Rent",180],["Rates",80]]}')"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -q 'Labels:'; then echo "ok    a value on the second of two rows with one label pairs with that label"; else echo "FAIL  figure pairing second repeated row: exit $rc, got: $(printf '%s' "$out" | grep -E 'Labels|figure\)' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# Amounts only: identifiers and ranks stay tables; tickets, GBP and decimals become figures; a no-unit table says how to use bars.
mkdir -p "$V/draft-amounts"
cat > "$V/draft-amounts/article.md" <<'EOF'
# Amounts and identifiers

## Extensions

| Team | Extension |
|---|---|
| A | 4021 |
| B | 4088 |
| C | 4107 |

## Years

| Year | Launches |
|---|---|
| 2023 | 2 |
| 2024 | 3 |
| 2025 | 4 |

## Ranks

| Team | Rank |
|---|---|
| A | 1 |
| B | 2 |
| C | 3 |
| D | 4 |
| E | 5 |

## Tickets

| Team | Tickets |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## GBP amounts

| Team | Cost (GBP) |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Decimals

| Team | Share |
|---|---|
| A | 12.5 |
| B | 9.4 |
| C | 7.1 |

## Revenue

| Team | Revenue (2025) |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Internal extensions

| Team | Extension (internal) |
|---|---|
| A | 4021 |
| B | 4088 |
| C | 4107 |
EOF
cat > "$V/draft-amounts/brief.md" <<'EOF'
Audience: Managers
Point: Amounts and identifiers
Ask: none
Time: 8
Language: en-US
EOF
out="$(zz-deck deck draft "$V/draft-amounts/article.md" --brief "$V/draft-amounts/brief.md" --out "$V/draft-amounts/slides.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'its numbers have no unit; when they are amounts, draw them as bars (ranking)' && node -e 'const fs=require("fs"),s=fs.readFileSync(process.argv[1],"utf8"); const secs=s.split("<section").slice(1).map((x)=>"<section"+x.split("</section>")[0]+"</section>"); const sec=(id)=>secs.find((x)=>x.includes(`data-slide-id="${id}"`))||""; for(const id of ["extensions","years","ranks","internal-extensions"]){if(!/<table\b/.test(sec(id))||/<figure\b/.test(sec(id)))process.exit(1)} for(const id of ["tickets","gbp-amounts","decimals","revenue"]){if(!/<figure[^>]*data-fig="bars"/.test(sec(id)))process.exit(1)} const rj=JSON.parse(sec("revenue").match(/<script type="application\/json">([\s\S]*?)<\/script>/)[1]); if(rj.unit)process.exit(1); const gj=JSON.parse(sec("gbp-amounts").match(/<script type="application\/json">([\s\S]*?)<\/script>/)[1]); if(gj.unit!=="GBP")process.exit(1);' "$V/draft-amounts/slides.html"; then echo "ok    draft draws only amounts as figures and leaves identifiers and ranks as tables"; else echo "FAIL  draft amounts: exit $rc, got: $(printf '%s' "$out" | grep -E 'extensions|years|ranks|tickets|gbp|decimals|revenue|internal|no unit' | head -6 | cut -c1-300)"; bad=$((bad+1)); fi
# Units: a count word or an ambiguous word is not a unit; a unit comes only from brackets or the cell.
mkdir -p "$V/unit-choice"
cat > "$V/unit-choice/article.md" <<'EOF2'
# Units

## Retries per try

| Team | Retries per try |
|---|---|
| A | 4021 |
| B | 4088 |
| C | 4107 |

## Things to try

| Step | Things to try |
|---|---|
| A | 1 |
| B | 2 |
| C | 3 |

## PHP modules

| Team | PHP modules |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Nok nok

| Team | Nok nok |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Ron's builds

| Team | Ron's builds |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Price (£ excluding VAT)

| Team | Price (£ excluding VAT) |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Counted parcels

| Team | Counted parcels |
|---|---|
| A | 212 parcels |
| B | 198 parcels |
| C | 224 parcels |

## Area (m2)

| Team | Area (m2) |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Marks (A)

| Team | Marks (A) |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Length (in)

| Team | Length (in) |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Rooms (no)

| Team | Rooms (no) |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |

## Rates (per)

| Team | Rates (per) |
|---|---|
| A | 120 |
| B | 95 |
| C | 40 |
EOF2
cat > "$V/unit-choice/brief.md" <<'EOF2'
Audience: Managers
Point: Units
Ask: none
Time: 8
Language: en-US
EOF2
out="$(zz-deck deck draft "$V/unit-choice/article.md" --brief "$V/unit-choice/brief.md" --out "$V/unit-choice/slides.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'its numbers have no unit; when they are amounts, draw them as bars (ranking)' && node -e 'const fs=require("fs"),s=fs.readFileSync(process.argv[1],"utf8"); const secs=s.split("<section").slice(1).map((x)=>"<section"+x.split("</section>")[0]+"</section>"); const sec=(id)=>secs.find((x)=>x.includes(`data-slide-id="${id}"`))||""; for(const id of ["retries-per-try","things-to-try","counted-parcels"]){if(!/<table\b/.test(sec(id))||/<figure\b/.test(sec(id)))process.exit(1)} for(const id of ["php-modules","nok-nok","rons-builds","price--excluding-vat","marks-a","length-in","rooms-no","rates-per"]){const f=sec(id); if(!/<figure[^>]*data-fig="bars"/.test(f))process.exit(2); const j=JSON.parse(f.match(/<script type="application\/json">([\s\S]*?)<\/script>/)[1]); if(j.unit)process.exit(3);} const m=JSON.parse(sec("area-m2").match(/<script type="application\/json">([\s\S]*?)<\/script>/)[1]); if(m.unit!=="m2")process.exit(4);' "$V/unit-choice/slides.html"; then echo "ok    count words, ordinary heading words and ambiguous brackets are not units; a real bracketed unit is"; else echo "FAIL  unit choice: exit $rc, got: $(printf '%s' "$out" | grep -E 'retries|things|php|nok|ron|price|parcels|area|marks|length|rooms|rates|no unit' | head -8 | cut -c1-300)"; bad=$((bad+1)); fi
# A document table wider than its box, with real scrolling, is a note; hidden overflow and a table cut in print stay flagged.
mkdir -p "$V/doc-scroll"
cat > "$V/doc-scroll/slides.html" <<'EOF'
<section class="slide" data-slide-id="wide" data-chapter="Table" aria-label="Quarterly reliability">
<header class="head"><h2>Quarterly reliability</h2></header>
<div class="stage"><div class="copy"><p>Wide numbers, every column can be reached.</p></div></div>
</section>
EOF
node -e 'const fs=require("fs"),file=process.argv[1],n=+process.argv[2],cols=Array.from({length:n},(_,i)=>"C"+(i+1)),vals=Array.from({length:n},(_,i)=>String((i+1)*1111)); fs.writeFileSync(file,"# Wide numbers\n\n## Quarterly reliability\n\nA wide table of numbers.\n\n| "+cols.join(" | ")+" |\n|"+cols.map(()=>"---").join("|")+"|\n| "+vals.join(" | ")+" |\n| "+vals.map(v=>v+"0").join(" | ")+" |\n");' "$V/doc-scroll/article18.md" 18
out="$(zz-deck deck build "$V/doc-scroll/slides.html" --doc "$V/doc-scroll/article18.md" --lang en-US --out "$V/doc-scroll/scroll.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/doc-scroll/scroll.html" 2>&1)"; rc=$?; keep "$out"; fi
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'the table scrolls' && printf '%s' "$out" | grep -q 'All 1 pass' && ! printf '%s' "$out" | grep -q 'Fit:'; then echo "ok    a scrolling document table is a note and check exits 0"; else echo "FAIL  scrolling table note: exit $rc, got: $(printf '%s' "$out" | grep -E 'Fit|scrolls|flagged|All |Not run' | head -4 | cut -c1-300)"; bad=$((bad+1)); fi
sed 's~</head>~<style>#doc .doc-table{overflow:hidden!important}</style></head>~' "$V/doc-scroll/scroll.html" > "$V/doc-scroll/hidden.html"
out="$(zz-deck deck check "$V/doc-scroll/hidden.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -q 'Fit: In the document at 1180 wide' && ! printf '%s' "$out" | grep -qF 'the table scrolls'; then echo "ok    the same table with hidden overflow is flagged"; else echo "FAIL  hidden-overflow table: exit $rc, got: $(printf '%s' "$out" | grep -E 'Fit|scrolls|flagged|All |Not run' | head -4 | cut -c1-300)"; bad=$((bad+1)); fi
node -e 'const fs=require("fs"),file=process.argv[1],n=+process.argv[2],cols=Array.from({length:n},(_,i)=>"C"+(i+1)),vals=Array.from({length:n},(_,i)=>String(i+1)); fs.writeFileSync(file,"# Wide numbers\n\n## Quarterly reliability\n\nA wide table of numbers.\n\n| "+cols.join(" | ")+" |\n|"+cols.map(()=>"---").join("|")+"|\n| "+vals.join(" | ")+" |\n");' "$V/doc-scroll/article40.md" 40
out="$(zz-deck deck build "$V/doc-scroll/slides.html" --doc "$V/doc-scroll/article40.md" --lang en-US --out "$V/doc-scroll/cut.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ]; then out="$(zz-deck deck check "$V/doc-scroll/cut.html" 2>&1)"; rc=$?; keep "$out"; fi
if [ "$rc" -eq 1 ] && printf '%s' "$out" | grep -q 'Fit: In the print handout, text leaves its box'; then echo "ok    a document table cut in print is flagged"; else echo "FAIL  table cut in print: exit $rc, got: $(printf '%s' "$out" | grep -E 'Fit|scrolls|flagged|All |Not run' | head -4 | cut -c1-300)"; bad=$((bad+1)); fi
# template read: hostile files, refusals, pages and the valid fixture.
T="$S/checks/samples/templates"
readref() { # name file expected
  out="$(zz-deck template read "$2" --out "$V/r-out" 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q -- "$3"; then echo "ok    $1"; else echo "FAIL  $1: exit $rc, wanted \"$3\", got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
  rm -rf "$V/r-out"
}
readref "read refuses a zip entry that is not a safe path" "$T/hostile-zip-path.pptx" "not a safe relative path"
[ ! -e "$V/escape.txt" ] && [ ! -e "$S/checks/samples/escape.txt" ] || { echo "FAIL  read wrote outside --out"; bad=$((bad+1)); }
echo "ok    read writes nothing outside --out for a hostile path"
readref "read refuses a zip with too many entries" "$T/hostile-entries.pptx" "more than the 1000 allowed"
readref "read refuses a zip entry over its size cap" "$T/hostile-entry-size.pptx" "larger than the 33554432 bytes allowed"
readref "read refuses a zip over its total size cap" "$T/hostile-total-size.pptx" "past the 100663296 byte total allowed"
readref "read refuses a zip entry with too high a compression ratio" "$T/hostile-ratio.pptx" "compression ratio over 100:1"
readref "read refuses XML with a DTD or entity declaration" "$T/hostile-dtd.pptx" "DTD or entity declarations is refused"
readref "read refuses a file carrying a macro" "$T/hostile-macro.pptx" "macro or executable part"
readref "read refuses a file it cannot open" "$T/hostile-not-zip.pptx" "not a zip archive"
readref "read refuses a master with no title or body placeholder" "$T/hostile-no-title.pptx" "no title or no body placeholder"
readref "read refuses several masters" "$T/hostile-two-masters.pptx" "2 slide masters"
readref "read refuses a slide size that is not 16:9" "$T/hostile-size.pptx" "not 16:9"
# Word and PDF files: the same zip and XML threats, and a PDF that cannot be opened is refused, not guessed.
readref "read refuses a Word file that is not a zip archive" "$T/hostile-not-zip.docx" "the file is not a zip archive"
readref "read refuses a Word zip entry that is not a safe path" "$T/hostile-zip-path.docx" "not a safe relative path"
[ ! -e "$V/escape.txt" ] && [ ! -e "$S/checks/samples/escape.txt" ] || { echo "FAIL  read wrote outside --out for a Word path"; bad=$((bad+1)); }
readref "read refuses a Word zip with too many entries" "$T/hostile-entries.docx" "more than the 1000 allowed"
readref "read refuses a Word zip entry over its size cap" "$T/hostile-entry-size.docx" "larger than the 33554432 bytes allowed"
readref "read refuses a Word zip over its total size cap" "$T/hostile-total-size.docx" "past the 100663296 byte total allowed"
readref "read refuses a Word zip entry with too high a compression ratio" "$T/hostile-ratio.docx" "compression ratio over 100:1"
readref "read refuses Word XML with a DTD or entity declaration" "$T/hostile-dtd.docx" "DTD or entity declarations is refused"
readref "read refuses a Word file carrying a macro" "$T/hostile-macro.docx" "macro or executable part"
readref "read refuses a PDF that cannot be opened" "$T/hostile-not-pdf.pdf" "refused hostile-not-pdf.pdf"
printf 'not a word file' > "$V/fake.docx"; printf '%%PDF-1.4' > "$V/fake.pdf"
out="$(zz-deck template read "$V/fake.docx" --out "$V/r-out" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'not a zip archive'; then echo "ok    read refuses a fake docx as not a zip archive"; else echo "FAIL  read fake docx: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template read "$V/fake.pdf" --out "$V/r-out" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'refused fake.pdf'; then echo "ok    read refuses a fake pdf as a file it cannot open"; else echo "FAIL  read fake pdf: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
rm -rf "$V/r-docx"
out="$(zz-deck template read "$T/read-sample.docx" --out "$V/r-docx" 2>&1)"; rc=$?; keep "$out"
want "template read writes a look from a Word file" "$out" "template read-sample read"
if [ -f "$V/r-docx/look.json" ]; then echo "ok    read writes look.json from a Word file"; else echo "FAIL  Word read look.json missing"; bad=$((bad+1)); fi
rm -rf "$V/r-pdf"
out="$(zz-deck template read "$T/read-one-page.pdf" --out "$V/r-pdf" 2>&1)"; rc=$?; keep "$out"
want "template read writes a look from a PDF" "$out" "template read-one-page read"
if [ -f "$V/r-pdf/look.json" ] && [ -f "$V/r-pdf/theirs/page-1.png" ]; then echo "ok    read writes look.json and the PDF's own page picture"; else echo "FAIL  PDF read output files missing"; bad=$((bad+1)); fi
# --logo: a given SVG or PNG is copied into the look with from: given, and a bad file is refused.
printf '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#000"/></svg>' > "$V/good-logo.svg"
printf 'not a png' > "$V/not-a-png"
node -e 'require("fs").writeFileSync(process.argv[1], Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==","base64"))' "$V/good-logo.png"
rm -rf "$V/r-logo"
out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/good-logo.svg" --out "$V/r-logo" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && [ -f "$V/r-logo/pictures/logo.svg" ] && node -e 'const l=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const m=l.material.logos; if(m.light.from!=="given"||m.dark.from!=="given") process.exit(1); if(!l.frame.kinds.cover.logos.length) process.exit(1);' "$V/r-logo/look.json"; then echo "ok    --logo copies a given SVG into the look with from: given and a logo slot on the cover"; else echo "FAIL  --logo good SVG: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
printf '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' > "$V/bad-logo.svg"
out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/bad-logo.svg" --out "$V/r-badlogo" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'the given logo SVG contains a script' && [ ! -e "$V/r-badlogo/look.json" ]; then echo "ok    read refuses a given SVG with a script"; else echo "FAIL  --logo script SVG: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
printf 'not a png' > "$V/bad-logo.png"
out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/bad-logo.png" --out "$V/r-badlogo2" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'the logo is not a PNG file' && [ ! -e "$V/r-badlogo2/look.json" ]; then echo "ok    read refuses a PNG that is not a PNG"; else echo "FAIL  --logo bad PNG: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
cp "$V/not-a-png" "$V/not-a-png.jpg"
out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/not-a-png.jpg" --out "$V/r-badlogo3" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q -- '--logo takes an SVG or a PNG file'; then echo "ok    read refuses a logo that is not an SVG or PNG"; else echo "FAIL  --logo bad type: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
cp "$V/bad-logo.svg" "$V/r-logo/pictures/logo.svg"
out="$(zz-deck template check "$V/r-logo" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'material.logos.light: the given logo SVG contains a script'; then echo "ok    template check refuses a given logo SVG with a script"; else echo "FAIL  check given script SVG: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
rm -rf "$V/r-logo-png"
zz-deck template read "$T/read-one-page.pdf" --logo "$V/good-logo.png" --out "$V/r-logo-png" > /dev/null 2>&1
cp "$V/not-a-png" "$V/r-logo-png/pictures/logo.png"
out="$(zz-deck template check "$V/r-logo-png" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'material.logos.light: the logo is not a PNG file'; then echo "ok    template check refuses a PNG that is not a PNG"; else echo "FAIL  check bad PNG logo: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# Forced sample: a tiny PNG whose header says 200000 x 200000 with a short deflate stream and correct CRCs.
# read must bound the pixel count before decoding and refuse the given logo at once.
node - <<'NODE' "$V/big-logo.png"
const fs = require('fs'), zlib = require('zlib');
function crc32(buf) { let c = 0xffffffff; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const t = Buffer.from(type, 'ascii'); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(200000, 0); ihdr.writeUInt32BE(200000, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
fs.writeFileSync(process.argv[2], Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.alloc(16))), chunk('IEND', Buffer.alloc(0))]));
NODE
out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/big-logo.png" --out "$V/r-biglogo" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'the PNG is too large (200000 x 200000 pixels' && [ ! -e "$V/r-biglogo/look.json" ]; then echo "ok    read refuses a given PNG too large to decode with a bounded message"; else echo "FAIL  read big PNG logo: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# A PDF with no faces (a text-free page) or only refused face names writes no stand-in font or licence, and passes template check at once.
standin() { node -e 'const fs=require("fs"),p=require("path"); const dir=process.argv[1], g=JSON.parse(fs.readFileSync(process.argv[2],"utf8")); const f=p.join(dir,"look.json"), l=JSON.parse(fs.readFileSync(f,"utf8")); l.material.parts=g.material.parts; l.material.forms=g.material.forms; l.house=["page-1.png | * | Keep the look at its own size and keep its required label readable."]; l.source.fingerprint={}; l.source.sealed={by:"",at:""}; fs.writeFileSync(f,JSON.stringify(l,null,2)+"\n");' "$1" "$S/packages/deck/payload/templates/general/look.json"; }
rm -rf "$V/r-notext"
out="$(zz-deck template read "$T/notext.pdf" --out "$V/r-notext" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && [ -f "$V/r-notext/look.json" ] && [ ! -d "$V/r-notext/fonts" ] && node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(d.material.faces.length!==0) process.exit(1);' "$V/r-notext/look.json"; then echo "ok    a text-free PDF reads no face and writes no fonts folder"; else echo "FAIL  text-free PDF read: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
standin "$V/r-notext"
out="$(zz-deck template check "$V/r-notext" 2>&1)"; keep "$out"
want "a text-free PDF look passes template check at once" "$out" "passes check"
rm -rf "$V/r-refused"
out="$(zz-deck template read "$T/font-name-refused.pdf" --out "$V/r-refused" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'a typeface name with characters a look cannot carry was left out' && [ -f "$V/r-refused/look.json" ] && [ ! -d "$V/r-refused/fonts" ] && node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(d.material.faces.length!==0) process.exit(1);' "$V/r-refused/look.json"; then echo "ok    a PDF whose only face name is refused reads no face and writes no fonts folder"; else echo "FAIL  refused-name PDF read: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
standin "$V/r-refused"
out="$(zz-deck template check "$V/r-refused" 2>&1)"; keep "$out"
want "a refused-name PDF look passes template check at once" "$out" "passes check"
# A hostile Word file of this reader's own kind: payloads in typefaces, style names and header/footer words.
rm -rf "$V/r-hostile-docx"
out="$(zz-deck template read "$T/hostile-read.docx" --out "$V/r-hostile-docx" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'a typeface name with characters a look cannot carry was left out'; then echo "ok    read leaves out hostile theme typeface names in a Word file"; else echo "FAIL  read hostile Word typefaces: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
if [ -f "$V/r-hostile-docx/look.json" ] && node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const faces=d.material.faces||[]; if (faces.length) process.exit(1);' "$V/r-hostile-docx/look.json"; then echo "ok    read writes no face from a hostile Word typeface name"; else echo "FAIL  read hostile Word face written"; bad=$((bad+1)); fi
out="$(zz-deck template check "$V/r-hostile-docx" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'passes check' && printf '%s' "$out" | grep -q 'note theirs/: no pictures of their pages were seen' && [ ! -e "$V/r-hostile-docx/escape.txt" ]; then echo "ok    template check passes a look read from a hostile Word file with the --pages note"; else echo "FAIL  check hostile Word read: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
mkdir -p "$V/nonempty"; touch "$V/nonempty/keep"
out="$(zz-deck template read "$T/read-sample.pptx" --out "$V/nonempty" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'must be new or empty'; then echo "ok    read refuses a non-empty --out"; else echo "FAIL  read non-empty out: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template read "$T/read-sample.pptx" --pages "$T/read-one-page.pdf" --out "$V/r-look" 2>&1)"; rc=$?; keep "$out"
want "template read writes a look from a PowerPoint file" "$out" "template read-sample read"
if [ -f "$V/r-look/look.json" ] && [ -f "$V/r-look/theirs/page-1.png" ]; then echo "ok    read writes look.json and their page picture"; else echo "FAIL  read output files missing"; bad=$((bad+1)); fi
# A Chinese theme face with no font file stays the system's: read names it in a note and leaves it out of material.faces.
rm -rf "$V/r-cn"
out="$(zz-deck template read "$S/checks/samples/companies/eskerlune/eskerlune-template.pptx" --pages "$S/checks/samples/companies/eskerlune/pages.pdf" --out "$V/r-cn" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'note Chinese face Noto Serif SC: no font file; the system' && node -e 'const l=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(l.material.faces.some(f=>f.family.value==="Noto Serif SC"))process.exit(1); if(!l.material.stacks.display.value.includes("Noto Serif SC"))process.exit(2);' "$V/r-cn/look.json"; then echo "ok    a Chinese theme face with no file is named in a note, kept in the stacks and left out of material.faces"; else echo "FAIL  read Chinese face: exit $rc, got: $(printf '%s' "$out" | grep -E 'Chinese|Faces|note' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
rm -rf "$V/r-cn-font" "$V/r-cn-docx-font"
out="$(zz-deck template read "$S/checks/samples/companies/eskerlune/eskerlune-template.pptx" --font "Noto Serif SC=$S/checks/samples/companies/fonts-han/NotoSerifSC.ttf@400" --out "$V/r-cn-font" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -qF 'note Chinese face Noto Serif SC' && printf '%s' "$out" | grep -qF 'Noto Serif SC (400)' && node -e 'const l=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const f=l.material.faces.find(x=>x.family.value==="Noto Serif SC"); if(!f||!f.weights.some(w=>w.file&&w.file.value==="fonts/NotoSerifSC.ttf"))process.exit(1); if(!l.material.stacks.display.value.includes("Noto Serif SC"))process.exit(2);' "$V/r-cn-font/look.json"; then echo "ok    a Chinese face given with --font joins the faces line and drops the no-file note"; else echo "FAIL  read Chinese face --font: exit $rc, got: $(printf '%s' "$out" | grep -E 'Chinese|Faces|note' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template read "$S/checks/samples/companies/wrenholt/wrenholt-report.docx" --font "Noto Serif SC=$S/checks/samples/companies/fonts-han/NotoSerifSC.ttf@400" --out "$V/r-cn-docx-font" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -qF 'note Chinese face Noto Serif SC' && printf '%s' "$out" | grep -qF 'Noto Serif SC (400)' && node -e 'const l=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const f=l.material.faces.find(x=>x.family.value==="Noto Serif SC"); if(!f||!f.weights.some(w=>w.file&&w.file.value==="fonts/NotoSerifSC.ttf"))process.exit(1); if(!l.material.stacks.display.value.includes("Noto Serif SC"))process.exit(2);' "$V/r-cn-docx-font/look.json"; then echo "ok    a Word reader given a Chinese face file lists it in the faces line with no no-file note"; else echo "FAIL  read Word Chinese face --font: exit $rc, got: $(printf '%s' "$out" | grep -E 'Chinese|Faces|note' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template check "$V/r-cn" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'passes check'; then echo "ok    the bare read passes template check at once, with Latin on our stand-in and Chinese on the system face"; else echo "FAIL  bare Chinese look check: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# A learned look hides a cover label (the logo takes its place) and facts the cover has no place for; our look hides neither.
# deck build and deck check name the hidden words; the check passes.
mkdir -p "$V/cover-words"
cat > "$V/cover-words/slides.html" <<'EOF'
<section class="slide" data-slide-id="cover" data-chapter="Open" data-ground="paper" aria-label="Let an AI agent answer first">
<div class="stage"><div class="cover"><p class="eyebrow" data-sign>Customer Support</p><h1>Let an AI agent answer first</h1><p class="lede">A six-week pilot on three types of support ticket.</p><p class="meta"><span>Support team</span><span>Decision proposal</span><span>Fictional sample</span></p></div></div>
</section>
EOF
zz-deck template seal "$V/r-cn" --by verify --at 2026-12-22T00:00:00.000Z > /dev/null 2>&1
out="$(zz-deck deck build "$V/cover-words/slides.html" --lang en-US --template "$V/r-cn" --out "$V/cover-words/look.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'Not drawn in this look: "Customer Support" (the logo stands in its place).' && printf '%s' "$out" | grep -qF '(this cover has no place for them). Put what the room must know in the title or the line under it.'; then echo "ok    deck build names a cover label and facts a learned look does not draw"; else echo "FAIL  build hidden words: exit $rc, got: $(printf '%s' "$out" | grep -E 'Not drawn|Not built|refused' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck deck check "$V/cover-words/look.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 1 pass' && printf '%s' "$out" | grep -qF '01  cover  Not drawn in this look: "Customer Support" (the logo stands in its place).' && printf '%s' "$out" | grep -qF '01  cover  Not drawn in this look: "Support team", "Decision proposal", "Fictional sample" (this cover has no place for them).'; then echo "ok    deck check notes the hidden cover label and facts and still passes"; else echo "FAIL  check hidden words: exit $rc, got: $(printf '%s' "$out" | grep -E 'Not drawn|flagged|All |Not run' | head -4 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck deck build "$V/cover-words/slides.html" --lang en-US --out "$V/cover-words/ours.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -q 'Not drawn'; then echo "ok    deck build in our look names no hidden words"; else echo "FAIL  build hidden words ours: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck deck check "$V/cover-words/ours.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All 1 pass' && ! printf '%s' "$out" | grep -q 'Not drawn'; then echo "ok    deck check in our look notes no hidden words"; else echo "FAIL  check hidden words ours: exit $rc, got: $(printf '%s' "$out" | grep -E 'Not drawn|flagged|All |Not run' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# A currency sign with a scale: the sign goes before the number and the rest after it; a minus stays before the sign; a plain sign is unchanged.
out="$(node -e '
const fs=require("fs");
let src=fs.readFileSync(process.argv[1],"utf8");
src=src.replace("return{draw,types:Object.keys(T)};","return{draw,types:Object.keys(T),num};");
if(!src.includes("Object.keys(T),num")){console.error("num not reachable");process.exit(2)}
const Fig=new Function("document",src+";return Fig;")({documentElement:{lang:"en",classList:{contains:()=>false}},createElement:()=>({getContext:()=>({measureText:()=>({width:0})})})});
const want=[["£168.9m",Fig.num(168.9,"£m")],["£168.9 million",Fig.num(168.9,"£ million")],["¥168.9万",Fig.num(168.9,"¥万")],["−£168.9m",Fig.num(-168.9,"£m")],["£168.90",Fig.num(168.9,"£")],["£168.9m/yr",Fig.num(168.9,"£m/yr")],["£5/kg",Fig.num(5,"£/kg")],["$5/day",Fig.num(5,"$/day")],["5/day",Fig.num(5,"/day")]];
for(const [a,b] of want) if(a!==b){console.error(JSON.stringify(a)+" !== "+JSON.stringify(b));process.exit(1)}
' "$S/packages/deck/assets/figures.js" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ]; then echo "ok    a money unit keeps its currency sign before the number and its scale or slash suffix after it, and a plain sign is unchanged"; else echo "FAIL  money unit: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# Forced browser failures: check retries only on "No usable sandbox"; page draw never retries.
cat > "$V/fake-sandbox-chrome" <<'EOF'
#!/bin/sh
echo "$*" >> "$0.log"
case " $* " in
  *" --no-sandbox "*) exec "$ZZ_TEST_REAL_BROWSER" "$@" ;;
esac
printf '%s\n' 'FATAL:content/browser/zygote_host/zygote_host_impl_linux.cc:145] No usable sandbox!' >&2
exit 134
EOF
chmod +x "$V/fake-sandbox-chrome"
rm -f "$V/fake-sandbox-chrome.log"
out="$(ZZ_TEST_REAL_BROWSER="$REAL_BROWSER" DECK_BROWSER="$V/fake-sandbox-chrome" zz-deck deck check "$V/talk.en-US/talk.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'Chrome has no usable sandbox here, so this check ran without it.' && [ "$(grep -c . "$V/fake-sandbox-chrome.log")" -eq 3 ] && ! sed -n '1p' "$V/fake-sandbox-chrome.log" | grep -q -- '--no-sandbox' && sed -n '2p' "$V/fake-sandbox-chrome.log" | grep -q -- '--no-sandbox' && sed -n '3p' "$V/fake-sandbox-chrome.log" | grep -q -- '--no-sandbox' && ! printf '%s' "$out" | grep -q 'gave no report the first time'; then echo "ok    deck check retries once without the sandbox on No usable sandbox and says so"; else echo "FAIL  deck check sandbox retry: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300), log: $(tr '\n' '|' < "$V/fake-sandbox-chrome.log" | cut -c1-300)"; bad=$((bad+1)); fi
rm -f "$V/fake-sandbox-chrome.log"
out="$(ZZ_TEST_REAL_BROWSER="$REAL_BROWSER" DECK_BROWSER="$V/fake-sandbox-chrome" zz-deck deck check "$V/talk.zh-CN/talk.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF '这里的 Chrome 没有可用的沙箱，所以这次检查在没有沙箱的情况下运行。' && [ "$(grep -c . "$V/fake-sandbox-chrome.log")" -eq 3 ]; then echo "ok    deck check prints the zh-CN sandbox line for a zh-CN deck"; else echo "FAIL  deck check zh sandbox line: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# A launch that gives no report (Chrome exited cleanly after a display warning) is retried once at once; the second launch gives the report.
cat > "$V/fake-flaky-chrome" <<'EOF'
#!/bin/sh
echo "$*" >> "$0.log"
if [ "$(grep -c . "$0.log")" -eq 1 ]; then
  printf '%s\n' '[1:2:1223/000000.000000:ERROR:ui/display/mac/cv_display_link_mac.mm:221] CVDisplayLinkCreateWithCGDisplay failed. CVReturn: -6670' >&2
  exit 0
fi
exec "$ZZ_TEST_REAL_BROWSER" "$@"
EOF
chmod +x "$V/fake-flaky-chrome"
rm -f "$V/fake-flaky-chrome.log"
out="$(ZZ_TEST_REAL_BROWSER="$REAL_BROWSER" DECK_BROWSER="$V/fake-flaky-chrome" zz-deck deck check "$V/talk.en-US/talk.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'Chrome gave no report the first time, so the check ran again.' && printf '%s' "$out" | grep -q 'All [0-9]* pass' && [ "$(grep -c . "$V/fake-flaky-chrome.log")" -eq 3 ]; then echo "ok    deck check retries once when Chrome gives no report and says so"; else echo "FAIL  deck check no-report retry: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300), log lines: $(grep -c . "$V/fake-flaky-chrome.log")"; bad=$((bad+1)); fi
rm -f "$V/fake-flaky-chrome.log"
out="$(ZZ_TEST_REAL_BROWSER="$REAL_BROWSER" DECK_BROWSER="$V/fake-flaky-chrome" zz-deck deck check "$V/talk.zh-CN/talk.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'Chrome 第一次没有给出结果，所以检查又运行了一次。' && [ "$(grep -c . "$V/fake-flaky-chrome.log")" -eq 3 ]; then echo "ok    deck check prints the zh-CN no-report retry line for a zh-CN deck"; else echo "FAIL  deck check zh no-report retry: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# A picture that was not written is taken once more; one still missing after that is named, a slide by number and id
# and a sheet, opening.png or document.png by file name. The findings and the exit code are unchanged.
cat > "$V/fake-shots-chrome" <<'EOF'
#!/bin/sh
set -f
echo "$*" >> "$0.log"
shot=""
for a in "$@"; do
  case "$a" in --screenshot=*) shot="${a#--screenshot=}" ;; esac
done
base="${shot##*/}"
if [ -n "$base" ]; then
  hit=0
  for pat in $ZZ_TEST_SHOT_PATTERNS; do
    case "$base" in $pat) hit=1 ;; esac
  done
  if [ "$hit" -eq 1 ]; then
    f="$0.count-$base"
    n=0
    if [ -f "$f" ]; then n=$(cat "$f"); fi
    n=$((n + 1))
    printf '%s\n' "$n" > "$f"
    if [ "$n" -le "${ZZ_TEST_SHOT_FAILS:-1}" ]; then exit 0; fi
  fi
fi
exec "$ZZ_TEST_REAL_BROWSER" "$@"
EOF
chmod +x "$V/fake-shots-chrome"
rm -f "$V/fake-shots-chrome.log" "$V/fake-shots-chrome.count-"*; rm -rf "$V/shots-once"
out="$(ZZ_TEST_REAL_BROWSER="$REAL_BROWSER" ZZ_TEST_SHOT_PATTERNS='01-*.png' ZZ_TEST_SHOT_FAILS=1 DECK_BROWSER="$V/fake-shots-chrome" zz-deck deck check "$V/talk.en-US/talk.html" --shots "$V/shots-once" 2>&1)"; rc=$?; keep "$out"
shot1="$(grep -o -- '--screenshot=[^ ]*01-[^ ]*\.png' "$V/fake-shots-chrome.log" | head -1 | sed 's/^--screenshot=//')"
shotb="$(basename "$shot1" 2>/dev/null)"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All [0-9]* pass' && printf '%s' "$out" | grep -q '^Pictures: .* one for each slide, and ' && ! printf '%s' "$out" | grep -q 'could be taken\|Pictures missing' && [ -n "$shotb" ] && [ -f "$V/shots-once/$shotb" ] && [ -f "$V/shots-once/opening.png" ] && [ "$(grep -cF -- "--screenshot=$shot1" "$V/fake-shots-chrome.log")" -eq 2 ]; then echo "ok    a picture that was not written is taken once more and a normal run prints its usual lines"; else echo "FAIL  shot retry once: exit $rc, shot '$shotb', got: $(printf '%s' "$out" | grep '^Pictures\|All ' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
rm -f "$V/fake-shots-chrome.log" "$V/fake-shots-chrome.count-"*; rm -rf "$V/shots-twice"
out="$(ZZ_TEST_REAL_BROWSER="$REAL_BROWSER" ZZ_TEST_SHOT_PATTERNS='01-*.png sheet-1.png opening.png document.png' ZZ_TEST_SHOT_FAILS=2 DECK_BROWSER="$V/fake-shots-chrome" zz-deck deck check "$V/talk.en-US/talk.html" --shots "$V/shots-twice" 2>&1)"; rc=$?; keep "$out"
id1="$(grep -o 'data-slide-id="[^"]*"' "$V/talk.en-US/talk.html" | head -1 | sed 's/.*="//; s/"$//')"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'All [0-9]* pass' && printf '%s' "$out" | grep -qF "Pictures: only " && printf '%s' "$out" | grep -qF "Missing: 01 $id1. Open the file and look at the others yourself." && printf '%s' "$out" | grep -qF 'Pictures missing: sheet-1.png, opening.png, document.png.' && [ ! -e "$V/shots-twice/sheet-1.png" ] && [ ! -e "$V/shots-twice/opening.png" ] && [ ! -e "$V/shots-twice/document.png" ] && [ "$(grep -cF -- "--screenshot=$V/shots-twice/sheet-1.png" "$V/fake-shots-chrome.log")" -eq 2 ] && [ "$(grep -cF -- "--screenshot=$V/shots-twice/opening.png" "$V/fake-shots-chrome.log")" -eq 2 ] && [ "$(grep -cF -- "--screenshot=$V/shots-twice/document.png" "$V/fake-shots-chrome.log")" -eq 2 ] && [ "$(grep -cF -- "01-$id1.png" "$V/fake-shots-chrome.log")" -eq 2 ]; then echo "ok    a picture still missing after one retry is named by slide number and id or by file name, with the exit code unchanged"; else echo "FAIL  shot missing named: exit $rc, log: $(grep -c . "$V/fake-shots-chrome.log" 2>/dev/null), got: $(printf '%s' "$out" | grep '^Pictures\|All ' | head -4 | cut -c1-400)"; bad=$((bad+1)); fi
# A page that never writes its report and a page whose script never yields each end at the launch limit as Not run, after one retry.
cat > "$V/log-browser" <<'EOF'
#!/bin/sh
echo "$*" >> "$0.log"
exec "$ZZ_TEST_REAL_BROWSER" "$@"
EOF
chmod +x "$V/log-browser"
printf '%s\n' '<!doctype html><html lang="en-US"><body><p>not a deck</p></body></html>' > "$V/blank.html"
rm -f "$V/log-browser.log"
out="$(DECK_CHECK_LIMIT_MS=3000 DECK_BROWSER="$V/log-browser" ZZ_TEST_REAL_BROWSER="$REAL_BROWSER" zz-deck deck check "$V/blank.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 2 ] && printf '%s' "$out" | grep -qF 'Chrome gave no report the first time, so the check ran again.' && printf '%s' "$out" | grep -q 'Not run:' && printf '%s' "$out" | grep -q 'opened the file and it gave no report' && [ "$(grep -c . "$V/log-browser.log")" -eq 2 ]; then echo "ok    a page that never writes a report ends as Not run at the launch limit, not a hang"; else echo "FAIL  blank page limit: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300), log lines: $(grep -c . "$V/log-browser.log" 2>/dev/null || echo 0)"; bad=$((bad+1)); fi
printf '%s\n' '<!doctype html><html lang="en-US"><body><script>while(true){}</script></body></html>' > "$V/busy.html"
rm -f "$V/log-browser.log"
out="$(DECK_CHECK_LIMIT_MS=3000 DECK_BROWSER="$V/log-browser" ZZ_TEST_REAL_BROWSER="$REAL_BROWSER" zz-deck deck check "$V/busy.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 2 ] && printf '%s' "$out" | grep -qF 'Chrome gave no report the first time, so the check ran again.' && printf '%s' "$out" | grep -q 'Not run:' && printf '%s' "$out" | grep -q 'opened the file and it gave no report' && [ "$(grep -c . "$V/log-browser.log")" -eq 2 ]; then echo "ok    a page whose script never yields ends as Not run at the launch limit, not a hang"; else echo "FAIL  busy page limit: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300), log lines: $(grep -c . "$V/log-browser.log" 2>/dev/null || echo 0)"; bad=$((bad+1)); fi
cat > "$V/fake-broken-chrome" <<'EOF'
#!/bin/sh
echo "$*" >> "$0.log"
printf '%s\n' 'FATAL:content/browser/browser_main_loop.cc:999] Something else broke' >&2
exit 134
EOF
chmod +x "$V/fake-broken-chrome"
rm -f "$V/fake-broken-chrome.log"
out="$(DECK_BROWSER="$V/fake-broken-chrome" zz-deck deck check "$V/talk.en-US/talk.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'Not run:' && printf '%s' "$out" | grep -qF 'Chrome gave no report the first time, so the check ran again.' && printf '%s' "$out" | grep -qF 'FATAL:content/browser/browser_main_loop.cc:999] Something else broke' && [ "$(grep -c . "$V/fake-broken-chrome.log")" -eq 2 ]; then echo "ok    a second failure keeps Not run with Chrome's first stderr line and a non-zero exit"; else echo "FAIL  deck check second failure: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
cat > "$V/fake-pages-chrome" <<'EOF'
#!/bin/sh
echo "$*" >> "$0.log"
printf '%s\n' 'FATAL:content/browser/zygote_host/zygote_host_impl_linux.cc:145] No usable sandbox!' >&2
exit 134
EOF
chmod +x "$V/fake-pages-chrome"
rm -rf "$V/r-nosandbox" "$V/fake-pages-chrome.log"
out="$(DECK_BROWSER="$V/fake-pages-chrome" zz-deck template read "$T/read-sample.pptx" --pages "$T/read-one-page.pdf" --out "$V/r-nosandbox" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && [ -f "$V/r-nosandbox/look.json" ] && [ ! -e "$V/r-nosandbox/theirs/page-1.png" ] && [ "$(grep -c . "$V/fake-pages-chrome.log")" -eq 1 ] && ! grep -q -- '--no-sandbox' "$V/fake-pages-chrome.log" && printf '%s' "$out" | grep -q 'no pictures of their pages were drawn' && printf '%s' "$out" | grep -qF 'FATAL:content/browser/zygote_host/zygote_host_impl_linux.cc:145] No usable sandbox!' && printf '%s' "$out" | grep -q 'allow user namespaces for this Chrome, or set DECK_BROWSER to a browser that runs'; then echo "ok    page draw is not retried on No usable sandbox, still writes its files and says why and what to do"; else echo "FAIL  page draw no sandbox: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-400)"; bad=$((bad+1)); fi
# Hostile strings in a PowerPoint file: typefaces are left out, theme names stay data, and --font is allow-listed.
rm -rf "$V/r-hostile"
out="$(zz-deck template read "$T/hostile-read.pptx" --out "$V/r-hostile" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'a typeface name with characters a look cannot carry was left out'; then echo "ok    read leaves out hostile theme typeface names"; else echo "FAIL  read hostile typefaces: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
if [ -f "$V/r-hostile/look.json" ] && node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const faces=d.material.faces||[]; if (faces.length) process.exit(1);' "$V/r-hostile/look.json"; then echo "ok    read writes no face from a hostile typeface name"; else echo "FAIL  read hostile face written"; bad=$((bad+1)); fi
# Control characters from their file reach the console only as \xNN.
rm -rf "$V/r-terminal"; ROUT="$V/r-terminal.out"
zz-deck template read "$T/hostile-terminal.pptx" --out "$V/r-terminal" > "$ROUT" 2>&1; rc=$?
keep "$(cat "$ROUT")"
if [ "$rc" -eq 0 ] && node -e 'const fs=require("fs"); const s=fs.readFileSync(process.argv[1],"utf8"); const bad=[...s].map(c=>c.codePointAt(0)).filter(c=>(c<0x20&&c!==0x0a)||c===0x7f||(c>=0x80&&c<=0x9f)); if(bad.length) process.exit(1); if(!s.includes("\\x1b[31m")||!s.includes("\\x9b")||!s.includes("\\x7f")) process.exit(1);' "$ROUT" && [ -f "$V/r-terminal/look.json" ]; then echo "ok    template read shows their control characters as text, with no raw escape on the console"; else echo "FAIL  template read terminal controls: exit $rc, got: $(head -c 200 "$ROUT" | tr -d '\000-\010\013-\037\177')"; bad=$((bad+1)); fi
# Two media parts with the same basename in different folders both keep their own picture.
rm -rf "$V/r-dup"
out="$(zz-deck template read "$T/duplicate-media.pptx" --out "$V/r-dup" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && node -e 'const fs=require("fs"),p=require("path"),d=process.argv[1]; const l=JSON.parse(fs.readFileSync(p.join(d,"look.json"),"utf8")); const pics=l.frame.kinds.content.pictures||[]; if(pics.length!==2) process.exit(1); const names=pics.map(x=>x.file.value); if(new Set(names).size!==2) process.exit(1); const a=fs.readFileSync(p.join(d,names[0])), b=fs.readFileSync(p.join(d,names[1])); if(a.equals(b)) process.exit(1);' "$V/r-dup"; then echo "ok    read keeps two pictures whose media parts share a file name"; else echo "FAIL  duplicate media names: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template check "$V/r-hostile" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'passes check' && printf '%s' "$out" | grep -q 'note theirs/: no pictures of their pages were seen' && [ ! -e "$V/r-hostile/escape.txt" ]; then echo "ok    template check passes a look read from a hostile file with the --pages note"; else echo "FAIL  check hostile read: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
rm -rf "$V/r-font"
out="$(zz-deck template read "$T/hostile-read.pptx" --font '</style><script>window.PWNED=1</script>=x.woff2@400' --out "$V/r-font" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'plain face' && [ ! -e "$V/r-font/look.json" ]; then echo "ok    read refuses a --font face name a writer cannot take"; else echo "FAIL  read hostile --font: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template read "$T/read-sample.pptx" --pages "$T/read-two-pages.pdf" --out "$V/r-bad" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'PDF has 2 pages' && [ ! -e "$V/r-bad/look.json" ]; then echo "ok    read refuses a page count that differs from the slide count"; else echo "FAIL  read page count: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template read "$T/read-sample.pptx" --pages "$T/many-pages.pdf" --out "$V/r-many" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'PDF has 1000 pages' && [ ! -e "$V/r-many/look.json" ]; then echo "ok    read refuses a 1000-page PDF on its count before drawing"; else echo "FAIL  read 1000-page count: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
# template proof works on a sealed look, in both languages.
out="$(zz-deck template proof "$V/product.en-US/template" --lang en-US --out "$V/proof-en.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'proof for tessimer' && [ -s "$V/proof-en.html" ] && grep -q 'no pictures of their pages were seen; run: zz-deck template read' "$V/proof-en.html"; then echo "ok    template proof writes an en-US proof and names missing page pictures as a note"; else echo "FAIL  template proof en: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template proof "$V/product.en-US/template" --lang zh-CN --out "$V/proof-zh.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && [ -s "$V/proof-zh.html" ] && grep -q 'theirs/ 里没有他们页面的图片；请运行：zz-deck template read' "$V/proof-zh.html"; then echo "ok    template proof writes a zh-CN proof and names missing page pictures as a note"; else echo "FAIL  template proof zh: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
fam_accent="$(node -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).family.azurite.pigment' "$S/packages/deck/assets/family.json")"
if grep -q -- "--accent:${fam_accent}" "$V/proof-en.html"; then echo "ok    template proof accent reads family.azurite ($fam_accent)"; else echo "FAIL  template proof accent: wanted --accent:${fam_accent}"; bad=$((bad+1)); fi
# layouts --template leaves out a layout that does not fit.
out="$(zz-deck layouts --template "$T/frame-body" 2>&1)"; keep "$out"
want "layouts --template names a left-out layout" "$out" "Left out for this look:"
if printf '%s' "$out" | grep -q '^  finding '; then echo "FAIL  layouts --template lists a left-out layout"; bad=$((bad+1)); else echo "ok    layouts --template does not list a left-out layout"; fi
out="$(zz-deck layouts finding --template "$T/frame-body" 2>&1)"; rc=$?
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'left out for this look'; then echo "ok    layouts <id> --template refuses a left-out layout"; else echo "FAIL  layouts find --template: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
# The dark test template: passes check, builds a deck, and the deck passes check.
out="$(zz-deck template check "$T/dark" 2>&1)"; keep "$out"
want "the dark test template passes check" "$out" "passes check"
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$T/dark" --out "$V/Dark.html" 2>&1)"; keep "$out"
want "a deck builds with the dark test template" "$out" "5 slides"
out="$(zz-deck deck check "$V/Dark.html" 2>&1)"; keep "$out"
want "the dark test deck passes the file's check" "$out" "All [0-9]* pass"
# Learned look fonts: a TrueType face is cut to WOFF (same bytes twice), a WOFF2 face is embedded whole with a line naming it and its size, and the build prints the file size with a largest-part line over 8 MB.
for d in "$V/look-learned-woff2" "$V/look-learned-ttf"; do
  mkdir -p "$d/theirs" "$d/fonts"; cp -R "$T/dark/." "$d/"; cp "$V/r-pdf/theirs/page-1.png" "$d/theirs/page-1.png"
done
node -e 'const fs=require("fs"),f=process.argv[1],kind=process.argv[2]; const l=JSON.parse(fs.readFileSync(f,"utf8")); l.source.learnedFrom={name:"their-file.pptx",sha256:"a".repeat(64)}; l.source.fingerprint={}; l.source.sealed={by:"",at:""}; if(kind==="ttf"){ const face=l.material.faces[0]; face.family={value:"Outfit",from:"ours"}; face.standIn={value:false,from:"ours"}; delete face.standsFor; for(const w of face.weights){ w.file={value:"fonts/Outfit-Bold.ttf",from:"ours"}; w.licence={value:"fonts/OFL-Outfit.txt",from:"ours"}; } for(const s of Object.values(l.material.stacks)) if(/Sora/.test(s.value)) s.value="Outfit,sans-serif"; } fs.writeFileSync(f,JSON.stringify(l,null,2)+"\n");' "$V/look-learned-woff2/look.json" woff2
node -e 'const fs=require("fs"),f=process.argv[1],kind=process.argv[2]; const l=JSON.parse(fs.readFileSync(f,"utf8")); l.source.learnedFrom={name:"their-file.pptx",sha256:"a".repeat(64)}; l.source.fingerprint={}; l.source.sealed={by:"",at:""}; if(kind==="ttf"){ const face=l.material.faces[0]; face.family={value:"Outfit",from:"ours"}; face.standIn={value:false,from:"ours"}; delete face.standsFor; for(const w of face.weights){ w.file={value:"fonts/Outfit-Bold.ttf",from:"ours"}; w.licence={value:"fonts/OFL-Outfit.txt",from:"ours"}; } for(const s of Object.values(l.material.stacks)) if(/Sora/.test(s.value)) s.value="Outfit,sans-serif"; } fs.writeFileSync(f,JSON.stringify(l,null,2)+"\n");' "$V/look-learned-ttf/look.json" ttf
rm -f "$V/look-learned-ttf"/fonts/*; cp "$S/checks/samples/companies/brimmel/fonts/Outfit-Bold.ttf" "$S/checks/samples/companies/brimmel/fonts/OFL-Outfit.txt" "$V/look-learned-ttf/fonts/"
for d in look-learned-woff2 look-learned-ttf; do
  out="$(zz-deck template seal "$V/$d" --by verify --at 2026-12-22T00:00:00.000Z 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -eq 0 ]; then echo "ok    a learned look for the $d font test seals"; else echo "FAIL  $d seal: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
done
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$V/look-learned-woff2" --out "$V/learned-woff2.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -qF 'Font fonts/sora-variable.woff2 (33 KB) could not be cut (WOFF2 input); embedded whole.' && printf '%s' "$out" | grep -q 'Size: [0-9]' && grep -q 'data:font/woff2;' "$V/learned-woff2.html" && ! grep -q 'data:font/woff;' "$V/learned-woff2.html"; then echo "ok    a WOFF2 face is embedded whole with one line naming the file and its size"; else echo "FAIL  WOFF2 learned face: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$V/look-learned-ttf" --out "$V/learned-ttf.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -q 'could not be cut' && printf '%s' "$out" | grep -q 'Size: [0-9]' && grep -q 'data:font/woff;' "$V/learned-ttf.html" && ! grep -q 'data:font/ttf;' "$V/learned-ttf.html"; then echo "ok    a TrueType learned face is cut to WOFF and the build prints the file size"; else echo "FAIL  TTF learned face: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$V/look-learned-ttf" --out "$V/learned-ttf2.html" > /dev/null 2>&1
if cmp -s "$V/learned-ttf.html" "$V/learned-ttf2.html"; then echo "ok    two builds of one learned deck give the same bytes"; else echo "FAIL  two builds of one learned deck differ"; bad=$((bad+1)); fi
cp -R "$V/look-learned-ttf" "$V/look-learned-big"; rm -f "$V/look-learned-big/fonts/Outfit-Bold.ttf" "$V/look-learned-big/sample.html"
node -e 'const fs=require("fs"); const src=fs.readFileSync(process.argv[1]); const b=Buffer.alloc(8600000); src.copy(b); fs.writeFileSync(process.argv[2], b);' "$T/dark/fonts/sora-variable.woff2" "$V/look-learned-big/fonts/big.woff2"
node -e 'const fs=require("fs"),f=process.argv[1]; const l=JSON.parse(fs.readFileSync(f,"utf8")); l.source.fingerprint={}; l.source.sealed={by:"",at:""}; for(const w of l.material.faces[0].weights) w.file={value:"fonts/big.woff2",from:"ours"}; fs.writeFileSync(f,JSON.stringify(l,null,2)+"\n");' "$V/look-learned-big/look.json"
zz-deck template seal "$V/look-learned-big" --by verify --at 2026-12-22T00:00:00.000Z > /dev/null 2>&1
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$V/look-learned-big" --out "$V/learned-big.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Largest part: the embedded font Outfit (' && printf '%s' "$out" | grep -q 'Size: [0-9][0-9.]* MB'; then echo "ok    a deck over 8 MB names its largest part in one plain line"; else echo "FAIL  over 8 MB largest part: exit $rc, got: $(printf '%s' "$out" | grep -E 'Largest|Size' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# A cut font changes only its naming records: copyright, vendor and licence records keep their exact bytes, and a reserved name is not replaced inside a longer word.
cp -R "$V/look-learned-ttf" "$V/look-learned-rename"; rm -f "$V/look-learned-rename/sample.html"
printf "Copyright 2024 Outfit Authors, with Reserved Font Name 'Out'.\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\n" > "$V/look-learned-rename/fonts/OFL-Outfit.txt"
node -e 'const fs=require("fs"),f=process.argv[1]; const l=JSON.parse(fs.readFileSync(f,"utf8")); l.source.fingerprint={}; l.source.sealed={by:"",at:""}; fs.writeFileSync(f,JSON.stringify(l,null,2)+"\n");' "$V/look-learned-rename/look.json"
zz-deck template seal "$V/look-learned-rename" --by verify --at 2026-12-22T00:00:00.000Z > /dev/null 2>&1
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$V/look-learned-rename" --out "$V/learned-rename.html" 2>&1)"; rc=$?; keep "$out"
cat > "$V/check-name.mjs" <<'EOF'
import fs from 'node:fs';
const { readFontTables } = await import(process.argv[2] + '/packages/deck/dist/subset.js');
const deck = fs.readFileSync(process.argv[3], 'utf8');
const b64 = /data:font\/woff;base64,([^)]*)/.exec(deck)?.[1];
if (!b64) process.exit(2);
const cutName = readFontTables(Buffer.from(b64, 'base64')).get('name');
const srcName = readFontTables(fs.readFileSync(process.argv[4])).get('name');
if (!cutName || !srcName) process.exit(3);
const records = (t) => {
  const count = t.readUInt16BE(2), strOff = t.readUInt16BE(4), out = [];
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    const platform = t.readUInt16BE(r), enc = t.readUInt16BE(r + 2), lang = t.readUInt16BE(r + 4), id = t.readUInt16BE(r + 6);
    const len = t.readUInt16BE(r + 8), off = strOff + t.readUInt16BE(r + 10);
    const raw = t.subarray(off, off + len);
    let text = '';
    if (platform === 3 || platform === 0) { const b = Buffer.from(raw); for (let j = 0; j + 1 < b.length; j += 2) { const x = b[j]; b[j] = b[j + 1]; b[j + 1] = x; } text = b.toString('utf16le'); }
    else text = raw.toString('latin1');
    out.push({ key: `${platform}:${enc}:${lang}:${id}`, id, raw: Buffer.from(raw), text });
  }
  return out;
};
const src = records(srcName), cut = records(cutName);
const rename = new Set([1, 2, 3, 4, 6, 16, 17, 21, 22]);
for (const r of src) {
  const c = cut.find((x) => x.key === r.key);
  if (!c) process.exit(4);
  if (!rename.has(r.id) && !r.raw.equals(c.raw)) process.exit(5);
}
const family = cut.find((r) => r.id === 1 && r.key.startsWith('3:1:'));
if (!family || !/Outfit Subset/.test(family.text) || /Deckfit/.test(family.text)) process.exit(6);
const copyright = src.find((r) => r.id === 0);
const cutCopyright = cut.find((r) => r.id === 0);
if (copyright && (!cutCopyright || !copyright.raw.equals(cutCopyright.raw) || /Deck/.test(cutCopyright.text))) process.exit(7);
EOF
if [ "$rc" -eq 0 ] && node "$V/check-name.mjs" "$S" "$V/learned-rename.html" "$V/look-learned-rename/fonts/Outfit-Bold.ttf"; then echo "ok    a cut font keeps copyright, vendor and licence records byte for byte and changes only naming records"; else echo "FAIL  cut font name table: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# A reserved name stays out of a compound PostScript name (SourceSerif4Roman-Regular) in name IDs 3 and 6; copyright and licence records keep their bytes.
cp -R "$V/look-learned-ttf" "$V/look-learned-roman"; rm -rf "$V/look-learned-roman/sample.html" "$V/look-learned-roman/fonts"; mkdir -p "$V/look-learned-roman/fonts"
cat > "$V/patch-roman-font.mjs" <<'EOF2'
import fs from 'node:fs';
const [src, dst, find, repl] = process.argv.slice(2);
const b = fs.readFileSync(src), num = b.readUInt16BE(4), tables = [];
for (let i = 0; i < num; i++) {
  const r = 12 + i * 16;
  tables.push({ tag: b.toString('latin1', r, r + 4), off: b.readUInt32BE(r + 8), len: b.readUInt32BE(r + 12), data: Buffer.from(b.subarray(b.readUInt32BE(r + 8), b.readUInt32BE(r + 8) + b.readUInt32BE(r + 12))) });
}
const nt = tables.find((t) => t.tag === 'name'), name = nt.data;
const count = name.readUInt16BE(2), strOff = name.readUInt16BE(4), entries = [];
for (let i = 0; i < count; i++) {
  const r = 6 + i * 12, platform = name.readUInt16BE(r), enc = name.readUInt16BE(r + 2), lang = name.readUInt16BE(r + 4), id = name.readUInt16BE(r + 6);
  const len = name.readUInt16BE(r + 8), off = strOff + name.readUInt16BE(r + 10);
  let raw = Buffer.from(name.subarray(off, off + len));
  if ((id === 3 || id === 6) && (platform === 3 || platform === 0)) {
    const rd = Buffer.from(raw); for (let j = 0; j + 1 < rd.length; j += 2) { const x = rd[j]; rd[j] = rd[j + 1]; rd[j + 1] = x; }
    const s = rd.toString('utf16le').split(find).join(repl), out = Buffer.from(s, 'utf16le'), sw = Buffer.alloc(out.length);
    for (let j = 0; j + 1 < out.length; j += 2) { sw[j] = out[j + 1]; sw[j + 1] = out[j]; }
    raw = sw;
  }
  entries.push({ platform, enc, lang, id, raw });
}
let total = 6 + entries.length * 12; for (const e of entries) total += e.raw.length;
const nm = Buffer.alloc(total); nm.writeUInt16BE(0, 0); nm.writeUInt16BE(entries.length, 2); nm.writeUInt16BE(6 + entries.length * 12, 4);
let str = 6 + entries.length * 12;
entries.forEach((e, i) => { const r = 6 + i * 12; nm.writeUInt16BE(e.platform, r); nm.writeUInt16BE(e.enc, r + 2); nm.writeUInt16BE(e.lang, r + 4); nm.writeUInt16BE(e.id, r + 6); nm.writeUInt16BE(e.raw.length, r + 8); nm.writeUInt16BE(str - (6 + entries.length * 12), r + 10); e.raw.copy(nm, str); str += e.raw.length; });
nt.data = nm;
let off = 12 + tables.length * 16;
for (const t of tables) { off = (off + 3) & ~3; t.off = off; t.len = t.data.length; off += t.len; }
const out = Buffer.alloc((off + 3) & ~3); out.writeUInt32BE(b.readUInt32BE(0), 0); out.writeUInt16BE(tables.length, 4);
const sum = (buf) => { let v = 0; const pad = Buffer.alloc((buf.length + 3) & ~3); buf.copy(pad); for (let i = 0; i < pad.length; i += 4) v = (v + pad.readUInt32BE(i)) >>> 0; return v >>> 0; };
tables.forEach((t, i) => { const r = 12 + i * 16; out.write(t.tag, r, 4, 'latin1'); out.writeUInt32BE(sum(t.data), r + 4); out.writeUInt32BE(t.off, r + 8); out.writeUInt32BE(t.len, r + 12); t.data.copy(out, t.off); });
fs.writeFileSync(dst, out);
EOF2
node "$V/patch-roman-font.mjs" "$S/checks/samples/companies/eskerlune/fonts/SourceSerif4-Regular.ttf" "$V/look-learned-roman/fonts/SourceSerif4Roman-Regular.ttf" SourceSerif4-Regular SourceSerif4Roman-Regular
cp "$S/checks/samples/companies/eskerlune/fonts/OFL-SourceSerif4.md" "$V/look-learned-roman/fonts/OFL-SourceSerif4.md"
node -e 'const fs=require("fs"),f=process.argv[1]; const l=JSON.parse(fs.readFileSync(f,"utf8")); l.source.fingerprint={}; l.source.sealed={by:"",at:""}; l.material.faces=[{family:{value:"Source Serif 4",from:"read"},standIn:{value:false,from:"read"},weights:[{weight:{value:"400",from:"read"},style:{value:"normal",from:"read"},file:{value:"fonts/SourceSerif4Roman-Regular.ttf",from:"read"},licence:{value:"fonts/OFL-SourceSerif4.md",from:"read"}}]}]; for(const s of Object.values(l.material.stacks)) if(/Outfit|Sora/.test(s.value)) s.value="\"Source Serif 4\",sans-serif"; fs.writeFileSync(f,JSON.stringify(l,null,2)+"\n");' "$V/look-learned-roman/look.json"
zz-deck template seal "$V/look-learned-roman" --by verify --at 2026-12-22T00:00:00.000Z > /dev/null 2>&1
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$V/look-learned-roman" --out "$V/learned-roman.html" 2>&1)"; rc=$?; keep "$out"
cat > "$V/check-roman.mjs" <<'EOF2'
import fs from 'node:fs';
const { readFontTables } = await import(process.argv[2] + '/packages/deck/dist/subset.js');
const deck = fs.readFileSync(process.argv[3], 'utf8');
const b64 = /data:font\/woff;base64,([^)]*)/.exec(deck)?.[1];
if (!b64) process.exit(2);
const cutName = readFontTables(Buffer.from(b64, 'base64')).get('name');
const srcName = readFontTables(fs.readFileSync(process.argv[4])).get('name');
if (!cutName || !srcName) process.exit(3);
const records = (t) => {
  const count = t.readUInt16BE(2), strOff = t.readUInt16BE(4), out = [];
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12;
    const platform = t.readUInt16BE(r), enc = t.readUInt16BE(r + 2), lang = t.readUInt16BE(r + 4), id = t.readUInt16BE(r + 6);
    const len = t.readUInt16BE(r + 8), off = strOff + t.readUInt16BE(r + 10);
    const raw = t.subarray(off, off + len);
    let text = '';
    if (platform === 3 || platform === 0) { const b = Buffer.from(raw); for (let j = 0; j + 1 < b.length; j += 2) { const x = b[j]; b[j] = b[j + 1]; b[j + 1] = x; } text = b.toString('utf16le'); }
    else text = raw.toString('latin1');
    out.push({ key: `${platform}:${enc}:${lang}:${id}`, id, raw: Buffer.from(raw), text });
  }
  return out;
};
const src = records(srcName), cut = records(cutName);
const rename = new Set([1, 2, 3, 4, 6, 16, 17, 21, 22]);
for (const r of src) {
  const c = cut.find((x) => x.key === r.key);
  if (!c) process.exit(4);
  if (!rename.has(r.id) && !r.raw.equals(c.raw)) process.exit(5);
}
for (const id of [3, 6]) {
  const c = cut.find((x) => x.id === id && x.key.startsWith('3:1:'));
  if (!c || /Source/i.test(c.text)) process.exit(6);
}
EOF2
if [ "$rc" -eq 0 ] && node "$V/check-roman.mjs" "$S" "$V/learned-roman.html" "$V/look-learned-roman/fonts/SourceSerif4Roman-Regular.ttf"; then echo "ok    a reserved name is renamed inside a compound PostScript name in IDs 3 and 6; copyright and licence stay byte for byte"; else echo "FAIL  cut font compound PostScript name: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# The viewer's own callout labels live in CSS content; a zh-CN deck needs their characters and an en-US deck does not.
if node --input-type=module -e "import { viewerCharacters } from 'file://$S/packages/deck/dist/subset.js'; const zh = viewerCharacters('zh-CN'), en = viewerCharacters('en-US'); const chars = [...'说明提示重要警告注意']; if (!chars.every((c) => zh.has(c.codePointAt(0)))) process.exit(1); if (chars.some((c) => en.has(c.codePointAt(0)))) process.exit(2);"; then echo "ok    the viewer's zh-CN callout labels are included and kept out of en-US"; else echo "FAIL  viewer callout labels: viewerCharacters missed a label"; bad=$((bad+1)); fi
# Our own stand-in font is embedded whole without a line a person cannot act on.
cp -R "$V/look-learned-woff2" "$V/look-learned-standin"; rm -f "$V/look-learned-standin/sample.html"
node -e 'const fs=require("fs"),f=process.argv[1]; const l=JSON.parse(fs.readFileSync(f,"utf8")); l.material.faces[0].standIn={value:true,from:"ours"}; l.material.faces[0].standsFor={value:"Outfit",from:"ours"}; l.source.fingerprint={}; l.source.sealed={by:"",at:""}; fs.writeFileSync(f,JSON.stringify(l,null,2)+"\n");' "$V/look-learned-standin/look.json"
zz-deck template seal "$V/look-learned-standin" --by verify --at 2026-12-22T00:00:00.000Z > /dev/null 2>&1
out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$V/look-learned-standin" --out "$V/learned-standin.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && ! printf '%s' "$out" | grep -q 'could not be cut' && grep -q 'data:font/woff2;' "$V/learned-standin.html"; then echo "ok    our own stand-in font is embedded whole with no could-not-be-cut line"; else echo "FAIL  stand-in font line: exit $rc, got: $(printf '%s' "$out" | grep -E 'could not|Size' | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# Hostile fonts: declared WOFF/WOFF2 table lengths and cmap ranges are bounded and refused by name in one line.
cat > "$V/make-hostile-font.mjs" <<'EOF'
import fs from 'node:fs';
const [file, kind] = process.argv.slice(2);
const b128 = (n) => { const out = []; do { out.push(n & 0x7f); n = Math.floor(n / 128); } while (n); out.reverse(); return out.map((b, i) => i < out.length - 1 ? b | 0x80 : b); };
let b;
if (kind === 'woff2') {
  b = Buffer.alloc(195 * 1024);
  b.write('wOF2', 0, 'latin1'); b.writeUInt32BE(0x00010000, 4); b.writeUInt32BE(b.length, 8);
  b.writeUInt16BE(1, 12); b.writeUInt16BE(0, 14); b.writeUInt32BE(0, 16); b.writeUInt32BE(0, 20);
  Buffer.from([0, ...b128(0x40000000)]).copy(b, 48);
} else if (kind === 'woff') {
  b = Buffer.alloc(4_700_000);
  b.write('wOFF', 0, 'latin1'); b.writeUInt32BE(0x00010000, 4); b.writeUInt32BE(b.length, 8);
  b.writeUInt16BE(1, 12); b.writeUInt16BE(0, 14); b.writeUInt32BE(0, 16);
  b.write('cmap', 44, 'latin1'); b.writeUInt32BE(64, 48); b.writeUInt32BE(16, 52); b.writeUInt32BE(0x40000000, 56); b.writeUInt32BE(0, 60);
} else if (kind === 'two.ttf') {
  // A hostile (3,10) format 12 first, then a benign (0,6) format 12 that the old check picked alone.
  const groups = 100000, cmapLen = 4 + 16 + 16 + groups * 12 + 16 + 12;
  b = Buffer.alloc(28 + cmapLen);
  b.writeUInt32BE(0x00010000, 0); b.writeUInt16BE(1, 4);
  b.write('cmap', 12, 'latin1'); b.writeUInt32BE(0, 16); b.writeUInt32BE(28, 20); b.writeUInt32BE(cmapLen, 24);
  b.writeUInt16BE(0, 28); b.writeUInt16BE(2, 30);
  b.writeUInt16BE(3, 32); b.writeUInt16BE(10, 34); b.writeUInt32BE(20, 36);
  b.writeUInt16BE(0, 40); b.writeUInt16BE(6, 42); b.writeUInt32BE(20 + 16 + groups * 12, 44);
  const a = 28 + 20;
  b.writeUInt16BE(12, a); b.writeUInt16BE(0, a + 2); b.writeUInt32BE(16 + groups * 12, a + 4); b.writeUInt32BE(0, a + 8); b.writeUInt32BE(groups, a + 12);
  for (let i = 0; i < groups; i++) { const g = a + 16 + i * 12; b.writeUInt32BE(0, g); b.writeUInt32BE(0x10ffff, g + 4); b.writeUInt32BE(1, g + 8); }
  const z = a + 16 + groups * 12;
  b.writeUInt16BE(12, z); b.writeUInt16BE(0, z + 2); b.writeUInt32BE(28, z + 4); b.writeUInt32BE(0, z + 8); b.writeUInt32BE(1, z + 12);
  b.writeUInt32BE(0x20, z + 16); b.writeUInt32BE(0x7e, z + 20); b.writeUInt32BE(1, z + 24);
} else {
  const groups = 100000, cmapLen = 12 + 16 + groups * 12;
  b = Buffer.alloc(28 + cmapLen);
  b.writeUInt32BE(0x00010000, 0); b.writeUInt16BE(1, 4);
  b.write('cmap', 12, 'latin1'); b.writeUInt32BE(0, 16); b.writeUInt32BE(28, 20); b.writeUInt32BE(cmapLen, 24);
  b.writeUInt16BE(0, 28); b.writeUInt16BE(1, 30);
  b.writeUInt16BE(3, 32); b.writeUInt16BE(10, 34); b.writeUInt32BE(12, 36);
  b.writeUInt16BE(12, 40); b.writeUInt16BE(0, 42); b.writeUInt32BE(16 + groups * 12, 44); b.writeUInt32BE(0, 48); b.writeUInt32BE(groups, 52);
  for (let i = 0; i < groups; i++) { const g = 56 + i * 12; b.writeUInt32BE(0, g); b.writeUInt32BE(0x10ffff, g + 4); b.writeUInt32BE(1, g + 8); }
}
fs.writeFileSync(file, b);
EOF
for k in woff2 woff ttf two.ttf; do
  d="$V/look-hostile-$k"; rm -rf "$d"; mkdir -p "$d/theirs" "$d/fonts"; cp -R "$T/dark/." "$d/"; cp "$V/r-pdf/theirs/page-1.png" "$d/theirs/page-1.png"
  rm -f "$d/fonts/sora-variable.woff2"
  node "$V/make-hostile-font.mjs" "$d/fonts/hostile.$k" "$k"
  node -e 'const fs=require("fs"),f=process.argv[1],kind=process.argv[2]; const l=JSON.parse(fs.readFileSync(f,"utf8")); l.source.learnedFrom={name:"their-file.pptx",sha256:"a".repeat(64)}; l.source.fingerprint={}; l.source.sealed={by:"",at:""}; for(const w of l.material.faces[0].weights) w.file={value:`fonts/hostile.${kind}`,from:"ours"}; fs.writeFileSync(f,JSON.stringify(l,null,2)+"\n");' "$d/look.json" "$k"
  out="$(zz-deck deck build "$S/checks/samples/plain.html" --doc "$S/checks/samples/memo.md" --lang en-US --template "$d" --out "$V/hostile-$k.html" 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -ne 0 ] && [ ! -e "$V/hostile-$k.html" ] && printf '%s' "$out" | grep -qF "Font fonts/hostile.$k (" && printf '%s' "$out" | grep -q 'refused:' && [ "$(printf '%s\n' "$out" | grep -c .)" -eq 1 ]; then echo "ok    a hostile $k font is refused by name in one line"; else echo "FAIL  hostile $k font: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
done
# Several cmap encoding records may point to one subtable: its code points are counted once, not once per record.
node --input-type=module -e '
const { parseCmap } = await import(process.argv[1] + "/packages/deck/dist/subset.js");
const records = 1024, base = 4 + records * 8, sub1 = base, sub2 = base + 28;
const b = Buffer.alloc(base + 56);
b.writeUInt16BE(0, 0); b.writeUInt16BE(records, 2);
for (let i = 0; i < records; i++) { const r = 4 + i * 8; b.writeUInt16BE(0, r); b.writeUInt16BE(0, r + 2); b.writeUInt32BE(i % 2 ? sub2 : sub1, r + 4); }
for (const off of [sub1, sub2]) { b.writeUInt16BE(12, off); b.writeUInt16BE(0, off + 2); b.writeUInt32BE(28, off + 4); b.writeUInt32BE(0, off + 8); b.writeUInt32BE(1, off + 12); b.writeUInt32BE(0, off + 16); b.writeUInt32BE(4415, off + 20); b.writeUInt32BE(1, off + 24); }
const set = parseCmap(b);
if (set.size !== 4416) process.exit(1);
' "$S" > /dev/null 2>&1
if [ $? -eq 0 ]; then echo "ok    shared cmap subtables are counted once per offset, not once per encoding record"; else echo "FAIL  shared cmap subtables: parseCmap failed or wrong size"; bad=$((bad+1)); fi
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
# Every id in SKILL.md's claim table is one `layouts` prints, and numbered rows are named only for equal-weight points.
skill_table="$(node -e '
const fs=require("fs"),cp=require("child_process");
const t=fs.readFileSync(process.argv[1],"utf8"),cli=process.argv[2];
const a=t.indexOf("## 4. Edit"),b=t.indexOf("## Choose the template"),sec=t.slice(a,b);
const rows=sec.split("\n").filter((l)=>l.startsWith("|")).slice(2).filter((l)=>l.split("|").length>=4);
const ids=new Set(),problems=[];
if(rows.length!==11)problems.push("rows "+rows.length);
for(const l of rows){const cs=l.split("|").slice(1,-1).map((x)=>x.trim());if(cs.length!==2)problems.push("columns "+cs.length);for(const m of cs[1].matchAll(/`([^`]+)`/g))ids.add(m[1]);if(!cs[1].includes("reasons")&&/numbered/i.test(cs[1]))problems.push("numbered rows outside last");
  if(cs[1].includes("reasons")&&!l.includes("Several points of equal weight"))problems.push("reasons outside last");}
if(!rows[rows.length-1]||!rows[rows.length-1].includes("reasons"))problems.push("last row lacks reasons");
for(const id of ids){const r=cp.spawnSync(process.execPath,[cli,"layouts",id],{encoding:"utf8"});if(r.status!==0)problems.push("missing "+id);}
console.log(problems.length?problems.join("; "):"ok "+ids.size+" ids");
' "$S/packages/deck/assets/SKILL.md" "$S/packages/deck/dist/cli.js")"
if printf '%s' "$skill_table" | grep -q '^ok '; then echo "ok    every id in SKILL.md's claim table is one layouts prints ($skill_table)"; else echo "FAIL  SKILL.md claim table: $skill_table"; bad=$((bad+1)); fi
want "SKILL.md keeps doubts off slides and names a chart's unit" "$(cat "$S/packages/deck/assets/SKILL.md")" "doubt or a contradiction"
# The skill a person installs with `zz-deck skill` has valid YAML front matter: a description of at most 1024 characters naming PowerPoint, Word and PDF.
rm -rf "$V/skill-front" && mkdir -p "$V/skill-front"
out="$(cd "$V/skill-front" && zz-deck skill 2>&1)"; rc=$?; keep "$out"
skill_front="$(node -e '
const fs=require("fs"),path=require("path");
const root=process.argv[1];
const files=[".claude/skills/zz-deck/SKILL.md",".agents/skills/zz-deck/SKILL.md"];
const texts=files.map((f)=>fs.readFileSync(path.join(root,f),"utf8"));
if(!texts[0].startsWith("---\n")){console.log("no front matter");process.exit(1);}
const end=texts[0].indexOf("\n---\n",4); if(end<0){console.log("front matter is not closed");process.exit(1);}
const fm=texts[0].slice(4,end), out={};
for(const raw of fm.split("\n")){
  if(raw.includes("\t")){console.log("tab in YAML");process.exit(1);}
  const m=/^([A-Za-z0-9_-]+):(?:[ ]+([\s\S]*))?$/.exec(raw);
  if(!m){console.log("bad YAML line: "+raw.slice(0,40));process.exit(1);}
  const k=m[1]; if(k in out){console.log("duplicate key "+k);process.exit(1);}
  const v=(m[2]??"").trim();
  if(v===""){out[k]=null;continue;}
  if(v.startsWith("\"")){
    if(!/^"(?:[^"\\]|\\.)*"$/.test(v)){console.log("bad quoted YAML scalar for "+k);process.exit(1);}
    try{out[k]=JSON.parse(v);}catch{console.log("bad YAML escape in "+k);process.exit(1);}
  } else if(/^[\[\]{}&*!|>@`%]/.test(v)||/: |:$/.test(v)){console.log("unsupported YAML plain scalar for "+k);process.exit(1);}
  else out[k]=v;
}
if(typeof out.name!=="string"||typeof out.description!=="string"){console.log("missing name or description");process.exit(1);}
const d=out.description;
if(d.length>1024){console.log("description too long: "+d.length);process.exit(1);}
for(const w of ["PowerPoint","Word","PDF"]) if(!d.includes(w)){console.log("description lacks "+w);process.exit(1);}
if(texts[0]!==texts[1]){console.log("the two installed copies differ");process.exit(1);}
console.log("ok "+d.length);
' "$V/skill-front")"
if [ "$rc" -eq 0 ] && printf '%s' "$skill_front" | grep -q '^ok '; then echo "ok    the installed skill's front matter is valid YAML with a description of at most 1024 characters naming PowerPoint, Word and PDF ($skill_front)"; else echo "FAIL  installed skill front matter: exit $rc, $skill_front $(printf '%s' "$out" | head -2 | cut -c1-200)"; bad=$((bad+1)); fi
out="$(zz-deck layouts 2>&1)"; keep "$out"
want "layouts prints every layout" "$(printf '%s' "$out" | grep -c '^  ')" "[0-9]"
out="$(zz-deck layouts finding 2>&1)"; keep "$out"
want "layouts <name> prints a layout's markup" "$out" "data-slide-id"
out="$(zz-deck --help 2>&1)"; keep "$out"
want "help names the new command surface" "$out" "npx zz-deck deck start"
want "help names template check" "$out" "npx zz-deck template check"
want "help names template read" "$out" "npx zz-deck template read"
want "help names template read's file kinds" "$out" "their.pptx|their.docx|their.pdf"
want "help names template proof" "$out" "npx zz-deck template proof"
out="$(zz-deck template read -h 2>&1)"; keep "$out"
want "template read help names PowerPoint, Word and PDF files" "$out" 'their\.pptx\|their\.docx\|their\.pdf'
want "template read help names --logo" "$out" -- '--logo'
want "help names template read's --logo" "$allout" -- '--logo'
out="$(zz-deck deck --help 2>&1)"; keep "$out"
want "deck help names the deck steps" "$out" "npx zz-deck deck build"
if printf '%s' "$allout" | grep -qE 'npx zz-deck (start|outline|draft|build|check|list|show)( |$)'; then echo "FAIL  no command output names an old top-level command form: $(printf '%s' "$allout" | grep -E 'npx zz-deck (start|outline|draft|build|check|list|show)( |$)' | head -1 | cut -c1-300)"; bad=$((bad+1)); else echo "ok    no command output names an old top-level command form"; fi
out="$(zz-deck start --out "$V/old" 2>&1)"; rc=$?
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'unknown command'; then echo "ok    old form zz-deck start is refused"; else echo "FAIL  old form zz-deck start: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
# --brand and --product are gone.
out="$(zz-deck deck build "$V/talk.en-US/slides.html" --brand "$V/brand.json" --out "$V/brand.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'unrecognized arguments: --brand'; then echo "ok    --brand is refused"; else echo "FAIL  --brand: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck deck build "$V/talk.en-US/slides.html" --product green-earth --out "$V/product.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'unrecognized arguments: --product'; then echo "ok    --product is refused"; else echo "FAIL  --product: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template 2>&1)"; rc=$?
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Default template: ours' && printf '%s' "$out" | grep -q 'No templates are kept'; then echo "ok    template alone lists the kept templates and says the default is our own look"; else echo "FAIL  template: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
if printf '%s' "$allout" | grep -q 'python3'; then echo "FAIL  no command output names python3: $(printf '%s' "$allout" | grep 'python3' | head -1 | cut -c1-300)"; bad=$((bad+1)); else echo "ok    no command output names python3"; fi
# No colour literal is written into the engine's CSS or scripts outside a template.
# Allow-list: the keywords transparent and currentColor; var(--name) names; white-space and other hyphenated words.
colour_bad="$(node -e '
const fs = require("fs"), path = require("path");
const dir = process.argv[1];
const files = ["deck.css", "viewer.css", "doc.css", "figures.js", "door.js", "remarks.js", "forms.js", "deck.js", "../src/template/proof.ts", "../src/subset.ts"];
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
# Every frame field template check must refuse by file and item: build a rich look, then mutate one field per sample.
cat > "$V/mkref.mjs" <<'MKEOF'
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [S, T, V] = process.argv.slice(2);
const { frameHash } = await import(pathToFileURL(path.join(S, 'packages/deck/dist/template/load.js')).href);
const base = JSON.parse(fs.readFileSync(path.join(T, 'dark', 'look.json'), 'utf8'));
const arc = { rect: { box: [100, 100, 200, 100], from: 'ours' }, fill: { value: 'accent', from: 'read' }, arc: { from: { value: 50, from: 'read' }, to: { value: 130, from: 'read' }, weight: { value: 4.5, from: 'read' }, round: { value: true, from: 'read' } } };
function prep(l) { l.source = { ...l.source, frameHash: frameHash(l.frame), fingerprint: {}, sealed: { by: '', at: '' } }; return l; }
const rich = JSON.parse(JSON.stringify(base));
const c = rich.frame.kinds.cover;
c.label.text = { value: 'Cover label', from: 'read' };
c.label.align = { value: 'center', from: 'read' };
c.labelAbove = { color: { value: 'accent', from: 'read' }, caps: { value: true, from: 'read' }, tracking: { value: '0.1em', from: 'read' } };
c.panel = { box: { box: [144, 556, 1152, 148], from: 'ours' }, fill: { value: 'accent', from: 'read' }, label: { value: 'paper', from: 'read' }, value: { value: 'paper', from: 'read' } };
c.shapes = [arc, ...(c.shapes || [])];
fs.cpSync(path.join(T, 'dark'), path.join(V, 'rich'), { recursive: true });
fs.writeFileSync(path.join(V, 'rich', 'look.json'), JSON.stringify(prep(rich), null, 2) + '\n');
function mutate(name, fn) {
  const l = JSON.parse(JSON.stringify(rich));
  fn(l);
  const dir = path.join(V, name);
  fs.cpSync(path.join(T, 'dark'), dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'look.json'), JSON.stringify(prep(l), null, 2) + '\n');
}
mutate('h-arc-weight', (l) => { l.frame.kinds.cover.shapes[0].arc.weight.value = '1px'; });
mutate('h-arc-round', (l) => { l.frame.kinds.cover.shapes[0].arc.round.value = 'yes'; });
mutate('h-arc-angle', (l) => { l.frame.kinds.cover.shapes[0].arc.from.value = 999999; });
mutate('h-labelabove-color', (l) => { l.frame.kinds.cover.labelAbove.color.value = 'notacolour'; });
mutate('h-labelabove-caps', (l) => { l.frame.kinds.cover.labelAbove.caps.value = 'yes'; });
mutate('h-labelabove-track', (l) => { l.frame.kinds.cover.labelAbove.tracking.value = '0.1em;}'; });
mutate('h-panel-box', (l) => { l.frame.kinds.cover.panel.box.box = [0, 0, 99999, 10]; });
mutate('h-panel-fill', (l) => { l.frame.kinds.cover.panel.fill.value = 'notacolour'; });
mutate('h-label-align', (l) => { l.frame.kinds.cover.label.align.value = 'justify'; });
mutate('h-unknown-key', (l) => { l.frame.kinds.cover.labelAbove.foo = true; });
MKEOF
node "$V/mkref.mjs" "$S" "$T" "$V" || { echo "FAIL  could not build hostile look samples"; bad=$((bad+1)); }
refused "refuses an arc weight that is not a finite number" "$V/h-arc-weight" 'look.json: frame.cover.shapes.0.arc.weight: the arc weight must be a finite number from 0 to 200'
refused "refuses an arc round flag that is not a boolean" "$V/h-arc-round" 'look.json: frame.cover.shapes.0.arc.round: the arc round flag must be true or false'
refused "refuses an arc angle outside its bounds" "$V/h-arc-angle" 'look.json: frame.cover.shapes.0.arc.from: the arc from must be a finite number from -36000 to 36000'
refused "refuses a label-above colour not a colour name or hex" "$V/h-labelabove-color" 'look.json: frame.cover.labelAbove.color: the colour is not a hex colour or a name in material'
refused "refuses a label-above capitals flag that is not a boolean" "$V/h-labelabove-caps" 'look.json: frame.cover.labelAbove.caps: the capitals must be true or false'
refused "refuses a label-above tracking that is not a CSS length" "$V/h-labelabove-track" 'look.json: frame.cover.labelAbove.tracking: the tracking must be a CSS length'
refused "refuses a panel box outside the canvas" "$V/h-panel-box" 'look.json: frame.cover.panel.box: the box .*outside the 1440 x 810 canvas'
refused "refuses a panel colour not a colour name or hex" "$V/h-panel-fill" 'look.json: frame.cover.panel.fill: the colour is not a hex colour or a name in material'
refused "refuses a footer alignment not a listed name" "$V/h-label-align" 'look.json: frame.cover.label.align: the label alignment must be left, center or right'
refused "refuses an unknown key under labelAbove" "$V/h-unknown-key" 'look.json: frame.cover.labelAbove.foo: the name "foo" is not in the schema'
# Every leaf of a look in turn takes a hostile string: refused, or the built file holds no part outside a text node.
out="$(node "$S/checks/hostile-look.mjs" "$V/rich" "$S/checks/samples/plain.html" "$S/checks/samples/memo.md" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q '0 leaked'; then echo "ok    every leaf of a look refuses a hostile value or keeps it inside a text node"; else echo "FAIL  hostile look leaves: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
# Logo bounds hold over the whole reading: size, elements, nesting, path length and use chains; a 150 KB transform finishes quickly.
printf '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><text x="4" y="28">Logo</text></svg>' > "$V/text-logo.svg"
out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/text-logo.svg" --out "$V/r-textlogo" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'the logo SVG contains text' && [ ! -e "$V/r-textlogo/look.json" ]; then echo "ok    the third --logo refusal: an SVG with live text is refused, naming the face and the way out"; else echo "FAIL  --logo text SVG: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/no-such-logo.svg" --out "$V/r-nologo" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'the file does not exist'; then echo "ok    --logo refuses a file that does not exist"; else echo "FAIL  --logo missing: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/good-logo.svg" --logo "$V/good-logo.svg" --logo "$V/good-logo.svg" --out "$V/r-3logo" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'at most twice'; then echo "ok    --logo refuses more than two variants"; else echo "FAIL  --logo too many: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
node -e 'const fs=require("fs"); const p=process.argv[1]; fs.writeFileSync(p+"/huge-transform.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"100\" height=\"40\"><g transform=\"" + "a".repeat(150000) + "\"><rect width=\"10\" height=\"10\" fill=\"#000\"/></g></svg>");' "$V"
t0=$(date +%s)
rm -rf "$V/r-huge"; out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/huge-transform.svg" --out "$V/r-huge" 2>&1)"; rc=$?; keep "$out"
standin "$V/r-huge"
out2="$(zz-deck template seal "$V/r-huge" 2>&1)"; rc2=$?; keep "$out2"; t1=$(date +%s)
if [ "$rc" -eq 0 ] && [ "$rc2" -eq 0 ] && [ $((t1 - t0)) -le 20 ]; then echo "ok    a 150 KB transform logo is read and sealed in $((t1 - t0)) s"; else echo "FAIL  huge transform logo: read $rc, seal $rc2, $((t1 - t0)) s, $(printf '%s' "$out2" | head -1 | cut -c1-200)"; bad=$((bad+1)); fi
node -e 'const fs=require("fs"); const p=process.argv[1]; fs.writeFileSync(p+"/huge-size.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"><!--" + "a".repeat(600000) + "--><rect width=\"10\" height=\"10\"/></svg>"); fs.writeFileSync(p+"/deep-logo.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\">" + "<g>".repeat(70) + "<rect width=\"1\" height=\"1\"/>" + "</g>".repeat(70) + "</svg>"); fs.writeFileSync(p+"/long-path.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0 " + "L1 1 ".repeat(6000) + "\"/></svg>"); fs.writeFileSync(p+"/use-chain.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\">" + Array.from({length:12},(_,i)=>`<g id="g${i}"><use href="#g${i+1}"/></g>`).join("") + "<g id=\"g12\"/></svg>"); fs.writeFileSync(p+"/use-split-chain.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"><defs><g id=\"leaf\"><rect width=\"2\" height=\"2\"/></g>" + Array.from({length:20},(_,i)=>`<g id="g${i}"><use href="#leaf"/><use href="#g${i+1}"/></g>`).join("") + "<g id=\"g20\"><use href=\"#leaf\"/></g></defs><use href=\"#g0\"/></svg>"); fs.writeFileSync(p+"/use-tree.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"><defs><g id=\"l0\"><rect width=\"2\" height=\"2\"/></g>" + Array.from({length:7},(_,i)=>`<g id="l${i+1}">`+Array.from({length:12},()=>`<use href="#l${i}"/>`).join("")+"</g>").join("") + "</defs><use href=\"#l7\"/></svg>"); fs.writeFileSync(p+"/many-logo.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\">" + "<rect width=\"1\" height=\"1\"/>".repeat(2100) + "</svg>");' "$V"
rm -rf "$V/r-huge-size"; out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/huge-size.svg" --out "$V/r-huge-size" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'larger than 524288 bytes'; then echo "ok    --logo refuses an SVG over the size bound"; else echo "FAIL  --logo size bound: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# A logo of 70 closed sibling paths is ordinary SVG and passes; a cyclic use chain is refused at once, however deep its tree.
node -e 'const fs=require("fs"); const p=process.argv[1]; fs.writeFileSync(p+"/siblings-logo.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\">" + Array.from({length:70},(_,i)=>`<path d=\"M${i} 0h1v1h-1z\"></path>`).join("") + "</svg>"); fs.writeFileSync(p+"/use-cycle.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"><use href=\"#top\"/><defs><g id=\"s\"><use href=\"#s\"/></g><g id=\"l0\"><rect/></g>" + Array.from({length:10},(_,i)=>`<g id=\"l${i+1}\">`+"<use href=\"#l"+i+"\"/>" .repeat(12)+"</g>").join("") + "<g id=\"top\"><use href=\"#s\"/><use href=\"#l10\"/></g></defs></svg>");' "$V"
rm -rf "$V/r-siblings"; out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/siblings-logo.svg" --out "$V/r-siblings" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && [ -f "$V/r-siblings/look.json" ]; then echo "ok    70 closed sibling paths in a logo SVG are accepted"; else echo "FAIL  siblings-logo: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
rm -rf "$V/r-cycle"; t0=$(date +%s); out="$(timeout 15 zz-deck template read "$T/read-one-page.pdf" --logo "$V/use-cycle.svg" --out "$V/r-cycle" 2>&1)"; rc=$?; keep "$out"; t1=$(date +%s)
if [ "$rc" -ne 0 ] && [ $((t1 - t0)) -le 5 ] && printf '%s' "$out" | grep -q 'use chain that refers to itself' && [ ! -e "$V/r-cycle/look.json" ]; then echo "ok    a cyclic use chain with a deep tree is refused at once"; else echo "FAIL  use-cycle.svg: exit $rc after $((t1 - t0)) s, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
for s in deep-logo long-path use-chain use-split-chain use-tree many-logo; do
  out="$(zz-deck template read "$T/read-one-page.pdf" --logo "$V/$s.svg" --out "$V/r-$s" 2>&1)"; rc=$?; keep "$out"
  if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'logo SVG'; then echo "ok    --logo refuses $s.svg by its bound"; else echo "FAIL  --logo $s.svg: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
done

# No sample picture or document, and nothing in the packed tarball, carries camera, person or machine metadata;
# a fixture made at run time proves the check names the file and the kind, never the value.
out="$(node "$S/checks/samples/lib/metadata.mjs" scan "$S/checks/samples" 2>&1)"; rc=$?
if [ "$rc" -eq 0 ]; then echo "ok    no sample picture or document carries camera, person or machine metadata"; else echo "FAIL  sample metadata: $(printf '%s' "$out" | head -3 | tr '\n' ';')"; bad=$((bad+1)); fi
tarball="$(cd "$S/packages/deck" && npm pack --pack-destination "$V" 2>/dev/null | tail -1)"
if [ -f "$V/$tarball" ]; then
  rm -rf "$V/tarball"; mkdir -p "$V/tarball"; tar -xzf "$V/$tarball" -C "$V/tarball"
  out="$(node "$S/checks/samples/lib/metadata.mjs" scan "$V/tarball" 2>&1)"; rc=$?
  if [ "$rc" -eq 0 ]; then echo "ok    the packed tarball carries no picture or document metadata"; else echo "FAIL  tarball metadata: $(printf '%s' "$out" | head -3 | tr '\n' ';')"; bad=$((bad+1)); fi
else echo "FAIL  could not pack the tarball for the metadata check"; bad=$((bad+1)); fi
cat > "$V/mkmeta.mjs" <<'MKEOF'
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
const [S, D] = process.argv.slice(2);
fs.mkdirSync(D, { recursive: true });
const { zip } = await import(pathToFileURL(path.join(S, 'checks/samples/companies/lib/ooxml.mjs')).href);
const seg = (m, body) => { const h = Buffer.alloc(4); h[0] = 0xff; h[1] = m; h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]); };
const exifBody = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from('MM\0*\0\0\0\x08\0\0', 'latin1')]);
const xmpBody = Buffer.concat([Buffer.from('http://ns.adobe.com/xap/1.0/\0', 'latin1'), Buffer.from('<x:xmpmeta/>', 'latin1')]);
const iptcBody = Buffer.concat([Buffer.from('Photoshop 3.0\0', 'latin1'), Buffer.from('8BIM', 'latin1')]);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe1, exifBody), seg(0xe1, xmpBody), seg(0xed, iptcBody), seg(0xfe, Buffer.from('Fixture comment', 'latin1')), seg(0xda, Buffer.from([0, 1, 2, 3])), Buffer.from([0xff, 0xd9])]);
fs.writeFileSync(path.join(D, 'photo.jpg'), jpg);
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]); };
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.alloc(13)), chunk('tEXt', Buffer.from('Author\0Fixture Writer', 'latin1')), chunk('tIME', Buffer.from([0x07, 0xea, 0x0c, 0x16, 0, 0, 0])), chunk('IEND', Buffer.alloc(0))]);
fs.writeFileSync(path.join(D, 'photo.png'), png);
const decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const core = `${decl}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Fixture</dc:title><dc:creator>Fixture Author</dc:creator><cp:lastModifiedBy>Fixture Editor</cp:lastModifiedBy></cp:coreProperties>`;
const app = `${decl}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Template>/Users/fixture/Templates/f.dotx</Template><Company>Fixture Real Company</Company><Manager>Fixture Manager</Manager><Printer>Fixture Printer</Printer><HyperlinkBase>/Users/fixture/docs</HyperlinkBase><Application>Word on Macintosh</Application></Properties>`;
fs.writeFileSync(path.join(D, 'bad.docx'), zip({ 'docProps/core.xml': core, 'docProps/app.xml': app, 'word/media/photo.jpg': jpg }));
const xmp = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>Fixture Author</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta>';
const info = `<< /Title (Fixture title) /Author (Fixture Author) /Creator (Mozilla/5.0 \\(Macintosh; Intel Mac OS X 10_15_7\\) HeadlessChrome) /Producer (Skia/PDF m159) /Company (Fixture Real Company) /Template (/Users/fixture/templates/f.dotx) /Printer (Fixture Printer) /Keywords (Fixture keywords) >>`;
const pdf = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n2 0 obj\n${info}\nendobj\n3 0 obj\n<< /Type/Metadata /Subtype/XML /Length ${Buffer.byteLength(xmp)} >>\nstream\n${xmp}\nendstream\nendobj\ntrailer\n<< /Info 2 0 R >>\n%%EOF\n`;
fs.writeFileSync(path.join(D, 'bad.pdf'), pdf);
const pdfWith = (dict, data) => { const ds = Buffer.isBuffer(data) ? data : Buffer.from(data, 'latin1'); return Buffer.concat([Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n2 0 obj\n${dict.replace('LEN', String(ds.length))}\nstream\n`, 'latin1'), ds, Buffer.from('\nendstream\nendobj\ntrailer\n<< >>\n%%EOF\n', 'latin1')]); };
const gap1 = path.join(D, 'gap1'), gap2 = path.join(D, 'gap2'); fs.mkdirSync(gap1, { recursive: true }); fs.mkdirSync(gap2, { recursive: true });
fs.writeFileSync(path.join(gap1, 'picture-dct.pdf'), pdfWith('<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /Filter /DCTDecode /Length LEN >>', jpg));
fs.writeFileSync(path.join(gap1, 'picture-flate.pdf'), pdfWith('<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /Filter [/FlateDecode /DCTDecode] /Length LEN >>', zlib.deflateSync(jpg)));
fs.writeFileSync(path.join(gap2, 'xmp-spaced.pdf'), pdfWith('<< /Subtype /XML\n   /Length LEN\n   /Type\n   /Metadata >>', xmp));
const objStmData = zlib.deflateSync(Buffer.from('2 0 << /Title (Fixture title) /Author (Fixture Author) /Producer (Skia/PDF m159) >> ', 'latin1'));
fs.writeFileSync(path.join(gap2, 'info-objstm.pdf'), Buffer.concat([Buffer.from(`%PDF-1.5\n2 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${objStmData.length} >>\nstream\n`, 'latin1'), objStmData, Buffer.from('\nendstream\nendobj\ntrailer\n<< /Info 2 0 R >>\n%%EOF\n', 'latin1')]));
fs.writeFileSync(path.join(gap2, 'unopened.pdf'), pdfWith('<< /Type/Metadata /Subtype/XML /Filter /ASCIIHexDecode /Length LEN >>', '46697874757265'));
MKEOF
node "$V/mkmeta.mjs" "$S" "$V/meta-fixture"
out="$(node "$S/checks/samples/lib/metadata.mjs" scan "$V/meta-fixture" 2>&1)"; rc=$?
if [ "$rc" -ne 0 ]; then
  kinds_ok=1
  for kind in 'EXIF' 'XMP' 'IPTC' 'JPEG comment' 'PNG tEXt' 'PNG tIME' 'author' 'last editor' 'template path' 'company' 'printer' 'folder path' 'machine name'; do
    printf '%s' "$out" | grep -q ": .*$kind" || kinds_ok=0
  done
  if [ "$kinds_ok" -eq 1 ] && ! printf '%s' "$out" | grep -qE 'Fixture Author|Fixture Editor|Fixture Real Company|Fixture Manager|Fixture Printer|Fixture title|Fixtures? Writer|/Users/fixture|Macintosh|Fixture comment|Fixture keywords'; then echo "ok    metadata check refuses a run-time fixture by file and kind, never printing a value"; else echo "FAIL  metadata fixture: kinds or values wrong: $(printf '%s' "$out" | head -4 | tr '\n' ';')"; bad=$((bad+1)); fi
else echo "FAIL  metadata fixture was not refused: $(printf '%s' "$out" | head -2 | tr '\n' ';')"; bad=$((bad+1)); fi
# Gap 1: a picture inside a PDF stream, plain DCTDecode and Flate-wrapped, is read by file and kind, never by value.
gap_ok=1
for pic in picture-dct.pdf picture-flate.pdf; do
  out="$(node "$S/checks/samples/lib/metadata.mjs" scan "$V/meta-fixture/gap1/$pic" 2>&1)"; rc=$?
  kinds_ok=1
  for kind in 'EXIF' 'XMP' 'IPTC' 'JPEG comment'; do printf '%s' "$out" | grep -q ": .*$kind" || kinds_ok=0; done
  if [ "$rc" -ne 0 ] && [ "$kinds_ok" -eq 1 ] && ! printf '%s' "$out" | grep -qE 'Fixture Author|Fixture Editor|Fixture Real Company|Fixture Manager|Fixture Printer|Fixture title|Fixtures? Writer|/Users/fixture|Macintosh|Fixture comment|Fixture keywords|Fixture Stream Author'; then :; else gap_ok=0; echo "FAIL  metadata gap 1 ($pic): exit $rc, got: $(printf '%s' "$out" | head -3 | tr '\n' ';')"; bad=$((bad+1)); fi
done
[ "$gap_ok" -eq 1 ] && echo "ok    metadata check reads a picture with metadata inside a PDF stream, plain and Flate-wrapped"
# Gap 2: a metadata stream written with other white space and key order, a property inside an object stream, and one it cannot open.
gap_ok=1
for case in 'xmp-spaced.pdf:author' 'info-objstm.pdf:author' 'unopened.pdf:unopened metadata stream'; do
  file="${case%%:*}"; kind="${case#*:}"
  out="$(node "$S/checks/samples/lib/metadata.mjs" scan "$V/meta-fixture/gap2/$file" 2>&1)"; rc=$?
  if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q ": .*$kind" && ! printf '%s' "$out" | grep -qE 'Fixture Author|Fixture Editor|Fixture Real Company|Fixture Manager|Fixture Printer|Fixture title|Fixtures? Writer|/Users/fixture|Macintosh|Fixture comment|Fixture keywords|Fixture Stream Author'; then :; else gap_ok=0; echo "FAIL  metadata gap 2 ($file): exit $rc, got: $(printf '%s' "$out" | head -3 | tr '\n' ';')"; bad=$((bad+1)); fi
done
[ "$gap_ok" -eq 1 ] && echo "ok    metadata check reads a PDF metadata stream however written, in an object stream, and names one it cannot open"

# No deck a look builds carries CSS anchor positioning: the cover stack and section lines flow at every size of the window.
hits="$(find "$V" -type f -name '*.html' -exec grep -lE 'anchor\(|anchor-name|position-anchor|position-try' {} + 2>/dev/null | grep -v '/r-[^/]*/theirs/' | head -3 | tr '\n' ' ')"
if [ -z "$hits" ]; then echo "ok    no built file carries CSS anchor positioning"; else echo "FAIL  anchor positioning found in built files: $hits"; bad=$((bad+1)); fi

# TEMPLATE-DEFAULT: a learned template is kept on this computer and becomes the default, with a DECK_HOME of its own for each test.
TD="$V/template-default"; rm -rf "$TD"; mkdir -p "$TD/home-a" "$TD/home-b" "$TD/empty"
# No default gives our look; with an empty DECK_HOME the talk example builds the same bytes as the plain build above.
out="$(DECK_HOME="$TD/empty" zz-deck deck build "$V/talk.en-US/slides.html" --doc "$V/talk.en-US/article.md" --lang en-US --out "$TD/empty-talk.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Look: general (ours)' && grep -q '<meta name="zz-template" content="general">' "$TD/empty-talk.html" && cmp -s "$TD/empty-talk.html" "$V/talk.en-US/talk.html"; then echo "ok    with no default the deck wears our look and builds the same bytes as the empty-home talk example"; else echo "FAIL  no default build: exit $rc, $(printf '%s' "$out" | grep -E 'Look:|Cannot' | head -2)"; bad=$((bad+1)); fi
# Learn a look, seal it and make it the default: the next work folder wears it without --template.
out="$(DECK_HOME="$TD/home-a" zz-deck template read "$S/checks/samples/templates/read-sample.pptx" --out "$TD/look-a" 2>&1)"; keep "$out"
want "a look is learned to be kept" "$out" "template read-sample read"
out="$(DECK_HOME="$TD/home-a" zz-deck template seal "$TD/look-a" --by verify --at 2026-12-22T00:00:00.000Z 2>&1)"; rc=$?; keep "$out"
want "the learned look is sealed" "$out" "sealed template read-sample"
out="$(DECK_HOME="$TD/home-a" zz-deck template use "$TD/look-a" 2>&1)"; rc=$?; keep "$out"
want "template use keeps the sealed folder under the look's own name and makes it the default" "$out" "Default template: read-sample (kept in $TD/home-a/templates/read-sample)"
if [ -f "$TD/home-a/templates/read-sample/look.json" ] && [ "$(cat "$TD/home-a/default" 2>/dev/null)" = "read-sample" ]; then echo "ok    the kept folder and the default file hold the template's name"; else echo "FAIL  kept folder/default file: $(ls "$TD/home-a" 2>/dev/null | tr '\n' ' ')"; bad=$((bad+1)); fi
out="$(DECK_HOME="$TD/home-a" zz-deck template 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Default template: read-sample' && printf '%s' "$out" | grep -q 'read-sample  (default)' && printf '%s' "$out" | grep -q "$TD/home-a/templates/read-sample"; then echo "ok    template lists the kept template with its folder and marks the default"; else echo "FAIL  template listing: exit $rc, got: $(printf '%s' "$out" | head -3 | cut -c1-300)"; bad=$((bad+1)); fi
W="$TD/work-a"; out="$(DECK_HOME="$TD/home-a" zz-deck deck start --out "$W" 2>&1)"; rc=$?; keep "$out"
want "deck start names the default look the deck will wear" "$out" "Look: read-sample (default: read-sample)"
out="$(grep '^Template:' "$W/brief.md")"; keep "$out"
want "deck start writes the default's folder into the brief's Template line" "$out" "Template: $TD/home-a/templates/read-sample"
cp "$W/brief.md" "$W/brief.start"
grep -v '^Template:' "$V/talk.en-US/brief.md" > "$W/brief.md"; grep '^Template:' "$W/brief.start" >> "$W/brief.md"
cp "$V/talk.en-US/article.md" "$V/talk.en-US/slides.html" "$W/"
out="$(DECK_HOME="$TD/home-a" zz-deck deck draft "$W/article.md" --brief "$W/brief.md" --out "$W/draft.html" 2>&1)"; rc=$?; keep "$out"
want "deck draft carries the brief's template into the build command it prints" "$out" "--template '$TD/home-a/templates/read-sample'"
out="$(DECK_HOME="$TD/home-a" zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang en-US --out "$W/talk.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Look: read-sample (default: read-sample)' && grep -q '<meta name="zz-template" content="read-sample">' "$W/talk.html"; then echo "ok    deck build in another work folder without --template wears the default"; else echo "FAIL  default build: exit $rc, got: $(printf '%s' "$out" | grep -E 'Look:|Cannot|Not built' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(DECK_HOME="$TD/home-a" zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang en-US --template ours --out "$W/ours.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Look: general (given: ours)' && grep -q '<meta name="zz-template" content="general">' "$W/ours.html" && cmp -s "$W/ours.html" "$TD/empty-talk.html"; then echo "ok    --template ours gives our own look whatever the default is, byte for byte"; else echo "FAIL  --template ours: exit $rc, got: $(printf '%s' "$out" | grep -E 'Look:|Cannot|Not built' | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
out1="$(DECK_HOME="$TD/home-a" zz-deck layouts 2>&1)"; out2="$(DECK_HOME="$TD/empty" zz-deck layouts --template "$TD/look-a" 2>&1)"
if [ "$out1" = "$out2" ]; then echo "ok    layouts without --template follows the default"; else echo "FAIL  layouts follows default: outputs differ"; bad=$((bad+1)); fi
# A default in a home folder with a space: deck draft prints the template path quoted, and the printed command runs.
SP="$TD/home with space"; mkdir -p "$SP"; cp -R "$TD/home-a/templates" "$SP/templates"; cp "$TD/home-a/default" "$SP/default"
WSP="$TD/work-space"; out="$(DECK_HOME="$SP" zz-deck deck start --out "$WSP" 2>&1)"; rc=$?; keep "$out"
cp "$WSP/brief.md" "$WSP/brief.start"; grep -v '^Template:' "$V/talk.en-US/brief.md" > "$WSP/brief.md"; grep '^Template:' "$WSP/brief.start" >> "$WSP/brief.md"
cp "$V/talk.en-US/article.md" "$V/talk.en-US/slides.html" "$WSP/"
out="$(DECK_HOME="$SP" zz-deck deck draft "$WSP/article.md" --brief "$WSP/brief.md" --out "$WSP/draft.html" 2>&1)"; rc=$?; keep "$out"
want "deck draft quotes a template path with a space as template read quotes --pages" "$out" "--template '$SP/templates/read-sample'"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | tail -1 | grep -q -- "--template '$SP/templates/read-sample' --out "; then echo "ok    the brief's template path with a space is one quoted word in the printed build command"; else echo "FAIL  quoted draft command: exit $rc, got: $(printf '%s' "$out" | tail -1 | cut -c1-300)"; bad=$((bad+1)); fi
# A second template moves the default; the first stays kept and can be chosen again by name.
out="$(DECK_HOME="$TD/home-a" zz-deck template use "$S/checks/samples/tessimer" 2>&1)"; rc=$?; keep "$out"
want "a second template moves the default" "$out" "Default template: tessimer (kept in $TD/home-a/templates/tessimer)"
out="$(DECK_HOME="$TD/home-a" zz-deck template 2>&1)"; keep "$out"
if printf '%s' "$out" | grep -q 'tessimer  (default)' && printf '%s' "$out" | grep -q 'read-sample  ' && ! printf '%s' "$out" | grep -q 'read-sample  (default)'; then echo "ok    the second template is the default and the first stays kept"; else echo "FAIL  second template list: $(printf '%s' "$out" | head -4 | tr '\n' ';' | cut -c1-300)"; bad=$((bad+1)); fi
out="$(DECK_HOME="$TD/home-a" zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang en-US --out "$W/second.html" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && grep -q '<meta name="zz-template" content="tessimer">' "$W/second.html"; then echo "ok    the deck now wears the second template"; else echo "FAIL  second default build: exit $rc, $(printf '%s' "$out" | grep -E 'Look:|Cannot' | head -2)"; bad=$((bad+1)); fi
out="$(DECK_HOME="$TD/home-a" zz-deck template use read-sample 2>&1)"; rc=$?; keep "$out"
want "a kept template is chosen again by its name" "$out" "Default template: read-sample (kept in"
out="$(DECK_HOME="$TD/home-a" zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang en-US --out "$W/first.html" 2>&1)"; rc=$?
if [ "$rc" -eq 0 ] && grep -q '<meta name="zz-template" content="read-sample">' "$W/first.html"; then echo "ok    the deck wears the first template again"; else echo "FAIL  first again build: exit $rc, $(printf '%s' "$out" | grep -E 'Look:|Cannot' | head -2)"; bad=$((bad+1)); fi
# The same name again replaces that template whole.
cp -R "$TD/look-a" "$TD/look-b"
node -e 'const fs=require("fs"),p=process.argv[1]+"/look.json"; const l=JSON.parse(fs.readFileSync(p)); l.source.name="Second Look"; l.source.fingerprint={}; l.source.sealed={by:"",at:""}; fs.writeFileSync(p,JSON.stringify(l,null,2)+"\n")' "$TD/look-b"
out="$(DECK_HOME="$TD/home-a" zz-deck template seal "$TD/look-b" --by verify --at 2026-12-22T00:00:00.000Z 2>&1)"; keep "$out"
out="$(DECK_HOME="$TD/home-a" zz-deck template use "$TD/look-b" --name tessimer 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Default template: tessimer' && node -e 'const l=require(process.argv[1]); process.exit(l.source.name==="Second Look"?0:1)' "$TD/home-a/templates/tessimer/look.json" && [ ! -e "$TD/home-a/templates/tessimer/pictures/logo-light.svg" ]; then echo "ok    the same name again replaces that kept template whole"; else echo "FAIL  replace by name: exit $rc, got $(printf '%s' "$out" | head -2 | cut -c1-200)"; bad=$((bad+1)); fi
# ours clears the default and deletes nothing.
out="$(DECK_HOME="$TD/home-a" zz-deck template use ours 2>&1)"; rc=$?; keep "$out"
want "template use ours clears the default" "$out" "Default template: ours (our own look)."
if [ ! -e "$TD/home-a/default" ] && [ -d "$TD/home-a/templates/read-sample" ] && [ -d "$TD/home-a/templates/tessimer" ]; then echo "ok    ours clears the default and deletes no kept template"; else echo "FAIL  ours clear: $(ls "$TD/home-a" 2>/dev/null | tr '\n' ' ')"; bad=$((bad+1)); fi
out="$(DECK_HOME="$TD/home-a" zz-deck template 2>&1)"; keep "$out"
if printf '%s' "$out" | grep -q 'Default template: ours (our own look).' && printf '%s' "$out" | grep -q 'read-sample  ' && printf '%s' "$out" | grep -q 'tessimer  '; then echo "ok    after ours the listing says our own look and still shows every kept template"; else echo "FAIL  listing after ours: $(printf '%s' "$out" | head -4 | tr '\n' ';' | cut -c1-300)"; bad=$((bad+1)); fi
out="$(DECK_HOME="$TD/home-a" zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang en-US --out "$W/after-ours.html" 2>&1)"; rc=$?
if [ "$rc" -eq 0 ] && grep -q '<meta name="zz-template" content="general">' "$W/after-ours.html"; then echo "ok    after ours the deck wears our look"; else echo "FAIL  after ours build: exit $rc"; bad=$((bad+1)); fi
# An unsealed look, one changed after its seal, and one that fails the check are refused with the command that puts it right.
cp -R "$TD/look-a" "$TD/unsealed"
node -e 'const fs=require("fs"),p=process.argv[1]+"/look.json"; const l=JSON.parse(fs.readFileSync(p)); l.source.fingerprint={}; l.source.sealed={by:"",at:""}; fs.writeFileSync(p,JSON.stringify(l,null,2)+"\n")' "$TD/unsealed"
out="$(DECK_HOME="$TD/home-a" zz-deck template use "$TD/unsealed" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'not sealed yet' && printf '%s' "$out" | grep -q "npx zz-deck template seal $TD/unsealed"; then echo "ok    template use refuses an unsealed folder and names the seal command"; else echo "FAIL  unsealed use: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
cp -R "$TD/look-a" "$TD/changed"
node -e 'const fs=require("fs"),p=process.argv[1]+"/look.json"; const l=JSON.parse(fs.readFileSync(p)); l.source.name="Changed"; fs.writeFileSync(p,JSON.stringify(l,null,2)+"\n")' "$TD/changed"
out="$(DECK_HOME="$TD/home-a" zz-deck template use "$TD/changed" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'changed after its seal' && printf '%s' "$out" | grep -q "npx zz-deck template seal $TD/changed"; then echo "ok    template use refuses a folder changed after its seal and names the seal command"; else echo "FAIL  changed use: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-300)"; bad=$((bad+1)); fi
out="$(DECK_HOME="$TD/home-a" zz-deck template use "$S/checks/samples/templates/contrast" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'template check refused' && printf '%s' "$out" | grep -q "npx zz-deck template check $S/checks/samples/templates/contrast"; then echo "ok    template use refuses a folder that fails template check and names the check command"; else echo "FAIL  failing check use: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
# A name from a stranger's file is made safe; a name such as ../../x stays inside the templates folder, and an explicit bad name is refused.
cp -R "$TD/look-a" "$TD/evil"
node -e 'const fs=require("fs"),p=process.argv[1]+"/look.json"; const l=JSON.parse(fs.readFileSync(p)); l.source.name="../../x"; l.source.fingerprint={}; l.source.sealed={by:"",at:""}; fs.writeFileSync(p,JSON.stringify(l,null,2)+"\n")' "$TD/evil"
out="$(DECK_HOME="$TD/home-a" zz-deck template seal "$TD/evil" --by verify --at 2026-12-22T00:00:00.000Z 2>&1)"; keep "$out"
out="$(DECK_HOME="$TD/home-a" zz-deck template use "$TD/evil" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && [ -d "$TD/home-a/templates/x" ] && [ ! -e "$TD/home-a/x" ] && [ ! -e "$TD/x" ]; then echo "ok    a name such as ../../x is made safe and stays inside the templates folder"; else echo "FAIL  hostile derived name: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-200)"; bad=$((bad+1)); fi
out="$(DECK_HOME="$TD/home-a" zz-deck template use "$TD/look-a" --name "../../x" 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'not valid' && [ ! -e "$TD/home-a/x" ]; then echo "ok    template use refuses an explicit bad name such as ../../x"; else echo "FAIL  explicit bad name: exit $rc, got: $(printf '%s' "$out" | head -1 | cut -c1-200)"; bad=$((bad+1)); fi
# A stop between the two renames of template use leaves the old copy under .<name>.old-*: the next command puts it back.
DEADPID="$(sh -c 'echo $$')"
OH="$TD/home-orph"; mkdir -p "$OH/templates"; cp -R "$TD/home-a/templates/read-sample" "$OH/templates/read-sample"; mv "$OH/templates/read-sample" "$OH/templates/.read-sample.old-$DEADPID-abcd1234"; mkdir "$OH/templates/.read-sample.new-$DEADPID-12345678"; printf 'read-sample\n' > "$OH/default"
out="$(DECK_HOME="$OH" zz-deck template 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Default template: read-sample (kept in' && [ -f "$OH/templates/read-sample/look.json" ] && [ ! -e "$OH/templates/.read-sample.old-$DEADPID-abcd1234" ] && [ ! -e "$OH/templates/.read-sample.new-$DEADPID-12345678" ]; then echo "ok    an old kept copy left under .<name>.old-* by a process no longer running is put back and a leftover new copy is cleared"; else echo "FAIL  orphan recovery: exit $rc, $(ls -a "$OH/templates" 2>/dev/null | tr '\n' ' ')"; bad=$((bad+1)); fi
# A copy folder made by a process still running is left alone: another thread's template use still owns it.
LIVE="$$"
LH="$TD/home-orph-live"; mkdir -p "$LH/templates/.read-sample.new-$LIVE-abcd1234" "$LH/templates/.read-sample.old-$LIVE-cafe1234"; printf 'x\n' > "$LH/templates/.read-sample.new-$LIVE-abcd1234/part"; printf 'x\n' > "$LH/templates/.read-sample.old-$LIVE-cafe1234/part"; printf 'read-sample\n' > "$LH/default"
out="$(DECK_HOME="$LH" zz-deck template 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && [ -f "$LH/templates/.read-sample.new-$LIVE-abcd1234/part" ] && [ -f "$LH/templates/.read-sample.old-$LIVE-cafe1234/part" ] && [ ! -e "$LH/templates/read-sample" ]; then echo "ok    a copy folder made by a process still running is left alone"; else echo "FAIL  live copy kept: exit $rc, $(ls -a "$LH/templates" 2>/dev/null | tr '\n' ' ')"; bad=$((bad+1)); fi
# A damaged default stops the command with one line: its name, the reason and the two ways on. It never falls back to our look in silence.
out="$(DECK_HOME="$TD/home-a" zz-deck template use read-sample 2>&1)"; keep "$out"
node -e 'const fs=require("fs"),p=process.argv[1]+"/look.json"; const l=JSON.parse(fs.readFileSync(p)); l.source.name="Broken"; fs.writeFileSync(p,JSON.stringify(l,null,2)+"\n")' "$TD/home-a/templates/read-sample"
out="$(DECK_HOME="$TD/home-a" zz-deck deck build "$W/slides.html" --doc "$W/article.md" --lang en-US --out "$TD/broken.html" 2>&1)"; rc=$?; keep "$out"
lines="$(printf '%s\n' "$out" | grep -c .)"
if [ "$rc" -ne 0 ] && [ "$lines" -eq 1 ] && printf '%s' "$out" | grep -q 'default template "read-sample" cannot be used' && printf '%s' "$out" | grep -q 'template check refused it' && printf '%s' "$out" | grep -q 'Learn it again' && printf '%s' "$out" | grep -q 'npx zz-deck template use ours' && [ ! -e "$TD/broken.html" ]; then echo "ok    a damaged default stops deck build with one line naming it, the reason and both ways on"; else echo "FAIL  damaged default build: exit $rc, lines $lines, got: $(printf '%s' "$out" | head -2 | cut -c1-400)"; bad=$((bad+1)); fi
printf 'gone\n' > "$TD/home-b/default"
out="$(DECK_HOME="$TD/home-b" zz-deck deck start --out "$TD/w-missing" 2>&1)"; rc=$?; keep "$out"
lines="$(printf '%s\n' "$out" | grep -c .)"
if [ "$rc" -ne 0 ] && [ "$lines" -eq 1 ] && printf '%s' "$out" | grep -q 'default template "gone" cannot be used' && printf '%s' "$out" | grep -q 'is missing' && printf '%s' "$out" | grep -q 'npx zz-deck template use ours' && [ ! -e "$TD/w-missing" ]; then echo "ok    a missing default stops deck start with one line naming it, the reason and both ways on"; else echo "FAIL  missing default start: exit $rc, lines $lines, got: $(printf '%s' "$out" | head -2 | cut -c1-400)"; bad=$((bad+1)); fi
mkdir -p "$TD/home-blank"; printf '\n' > "$TD/home-blank/default"
out="$(DECK_HOME="$TD/home-blank" zz-deck deck start --out "$TD/w-blank" 2>&1)"; rc=$?; keep "$out"
lines="$(printf '%s\n' "$out" | grep -c .)"
if [ "$rc" -ne 0 ] && [ "$lines" -eq 1 ] && printf '%s' "$out" | grep -q "default template file $TD/home-blank/default cannot be used: it is blank" && printf '%s' "$out" | grep -q 'npx zz-deck template use ours' && [ ! -e "$TD/w-blank" ]; then echo "ok    a blank default file stops deck start with one line naming it, the reason and both ways on"; else echo "FAIL  blank default: exit $rc, lines $lines, got: $(printf '%s' "$out" | head -2 | cut -c1-400)"; bad=$((bad+1)); fi
mkdir -p "$TD/home-dir/default"
out="$(DECK_HOME="$TD/home-dir" zz-deck template 2>&1)"; rc=$?; keep "$out"
lines="$(printf '%s\n' "$out" | grep -c .)"
if [ "$rc" -ne 0 ] && [ "$lines" -eq 1 ] && printf '%s' "$out" | grep -q "default template file $TD/home-dir/default cannot be used: it is a folder" && printf '%s' "$out" | grep -q 'npx zz-deck template use ours'; then echo "ok    an unreadable default file stops template with one line naming it, the reason and both ways on"; else echo "FAIL  unreadable default: exit $rc, lines $lines, got: $(printf '%s' "$out" | head -2 | cut -c1-400)"; bad=$((bad+1)); fi
# Both ways on that line work when the default path is a folder: template use ours clears it, and template use <folder> writes over it.
out="$(DECK_HOME="$TD/home-dir" zz-deck template use ours 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q 'Default template: ours (our own look).' && [ ! -e "$TD/home-dir/default" ]; then echo "ok    template use ours clears a folder at the default path"; else echo "FAIL  use ours over folder: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
mkdir -p "$TD/home-dir2/default/sub"
out="$(DECK_HOME="$TD/home-dir2" zz-deck template use "$TD/look-a" --name acme 2>&1)"; rc=$?; keep "$out"
if [ "$rc" -eq 0 ] && [ -f "$TD/home-dir2/default" ] && [ "$(cat "$TD/home-dir2/default")" = "acme" ] && [ -d "$TD/home-dir2/templates/acme" ]; then echo "ok    template use <folder> writes over a folder at the default path"; else echo "FAIL  use folder over folder: exit $rc, got: $(printf '%s' "$out" | head -2 | cut -c1-300)"; bad=$((bad+1)); fi
if [ "$bad" -eq 0 ]; then echo 'commands: all pass'; else echo "commands: $bad FAILED"; exit 1; fi
