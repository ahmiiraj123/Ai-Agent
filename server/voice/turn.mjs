const supported = new Set([
 'turn:turn.cloudflare.com:3478?transport=udp',
 'turns:turn.cloudflare.com:443?transport=tcp'
]);
export function cloudflareTurn(id,secret,fetcher=fetch){
 if(!/^[a-f0-9]{32}$/.test(id??'')||!secret)return null;
 return async()=>{
  const result=await fetcher('https://rtc.live.cloudflare.com/v1/turn/keys/'+id+'/credentials/generate-ice-servers',{
   method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
   body:JSON.stringify({ttl:2100}),signal:AbortSignal.timeout(4500),redirect:'error'
  });
  if(!result.ok)throw Error('Relay temporarily unavailable');
  const {iceServers}=await result.json();
  const sanitized=(iceServers??[]).flatMap(({urls,username,credential})=>{
   if(typeof username!=='string'||typeof credential!=='string'||username.length>512||credential.length>512)return [];
   const filtered=[].concat(urls??[]).filter(url=>supported.has(url));
   return filtered.length?[{urls:filtered,username,credential}]:[];
  });
  if(!sanitized.some(v=>v.urls.includes('turns:turn.cloudflare.com:443?transport=tcp')))throw Error('Relay unavailable on 443');
  return sanitized;
 };
}
