// Browser launches run in their own process group, recorded by the PID from spawn. Every stop path
// ends that group by its recorded PID (never by a process search) and removes the folders the command made.
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const groups = new Set<number>();
const dirs = new Set<string>();
let installed = false;
let handling = false;

/** End the whole process group whose leader is `pid` (the PID recorded when it was spawned). */
export function killGroup(pid: number | undefined, signal: NodeJS.Signals = 'SIGKILL'): void {
  if (!pid) return;
  if (process.platform === 'win32') {
    try { spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000 }); } catch { /* gone */ }
    return;
  }
  try { process.kill(-pid, signal); return; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ESRCH') return; }
  try { process.kill(pid, signal); } catch { /* the leader may already be gone */ }
}

/** Whether any process remains in the group whose leader is `pid`. */
export function groupAlive(pid: number | undefined): boolean {
  if (!pid) return false;
  if (process.platform === 'win32') return false;
  try { process.kill(-pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

export function trackGroup(pid: number | undefined): number | undefined {
  if (pid) {
    groups.add(pid);
    ensureHandlers();
  }
  return pid;
}

export function untrackGroup(pid: number | undefined): void {
  if (pid) groups.delete(pid);
}

export function trackDir(dir: string): string {
  dirs.add(dir);
  ensureHandlers();
  return dir;
}

export function untrackDir(dir: string): void {
  dirs.delete(dir);
}

export function removeDir(dir: string): void {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the browser may still be closing */ }
}

/** End every group still tracked in this command, by the PID recorded at its start. */
export function killTrackedGroups(): void {
  for (const pid of [...groups]) {
    killGroup(pid, 'SIGKILL');
    groups.delete(pid);
  }
}

function cleanupSync(): void {
  killTrackedGroups();
  for (const dir of [...dirs]) {
    removeDir(dir);
    dirs.delete(dir);
  }
}

function onSignal(signal: NodeJS.Signals): void {
  if (handling) return;
  handling = true;
  cleanupSync();
  const number = (os.constants.signals as Record<string, number>)[signal] ?? 0;
  process.exit(128 + number);
}

function ensureHandlers(): void {
  if (installed) return;
  installed = true;
  process.on('SIGINT', () => onSignal('SIGINT'));
  process.on('SIGTERM', () => onSignal('SIGTERM'));
  process.on('exit', () => {
    if (!handling) cleanupSync();
  });
}
