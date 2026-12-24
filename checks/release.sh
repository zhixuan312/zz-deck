#!/bin/sh
# release.sh  Checks scripts/release.mjs in a throwaway clone with a local bare remote: every refusal with --dry-run,
# a good dry run that changes nothing, then a real run with ZZ_RELEASE_SKIP_WAIT=1 and its commit, tag, release-deck
# and changelog; an empty ## [Unreleased] (just after a release) is given a note so the good runs have something to release.
set -e
S="$(cd "$(dirname "$0")/.." && pwd)"
T="$(mktemp -d -t zz-deck-release.XXXXXX)"
trap 'rm -rf "$T"' EXIT INT TERM
R="$T/remote.git"; C="$T/clone"
git init --bare "$R" >/dev/null
git -C "$R" symbolic-ref HEAD refs/heads/master
git -C "$S" push "$R" HEAD:refs/heads/master >/dev/null 2>&1
git clone "$R" "$C" >/dev/null 2>&1
git -C "$C" config user.name "Release Check"
git -C "$C" config user.email "release-check@example.com"
BASE="$(git -C "$C" rev-parse HEAD)"

bad=0
pass() { echo "ok    $1"; }
fail() { echo "FAIL  $1"; bad=$((bad+1)); }

want_refusal() { # label pattern args...
  label="$1"; pattern="$2"; shift 2
  if out="$(cd "$C" && node scripts/release.mjs "$@" 2>&1)"; then rc=0; else rc=$?; fi
  if lines="$(printf '%s\n' "$out" | grep -c .)"; then :; else lines=0; fi
  if [ "$rc" -eq 1 ] && [ "$lines" -eq 1 ] && printf '%s\n' "$out" | grep -Fq -- "$pattern"; then
    pass "refuses $label: $(printf '%s' "$out" | head -1 | cut -c1-160)"
  else
    echo "FAIL  refuses $label: exit $rc, wanted one line with \"$pattern\", got: $(printf '%s' "$out" | head -2 | cut -c1-300)"
    bad=$((bad+1))
  fi
}

# Dirty tree.
printf 'x\n' > "$C/untracked.txt"
want_refusal "a dirty tree" "working tree is not clean" 3.3.0 --dry-run
rm "$C/untracked.txt"

# Current branch is not master.
git -C "$C" checkout -b other >/dev/null 2>&1
want_refusal "a branch other than master" "not master" 3.3.0 --dry-run
git -C "$C" checkout master >/dev/null 2>&1
git -C "$C" branch -D other >/dev/null

# Bad version form.
want_refusal "a bad version form" "must be x.y.z" 3.3 --dry-run

# Version not higher than the last v* tag.
git -C "$C" tag v9.0.0
want_refusal "a version not higher than the last tag" "not higher than the last tag v9.0.0" 3.3.0 --dry-run
git -C "$C" tag -d v9.0.0 >/dev/null

# Existing tag.
git -C "$C" tag v3.3.0
want_refusal "an existing tag" "tag v3.3.0 already exists" 3.3.0 --dry-run
git -C "$C" tag -d v3.3.0 >/dev/null

# Empty Unreleased section, committed so the tree is clean (it is already empty just after a release).
(cd "$C" && node <<'JS'
const fs = require('node:fs');
const file = 'packages/deck/CHANGELOG.md';
const lines = fs.readFileSync(file, 'utf8').split('\n');
const start = lines.findIndex((line) => line.trim() === '## [Unreleased]');
if (start < 0) process.exit(1);
let end = lines.length;
for (let i = start + 1; i < lines.length; i++) if (lines[i].startsWith('## ')) { end = i; break; }
if (lines.slice(start + 1, end).some((line) => line.trim())) {
  lines.splice(start + 1, end - start - 1, '');
  fs.writeFileSync(file, lines.join('\n'));
}
JS
)
if [ -n "$(git -C "$C" status --porcelain)" ]; then
  git -C "$C" add packages/deck/CHANGELOG.md
  git -C "$C" commit -m "empty changelog" >/dev/null
fi
want_refusal "an empty Unreleased section" 'empty "## [Unreleased]"' 3.3.0 --dry-run
git -C "$C" reset --hard "$BASE" >/dev/null

# The good runs need something to release: just after a release the clone's Unreleased section is empty.
(cd "$C" && node <<'JS'
const fs = require('node:fs');
const file = 'packages/deck/CHANGELOG.md';
const lines = fs.readFileSync(file, 'utf8').split('\n');
const start = lines.findIndex((line) => line.trim() === '## [Unreleased]');
if (start < 0) process.exit(1);
let end = lines.length;
for (let i = start + 1; i < lines.length; i++) if (lines[i].startsWith('## ')) { end = i; break; }
if (!lines.slice(start + 1, end).some((line) => line.trim())) {
  lines.splice(start + 1, 0, '', '- Test release note.');
  fs.writeFileSync(file, lines.join('\n'));
}
JS
)
if [ -n "$(git -C "$C" status --porcelain)" ]; then
  git -C "$C" add packages/deck/CHANGELOG.md
  git -C "$C" commit -m "prepare changelog for release" >/dev/null
fi

# A release-deck branch that would not move by fast-forward.
git -C "$C" checkout -b release-deck >/dev/null 2>&1
git -C "$C" commit --allow-empty -m "diverged release branch" >/dev/null
git -C "$C" checkout master >/dev/null 2>&1
want_refusal "a non-fast-forward release-deck branch" "release-deck would not move by fast-forward" 3.3.0 --dry-run
git -C "$C" branch -D release-deck >/dev/null

# Good dry run: accepts and changes nothing.
before_head="$(git -C "$C" rev-parse HEAD)"
before_refs="$(git -C "$C" for-each-ref --format='%(refname) %(objectname)' refs/heads refs/tags)"
before_remote="$(git -C "$R" for-each-ref --format='%(refname) %(objectname)')"
if out="$(cd "$C" && node scripts/release.mjs 3.3.0 --dry-run 2>&1)"; then rc=0; else rc=$?; fi
after_head="$(git -C "$C" rev-parse HEAD)"
after_refs="$(git -C "$C" for-each-ref --format='%(refname) %(objectname)' refs/heads refs/tags)"
after_remote="$(git -C "$R" for-each-ref --format='%(refname) %(objectname)')"
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -Fq 'dry run: release deck 3.3.0' \
  && printf '%s' "$out" | grep -Fq 'release: deck 3.3.0' \
  && [ "$before_head" = "$after_head" ] && [ "$before_refs" = "$after_refs" ] && [ "$before_remote" = "$after_remote" ] \
  && [ -z "$(git -C "$C" status --porcelain)" ]; then
  pass "accepts a good dry run and changes nothing"
else
  echo "FAIL  good dry run: exit $rc, output: $(printf '%s' "$out" | head -3 | cut -c1-300)"
  bad=$((bad+1))
fi

# Real run against the bare remote, with the wait skipped.
if out="$(cd "$C" && ZZ_RELEASE_SKIP_WAIT=1 node scripts/release.mjs 3.3.0 2>&1)"; then rc=0; else rc=$?; fi
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -Fq 'wait skipped'; then
  pass "real release exits 0 and skips the wait"
else
  echo "FAIL  real release: exit $rc, output: $(printf '%s' "$out" | head -4 | cut -c1-300)"
  bad=$((bad+1))
fi

head="$(git -C "$C" rev-parse HEAD)"
if [ "$(git -C "$C" log -1 --format=%s)" = "release: deck 3.3.0" ]; then pass "commit is release: deck 3.3.0"; else fail "commit subject is not release: deck 3.3.0"; fi
if [ "$(git -C "$R" rev-parse refs/heads/master)" = "$head" ]; then pass "master is pushed to the remote"; else fail "remote master is not HEAD"; fi
if [ "$(git -C "$C" rev-parse refs/tags/v3.3.0)" = "$head" ] && [ "$(git -C "$R" rev-parse refs/tags/v3.3.0)" = "$head" ]; then
  pass "tag v3.3.0 is on the release commit and pushed"
else
  fail "tag v3.3.0 is not on the release commit at the remote"
fi
if [ "$(git -C "$C" rev-parse refs/heads/release-deck)" = "$head" ] && [ "$(git -C "$R" rev-parse refs/heads/release-deck)" = "$head" ]; then
  pass "release-deck is moved to the tag and pushed"
else
  fail "release-deck is not at the tag on the remote"
fi
if (cd "$C" && RELEASE_DATE="$(date +%Y-%m-%d)" node <<'JS'
const fs = require('node:fs');
const lines = fs.readFileSync('packages/deck/CHANGELOG.md', 'utf8').split('\n');
const u = lines.findIndex((line) => line.trim() === '## [Unreleased]');
if (u < 0) process.exit(1);
let v = -1;
for (let i = u + 1; i < lines.length; i++) if (lines[i].startsWith('## [')) { v = i; break; }
if (v < 0 || lines[v] !== `## [3.3.0] · ${process.env.RELEASE_DATE}`) process.exit(1);
if (lines.slice(u + 1, v).some((line) => line.trim())) process.exit(1);
if (!lines.slice(v + 1).some((line) => line.startsWith('- '))) process.exit(1);
JS
); then
  pass "CHANGELOG has a new empty Unreleased above the dated 3.3.0 section"
else
  fail "CHANGELOG is not a new empty Unreleased above the dated 3.3.0 section"
fi
if (cd "$C" && node <<'JS'
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync('packages/deck/package.json', 'utf8'));
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
if (pkg.version !== '3.3.0') process.exit(1);
if (lock.packages?.['packages/deck']?.version !== '3.3.0') process.exit(1);
JS
); then
  pass "package.json and package-lock.json carry 3.3.0"
else
  fail "package.json or package-lock.json is not 3.3.0"
fi
if [ -z "$(git -C "$C" status --porcelain)" ]; then pass "tree is clean after the release"; else fail "tree is dirty after the release"; fi

if [ "$bad" -eq 0 ]; then echo "release: all pass"; else echo "release: $bad FAILED"; exit 1; fi
