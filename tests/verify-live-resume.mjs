import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {audioCipher} from '../public/relay-crypto.mjs';
const endpoint='wss://br-dark-thunder-bghnig5l-voiceresume.compute.c-9.eu-central-1.aws.neon.tech/relay-v2';
const token=()=>randomBytes(32).toString('base64url');
const room=randomUUID(),invite=token(),secret=token(),hostTicket=token(),guestTicket=token();
const all=[];
const wait=(s,event)=>once(s,event,{signal:AbortSignal.timeout(12000)});
async function open(type,ticket,resume,want){
 const s=new WebSocket(endpoint,{origin:'https://ai-agent-preview.pages.dev',handshakeTimeout:12000});
 all.push(s);
 await wait(s,'open');
 const message=wait(s,'message');
 s.send(JSON.stringify({type,room,invite,ticket,resume}));
 const matching=await message;
 assert.equal(String(matching[0]),want);
 return s;
}
async function authDenied(type,ticket,resume){
 const s=new WebSocket(endpoint,{origin:'https://ai-agent-preview.pages.dev',handshakeTimeout:12000});
 all.push(s);await wait(s,'open');
 const closed=wait(s,'close');let ready=false;
 s.on('message',x=>{if(['ready','created'].includes(String(x)))ready=true;});
 s.send(JSON.stringify({type,room,invite,ticket,resume}));await closed;
 assert.equal(ready,false);
}
try{
 let host=await open('host',hostTicket,false,'created');
 host.terminate();
 let guest=await open('guest',guestTicket,false,'ready');
 host=await open('host',hostTicket,true,'ready');
 await authDenied('guest',token(),true);
 guest.terminate();
 guest=await open('guest',guestTicket,true,'ready');
 const h=await audioCipher(secret,room,'host'),g=await audioCipher(secret,room,'guest');
 const raw=new Uint8Array(320).fill(64);
 for(const [a,b,x,y] of [[host,guest,h,g],[guest,host,g,h]]){
  const next=wait(b,'message');a.send(await x.encrypt(raw));
  const [data,binary]=await next;assert.ok(binary);
  assert.deepEqual(new Uint8Array(await y.decrypt(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength))),raw);
 }
 const ended=wait(guest,'message');host.send('end');assert.equal(String((await ended)[0]),'ended');
 await authDenied('host',hostTicket,true);
 console.log('Same invite survived host switching away. Both rejoined, audio passed in both directions, forged ticket denied, End final.');
}finally{for(const socket of all)socket.terminate();}
