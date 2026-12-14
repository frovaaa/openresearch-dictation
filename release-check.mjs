import { readFile } from 'node:fs/promises';

export const {version, repository} = JSON.parse(await readFile(new URL('release-version.json',import.meta.url),'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[\w.-]+\/[\w.-]+$/.test(repository)) throw Error('Invalid release metadata');
const releases = 'https://github.com/'+repository+'/releases';
const endpoint = 'https://api.github.com/repos/'+repository+'/releases/latest';
const webLatest = releases+'/latest';
const tagPath = new URL(releases).pathname+'/tag/';

export function compareVersions(a,b) {
  const x=a.split('.').map(Number), y=b.split('.').map(Number);
  return (x[0]-y[0]) || (x[1]-y[1]) || (x[2]-y[2]) || 0;
}

function outcome(tag,installed,source) {
  const match=/^v?(\d+\.\d+\.\d+)$/.exec(tag||'');
  if(!match)return null;
  const latest=match[1];
  return {version:installed,latest,update:compareVersions(latest,installed)>0,
    releases,releaseUrl:releases+'/tag/'+encodeURIComponent(tag),source};
}

function tagFromRedirect(location) {
  if(!location)return null;
  const url=new URL(location,webLatest);
  if(url.origin!=='https://github.com'||url.username||url.password||url.search||url.hash||
     !url.pathname.startsWith(tagPath))return null;
  // The redirect is discovery only. Never fetch arbitrary locations and never
  // accept HTML or metadata as authorization to install an unsigned bundle.
  return url.pathname.slice(tagPath.length);
}

export function createReleaseChecker({fetcher=globalThis.fetch,now=Date.now,installed=version}={}){
  let cache,inFlight,apiRetryAt=0;

  async function discover() {
    let apiStatus=null, webStatus=null;
    if(now()>=apiRetryAt){
      try {
        const r=await fetcher(endpoint,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4500),
          headers:{Accept:'application/vnd.github+json','User-Agent':'OpenResearch-Dictation'}});
        apiStatus=r.status;
        if(r.ok){
          const json=await r.json();
          const found=!json.draft&&!json.prerelease&&outcome(json.tag_name,installed,'api');
          if(found)return found;
        }else{
          const wait=r.headers.get('retry-after'), reset=r.headers.get('x-ratelimit-reset');
          if((r.status===403||r.status===429)&&wait&&/^\d+$/.test(wait))
            apiRetryAt=Math.max(apiRetryAt,now()+Number(wait)*1000);
          if((r.status===403||r.status===429)&&r.headers.get('x-ratelimit-remaining')==='0'&&reset&&/^\d+$/.test(reset))
            apiRetryAt=Math.max(apiRetryAt,Number(reset)*1000);
          if(r.status===429)apiRetryAt=Math.max(apiRetryAt,now()+60_000);
          await r.body?.cancel();
        }
      }catch{}
    }
    try{
      const r=await fetcher(webLatest,{method:'HEAD',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(4500),
        headers:{'User-Agent':'OpenResearch-Dictation'}});
      webStatus=r.status;
      if([301,302,303,307,308].includes(r.status)){
        const found=outcome(tagFromRedirect(r.headers.get('location')),installed,'web');
        if(found)return found;
      }
    }catch{}
    return {version:installed,releases,unavailable:true,apiStatus,webStatus};
  }

  return function check(){
    const ttl=cache?.result.unavailable?15_000:60_000;
    if(cache&&now()-cache.at<ttl)return Promise.resolve(cache.result);
    if(!inFlight)inFlight=discover().then(result=>{cache={at:now(),result};return result;}).finally(()=>{inFlight=undefined;});
    return inFlight;
  };
}

export const checkRelease = createReleaseChecker();
