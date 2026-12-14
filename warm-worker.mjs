import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export function createWarmWorker(executable, modelPath, idleMs = 120_000) {
  let worker;
  let timer;
  function release({ abort = false } = {}) {
    const w = worker;
    if (!w) return;
    clearTimeout(timer);
    w.retire = true;
    if (w.job && !abort) return;
    worker = undefined;
    w.child.kill('SIGKILL');
  }
  function schedule(w) {
    clearTimeout(timer);
    if (worker === w && !w.job && !w.keep) timer = setTimeout(release, idleMs).unref();
  }
  function setMode(mode) {
    const w = worker;
    if (!w) return;
    if (mode === 'off') { release(); return; }
    if (w.retire) return;
    w.keep = mode === 'always';
    schedule(w);
  }
  async function transcribe(file, mode = 'idle') {
    clearTimeout(timer);
    if (!worker) {
      const child = spawn(executable, [modelPath], { stdio: ['pipe','pipe','ignore'] });
      const w = worker = { child };
      const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
      rl.on('line', line => {
        if (line === 'OR/READY') { w.ready = true; w.loadedAt = performance.now(); }
        if (line.startsWith('OR/TEXT ')) w.job?.resolve(line.slice(8).trim());
        else if (line === 'OR/ERROR') w.job?.reject(Error('Warm engine could not transcribe'));
      });
      const lost = () => {
        if (worker === w) { worker = undefined; clearTimeout(timer); }
        w.job?.reject(Error('Warm engine stopped'));
      };
      child.on('error', lost);
      child.on('close', lost);
      child.stdin.on('error', lost);
    }
    const w = worker;
    if (w.job) throw Error('Warm engine is busy');
    if (/[\r\n]/.test(file)) throw Error('Invalid audio path');
    w.keep = mode === 'always';
    const reused = Boolean(w.ready);
    const started = performance.now();
    let deadline;
    try {
      const text = await new Promise((resolve,reject) => {
        w.job = { resolve, reject };
        deadline = setTimeout(() => reject(Error('Warm engine timed out')), 25_000);
        w.child.stdin.write(file + '\n');
      });
      return { text, reused, loadMs:reused ? 0 : Math.max(0, Math.round(w.loadedAt-started)) };
    } catch (error) {
      if (worker === w) release({ abort: true });
      throw error;
    } finally {
      clearTimeout(deadline);
      w.job = undefined;
      if (worker === w) {
        if (w.retire) release();
        else schedule(w);
      }
    }
  }
  return { transcribe, release, setMode, state:()=>worker ? (worker.ready?'warm':'loading') : 'not-loaded' };
}
