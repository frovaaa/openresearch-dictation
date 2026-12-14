import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, verify } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { compareVersions, repository } from './release-check.mjs';

const run=promisify(execFile);
const key=await fs.readFile(new URL('release-public-key.pem',import.meta.url));
export const bundleName='OpenResearch-Dictation-macOS-arm64.zip';
const cap=32*1024*1024;
const tagPattern=/^v(\d+\.\d+\.\d+)$/;
const prefix='OpenResearch Dictation/';

async function download(url,max) {
  for(let jumps=0;jumps<5;jumps++){
    const u=new URL(url);
    if(u.protocol!=='https:'||u.port||u.username||u.password||
       !['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com'].includes(u.hostname))
      throw Error('Unexpected GitHub download URL.');
    const res=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(45_000)});
    if([301,302,303,307,308].includes(res.status)){
      await res.body?.cancel();
      url=new URL(res.headers.get('location')||'',u).href;continue;
    }
    if(!res.ok || !res.body){await res.body?.cancel();throw Error('Release download unavailable.');}
    if(Number(res.headers.get('content-length'))>max){await res.body.cancel();throw Error('Release file too large.');}
    let size=0;const chunks=[];
    for await(const chunk of res.body){
      size+=chunk.length;if(size>max)throw Error('Release file too large.');chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  throw Error('Too many download redirects.');
}
export function verifyManifest(contents,signature) {
  if(signature.length!==64 || !verify(null,contents,key,signature))throw Error('Update signature did not match.');
  const m=JSON.parse(contents.toString('utf8'));
  if(m.schema!==1||m.repository!==repository||m.asset!==bundleName||
    !tagPattern.test('v'+m.version)||!Number.isSafeInteger(m.bytes)||m.bytes<=0||m.bytes>cap||
    !/^[0-9a-f]{64}$/.test(m.sha256))throw Error('Invalid signed release metadata.');
  return m;
}
function verifyBundle(m,zip){
  if(zip.length!==m.bytes || createHash('sha256').update(zip).digest('hex')!==m.sha256)
    throw Error('Update contents did not match the signed checksum.');
}
export async function stageUpdate(dir, tag, installed){
  const next=tagPattern.exec(tag)?.[1];
  if(!next||compareVersions(next,installed)<=0)throw Error('Update version is not newer.');
  const base='https://github.com/'+repository+'/releases/download/'+tag+'/';
  const [manifest,signature]=await Promise.all([
    download(base+'update-manifest.json',16_384),download(base+'update-manifest.ed25519',256)
  ]);
  const meta=verifyManifest(manifest,signature);
  if(meta.version!==next)throw Error('Signed version does not match this release.');
  const zip=await download(base+bundleName,meta.bytes);
  verifyBundle(meta,zip);
  await fs.mkdir(dir,{recursive:true,mode:0o700});
  const tmp=await fs.mkdtemp(path.join(dir,'staging-'));
  try {
    await Promise.all([
      fs.writeFile(path.join(tmp,'manifest.json'),manifest,{mode:0o600}),
      fs.writeFile(path.join(tmp,'manifest.sig'),signature,{mode:0o600}),
      fs.writeFile(path.join(tmp,'bundle.zip'),zip,{mode:0o600})
    ]);
    const dest=path.join(dir,'pending-'+next);
    try{await fs.rename(tmp,dest);}catch(e){if(!['ENOTEMPTY','EEXIST'].includes(e.code))throw e;}
  } finally {await fs.rm(tmp,{recursive:true,force:true});}
  return next;
}
export async function pendingUpdate(dir,installed){
  const entries=await fs.readdir(dir,{withFileTypes:true}).catch(()=>[]);
  const sorted=entries.filter(x=>x.isDirectory()&&/^pending-\d+\.\d+\.\d+$/.test(x.name))
    .map(x=>x.name.slice(8)).filter(x=>compareVersions(x,installed)>0).sort((a,b)=>compareVersions(b,a));
  for(const version of sorted){
    const root=path.join(dir,'pending-'+version);
    try{
      const [m,s,zip]=await Promise.all(['manifest.json','manifest.sig','bundle.zip'].map(f=>fs.readFile(path.join(root,f))));
      const meta=verifyManifest(m,s);if(meta.version!==version)continue;verifyBundle(meta,zip);
      return {version,zip:path.join(root,'bundle.zip')};
    }catch{}
  }
  return null;
}
export async function unpackUpdate(dir,entry){
  const tmp=await fs.mkdtemp(path.join(dir,'app-'));
  try{
    const {stdout}=await run('/usr/bin/unzip',['-Z1',entry.zip],{timeout:10_000,maxBuffer:65536});
    const files=stdout.trimEnd().split('\n').filter(x=>!x.endsWith('/'));
    if(files.length>500||new Set(files).size!==files.length)throw Error('Invalid archive entries.');
    for(const member of files){
      const local=member.slice(prefix.length);
      if(!member.startsWith(prefix)||!local.split("/").every(s=>s===".gitignore"||/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,100}$/.test(s)))
        throw Error('Unsafe archive path.');
      const dest=path.join(tmp,local);
      await fs.mkdir(path.dirname(dest),{recursive:true});
      const {stdout:body}=await run('/usr/bin/unzip',['-p',entry.zip,member],{encoding:'buffer',timeout:10_000,maxBuffer:cap});
      await fs.writeFile(dest,body,{mode:local==='vendor/or-dictation-worker'?0o755:0o644,flag:'wx'});
    }
    const found=JSON.parse(await fs.readFile(path.join(tmp,'release-version.json'),'utf8')).version;
    if(found!==entry.version)throw Error('Extracted version did not match.');
    return tmp;
  }catch(e){await fs.rm(tmp,{recursive:true,force:true});throw e;}
}
export async function autoEnabled(dir){
  return Boolean(dir)&&(await fs.readFile(path.join(dir,'auto-opt-in'),'utf8').catch(()=>''))==='on';
}
export async function setAuto(dir,on){
  await fs.mkdir(dir,{recursive:true,mode:0o700});
  if(on)await fs.writeFile(path.join(dir,'auto-opt-in'),'on',{mode:0o600});
  else await fs.rm(path.join(dir,'auto-opt-in'),{force:true});
}
