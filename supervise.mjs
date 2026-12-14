import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fork } from 'node:child_process';
import { autoEnabled,pendingUpdate,unpackUpdate } from './signed-update.mjs';
import { setTimeout as delay } from 'node:timers/promises';
import { waitForOpenResearch,waitForOpenResearchOutage } from './follow-openresearch.mjs';
import { compareVersions,version as baseVersion } from './release-check.mjs';

const base=fileURLToPath(new URL('.',import.meta.url));
const dir=process.env.OR_UPDATE_DIR || path.join(base,'.local','updates-'+(process.env.OR_PREVIEW_PORT||'4793'));
const marker=path.join(dir,'active.json');
const follow=process.env.OR_FOLLOW_OPENRESEARCH==='1';
let proc, stopping=false, restartVersion=null;
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{
  stopping=true;proc?.kill('SIGTERM');if(!proc)process.exit(0);
});
async function current(){
  try{
    const m=JSON.parse(await fs.readFile(marker,'utf8'));
    if(!/^app-[A-Za-z0-9]+$/.test(m.folder)||!/^\d+\.\d+\.\d+$/.test(m.version)||compareVersions(m.version,baseVersion)<0)return null;
    const location=path.join(dir,m.folder);
    const descriptor=JSON.parse(await fs.readFile(path.join(location,'release-version.json'),'utf8'));
    if(descriptor.version!==m.version)return null;
    return {location,version:m.version};
  }catch{return null;}
}
function tryStart(location){
  let launched=false, dead=false;
  const env={...process.env,OR_UPDATE_DIR:dir,OR_PREVIEW_RESTART:'1',OR_HANDY_APP_PATH:path.join(base,'vendor','Handy.app'),
    OR_SETUP_PATH:path.join(base,'setup-handy.sh')};
  const child=proc=fork(path.join(location,'preview.mjs'),[],{env,stdio:['ignore','inherit','inherit','ipc']});
  const exited=new Promise(resolve=>{child.once('error',()=>{dead=true;resolve(1);});child.once('exit',code=>{dead=true;resolve(code??1);});});
  const ready=new Promise(resolve=>{
    const timer=setTimeout(()=>{child.kill('SIGTERM');resolve(false);},6000);
    const done=ready=>{clearTimeout(timer);resolve(ready);};
    child.once('error',()=>done(false));
    child.once('exit',()=>done(false));
    child.on('message',m=>{
      if(m?.type==='ready'&&!launched&&!dead){launched=true;done(true);return;}
      if(launched&&!dead&&!stopping&&m?.type==='restart-for-update'&&typeof m.version==='string'&&/^\d+\.\d+\.\d+$/.test(m.version)){
        restartVersion=m.version;
        child.kill('SIGTERM');
      }
    });
  });
  if(follow){
    const monitor=new AbortController();
    void exited.then(()=>monitor.abort());
    void ready.then(async ok=>{
      if(ok && await waitForOpenResearchOutage({signal:monitor.signal}) && !dead && !stopping && !restartVersion){
        console.log('OpenResearch is unavailable. Stopping dictation until it reopens.');
        child.kill('SIGTERM');
      }
    }).catch(()=>console.error('Could not monitor the OpenResearch backend.'));
  }
  return {ready,exited};
}
async function runOnce(){
  const fallback=(await current()) || {location:base,version:baseVersion};
  const requested=restartVersion;
  restartVersion=null;
  if(requested || await autoEnabled(dir)){
    const pending=await pendingUpdate(dir,fallback.version);
    const entry=pending&&(!requested||pending.version===requested)?pending:null;
    if(entry&&!stopping){
      let candidate;
      try{candidate=await unpackUpdate(dir,entry);}catch{console.error('Could not unpack the verified update. Keeping the installed version.');}
      if(candidate&&!stopping){
        const trial=tryStart(candidate);
        if(await trial.ready && !stopping){
          try{
            const tmp=marker+'.'+process.pid;
            await fs.writeFile(tmp,JSON.stringify({folder:path.basename(candidate),version:entry.version}),{mode:0o600});
            await fs.rename(tmp,marker);
            console.log('Switched to signed dictation update '+entry.version);
          }catch{console.error('Update started but could not be saved for future launches.');}
          return await trial.exited;
        }
        await trial.exited;
        await fs.rm(candidate,{recursive:true,force:true});
        console.error('Update would not start. Returning to '+fallback.version+'.');
      }
    }
  }
  if(stopping)return 0;
  const previous=tryStart(fallback.location);
  if(!await previous.ready&&!stopping&&fallback.location!==base){
    await previous.exited;
    await fs.rm(marker,{force:true});
    const original=tryStart(base);
    await original.ready;return await original.exited;
  }
  return await previous.exited;

}
let code=0;
do {
  if(follow&&!await waitForOpenResearch({stopped:()=>stopping,
    onWaiting:()=>console.log('Waiting for the OpenResearch backend before launching dictation.')}))break;
  if(stopping)break;
  code=await runOnce();
  proc=undefined;
  // A normal user-installed LaunchAgent can stay available without keeping the
  // speech model warm or opening the desktop app. Pause on errors/port conflicts.
  if(follow&&!restartVersion&&!stopping)await delay(1800);
} while((follow||restartVersion)&&!stopping);
process.exit(stopping?0:code);
