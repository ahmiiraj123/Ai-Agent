import {createHash,timingSafeEqual} from 'node:crypto';
import {upgradeWebSocket} from '@neon/functions';
import pg from 'pg';
import {bridge} from './shared-rooms.mjs';
const beta=process.env.BETA_ACCESS_CODE??'';
const digest=s=>createHash('sha256').update(s).digest();
const origin='https://ai-agent-preview.pages.dev';
export default {fetch(req){
 const url=new URL(req.url);
 if(url.pathname==='/health')return new Response('voice relay ready',{headers:{'Cache-Control':'no-store'}});
 const resumable=url.pathname==='/relay-v2';
 if((url.pathname!=='/relay'&&!resumable)||req.headers.get('origin')!==origin)return new Response('Not found',{status:404});
 if(req.headers.get('upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426});
 if(!process.env.DATABASE_URL)return new Response('relay unavailable',{status:503});
 const {socket,response}=upgradeWebSocket(req);socket.binaryType='arraybuffer';
 const u=new URL(process.env.DATABASE_URL);u.hostname=u.hostname.replace('-pooler.','.');
 const call=bridge(socket,new pg.Client({connectionString:u.toString(),connectionTimeoutMillis:6500,query_timeout:6500}),resumable);
 let state='auth';
 const authTimer=setTimeout(()=>{if(state!=='ready')socket.close(1008);},11000);
 const callTimer=setTimeout(()=>{socket.close(1000);void call.close();},30*60*1000);
 socket.addEventListener('message',(e)=>{
  if(state==='auth'){
   state='checking';
   void (async()=>{
    const payload=typeof e.data==='string'&&e.data.length<=320?JSON.parse(e.data):null;
    const valid=payload&&beta&&typeof payload.code==='string'&&payload.code.length<=128&&timingSafeEqual(digest(payload.code),digest(beta));
    if(valid&&await call.auth(payload)){
     if(socket.readyState===1){state='ready';clearTimeout(authTimer);return;}
    }
    if(resumable&&socket.readyState===1)socket.send('unavailable');
    socket.close(1008);
   })().catch(()=>socket.close(1011));
  }else if(state==='ready'){
   if(e.data==='end'){void call.close(true).finally(()=>socket.close(1000));return;}
   void call.frame(e.data).catch(()=>socket.close(1011));
  }
 });
 socket.addEventListener('close',()=>{state='closed';clearTimeout(authTimer);clearTimeout(callTimer);void call.close();});
 return response;
}};
