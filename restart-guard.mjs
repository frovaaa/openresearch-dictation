// A recorder lives in the browser, so reserve this listener before opening its
// microphone. A lease outlives the maximum clip, but abandoned tabs expire.
export function createRestartGuard({now=()=>Date.now(), ttl=180_000, maxLeases=32}={}){
  const leases=new Map();
  let requested=null, sent=false;
  const prune=()=>{for(const [id,expires] of leases)if(expires<=now())leases.delete(id);};
  return {
    capture(action,id){
      prune();
      if(action==='end'){leases.delete(id);return true;}
      if(action==='renew'&&!leases.has(id))return false;
      if(action==='start'&&(requested||(!leases.has(id)&&leases.size>=maxLeases)))return false;
      leases.set(id,now()+ttl);return true;
    },
    request(version){if(!requested)requested=version;return requested;},
    get requested(){return requested;},
    take(occupied){
      prune();
      if(!requested||sent||occupied||leases.size)return null;
      sent=true;return requested;
    }
  };
}
