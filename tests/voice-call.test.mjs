import test from 'node:test';
import assert from 'node:assert/strict';
import {randomToken,seal,open} from '../public/call-crypto.mjs';
import {createHandler} from '../server/voice/handler.mjs';
const app='https://ai-agent-preview.pages.dev', room='12345678-1234-4234-8234-123456789012';
test('signaling is opaque and authenticated to room and direction',async()=>{
 const key=randomToken(), offer={type:'offer',sdp:'v=0\r\nprivate signaling'};
 const encrypted=await seal(key,room,'offer',offer);
 assert.ok(!encrypted.includes('signaling'));
 assert.deepEqual(await open(key,room,'offer',encrypted),offer);
 await assert.rejects(open(key,room,'answer',encrypted));
 await assert.rejects(open(randomToken(),room,'offer',encrypted));
});
test('only the intended origin and bounded tokenized requests reach storage',async()=>{
 const calls=[];
 const handler=createHandler(async (action,p)=>{calls.push({action,p});return {ok:true};});
 const post=(origin,data)=>handler(new Request('https://neon.example/voice',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)}));
 assert.equal((await post('https://other.test',{action:'read',room,token:randomToken()})).status,403);
 assert.equal((await post(app,{action:'join',room,token:'short',guest:randomToken(),signal:'x'.repeat(24)})).status,400);
 assert.equal((await post(app,{action:'read',room,token:randomToken(),signal:'x'.repeat(24000)})).status,413);
 const token=randomToken(),invite=randomToken(),signal=await seal(randomToken(),room,'offer',{type:'offer',sdp:'v=0'});
 assert.equal((await post(app,{action:'start',room,token,invite,signal})).status,200);
 assert.equal(calls.length,1);
 assert.notEqual(calls[0].p.token,token);
 assert.equal(calls[0].p.signal,signal);
});
test('peer setup uses both Cloudflare STUN ports and waits for useful gathering',async()=>{
 const {iceConfig,waitForCandidates}=await import('../public/voice-ice.mjs');
 assert.deepEqual(iceConfig.iceServers[0].urls,['stun:stun.cloudflare.com:3478','stun:stun.cloudflare.com:443']);
 const pc=new EventTarget();
 pc.iceGatheringState='gathering';
 pc.localDescription={sdp:'v=0\r\n'};
 const pending=waitForCandidates(pc,250);
 setTimeout(()=>{
  pc.localDescription={sdp:'v=0\r\na=candidate:1 1 UDP 1 192.0.2.2 1234 typ srflx\r\n'};
  pc.iceGatheringState='complete';
  pc.dispatchEvent(new Event('icegatheringstatechange'));
 },20);
 await pending;
 assert.match(pc.localDescription.sdp,/typ srflx/);
 const empty=new EventTarget();
 empty.iceGatheringState='gathering';
 empty.localDescription={sdp:'v=0\r\n'};
 await assert.rejects(waitForCandidates(empty,5),/network/);
});
test('relay credentials require a valid room capability and are returned without upstream secrets',async()=>{
 const calls=[];
 const handler=createHandler(async(action,p)=>{calls.push(action);return action==='relay'?(p.token===secretHash?{ok:true}:null):{ok:true};},
  async()=>[{urls:['turns:turn.cloudflare.com:443?transport=tcp'],username:'temporary',credential:'temporary'}]);
 const key=randomToken(), secretHash=(await import('node:crypto')).createHash('sha256').update(key).digest('hex');
 const post=(action,token,extra={})=>handler(new Request('https://neon.example/voice',{method:'POST',headers:{Origin:app,'Content-Type':'application/json'},body:JSON.stringify({action,room,token,...extra})}));
 assert.equal((await post('relay',randomToken())).status,404);
 const ok=await post('relay',key);
 assert.equal(ok.status,200);
 assert.deepEqual(await ok.json(),{iceServers:[{urls:['turns:turn.cloudflare.com:443?transport=tcp'],username:'temporary',credential:'temporary'}]});
 assert.equal((await post('reserve',key,{invite:randomToken()})).status,200);
 assert.equal((await post('publish',key,{signal:'A'.repeat(16)+'.'+'A'.repeat(24)})).status,200);
 assert.deepEqual(calls,['relay','relay','reserve','publish']);
});
test('relay provider uses short-lived credentials and only approved transport URLs',async()=>{
 const {cloudflareTurn}=await import('../server/voice/turn.mjs');
 const requested=[];
 const provider=cloudflareTurn('c'.repeat(32),'backend-only',async(url,init)=>{
  requested.push({url,init});
  return new Response(JSON.stringify({iceServers:[{urls:['turns:turn.cloudflare.com:443?transport=tcp','turn:irrelevant.test:123'],username:'short',credential:'only-client'}]}),{status:201});
 });
 assert.deepEqual(await provider(),[{urls:['turns:turn.cloudflare.com:443?transport=tcp'],username:'short',credential:'only-client'}]);
 assert.equal(JSON.parse(requested[0].init.body).ttl,2100);
 assert.equal(requested[0].init.headers.Authorization,'Bearer backend-only');
 assert.equal(cloudflareTurn('bad','any'),null);
 assert.deepEqual(await cloudflareTurn('c'.repeat(32),'secret',async()=>new Response('{}',{status:500}))().then(()=>null,e=>e.message),'Relay temporarily unavailable');
});
