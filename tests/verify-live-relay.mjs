import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {HttpsProxyAgent} from 'https-proxy-agent';
import {audioCipher} from '../public/relay-crypto.mjs';
const endpoint='wss://br-dark-thunder-bghnig5l-voicerelay.compute.c-9.eu-central-1.aws.neon.tech/relay';
const proxy=undefined;
const create=()=>new WebSocket(endpoint,{origin:'https://ai-agent-preview.pages.dev',agent:proxy?new HttpsProxyAgent(proxy):undefined,handshakeTimeout:10000,perMessageDeflate:false});
const room=randomUUID(),invite=randomBytes(32).toString('base64url'),secret=randomBytes(32).toString('base64url');
const h=await audioCipher(secret,room,'host'),g=await audioCipher(secret,room,'guest');
const sockets=[];
try{
 const host=create();sockets.push(host);await once(host,'open',{signal:AbortSignal.timeout(22000)});
 console.log('host open'); host.on('close',(n)=>console.log('host closed',n)); const created=once(host,'message',{signal:AbortSignal.timeout(5000)});
 host.send(JSON.stringify({type:'host',room,invite}));assert.equal(String((await created)[0]),'created');
 console.log('room created'); const ready=once(host,'message',{signal:AbortSignal.timeout(22000)});
 const guest=create();sockets.push(guest);await once(guest,'open',{signal:AbortSignal.timeout(22000)});
 console.log('guest open'); guest.on('close',(n)=>console.log('guest closed',n)); const joined=once(guest,'message',{signal:AbortSignal.timeout(5000)});
 guest.send(JSON.stringify({type:'guest',room,invite}));assert.equal(String((await joined)[0]),'ready');assert.equal(String((await ready)[0]),'ready');
 console.log('guest ready'); const extra=create();sockets.push(extra);await once(extra,'open',{signal:AbortSignal.timeout(22000)});
 let thirdReady=false;extra.on('message',x=>{if(String(x)==='ready')thirdReady=true;});
 const blocked=once(extra,'close',{signal:AbortSignal.timeout(5000)});
 extra.send(JSON.stringify({type:'guest',room,invite}));assert.ok([1006,1008].includes((await blocked)[0]));assert.equal(thirdReady,false);
 async function frame(tx,rx,txc,rxc){
  const samples=new Uint8Array(320).map((v,i)=>128+Math.round(50*Math.sin(i*0.12)));
  const incoming=once(rx,'message',{signal:AbortSignal.timeout(5000)});
  tx.send(await txc.encrypt(samples));const [data,binary]=await incoming;assert.ok(binary);
  assert.deepEqual(new Uint8Array(await rxc.decrypt(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength))),samples);
 }
 console.log('third blocked'); await frame(host,guest,h,g);await frame(guest,host,g,h);
 const ended=once(guest,'message',{signal:AbortSignal.timeout(5000)});host.send('end');assert.equal(String((await ended)[0]),'ended');
 console.log('Live encrypted audio frames passed in both directions, one guest only, and ended cleanly.');
} finally {for(const socket of sockets)socket.terminate();}
