import { readFile } from 'node:fs/promises';

export const {version, repository} = JSON.parse(await readFile(new URL('release-version.json',import.meta.url),'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[\w.-]+\/[\w.-]+$/.test(repository)) throw Error('Invalid release metadata');
const releases = 'https://github.com/'+repository+'/releases';
const endpoint = 'repos/'+repository+'/releases/latest';
let cache, inFlight;

export function compareVersions(a,b) {
  const x=a.split('.').map(Number), y=b.split('.').map(Number);
  return (x[0]-y[0]) || (x[1]-y[1]) || (x[2]-y[2]) || 0;
}

function normalize(raw) {
  const match=/^v?(\d+\.\d+\.\d+)$/.exec(raw?.tag_name||'');
  if(!match || raw.draft || raw.prerelease) return null;
  const latest=match[1];
  return {version,latest,update:compareVersions(latest,version)>0,releases,releaseUrl:releases+'/tag/'+encodeURIComponent(raw.tag_name)};
}

async function discover() {
  try {
    const r=await fetch('https://api.github.com/'+endpoint,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4500),headers:{Accept:'application/vnd.github+json','User-Agent':'OpenResearch-Dictation'}});
    if(r.ok){const outcome=normalize(await r.json());if(outcome)return outcome;}
  } catch {}
  return {version,releases,unavailable:true};
}

export function checkRelease() {
  if(cache && Date.now()-cache.at<60_000)return Promise.resolve(cache.result);
  if(!inFlight)inFlight=discover().then(result=>{cache={at:Date.now(),result};return result;}).finally(()=>{inFlight=undefined;});
  return inFlight;
}
