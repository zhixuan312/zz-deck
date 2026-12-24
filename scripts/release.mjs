// scripts/release.mjs  Prepare, tag, push and wait for one zz-deck release.
// usage: node scripts/release.mjs <x.y.z> [--dry-run]
// Refuses a dirty tree, a bad or lower version, an existing tag, an empty [Unreleased] changelog section, or a
// release-deck branch that would not move by fast-forward. --dry-run rehearses, prints the steps and changes nothing.
// ZZ_RELEASE_SKIP_WAIT=1 skips only the registry and GitHub Release wait, for checks/release.sh.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHANGELOG = path.join(ROOT, 'packages/deck/CHANGELOG.md');
const PACKAGE_JSON = path.join(ROOT, 'packages/deck/package.json');
const LOCK_JSON = path.join(ROOT, 'package-lock.json');
const WAIT_MINUTES = 60;
const WAIT_LIMIT_MS = WAIT_MINUTES * 60 * 1000;
const POLL_MS = 10 * 1000;

const firstLine = (text) => String(text ?? '').trim().split(/\r?\n/)[0] ?? '';
const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function refuse(message) {
  console.error(`release: ${firstLine(message)}`);
  process.exit(1);
}

function git(args, options = {}) {
  return spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options });
}

function gitOut(args, options = {}) {
  const result = git(args, options);
  if (result.error) throw new Error(result.error.message);
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')}: ${firstLine(result.stderr || result.stdout) || `exit ${result.status}`}`);
  }
  return result.stdout.trim();
}

function compareVersions(a, b) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

function writeJson(file, value) {
  const original = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + (original.endsWith('\n') ? '\n' : ''));
}

function runNpmView(args) {
  const result = spawnSync('npm', ['view', ...args], { cwd: ROOT, encoding: 'utf8', timeout: 60_000 });
  if (result.error || result.status !== 0) return null;
  return result.stdout.trim();
}

function registryReady(version) {
  const tagsText = runNpmView(['zz-deck', 'dist-tags', '--json']);
  if (!tagsText) return false;
  let tags;
  try { tags = JSON.parse(tagsText); } catch { return false; }
  if (String(tags.next ?? '') !== version) return false;
  const versionText = runNpmView([`zz-deck@${version}`, 'version', '--json']);
  if (!versionText) return false;
  try {
    const found = JSON.parse(versionText);
    return found === version || (Array.isArray(found) && found.includes(version));
  } catch {
    return versionText.includes(version);
  }
}

function githubReleaseReady(version) {
  const result = spawnSync('gh', ['release', 'view', `v${version}`, '--json', 'tagName'], {
    cwd: ROOT, encoding: 'utf8', timeout: 60_000,
  });
  return !result.error && result.status === 0;
}

function parseArgs() {
  let dryRun = false;
  const positional = [];
  for (const arg of process.argv.slice(2)) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--help' || arg === '-h') {
      console.log('usage: node scripts/release.mjs <x.y.z> [--dry-run]');
      process.exit(0);
    } else if (arg.startsWith('-')) refuse(`unknown option ${arg}`);
    else positional.push(arg);
  }
  if (positional.length !== 1) refuse('usage: node scripts/release.mjs <x.y.z> [--dry-run]');
  const version = positional[0];
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) refuse(`version "${version}" must be x.y.z`);
  return { version, dryRun };
}

function rehearse(version) {
  const status = git(['status', '--porcelain']);
  if (status.error) throw new Error(status.error.message);
  if (status.status !== 0) throw new Error(`git status: ${firstLine(status.stderr)}`);
  if (status.stdout.trim()) refuse(`working tree is not clean: ${firstLine(status.stdout)}`);

  const head = git(['symbolic-ref', '--quiet', '--short', 'HEAD']);
  if (head.error) throw new Error(head.error.message);
  if (head.status !== 0) refuse('current branch is detached, not master');
  if (head.stdout.trim() !== 'master') refuse(`current branch is ${head.stdout.trim()}, not master`);

  const tag = `v${version}`;
  if (git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`]).status === 0) refuse(`tag ${tag} already exists`);

  const tags = gitOut(['tag', '--list', 'v*']).split('\n').map((line) => line.trim()).filter(Boolean);
  let last = null;
  for (const name of tags) {
    const match = /^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/.exec(name);
    if (!match) continue;
    if (!last || compareVersions(match[1], last.version) > 0) last = { name, version: match[1] };
  }
  if (last && compareVersions(version, last.version) <= 0) {
    refuse(`version ${version} is not higher than the last tag ${last.name}`);
  }

  if (!fs.existsSync(CHANGELOG)) refuse('packages/deck/CHANGELOG.md is missing');
  const changelog = fs.readFileSync(CHANGELOG, 'utf8');
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => /^## \[Unreleased\]\s*$/.test(line));
  if (start < 0) refuse('packages/deck/CHANGELOG.md has no "## [Unreleased]" section');
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) if (/^##\s/.test(lines[i])) { end = i; break; }
  if (!lines.slice(start + 1, end).join('\n').trim()) {
    refuse('packages/deck/CHANGELOG.md has an empty "## [Unreleased]" section');
  }

  const branchRefs = [];
  const local = git(['rev-parse', '--verify', '--quiet', 'refs/heads/release-deck']);
  if (local.status === 0) branchRefs.push({ name: 'release-deck', sha: local.stdout.trim() });
  const remote = git(['ls-remote', '--heads', 'origin', 'refs/heads/release-deck']);
  if (remote.error) throw new Error(remote.error.message);
  if (remote.status !== 0) refuse(`could not read release-deck from origin: ${firstLine(remote.stderr || remote.stdout) || `exit ${remote.status}`}`);
  const remoteLine = remote.stdout.trim().split('\n').find(Boolean);
  if (remoteLine) {
    const sha = remoteLine.split(/\s+/)[0];
    if (!branchRefs.some((ref) => ref.sha === sha)) branchRefs.push({ name: 'origin/release-deck', sha });
  }
  for (const ref of branchRefs) {
    const ancestor = git(['merge-base', '--is-ancestor', ref.sha, 'HEAD']);
    if (ancestor.status === 1) {
      refuse(`release-deck would not move by fast-forward from ${ref.name} ${ref.sha.slice(0, 12)}`);
    }
    if (ancestor.status !== 0) {
      refuse(`could not check release-deck fast-forward from ${ref.name} ${ref.sha.slice(0, 12)}`);
    }
  }
  return { lines, start };
}

async function waitForRelease(version) {
  if (process.env.ZZ_RELEASE_SKIP_WAIT === '1') {
    console.log('wait skipped (ZZ_RELEASE_SKIP_WAIT=1)');
    return;
  }
  let registry = false, release = false;
  const started = Date.now();
  for (;;) {
    if (!registry && registryReady(version)) {
      registry = true;
      console.log(`registry: zz-deck@${version} is on dist-tag next`);
    }
    if (!release && githubReleaseReady(version)) {
      release = true;
      console.log(`github: release v${version} exists`);
    }
    if (registry && release) return;
    const elapsed = Date.now() - started;
    if (elapsed >= WAIT_LIMIT_MS) {
      const seen = [registry && 'zz-deck on dist-tag next', release && 'GitHub Release'].filter(Boolean);
      const missing = [!registry && `zz-deck@${version} on dist-tag next`, !release && `GitHub Release v${version}`].filter(Boolean);
      refuse(`timed out after ${WAIT_MINUTES} minutes: seen ${seen.length ? seen.join(', ') : 'nothing'}; not seen ${missing.join(', ')}`);
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(POLL_MS, WAIT_LIMIT_MS - elapsed)));
  }
}

async function main() {
  const { version, dryRun } = parseArgs();
  const { lines, start } = rehearse(version);
  const date = localDate();
  const tag = `v${version}`;
  if (dryRun) {
    console.log(`dry run: release deck ${version}`);
    console.log(`  update packages/deck/CHANGELOG.md: ## [${version}] · ${date}, with a new empty ## [Unreleased] above it`);
    console.log(`  update packages/deck/package.json and package-lock.json to ${version}`);
    console.log(`  commit "release: deck ${version}"`);
    console.log(`  push master, create tag ${tag} and push it`);
    console.log(`  move release-deck to ${tag} and push it`);
    console.log(`  wait for zz-deck@${version} on dist-tag next and GitHub Release ${tag}`);
    return;
  }

  const nextLines = [...lines];
  nextLines.splice(start, 1, '## [Unreleased]', '', `## [${version}] · ${date}`);
  fs.writeFileSync(CHANGELOG, nextLines.join('\n'));

  const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON, 'utf8'));
  pkg.version = version;
  writeJson(PACKAGE_JSON, pkg);

  const lock = JSON.parse(fs.readFileSync(LOCK_JSON, 'utf8'));
  if (!lock.packages?.['packages/deck']) throw new Error('package-lock.json has no packages/deck entry');
  lock.packages['packages/deck'].version = version;
  if (Object.hasOwn(lock, 'version')) lock.version = version;
  writeJson(LOCK_JSON, lock);

  gitOut(['add', 'packages/deck/CHANGELOG.md', 'packages/deck/package.json', 'package-lock.json']);
  gitOut(['commit', '-m', `release: deck ${version}`]);
  console.log(`committed release: deck ${version}`);

  gitOut(['push', 'origin', 'HEAD:refs/heads/master']);
  console.log('pushed master');

  gitOut(['tag', tag]);
  gitOut(['push', 'origin', `refs/tags/${tag}`]);
  console.log(`tagged and pushed ${tag}`);

  const localBranch = git(['rev-parse', '--verify', '--quiet', 'refs/heads/release-deck']);
  if (localBranch.status === 0) gitOut(['branch', '-f', 'release-deck', tag]);
  else gitOut(['branch', 'release-deck', tag]);
  gitOut(['push', 'origin', 'refs/heads/release-deck:refs/heads/release-deck']);
  console.log(`moved release-deck to ${tag} and pushed it`);

  await waitForRelease(version);
}

main().catch((error) => refuse(error instanceof Error ? error.message : String(error)));
