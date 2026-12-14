import test from 'node:test';
import assert from 'node:assert/strict';
import {createReleaseChecker,repository} from '../release-check.mjs';
const api='https://api.github.com/repos/'+repository+'/releases/latest';
const web='https://github.com/'+repository+'/releases/latest';
const tag='/'+repository+'/releases/tag/v0.1.10';
const redirect=(location=tag)=>new Response(null,{status:302,headers:{location}});

test('use GitHub’s API first when healthy',async()=>{
  const check=createReleaseChecker({installed:'0.1.8',fetcher:async url=>{
    assert.equal(url,api);
    return Response.json({tag_name:'v0.1.10',draft:false,prerelease:false});
  }});
  assert.equal((await check()).source,'api');
});

test('API 403 falls back to the same repository public release; respects rate-limit reset',async()=>{
  let now=1000;
  const calls=[];
  const check=createReleaseChecker({installed:'0.1.8',now:()=>now,fetcher:async (url,options)=>{
    calls.push(url);
    if(url===api)return new Response('rate limited',{status:403,headers:{'x-ratelimit-remaining':'0','x-ratelimit-reset':'1000'}});
    assert.equal(url,web);
    assert.equal(options.redirect,'manual');
    assert.equal(options.method,'HEAD');
    return redirect();
  }});
  const result=await check();
  assert.equal(result.latest,'0.1.10');assert.equal(result.update,true);assert.equal(result.source,'web');
  assert.equal(result.releaseUrl,'https://github.com'+tag);
  now+=61_000;
  await check();
  assert.deepEqual(calls,[api,web,web]);
});

test('timeout or malformed API metadata can still discover a release',async()=>{
  for(const reject of [true,false]){
    const check=createReleaseChecker({fetcher:async url=>{
      if(url===api){
        if(reject)throw new DOMException('timed out','TimeoutError');
        return Response.json({tag_name:'v0.1.11-rc1'});
      }
      return redirect('https://github.com'+tag);
    }});
    assert.equal((await check()).latest,'0.1.10');
  }
});

test('reject unrelated redirects, prereleases, sign-in, and unsafe tagged destinations',async()=>{
  for(const location of ['https://other.example'+tag,'/other/project/releases/tag/v0.1.10','/login',tag+'-rc1',
                          tag+'?token=unknown',tag+'/other','http://github.com'+tag]){
    const calls=[];
    const check=createReleaseChecker({installed:'0.1.8',fetcher:async url=>{
      calls.push(url);
      return url===api?new Response(null,{status:403}):redirect(location);
    }});
    const result=await check();
    assert.equal(result.unavailable,true);
    assert.equal(result.apiStatus,403);
    assert.equal(result.webStatus,302);
    assert.deepEqual(calls,[api,web]);
  }
});

test('public release still blocked reports both response statuses',async()=>{
  const result=await createReleaseChecker({fetcher:async()=> new Response(null,{status:403})})();
  assert.equal(result.unavailable,true);
  assert.equal(result.apiStatus,403);
  assert.equal(result.webStatus,403);
});
