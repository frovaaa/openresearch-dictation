import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createHash, generateKeyPairSync, randomUUID, sign} from 'node:crypto';
import {spawn, execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {createServer as createHttpServer} from 'node:http';
import {setTimeout as pause} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {createRestartGuard} from '../restart-guard.mjs';

const repo='frovaaa/openresearch-dictation', asset='OpenResearch-Dictation-macOS-arm64.zip';
const source=fileURLToPath(new URL('../',import.meta.url));

test('restart guard waits for recording and transcription, and expires abandoned capture',()=>{
  let t=0;
  const guard=createRestartGuard({now:()=>t,ttl:100});
  assert(guard.capture('start','one'));
  assert(guard.capture('start','two'));
  guard.request('1.2.3');
  assert.equal(guard.take(false),null);
  assert(!guard.capture('start','three'));
  t=80;
  assert(guard.capture('renew','one'));
  guard.capture('end','one');
  assert.equal(guard.take(false),null);
  t=101;
  assert.equal(guard.take(true),null);
  assert.equal(guard.take(false),'1.2.3');
  assert.equal(guard.take(false),null);
});

async function freePort(){
  const s=createServer();
  await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve);});
  const {port}=s.address();
  await new Promise(resolve=>s.close(resolve));
  return port;
}

for(const outcome of ['success','launch-failure','bad-signature','follow-and-restart']){
  test('restart endpoint and signed supervisor: '+outcome,{timeout:18_000},async t=>{
    const base=await fs.mkdtemp(path.join(tmpdir(),'or-restart-test-'));
    t.after(()=>fs.rm(base,{recursive:true,force:true}));
    const updateDir=path.join(base,'queued'), staged=path.join(updateDir,'pending-1.0.1');
    const folder=path.join(base,'fixture','OpenResearch Dictation');
    await fs.mkdir(folder,{recursive:true});
    await fs.mkdir(staged,{recursive:true});
    const modules=['dictation.js','preview.mjs','supervise.mjs','release-check.mjs','signed-update.mjs','restart-guard.mjs','follow-openresearch.mjs','warm-worker.mjs','update-preferences.mjs'];
    for(const name of modules)await fs.copyFile(path.join(source,name),path.join(base,name));
    await fs.cp(path.join(source,'assets'),path.join(base,'assets'),{recursive:true});
    const {publicKey,privateKey}=generateKeyPairSync('ed25519');
    await fs.writeFile(path.join(base,'release-public-key.pem'),publicKey.export({type:'spki',format:'pem'}));
    await fs.writeFile(path.join(base,'release-version.json'),JSON.stringify({repository:repo,version:'1.0.0'}));
    await fs.writeFile(path.join(folder,'release-version.json'),JSON.stringify({repository:repo,version:'1.0.1'}));
    await fs.writeFile(path.join(folder,'preview.mjs'),outcome==='launch-failure'?'process.exit(1);':`
      import http from 'node:http';
      http.createServer((req,res)=>{res.end('verified candidate');})
        .listen(Number(process.env.OR_PREVIEW_PORT),'127.0.0.1',()=>process.send({type:'ready'}));
    `);
    const zipPath=path.join(staged,'bundle.zip');
    execFileSync('/usr/bin/zip',['-qr',zipPath,'OpenResearch Dictation'],{cwd:path.dirname(folder)});
    const zip=await fs.readFile(zipPath);
    const manifest=Buffer.from(JSON.stringify({schema:1,repository:repo,version:'1.0.1',asset,bytes:zip.length,sha256:createHash('sha256').update(zip).digest('hex')}));
    await fs.writeFile(path.join(staged,'manifest.json'),manifest);
    await fs.writeFile(path.join(staged,'manifest.sig'),outcome==='bad-signature'?Buffer.alloc(64):sign(null,manifest,privateKey));
    const port=await freePort(), origin='http://127.0.0.1:'+port;
    const follow=outcome==='follow-and-restart';
    let upstreamReady=true;
    if(follow){
      const upstream=createHttpServer((req,res)=>{res.writeHead(upstreamReady?200:503);res.end();});
      await new Promise((resolve,reject)=>{upstream.once('error',reject);upstream.listen(0,'127.0.0.1',resolve);});
      t.after(()=>new Promise(resolve=>upstream.close(resolve)));
      // Test the real probes against an isolated fixture, never the installed OpenResearch.
      const file=path.join(base,'follow-openresearch.mjs');
      const src=await fs.readFile(file,'utf8');
      await fs.writeFile(file,src.replace('127.0.0.1:4792/','127.0.0.1:'+upstream.address().port+'/')
        .replaceAll('pollMs=1250','pollMs=50').replace('graceMs=5000','graceMs=300'));
    }
    const env={...process.env,OR_PREVIEW_PORT:String(port),OR_UPDATE_DIR:updateDir,OR_FOLLOW_OPENRESEARCH:follow?'1':'0'};
    delete env.OR_PREVIEW_TAILSCALE_CONFIG;
    const proc=spawn(process.execPath,['supervise.mjs'],{cwd:base,env,stdio:['ignore','pipe','pipe']});
    let output='';
    proc.stdout.on('data',b=>{output+=b;});
    proc.stderr.on('data',b=>{output+=b;});
    const exited=new Promise(resolve=>proc.once('exit',resolve));
    t.after(async()=>{proc.kill('SIGTERM');await exited;});
    const eventually=async fn=>{
      for(let i=0;i<70;i++){try{const result=await fn();if(result)return result;}catch{}await pause(85);}
      assert.fail('Expected state not reached. '+output);
    };
    const assetText=()=>fetch(origin+'/__handy/button.js',{signal:AbortSignal.timeout(500)}).then(r=>r.text());
    const getToken=async()=> /const token='([a-f0-9]{48})'/.exec(await assetText())?.[1];
    const token=await eventually(getToken);
    const post=(which,headers={})=>fetch(origin+'/__handy/'+which,{method:'POST',headers:{origin,'x-preview-token':token,...headers},signal:AbortSignal.timeout(1500)});
    assert.equal((await post('restart-update',{'x-preview-token':'wrong'})).status,403);
    const id=randomUUID(), capture=action=>post('capture',{'x-preview-capture':action,'x-preview-capture-id':id});
    assert.equal((await capture('start')).status,200);
    const queued=await post('restart-update');
    if(outcome==='bad-signature'){
      assert.equal(queued.status,409);
      assert.equal(await getToken(),token);
      return;
    }
    assert.equal(queued.status,202);
    await pause(1150);
    assert.equal(await getToken(),token,'Restart cut off a recording with an active lease');
    assert.equal((await capture('end')).status,200);
    if(outcome==='success'||follow){
      await eventually(async()=> (await assetText())==='verified candidate');
      const marker=await eventually(()=>fs.readFile(path.join(updateDir,'active.json'),'utf8'));
      assert.equal(JSON.parse(marker).version,'1.0.1');
      if(follow){
        upstreamReady=false;
        await eventually(async()=>{try{await assetText();return false;}catch{return true;}});
        assert.match(output,/Stopping dictation until it reopens/);
        assert.equal(proc.exitCode,null,'The launcher must stay alive during the outage');
        upstreamReady=true;
        await eventually(async()=> (await assetText())==='verified candidate');
        assert.equal(JSON.parse(await fs.readFile(path.join(updateDir,'active.json'),'utf8')).version,'1.0.1');
      }
    }else{
      await eventually(async()=>{const current=await getToken();return current&&current!==token;});
      assert.match(output,/Update would not start. Returning to 1.0.0/);
      await assert.rejects(fs.access(path.join(updateDir,'active.json')));
    }
    await assert.rejects(fs.access(path.join(updateDir,'auto-opt-in')));
  });
}
