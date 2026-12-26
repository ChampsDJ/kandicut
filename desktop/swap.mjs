// The last step of an update. Runs on its own, from a folder next to the app, once the app has closed: gives the new one
// the old one's place, starts it, and puts the old one back if that doesn't work. Imports nothing of ours, because the
// app's files change places while it runs. Usage: swap.mjs <plan.json> <process ids to wait for…>  (server/app-update.js)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const plan = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const pids = process.argv.slice(3).map(Number).filter((n) => n > 0);
const { folder, fresh, work, addons, start, args = [], started, state, from, version, tidy = false, wait = 90000 } = plan;
const old = path.join(work, 'old');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = (pid) => { try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; } };

function tell(more) {
  const text = JSON.stringify({ work, from, version, tidy, ...more });
  try { fs.writeFileSync(`${state}.tmp`, text); fs.renameSync(`${state}.tmp`, state); } catch { /* only a message is lost */ }
}

/** Give a folder another name. A virus scanner or a program that's still closing can hold it for a moment. */
async function move(a, b, ms = 30000) {
  for (const end = Date.now() + ms; ;) {
    try { return fs.renameSync(a, b); } catch (err) { if (Date.now() > end) throw err; }
    await sleep(300);
  }
}

function open(more = {}) {
  const env = { ...process.env, ...more };
  delete env.ELECTRON_RUN_AS_NODE;
  const proc = spawn(start, args, { cwd: path.dirname(folder), detached: true, stdio: 'ignore', env });
  proc.gone = false;
  proc.on('exit', () => { proc.gone = true; });
  proc.on('error', () => { proc.gone = true; });
  proc.unref();
  return proc;
}

async function close(proc) {
  if (proc.gone || !proc.pid) return;
  try { if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else process.kill(proc.pid, 'SIGKILL'); } catch { /* it just closed */ }
  for (let i = 0; i < 40 && !proc.gone; i++) await sleep(250);
}

async function main() {
  for (const end = Date.now() + 90000; pids.some(running); await sleep(200)) {
    if (Date.now() > end) return tell({ error: "KandiCUT didn't close, so nothing was changed." });
  }
  // The user's add-ons go along. Copied, not moved: if the new version doesn't work, the old one still has them.
  const mine = addons && path.join(folder, addons);
  try {
    for (const name of mine && fs.existsSync(mine) ? fs.readdirSync(mine) : []) {
      const to = path.join(fresh, addons, name);
      if (!fs.existsSync(to)) fs.cpSync(path.join(mine, name), to, { recursive: true, verbatimSymlinks: true });
    }
  } catch (err) {
    tell({ error: `The add-ons couldn't be copied, so nothing was changed (${err.code || err.message}).` });
    return open();
  }
  try { await move(folder, old); } catch (err) {
    tell({ error: `Another program uses KandiCUT's folder, so nothing was changed (${err.code || err.message}).` });
    return open();
  }
  try { await move(fresh, folder); } catch (err) {
    await move(old, folder);
    tell({ error: `The new version couldn't take its place (${err.code || err.message}).` });
    return open();
  }
  const proc = open({ KANDI_UPDATED: started });
  for (const end = Date.now() + wait; !fs.existsSync(started) && !proc.gone && Date.now() < end;) await sleep(200);
  if (fs.existsSync(started)) {
    tell({ done: true });
    // Something may still use a file in there, like a virus scanner. That's no failed update: the app tries again (tidyUpdate).
    try { fs.rmSync(old, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* later */ }
    return;
  }
  await close(proc);
  await move(folder, path.join(work, 'broken'));
  await move(old, folder);
  tell({ error: "The new version didn't start here." });
  open();
}

main().catch((err) => tell({ error: err.message }));
