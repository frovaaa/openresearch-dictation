import { setTimeout as delay } from 'node:timers/promises';

// Called only by the optional host-side login supervisor. Never opens a UI.
export async function openResearchAvailable() {
  try {
    const res = await fetch('http://127.0.0.1:4792/',{
      method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(750)
    });
    return res.status>=200 && res.status<400;
  } catch { return false; }
}
export async function waitForOpenResearch({stopped, probe=openResearchAvailable,
    pause=delay,pollMs=1250,onWaiting=()=>{}}) {
  let announced=false;
  while(!stopped()) {
    if(await probe()) return !stopped();
    if(!announced){announced=true;onWaiting();}
    if(!stopped())await pause(pollMs);
  }
  return false;
}
