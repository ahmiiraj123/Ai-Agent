import WebSocket from 'ws';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import sparticuz from '@sparticuz/chromium';
import {chromium} from 'playwright-core';
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  const file=path==='/'?'index.html':path.slice(1);
  const type=file.endsWith('.mjs')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/html';
  res.writeHead(200,{'Content-Type':type});res.end(await fs.readFile('public/'+file));
 }catch{res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let browser;const rooms=new Map();
const forceBackup=process.env.FORCE_BACKUP==='1';
const liveRelay=process.env.LIVE_RELAY==='1';
const delayedIce=process.env.DELAYED_ICE==='1';
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||await sparticuz.executablePath(),args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--force-webrtc-ip-handling-policy=default']});
 async function page(){
  const ctx=await browser.newContext({permissions:['camera','microphone']});
  await ctx.addInitScript(({blockDirect,delayIce})=>{
   const capture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   window.captureRequests=[];window.testPeers=[];
   const Native=window.RTCPeerConnection;
   window.RTCPeerConnection=class extends Native {
    constructor(config){super(blockDirect?{iceTransportPolicy:'relay',iceServers:[]}:config);this.born=performance.now();testPeers.push(this);}
    get localDescription(){
     const desc=super.localDescription;
     return delayIce&&desc&&performance.now()-this.born<5000
      ?{type:desc.type,sdp:desc.sdp.replace(/^a=(?:candidate:.*|end-of-candidates)\r?\n/gm,'')}:desc;
    }
    addEventListener(name,listener,options){
     if(delayIce&&name==='icecandidate')return super.addEventListener(name,event=>setTimeout(()=>listener(event),5000),options);
     return super.addEventListener(name,listener,options);
    }
   };
   navigator.mediaDevices.getUserMedia=settings=>{captureRequests.push(settings);return capture(settings);};
   window.audioFrames=0;
   const createAudio=AudioContext.prototype.createBuffer;
   AudioContext.prototype.createBuffer=function(...args){audioFrames++;return createAudio.apply(this,args);};
  },{blockDirect:forceBackup,delayIce:delayedIce});
  await ctx.routeWebSocket(/voiceresume\./,ws=>{
   if(liveRelay){
    const v=new WebSocket(ws.url(),{origin:'https://ai-agent-preview.pages.dev',handshakeTimeout:12000});
    const backlog=[];
    v.on('open',()=>{for(const packet of backlog.splice(0))v.send(packet);});
    v.on('message',(data,binary)=>ws.send(binary?data:data.toString()));
    v.on('error',e=>console.error('Live relay error:',e.message));
    v.on('close',()=>ws.close());
    ws.onClose(()=>v.close());
    ws.onMessage(data=>{if(v.readyState===WebSocket.OPEN)v.send(data);else if(v.readyState===WebSocket.CONNECTING&&backlog.length<8)backlog.push(data);});
    return;
   }
   let room,mate;
   ws.onMessage(data=>{
    if(typeof data==='string'){
     if(data==='end'){mate?.send('ended');return;}
     const msg=JSON.parse(data);room=msg.room;
     if(msg.type==='host'){rooms.set(room,{host:ws});ws.send('created');}
     else {
      const p=rooms.get(room);if(!p){ws.send('unavailable');return;}
      p.guest=ws;mate=p.host;ws.send('ready');p.host.send('ready');
     }
    }else{
     const p=rooms.get(room);mate=mate??p?.guest;if(mate)mate.send(data);
    }
   });
  });
  const p=await ctx.newPage();p.on('pageerror',e=>console.error(e));return p;
 }
 const host=await page(), guest=await page();
 await host.goto(base);
 await host.getByRole('button',{name:'Video Call',exact:true}).click();
 await host.waitForFunction(()=>document.querySelector('#invite').value.includes('mode=video'));
 const invite=(await host.locator('#invite').inputValue()).replace(new URL(await host.url()).origin,base);
 assert.ok(await host.evaluate(()=>captureRequests[0].video));
 await guest.goto(invite);
 await guest.getByRole('button',{name:'Join video call',exact:true}).click();
 assert.ok(await guest.evaluate(()=>captureRequests[0].video));
 for(const p of [host,guest]){
  try{await p.waitForFunction(fallback=>fallback?document.querySelector('#remoteBackup').naturalWidth>0:document.querySelector('#remoteVideo').videoWidth>0,forceBackup,{timeout:28000});
    await p.waitForFunction(()=>audioFrames>0);}
  catch(e){
   for(const view of [host,guest])console.error(await view.evaluate(()=>({
    status:document.querySelector('#videoStatus').textContent,
    peers:testPeers.map(pc=>({
     state:pc.connectionState,ice:pc.iceConnectionState,gathering:pc.iceGatheringState,
     signaling:pc.signalingState,
     local:pc.localDescription?.sdp.match(/^a=candidate:/gm)?.length??0,
     remote:pc.remoteDescription?.sdp.match(/^a=candidate:/gm)?.length??0
    }))
   })));
   throw e;
  }
 }
 if(delayedIce&&!forceBackup){
  // Simulate a route interruption after both video streams were proven.
  await guest.evaluate(()=>{
   const prior=testPeers.at(-1);
   Object.defineProperty(prior,'connectionState',{value:'disconnected'});
   prior.dispatchEvent(new Event('connectionstatechange'));
  });
  for(const p of [host,guest]){
   await p.waitForFunction(()=>testPeers.length>=2&&testPeers.at(-1).connectionState==='connected'&&document.querySelector('#remoteVideo').videoWidth>0,{},{timeout:24000});
  }
  assert.equal(rooms.size,1,'Recovery must not open another room');
  console.log('Delayed routes connected and a simulated interruption recovered within the same room.');
 }
 const localTrack=await host.evaluateHandle(()=>document.querySelector('#localVideo').srcObject.getVideoTracks()[0]);
 await host.getByRole('button',{name:'Turn camera off'}).click();
 assert.equal(await localTrack.evaluate(t=>t.readyState),'ended');
 if(forceBackup)await guest.waitForFunction(()=>document.querySelector('#remoteBackup').hidden);
 await host.getByRole('button',{name:'Turn camera on'}).click();
 await host.waitForFunction(()=>!!document.querySelector('#localVideo').srcObject?.active);
 const restored=await host.evaluateHandle(()=>document.querySelector('#localVideo').srcObject.getVideoTracks()[0]);
 await host.getByRole('button',{name:'End call'}).click();
 assert.equal(await restored.evaluate(t=>t.readyState),'ended');
 const audio=await page();await audio.goto(base);
 await audio.getByRole('button',{name:'Audio Call',exact:true}).click();
 await audio.waitForFunction(()=>document.querySelector('#invite').value.includes('invite='));
 assert.equal(await audio.evaluate(()=>captureRequests[0].video),false);
 assert.equal((await audio.locator('#invite').inputValue()).includes('mode=video'),false);
 console.log(forceBackup?'With direct video blocked: both browsers received backup video and audio, and camera off cleared the picture.':'Both browsers got direct video and audio; cameras stopped on toggle and End; audio-only never requested a camera.');
} finally {await browser?.close();server.close();}
