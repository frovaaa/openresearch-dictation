import http from 'node:http';
import { createWarmWorker } from './warm-worker.mjs';
import { checkRelease, compareVersions, repository, version as addonVersion } from './release-check.mjs';
import { pendingUpdate, stageUpdate } from './signed-update.mjs';
import { createRestartGuard } from './restart-guard.mjs';
import { updatePrefs,setUpdatePreference,reserveDaily,rememberRelease } from './update-preferences.mjs';
import { readFile, mkdtemp, writeFile, rm, access, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { tmpdir, homedir } from 'node:os';
import { constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const run = promisify(execFile);
const port = Number(process.env.OR_PREVIEW_PORT || 4793);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Invalid preview port");
const iconPath='/openresearch-touch-v2.png';
const tabIconPath='/openresearch-favicon-v1.png';
const tabIcon=await readFile(new URL('assets/openresearch-triangle-48.png',import.meta.url));
const homeIcon=await readFile(new URL('assets/openresearch-triangle-180.png',import.meta.url));
const upstreamHost = '127.0.0.1:4792';
// The HTTPS instance is a separate, loopback-only process behind Tailscale Serve.
const identityFile = process.env.OR_PREVIEW_TAILSCALE_CONFIG;
const remote = identityFile ? JSON.parse(await readFile(identityFile,'utf8')) : null;
if (remote && (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+\.ts\.net:\d{1,5}$/.test(remote.authority)
    || !/^[^\s,@]+@[^\s,@]+$/.test(remote.owner))) throw Error('Invalid Tailscale access configuration');
const publicOrigin = remote ? 'https://' + remote.authority : null;
const updateDir=typeof process.send==='function' ? process.env.OR_UPDATE_DIR : undefined;
// Use the original install folder on both preview ports, even after activation
// of a side-by-side signed release.
const prefsRoot=path.join(path.dirname(process.env.OR_SETUP_PATH ||
  fileURLToPath(new URL('setup-handy.sh',import.meta.url))),'.local');
const restartSupported=Boolean(updateDir&&process.env.OR_PREVIEW_RESTART==='1');
const restartGuard=createRestartGuard();
const releases='https://github.com/'+repository+'/releases';
let downloadTask;
async function choices(){
  const x=await updatePrefs(prefsRoot,updateDir);
  return {dailyCheck:x.daily,autoInstall:x.install,autoSupported:Boolean(updateDir),restartSupported,prefsInitialized:x.initialized};
}
async function updateState(){
  return {...await choices(),queued:updateDir?(await pendingUpdate(updateDir,addonVersion))?.version ?? null:null};
}
function fromCached(x){
  const tag=x?.tag;
  if(typeof tag!=='string'||!/^v?\d+\.\d+\.\d+$/.test(tag))return null;
  const latest=tag.replace(/^v/,'');
  return {version:addonVersion,latest,update:compareVersions(latest,addonVersion)>0,
    releases,releaseUrl:releases+'/tag/'+tag};
}
async function checkAddOn(daily,manualInstall=false){
  let result;
  if(daily){
    const {run,snapshot}=await reserveDaily(prefsRoot,updateDir);
    if(!snapshot.daily)return {skipped:true,...await updateState()};
    if(!run)result=fromCached(snapshot.lastRelease) || {skipped:true};
  }
  if(!result){
    result=await checkRelease();
    if(result.latest) await rememberRelease(prefsRoot,updateDir,{tag:new URL(result.releaseUrl).pathname.split('/').at(-1)});
  }
  if(!result.update||!updateDir||(!manualInstall&&!(await choices()).autoInstall))return {...result,...await updateState()};
  const queued=(await pendingUpdate(updateDir,addonVersion))?.version;
  if(queued!==result.latest){
    try {
      if(!downloadTask){
        const tag=new URL(result.releaseUrl).pathname.split('/').at(-1);
        downloadTask=stageUpdate(updateDir,decodeURIComponent(tag),addonVersion).finally(()=>{downloadTask=undefined;});
      }
      await downloadTask;
    }catch{
      return {...result,...await updateState(),autoError:'The signed update could not be prepared. The installed version is unchanged.'};
    }
  }
  return {...result,...await updateState()};
}
function restartIfIdle(){
  if(!restartGuard.requested)return;
  const version=restartGuard.take(occupied);
  if(version)process.send?.({type:'restart-for-update',version});
}
if(restartSupported){
  const poll=setInterval(restartIfIdle,1000);
  poll.unref();
}
const token = randomBytes(24).toString('hex');
const script = (await readFile(new URL('dictation.js',import.meta.url),'utf8')).replace('__PREVIEW_TOKEN__',token);
const handy = process.env.OR_HANDY_APP_PATH ? path.join(process.env.OR_HANDY_APP_PATH,'Contents','MacOS','Handy') : fileURLToPath(new URL('vendor/Handy.app/Contents/MacOS/Handy',import.meta.url));
const model = 'handy-computer/parakeet-tdt-0.6b-v3-gguf/parakeet-tdt-0.6b-v3-Q8_0.gguf';
const modelFile = path.join(homedir(),'Library','Application Support','com.pais.handy','models',model.split('/').at(-1));
const warmExecutable = fileURLToPath(new URL('vendor/or-dictation-worker', import.meta.url));
const warmWorker = createWarmWorker(warmExecutable, modelFile);
const availableWarm = () => access(warmExecutable, constants.X_OK).then(() => true, () => false);
let warmGeneration = 0;
for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
  process.on(signal, () => { warmWorker.release({ abort: true }); process.exit(code); });
}
const setupFile = process.env.OR_SETUP_PATH || fileURLToPath(new URL('setup-handy.sh',import.meta.url));
const shellQuote = value => "'" + value.replaceAll("'", "'\\''") + "'";
const relativeSetup = path.relative(homedir(), setupFile);
const setupCommand = 'bash ' + (!relativeSetup.startsWith('..') && !path.isAbsolute(relativeSetup)
  ? '"$HOME"/' + shellQuote(relativeSetup) : shellQuote(setupFile));
async function readiness() {
  const executable=async f=>access(f,constants.X_OK).then(()=>true,()=>false);
  const ffmpegs=['/opt/local/bin/ffmpeg','/opt/homebrew/bin/ffmpeg','/usr/local/bin/ffmpeg'];
  const [hasHandy,hasModel,available]=await Promise.all([
    executable(handy),stat(modelFile).then(s=>s.isFile()&&s.size>700_000_000,()=>false),
    Promise.all(ffmpegs.map(executable))
  ]);
  const ffmpeg=ffmpegs[available.indexOf(true)];
  const missing=[!hasHandy&&'Handy runtime',!hasModel&&'Parakeet model',!ffmpeg&&'ffmpeg'].filter(Boolean);
  return {ready:!missing.length,missing,setupCommand,ffmpeg};
}
async function publicStatus({ready,missing,setupCommand}) {return {ready,missing,setupCommand,addonVersion,...await choices(),modelLabel:'Parakeet TDT 0.6B v3 · Q8',modelState:warmWorker.state()==='loading'?'loading':occupied?'transcribing':warmWorker.state(),warmAvailable:ready && await availableWarm()};}
const limit = 8 * 1024 * 1024;
let occupied = false;
const hostOK = req => remote
  ? req.headers.host === remote.authority && req.headers['x-forwarded-proto'] === 'https' &&
    req.headers['tailscale-user-login'] === remote.owner
  : ['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host);
const same = req => req.headers.origin === (publicOrigin || 'http://' + req.headers.host);
const crossSiteOK = req => req.headers['sec-fetch-site']!=='cross-site' ||
  (remote && req.method==='GET' && (
    (req.url==='/' && req.headers['sec-fetch-mode']==='navigate' && req.headers['sec-fetch-dest']==='document') ||
    req.url===iconPath || req.url===tabIconPath || req.url==='/apple-touch-icon.png'));
function json(res, status, data) {
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify(data));
}
function headers(req) {
  const h = {...req.headers, host:upstreamHost,'accept-encoding':'identity'};
  if (h.origin) h.origin = 'http://' + upstreamHost;
  delete h['x-preview-token'];
  if (remote) {
    for (const k of Object.keys(h))
      if (k === 'forwarded' || k.startsWith('x-forwarded-') || k.startsWith('tailscale-')) delete h[k];
  }
  delete h['x-preview-warm'];
  delete h['x-preview-auto'];
  delete h['x-preview-check'];
  delete h['x-preview-capture'];
  delete h['x-preview-capture-id'];
  delete h['x-preview-update-setting'];
  delete h['if-none-match'];
  delete h['if-modified-since'];
  return h;
}
async function transcribe(req,res) {
  if (req.method!=='POST' || !same(req) || req.headers['x-preview-token']!==token)
    return json(res,403,{error:'Open the preview directly.'});
  if (!/^(audio\/(mp4|x-m4a|webm|ogg|mpeg|wav|x-wav)|video\/(webm|mp4))(?:;|$)/i.test(req.headers['content-type']||''))
    return json(res,415,{error:'Audio format not supported.'});
  if(restartGuard.requested&&!restartGuard.capture('renew',req.headers['x-preview-capture-id']))
    return json(res,409,{error:'The add-on is restarting. Refresh before recording again.'});
  if (occupied) return json(res,429,{error:'Handy is finishing another recording.'});
  if (Number(req.headers['content-length']) > limit) return json(res,413,{error:'Recording is too large.'});
  occupied = true;
  const generation = warmGeneration;
  const arrived = performance.now();
  let dir;
  try {
    const state=await readiness();
    if (!state.ready) return json(res,503,{error:'Set up Handy on the host Mac first.',...await publicStatus(state)});
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) { json(res,413,{error:'Recording is too large.'}); return; }
      chunks.push(chunk);
    }
    if (!size) return json(res,400,{error:'No audio was recorded.'});
    const received = performance.now();
    dir = await mkdtemp(path.join(tmpdir(),'or-dictation-'));
    const input=path.join(dir,'clip'), wav=path.join(dir,'clip.wav');
    await writeFile(input,Buffer.concat(chunks),{mode:0o600});
    await run(state.ffmpeg,['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',input,'-vn','-t','60','-ar','16000','-ac','1','-c:a','pcm_s16le',wav],{timeout:12000});
    const start=performance.now();
    let text, loadMs = null, backend = 'handy';
    const warmMode=req.headers['x-preview-warm'];
    if ((warmMode === '1' || warmMode === 'idle' || warmMode === 'always') && await availableWarm() && generation === warmGeneration) {
      try {
        const result = await warmWorker.transcribe(wav, warmMode === 'always' ? 'always' : 'idle');
        text = result.text;
        loadMs = result.loadMs;
        backend = result.reused ? 'warm' : 'warm-start';
      } catch {
        backend = 'handy-fallback';
      }
    }
    if (text === undefined) {
      const {stdout}=await run(handy,['--transcribe-file',wav,'--model',model,'--json'],{timeout:60000,maxBuffer:1024*1024});
      const raw=stdout.trim();
      const result=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));
      text=String(result.text ?? result.transcript ?? '').trim();
    }
    if (!text) return json(res,422,{error:'No speech detected. Try a short sentence.'});
    const end=performance.now();
    return json(res,200,{text,backend,seconds:Math.round((end-start)/100)/10,timing:{
      receiveMs:Math.round(received-arrived),
      prepareMs:Math.round(start-received),
      transcribeMs:Math.round(end-start),
      macMs:Math.round(end-received),
      loadMs
    }});
  } catch (e) {
    console.error('Transcription failed:',e.code || e.name);
    if (!res.headersSent) json(res,502,{error:'Handy could not transcribe this recording.'});
  } finally {
    if (dir) await rm(dir,{recursive:true,force:true}).catch(()=>{});
    occupied=false;
  }
}
const server=http.createServer((req,res)=>{
  if (!hostOK(req) || (req.headers.origin && !same(req)) || !crossSiteOK(req))
    return json(res,403,{error:remote ? 'Open with the approved Tailscale account.' : 'This preview accepts only local requests.'});
  if (!['GET','HEAD','OPTIONS'].includes(req.method) && !same(req))
    return json(res,403,{error:'Same-origin request required.'});
  if (!req.url?.startsWith('/') || req.url.startsWith('//')) return json(res,400,{error:'Invalid path.'});
  if ((req.url===tabIconPath || req.url===iconPath || req.url==='/apple-touch-icon.png') && ['GET','HEAD'].includes(req.method)) {
    const icon=req.url===tabIconPath?tabIcon:homeIcon;
    res.writeHead(200,{'content-type':'image/png','content-length':icon.length,
      'cache-control':'private, max-age=3600','x-content-type-options':'nosniff'});
    return res.end(req.method==='HEAD' ? undefined : icon);
  }
  if (req.url==='/__handy/status' && req.method==='GET') {
    if (req.headers['x-preview-token']!==token) return json(res,403,{error:'Open the preview directly.'});
    void readiness().then(publicStatus).then(s=>json(res,200,s),()=>json(res,500,{error:'Could not check the Mac setup.'}));
    return;
  }
  if (req.url==='/__handy/check-update' && req.method==='POST') {
    if (!same(req) || req.headers['x-preview-token']!==token)
      return json(res,403,{error:'Open the preview directly.'});
    const kind=req.headers['x-preview-check'];
    if(kind==='install'&&!restartSupported)
      return json(res,409,{error:'Install the new launcher once to use manual install and restart.'});
    void checkAddOn(kind==='daily',kind==='install').then(result=>json(res,200,result),()=>json(res,502,{error:'Could not check GitHub.'}));
    return;
  }
  if (req.url==='/__handy/capture' && req.method==='POST') {
    if (!same(req) || req.headers['x-preview-token']!==token)
      return json(res,403,{error:'Open the preview directly.'});
    const id=req.headers['x-preview-capture-id'], action=req.headers['x-preview-capture'];
    if(typeof id!=='string'||!(/^[a-f0-9-]{36}$/).test(id)||!['start','renew','end'].includes(action))
      return json(res,400,{error:'Invalid recording reservation.'});
    if(!restartGuard.capture(action,id))
      return json(res,409,{error:'The add-on is restarting, or the recording expired. Refresh and try again.'});
    return json(res,200,{ok:true});
  }
  if (req.url==='/__handy/restart-update' && req.method==='POST') {
    if (!same(req) || req.headers['x-preview-token']!==token)
      return json(res,403,{error:'Open the preview directly.'});
    if(!restartSupported)return json(res,409,{error:'Restart the add-on on the Mac to install this update.'});
    void pendingUpdate(updateDir,addonVersion).then(entry=>{
      if(!entry)return json(res,409,{error:'No verified update is ready. Check for updates first.'});
      const version=restartGuard.request(entry.version);
      json(res,202,{version});
    },()=>json(res,500,{error:'Could not verify the staged update.'}));
    return;
  }
  if (req.url==='/__handy/auto-update' && req.method==='POST') {
    if (!same(req) || req.headers['x-preview-token']!==token)
      return json(res,403,{error:'Open the preview directly.'});
    const kind=req.headers['x-preview-update-setting']||'install';
    const enabled=req.headers['x-preview-auto'];
    if(!['daily','install','migrate'].includes(kind)||!['on','off'].includes(enabled)||
      (kind==='migrate'&&enabled!=='on')) return json(res,400,{error:'Invalid update preference.'});
    if(kind==='install'&&!updateDir) return json(res,409,{error:'Start the add-on with its launcher to manage signed updates.'});
    void setUpdatePreference(prefsRoot,updateDir,kind,enabled==='on').then(updateState).then(data=>json(res,200,data),
      ()=>json(res,500,{error:'Could not save the update preference.'}));
    return;
  }
  if (req.url==='/__handy/warm-mode' && req.method==='POST') {
    if (!same(req) || req.headers['x-preview-token']!==token)
      return json(res,403,{error:'Open the preview directly.'});
    const mode=req.headers['x-preview-warm'];
    if (!['off','idle','always'].includes(mode)) return json(res,400,{error:'Invalid mode.'});
    if (mode==='off') warmGeneration++;
    warmWorker.setMode(mode);
    return json(res,200,{mode});
  }
  if (req.url==='/__handy/release' && req.method==='POST') {
    if (!same(req) || req.headers['x-preview-token']!==token)
      return json(res,403,{error:'Open the preview directly.'});
    warmGeneration++;
    warmWorker.release();
    return json(res,200,{released:true});
  }
  if (req.url==='/__handy/transcribe') return void transcribe(req,res);
  if (req.url==='/__handy/button.js' && req.method==='GET') {
    res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store'});
    return res.end(script);
  }
  const p=http.request({hostname:'127.0.0.1',port:4792,path:req.url,method:req.method,headers:headers(req)},r=>{
    const h={...r.headers};
    if (req.method==='GET' && r.statusCode===200 && /^text\/html/i.test(h['content-type']||'')) {
      delete h['content-length']; delete h.etag; delete h['transfer-encoding'];
      h['cache-control']='no-store';
      const chunks=[];
      r.on('data',c=>chunks.push(c));
      r.on('end',()=>{
        let html=Buffer.concat(chunks).toString('utf8');
        html=html.replace(/<link\b(?=[^>]*\brel=["'](?:apple-touch-icon(?:-precomposed)?|(?:shortcut )?icon)["'])[^>]*>/gi,'');
        html=html.replace(/<\/head>/i,
          '<link rel="icon" type="image/png" sizes="48x48" href="'+tabIconPath+'"><link rel="apple-touch-icon" sizes="180x180" href="'+iconPath+'"><meta name="apple-mobile-web-app-title" content="OpenResearch"></head>');
        html=html.replace(/<\/body>/i,'<script defer src="/__handy/button.js"></script></body>');
        res.writeHead(200,h);res.end(html);
      });
    } else { res.writeHead(r.statusCode,h);r.pipe(res); }
  });
  p.on('error',()=>{if(!res.headersSent)json(res,502,{error:'OpenResearch is not running on the Mac.'});else res.destroy();});
  req.pipe(p);
});
server.on('upgrade',(req,socket,head)=>{
  if(!hostOK(req)||!same(req)||!req.url?.startsWith('/')||req.url.startsWith('//')) return socket.destroy();
  const p=http.request({hostname:'127.0.0.1',port:4792,path:req.url,method:req.method,headers:headers(req)});
  p.on('upgrade',(r,up,first)=>{
    socket.write('HTTP/1.1 101 Switching Protocols\r\n'+r.rawHeaders.map((v,i,a)=>i%2?'':v+': '+a[i+1]+'\r\n').join('')+'\r\n');
    if(first.length)socket.write(first);if(head.length)up.write(head);
    up.on('error',()=>socket.destroy());socket.on('error',()=>up.destroy());
    socket.on('close',()=>up.destroy());up.on('close',()=>socket.destroy());
    socket.pipe(up).pipe(socket);
  });
  p.on('response',r=>{r.resume();socket.end('HTTP/1.1 '+r.statusCode+' Rejected\r\nConnection: close\r\n\r\n');});
  p.on('error',()=>socket.destroy());p.end();
});
server.requestTimeout=35000;
server.listen(port,'127.0.0.1',()=>{
  console.log('OpenResearch Handy preview at http://127.0.0.1:'+port);
  process.send?.({type:'ready'});
});
