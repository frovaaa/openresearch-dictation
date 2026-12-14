import { setTimeout as delay } from 'node:timers/promises';

// Called only by the host-side supervisor in follow mode. Never opens a UI.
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

// Ignore transient failures. Only the lightweight supervisor stays alive
// after a sustained outage; its usual startup loop waits for OpenResearch.
export async function waitForOpenResearchOutage({signal, probe=openResearchAvailable,
    pause=delay, pollMs=1250, graceMs=5000, now=()=>performance.now()}={}) {
  let offlineSince;
  while(!signal?.aborted) {
    const online=await probe();
    if(signal?.aborted)return false;
    if(online)offlineSince=undefined;
    else {
      const time=now();
      offlineSince??=time;
      if(time-offlineSince>=graceMs)return true;
    }
    try { await pause(pollMs,undefined,{signal}); }
    catch(error){ if(signal?.aborted)return false; throw error; }
  }
  return false;
}
