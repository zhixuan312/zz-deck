// Every check runs the package with an empty DECK_HOME of its own, so a template kept on the machine never changes what it builds.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function useEmptyDeckHome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-deck-home-'));
  process.env.DECK_HOME = dir;
  const clean = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* gone */ } };
  process.once('exit', clean);
  return dir;
}
