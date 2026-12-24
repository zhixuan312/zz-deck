#!/usr/bin/env node
import { useEmptyDeckHome } from './deck-home.mjs';
useEmptyDeckHome();
// Proves that deck check and template read --pages leave no browser process and no profile folder behind:
// a normal run, SIGTERM during the slides, SIGTERM during the handout, the launch limit, and a timed-out trial agent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLI = path.join(ROOT, 'packages/deck/dist/cli.js');
const WORK = path.join(ROOT, 'out/cleanup');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// A generous upper limit for the states a case waits on; only a real fault reaches it.
const WAIT_MS = 60000;
const GONE_MS = 15000;
// The limit under test. It is long enough that starting a stand-in or an earlier launch is never the fault.
const LIMIT_MS = 15000;
let bad = 0;

function ok(cond, name, detail = '') {
  if (cond) console.log(`ok    ${name}`);
  else { console.log(`FAIL  ${name}${detail ? `: ${detail}` : ''}`); bad += 1; }
}

function browserPath() {
  const named = process.env.DECK_BROWSER;
  if (named) return fs.existsSync(named) ? named : null;
  const found = [];
  if (process.platform === 'darwin') {
    for (const root of ['/Applications', path.join(os.homedir(), 'Applications')]) {
      for (const name of ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser']) found.push(path.join(root, `${name}.app/Contents/MacOS/${name}`));
    }
  } else if (process.platform === 'win32') {
    for (const r of ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].map((k) => process.env[k]).filter(Boolean)) {
      for (const sub of ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe']) found.push(path.join(r, sub));
    }
  }
  for (const p of found) if (fs.existsSync(p)) return p;
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue;
    for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser', 'chrome']) {
      const full = path.join(dir, name);
      try { fs.accessSync(full, fs.constants.X_OK); return full; } catch { /* keep looking */ }
    }
  }
  return null;
}

const shQuote = (s) => `'${s.replace(/'/g, `'\\''`)}'`;

function writeExecutable(file, body) {
  fs.writeFileSync(file, body, 'utf8');
  fs.chmodSync(file, 0o755);
}

function scenario(name) {
  const dir = path.join(WORK, name);
  fs.rmSync(dir, { recursive: true, force: true });
  const tmp = path.join(dir, 'tmp');
  fs.mkdirSync(tmp, { recursive: true });
  return { dir, tmp };
}

function runCliAt(cli, args, env = {}, timeout = 120000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, ...args], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, timeout);
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, stdout, stderr }); });
  });
}
function runCli(args, env = {}, timeout = 120000) {
  return runCliAt(CLI, args, env, timeout);
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

function readPids(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).flatMap((line) => {
    const first = line.trim().split(/\s+/)[0];
    return /^\d+$/.test(first) ? [Number(first)] : [];
  });
}

async function waitDead(pids, timeout = GONE_MS) {
  const until = Date.now() + timeout;
  for (;;) {
    const alive = pids.filter(pidAlive);
    if (!alive.length) return [];
    if (Date.now() >= until) return alive;
    await sleep(25);
  }
}

function failureDetail({ pids, expected, helpers, expectedHelpers, alive, left, note = '' }) {
  const parts = [];
  if (note) parts.push(note);
  parts.push(`PIDs seen ${pids.length}, expected at least ${expected}`);
  if (expectedHelpers !== undefined) parts.push(`helpers seen ${helpers ?? 0}, expected at least ${expectedHelpers}`);
  parts.push(`survivors [${alive.join(', ')}]`);
  parts.push(`folders left [${left.join(', ')}]`);
  return parts.join('; ');
}

function makeWrapper(dir, real, mode) {
  const log = path.join(dir, 'pids.log');
  const helpers = path.join(dir, 'helpers.log');
  const mark = path.join(dir, 'mark');
  // The helper's PID is written before the marker a case waits on, so a signal can never arrive between the two.
  const stuck = `sleep 1000 & echo $! >> ${shQuote(helpers)}\n    touch ${shQuote(mark)}\n    sleep 1000`;
  const sleepBranch = mode === 'sleep-all'
    ? stuck
    : mode === 'slide'
      ? `case " $* " in *"--screenshot="*) ${stuck} ;; esac`
      : mode === 'handout'
        ? `case " $* " in *"--print-to-pdf="*) ${stuck} ;; esac`
        : mode === 'pages'
          ? `case " $* " in *"--remote-debugging-port=0 "*) case " $* " in *"--window-size="*) ;; *) ${stuck} ;; esac ;; esac`
          : mode === 'normal'
            ? `touch ${shQuote(mark)}`
            : '';
  const body = `#!/bin/sh
echo "$$ $*" >> ${shQuote(log)}
${sleepBranch}
exec ${shQuote(real)} "$@"
`;
  const script = path.join(dir, 'wrap.sh');
  writeExecutable(script, body);
  return { script, log, helpers, mark };
}

function readTmp(tmp) {
  return fs.existsSync(tmp) ? fs.readdirSync(tmp) : [];
}

async function waitForFile(file, timeout = WAIT_MS) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (fs.existsSync(file)) return true;
    await sleep(25);
  }
  return false;
}

// The signal point: the marker is present and the stand-in has recorded its own PID and its helper's PID.
async function waitForKillPoint(w, timeout = WAIT_MS) {
  const until = Date.now() + timeout;
  for (;;) {
    const marker = fs.existsSync(w.mark);
    const log = readPids(w.log).length;
    const helpers = readPids(w.helpers).length;
    if (marker && log >= 1 && helpers >= 1) return { ok: true, marker, log, helpers };
    if (Date.now() >= until) return { ok: false, marker, log, helpers };
    await sleep(25);
  }
}

// A one-slide built deck for the browser checks.
function buildMiniDeck() {
  const dir = path.join(WORK, 'mini');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'slides.html'), `<section class="slide" data-slide-id="cover" data-chapter="Test" data-ground="paper" aria-label="A tiny talk">
<div class="stage"><div class="cover">
<p class="eyebrow" data-sign>Test</p><h1>A tiny talk</h1>
<p class="lede">One slide for the cleanup check.</p>
</div></div>
</section>
`, 'utf8');
  fs.writeFileSync(path.join(dir, 'article.md'), '# A tiny talk\n\nOne slide for the cleanup check.\n', 'utf8');
  const deck = path.join(dir, 'talk.html');
  const r = spawnSync(process.execPath, [CLI, 'deck', 'build', path.join(dir, 'slides.html'), '--doc', path.join(dir, 'article.md'), '--lang', 'en-US', '--out', deck], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`mini deck build failed: ${r.stderr || r.stdout}`);
  return deck;
}

async function main() {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  const real = browserPath();
  if (!real) { console.log('Not run: no Chrome-family browser was found for checks/cleanup.mjs.'); process.exitCode = 2; return; }
  const deck = buildMiniDeck();
  const pptx = path.join(ROOT, 'checks/samples/templates/read-sample.pptx');
  const pdf = path.join(ROOT, 'checks/samples/templates/read-one-page.pdf');

  // 1. A normal deck check with pictures and handout ends every browser and removes every profile.
  {
    const { dir, tmp } = scenario('normal');
    const w = makeWrapper(dir, real, 'normal');
    const shots = path.join(dir, 'shots');
    const r = await runCli(['deck', 'check', deck, '--shots', shots], { TMPDIR: tmp, DECK_BROWSER: w.script });
    const pids = [...readPids(w.log), ...readPids(w.helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const detail = (note = '') => failureDetail({ pids, expected: 4, alive, left, note });
    ok(r.code === 0 && /All 1 pass/.test(r.stdout) && fs.existsSync(path.join(shots, 'handout.pdf')), 'normal deck check with pictures and handout passes', detail(`exit ${r.code} ${r.stderr}`));
    ok(pids.length >= 4 && !alive.length, 'normal deck check leaves no browser process behind', detail());
    ok(!left.length, 'normal deck check leaves no profile folder behind', detail());
  }

  // 2. SIGTERM while slide pictures are being drawn.
  {
    const { dir, tmp } = scenario('sigterm-slides');
    const w = makeWrapper(dir, real, 'slide');
    const shots = path.join(dir, 'shots');
    const child = spawn(process.execPath, [CLI, 'deck', 'check', deck, '--shots', shots], { env: { ...process.env, TMPDIR: tmp, DECK_BROWSER: w.script }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    const closed = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
    const point = await waitForKillPoint(w);
    if (point.ok) child.kill('SIGTERM'); else { try { child.kill('SIGKILL'); } catch { /* gone */ } }
    const ended = await Promise.race([closed, sleep(WAIT_MS).then(() => null)]);
    const pids = [...readPids(w.log), ...readPids(w.helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const detail = (note = '') => failureDetail({ pids, expected: 2, helpers: point.helpers, expectedHelpers: 1, alive, left, note });
    ok(point.ok && ended && ended.code === 143, 'SIGTERM during the slides ends the command', detail(`marker ${point.marker}, log ${point.log} ended ${JSON.stringify(ended)} ${stderr.slice(0, 120)}`));
    ok(pids.length >= 2 && !alive.length, 'SIGTERM during the slides leaves no browser process behind', detail());
    ok(!left.length, 'SIGTERM during the slides leaves no profile folder behind', detail());
  }

  // 3. SIGTERM while the handout is being printed.
  {
    const { dir, tmp } = scenario('sigterm-handout');
    const w = makeWrapper(dir, real, 'handout');
    const shots = path.join(dir, 'shots');
    const child = spawn(process.execPath, [CLI, 'deck', 'check', deck, '--shots', shots], { env: { ...process.env, TMPDIR: tmp, DECK_BROWSER: w.script }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    const closed = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
    const point = await waitForKillPoint(w);
    if (point.ok) child.kill('SIGTERM'); else { try { child.kill('SIGKILL'); } catch { /* gone */ } }
    const ended = await Promise.race([closed, sleep(WAIT_MS).then(() => null)]);
    const pids = [...readPids(w.log), ...readPids(w.helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const detail = (note = '') => failureDetail({ pids, expected: 3, helpers: point.helpers, expectedHelpers: 1, alive, left, note });
    ok(point.ok && ended && ended.code === 143, 'SIGTERM during the handout ends the command', detail(`marker ${point.marker}, log ${point.log} ended ${JSON.stringify(ended)} ${stderr.slice(0, 120)}`));
    ok(pids.length >= 3 && !alive.length, 'SIGTERM during the handout leaves no browser process behind', detail());
    ok(!left.length, 'SIGTERM during the handout leaves no profile folder behind', detail());
  }

  // 4. The launch limit during the handout, and during the report itself.
  {
    const { dir, tmp } = scenario('limit-handout');
    const w = makeWrapper(dir, real, 'handout');
    const shots = path.join(dir, 'shots');
    const started = Date.now();
    const r = await runCli(['deck', 'check', deck, '--shots', shots], { TMPDIR: tmp, DECK_BROWSER: w.script, DECK_CHECK_LIMIT_MS: String(LIMIT_MS) }, 180000);
    const seconds = (Date.now() - started) / 1000;
    const helpers = readPids(w.helpers).length;
    const pids = [...readPids(w.log), ...readPids(w.helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const detail = (note = '') => failureDetail({ pids, expected: 4, helpers, expectedHelpers: 1, alive, left, note });
    ok(r.code === 0 && /All 1 pass/.test(r.stdout) && /Handout: the printed handout could not be made, so its pages were not checked\./.test(r.stdout) && !fs.existsSync(path.join(shots, 'handout.pdf')), 'deck check ends at the handout launch limit, says no printed handout was checked, and still reports its slides', detail(`exit ${r.code} ${r.stdout.slice(-200)}`));
    ok(helpers >= 1 && pids.length >= 4, 'the handout launch limit was reached', detail(`seconds ${seconds}`));
    ok(!alive.length, 'the handout launch limit leaves no browser process behind', detail());
    ok(!left.length, 'the handout launch limit leaves no profile folder behind', detail());
  }
  {
    const { dir, tmp } = scenario('limit-report');
    const w = makeWrapper(dir, real, 'sleep-all');
    const r = await runCli(['deck', 'check', deck], { TMPDIR: tmp, DECK_BROWSER: w.script, DECK_CHECK_LIMIT_MS: String(LIMIT_MS) }, 120000);
    const pids = [...readPids(w.log), ...readPids(w.helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const detail = (note = '') => failureDetail({ pids, expected: 2, alive, left, note });
    ok(r.code === 2 && /Not run:/.test(r.stdout) && /gave no report/.test(r.stdout), 'deck check ends as Not run at the report launch limit', detail(`exit ${r.code} ${(r.stdout + r.stderr).slice(-160)}`));
    ok(pids.length >= 2 && !alive.length, 'the report launch limit leaves no browser process behind', detail());
    ok(!left.length, 'the report launch limit leaves no profile folder behind', detail());
  }

  // 4b. A browser whose leader closes by itself leaves no helper of its process group behind.
  {
    const { dir, tmp } = scenario('leader-closes');
    const log = path.join(dir, 'pids.log');
    const helpers = path.join(dir, 'helpers.log');
    const script = path.join(dir, 'leader-closes.sh');
    writeExecutable(script, `#!/bin/sh
echo "$$ $*" >> ${shQuote(log)}
sleep 1000 & echo $! >> ${shQuote(helpers)}
exit 0
`);
    const r = await runCli(['deck', 'check', deck], { TMPDIR: tmp, DECK_BROWSER: script }, 120000);
    const pids = [...readPids(log), ...readPids(helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const detail = (note = '') => failureDetail({ pids, expected: 2, alive, left, note });
    ok(r.code === 2 && /Not run:/.test(r.stdout), 'deck check ends Not run when the browser leader closes by itself', detail(`exit ${r.code} ${(r.stdout + r.stderr).slice(-160)}`));
    ok(pids.length >= 2 && !alive.length, 'a browser helper does not outlive a leader that closed by itself', detail());
    ok(!left.length, 'no profile folder is left when the leader closed by itself', detail());
  }

  // 5. template read --pages: normal, SIGTERM during the draw, the launch limit, and a draw that never finishes.
  {
    const { dir, tmp } = scenario('pages-normal');
    const w = makeWrapper(dir, real, 'normal');
    const out = path.join(dir, 'look');
    const r = await runCli(['template', 'read', pptx, '--pages', pdf, '--out', out], { TMPDIR: tmp, DECK_BROWSER: w.script });
    const pids = [...readPids(w.log), ...readPids(w.helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const detail = (note = '') => failureDetail({ pids, expected: 1, alive, left, note });
    ok(r.code === 0 && fs.existsSync(path.join(out, 'theirs/page-1.png')), 'template read --pages draws their page normally', detail(`exit ${r.code} ${r.stderr.slice(0, 160)}`));
    ok(pids.length >= 1 && !alive.length, 'template read --pages leaves no browser process behind', detail());
    ok(!left.length, 'template read --pages leaves no profile folder behind', detail());
  }
  {
    const { dir, tmp } = scenario('pages-sigterm');
    const w = makeWrapper(dir, real, 'pages');
    const out = path.join(dir, 'look');
    const child = spawn(process.execPath, [CLI, 'template', 'read', pptx, '--pages', pdf, '--out', out], { env: { ...process.env, TMPDIR: tmp, DECK_BROWSER: w.script }, stdio: ['ignore', 'pipe', 'pipe'] });
    const closed = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
    const point = await waitForKillPoint(w);
    if (point.ok) child.kill('SIGTERM'); else { try { child.kill('SIGKILL'); } catch { /* gone */ } }
    const ended = await Promise.race([closed, sleep(WAIT_MS).then(() => null)]);
    const pids = [...readPids(w.log), ...readPids(w.helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const detail = (note = '') => failureDetail({ pids, expected: 1, helpers: point.helpers, expectedHelpers: 1, alive, left, note });
    ok(point.ok && ended && ended.code === 143, 'SIGTERM during template read --pages ends the command', detail(`marker ${point.marker}, log ${point.log} ended ${JSON.stringify(ended)}`));
    ok(pids.length >= 1 && !alive.length, 'SIGTERM during template read --pages leaves no browser process behind', detail());
    ok(!left.length, 'SIGTERM during template read --pages leaves no profile folder behind', detail());
  }
  {
    const { dir, tmp } = scenario('pages-limit');
    const w = makeWrapper(dir, real, 'pages');
    const out = path.join(dir, 'look');
    const r = await runCli(['template', 'read', pptx, '--pages', pdf, '--out', out], { TMPDIR: tmp, DECK_BROWSER: w.script, DECK_CHECK_LIMIT_MS: String(LIMIT_MS) }, 120000);
    const pids = [...readPids(w.log), ...readPids(w.helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const detail = (note = '') => failureDetail({ pids, expected: 1, alive, left, note });
    ok(r.code !== 0 && /passed its limit/.test(r.stderr + r.stdout), 'template read --pages ends at the launch limit', detail(`exit ${r.code} ${(r.stderr + r.stdout).slice(0, 160)}`));
    ok(pids.length >= 1 && !alive.length, 'the page launch limit leaves no browser process behind', detail());
    ok(!left.length, 'the page launch limit leaves no profile folder behind', detail());
  }
  {
    // A draw whose window.__result never settles stops at the idle limit, names the page draw, and leaves nothing behind.
    const { dir, tmp } = scenario('pages-never-finishes');
    const pkg = path.join(dir, 'pkg');
    fs.mkdirSync(pkg, { recursive: true });
    fs.cpSync(path.join(ROOT, 'packages/deck/dist'), path.join(pkg, 'dist'), { recursive: true });
    fs.symlinkSync(path.join(ROOT, 'packages/deck/payload'), path.join(pkg, 'payload'));
    fs.symlinkSync(path.join(ROOT, 'packages/deck/package.json'), path.join(pkg, 'package.json'));
    const pagesJs = path.join(pkg, 'dist/template/pages.js');
    const source = fs.readFileSync(pagesJs, 'utf8');
    const patched = source.replace('window.__result = (async () => {', 'window.__result = new Promise(() => {}); void (async () => {');
    if (patched === source) throw new Error('cleanup: could not find window.__result in dist/template/pages.js');
    fs.writeFileSync(pagesJs, patched, 'utf8');
    const w = makeWrapper(dir, real, 'normal');
    const out = path.join(dir, 'look');
    const started = Date.now();
    const r = await runCliAt(path.join(pkg, 'dist/cli.js'), ['template', 'read', pptx, '--pages', pdf, '--out', out], { TMPDIR: tmp, DECK_BROWSER: w.script, DECK_CHECK_LIMIT_MS: String(LIMIT_MS) }, 120000);
    const seconds = (Date.now() - started) / 1000;
    const pids = [...readPids(w.log), ...readPids(w.helpers)];
    const alive = await waitDead(pids);
    const left = readTmp(tmp);
    const text = r.stderr + r.stdout;
    const detail = (note = '') => failureDetail({ pids, expected: 1, alive, left, note });
    ok(r.code !== 0 && /the browser did not draw the pages: the page draw passed its limit/.test(text) && !fs.existsSync(path.join(out, 'theirs/page-1.png')), 'template read --pages ends at the idle limit when the draw never finishes', detail(`exit ${r.code} ${text.slice(0, 200)} seconds ${seconds}`));
    ok(pids.length >= 1 && !alive.length, 'a draw that never finishes leaves no browser process behind', detail());
    ok(!left.length, 'a draw that never finishes leaves no profile folder behind', detail());
  }

  // 6. trials.mjs ends an agent that passes its time limit with everything it started.
  {
    const { dir, tmp } = scenario('trials-timeout');
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin, { recursive: true });
    const agentLog = path.join(dir, 'agent.log');
    const helperLog = path.join(dir, 'helpers.log');
    const ready = path.join(dir, 'ready');
    writeExecutable(path.join(bin, 'claude'), `#!/bin/sh
if [ "$1" = "--version" ]; then echo "fake-claude 3.0.0"; exit 0; fi
echo "$$ $*" >> ${shQuote(agentLog)}
sleep 1000 & echo $! >> ${shQuote(helperLog)}
touch ${shQuote(ready)}
sleep 1000
`);
    writeExecutable(path.join(bin, 'codex'), '#!/bin/sh\necho "fake-codex 3.0.0"\n');
    const out = path.join(dir, 'trials');
    const child = spawn(process.execPath, [path.join(ROOT, 'checks/trials.mjs'), '--agent', 'claude', '--company', 'brimmel', '--lang', 'en-US', '--input', 'empty', '--runs', '1', '--timeout', '5', '--out', out], {
      cwd: ROOT,
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}`, TMPDIR: tmp },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    const closed = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
    const started = await waitForFile(ready);
    const ended = await Promise.race([closed, sleep(WAIT_MS).then(() => null)]);
    if (!ended) { try { child.kill('SIGKILL'); } catch { /* gone */ } }
    const pids = [...readPids(agentLog), ...readPids(helperLog)];
    const alive = await waitDead(pids);
    const packLeft = readTmp(tmp).filter((n) => n.startsWith('zz-trials-pack-'));
    const summaryPath = path.join(out, 'summary.json');
    let timedOut = false;
    if (fs.existsSync(summaryPath)) {
      const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
      timedOut = summary.runs?.[0]?.timedOut === true;
    }
    const detail = (note = '') => failureDetail({ pids, expected: 2, helpers: readPids(helperLog).length, expectedHelpers: 1, alive, left: packLeft, note });
    ok(started && ended && ended.code === 0 && timedOut, 'trials ends an agent at its time limit and records the timeout', detail(`started ${started} ended ${JSON.stringify(ended)} ${stderr.slice(0, 160)}`));
    ok(pids.length >= 2 && !alive.length, 'the timed-out trial leaves no agent process or child behind', detail());
    ok(!packLeft.length, 'the timed-out trial leaves no pack folder behind', detail());
  }

  console.log('note  a kill -9 of the command itself cannot be answered: no handler runs and no process of that command can be ended.');
  if (bad === 0) console.log('cleanup: all pass');
  else { console.log(`cleanup: ${bad} FAILED`); process.exitCode = 1; }
}

await main();
