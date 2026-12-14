import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitForOpenResearch,waitForOpenResearchOutage } from '../follow-openresearch.mjs';

test('lifecycle tolerates hiccups, stops on sustained loss, and waits for reopen',async()=>{
  let time=0;
  const samples=[true,false,false,true,false,false,false,false,false,false,false,false,true];
  const probe=async()=>samples.shift();
  const pause=async (ms)=>{time+=ms;};
  assert.equal(await waitForOpenResearchOutage({probe,pause,pollMs:1000,graceMs:5000,now:()=>time}),true);
  assert.equal(time,9000);
  let announcements=0;
  assert.equal(await waitForOpenResearch({probe,pause,pollMs:1000,stopped:()=>false,onWaiting:()=>announcements++}),true);
  assert.equal(announcements,1);
  assert.deepEqual(samples,[]);
});

test('old availability monitor stops when the child exits or is restarted',async()=>{
  const monitor=new AbortController();
  let probes=0;
  const result=await waitForOpenResearchOutage({
    signal:monitor.signal,probe:async()=>{probes++;return false;},
    pause:async()=>monitor.abort()
  });
  assert.equal(result,false);
  assert.equal(probes,1);
});
