import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const filename='update-preferences.json';
const defaults={daily:false,install:false,lastCheck:0,lastRelease:null,initialized:false};
export async function updatePrefs(root,includeDir) {
  if(!root)return defaults;
  try{
    const x=JSON.parse(await fs.readFile(path.join(root,filename),'utf8'));
    return {daily:x.daily===true||x.install===true,install:x.install===true,
      lastCheck:Number(x.lastCheck)||0,lastRelease:x.lastRelease||null,initialized:true};
  }catch(e){if(e.code!=='ENOENT')throw e;}
  // v0.1.6 stored install opt-in separately for each port. Preserve positive
  // consent on the same installation until a host-wide preference is saved.
  const dirs=await legacyDirs(root,includeDir);
  const old=(await Promise.all(dirs.map(d=>fs.readFile(path.join(d,'auto-opt-in'),'utf8').catch(()=>'')))).includes('on');
  return {...defaults,daily:old,install:old};
}
async function legacyDirs(root,includeDir){
  const names=await fs.readdir(root,{withFileTypes:true}).catch(()=>[]);
  return [...new Set([includeDir,...names.filter(e=>e.isDirectory()&&/^updates-\d+$/.test(e.name)).map(e=>path.join(root,e.name))].filter(Boolean))];
}
async function transaction(root,includeDir,fn){
  await fs.mkdir(root,{recursive:true,mode:0o700});
  const lock=path.join(root,'.update-prefs-lock');
  for(let retry=0;;retry++){
    try{await fs.mkdir(lock,{mode:0o700});break;}
    catch(e){
      if(e.code!=='EEXIST'||retry>=55)throw e;
      const info=await fs.stat(lock).catch(()=>null);
      if(info&&Date.now()-info.mtimeMs>20_000)await fs.rmdir(lock).catch(()=>{});
      await delay(40);
    }
  }
  try{
    const state=await updatePrefs(root,includeDir);
    const result=await fn(state);
    if(result===null)return state;
    const tmp=path.join(root,'.update-prefs-'+randomBytes(8).toString('hex'));
    try{
      await fs.writeFile(tmp,JSON.stringify(result),{mode:0o600,flag:'wx'});
      await fs.rename(tmp,path.join(root,filename));
    }finally{await fs.rm(tmp,{force:true});}
    return result;
  }finally{await fs.rmdir(lock).catch(()=>{});}
}
export async function setUpdatePreference(root,includeDir,kind,on){
  if(!['daily','install','migrate'].includes(kind))throw Error('Unsupported preference.');
  return transaction(root,includeDir,async state=>{
    if(kind==='migrate'&&state.initialized)return null;
    const next={...state,initialized:true};
    if(kind==='install'){next.install=on;if(on)next.daily=true;}
    else {next.daily=on;if(!on)next.install=false;}
    if(next.daily&&!state.daily)next.lastCheck=0;
    // Mirror the installer marker for v0.1.3–v0.1.6 supervisors. Their
    // launched preview can update even though the original launcher is fixed.
    for(const dir of await legacyDirs(root,includeDir)){
      const marker=path.join(dir,'auto-opt-in');
      if(next.install){
        await fs.mkdir(dir,{recursive:true,mode:0o700});
        await fs.writeFile(marker,'on',{mode:0o600});
      }else await fs.rm(marker,{force:true});
    }
    return next;
  });
}
export async function reserveDaily(root,includeDir,now=Date.now()){
  let run=false;
  const snapshot=await transaction(root,includeDir,state=>{
    if(!state.daily||now-state.lastCheck<86_400_000)return null;
    run=true;
    return {...state,lastCheck:now,initialized:true};
  });
  return {run,snapshot};
}
export async function rememberRelease(root,includeDir,latest){
  if(!latest||!/^v?\d+\.\d+\.\d+$/.test(latest.tag))return;
  return transaction(root,includeDir,state=>({...state,lastRelease:latest,initialized:true}));
}
