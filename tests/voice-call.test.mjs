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
