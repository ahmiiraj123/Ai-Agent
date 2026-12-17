import {renderInviteQr} from './voice-invite-qr.mjs';
import {randomToken,validToken} from './call-crypto.mjs';
import {audioCipher} from './relay-crypto.mjs';
const endpoint='wss://br-dark-thunder-bghnig5l-voicerelay.compute.c-9.eu-central-1.aws.neon.tech/relay';
const $=x=>document.getElementById(x), say=s=>{$('state').textContent=s;};
const args=new URLSearchParams(location.hash.slice(1));
const uuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s??'');
const incoming=uuid(args.get('room'))&&validToken(args.get('key'))&&validToken(args.get('invite'));
let current=null,consumed=false,lastQrUrl=null;
const show=(id,on)=>{$(id).hidden=!on;};
function controls(){
 show('start',!current&&!incoming);show('join',!current&&incoming&&!consumed);
 show('end',!!current);show('mute',!!current?.ready);
 const url=current?.url??null;
 show('copy',!!url);show('inviteWrap',!!url);
 if(url!==lastQrUrl){
  lastQrUrl=url;
  try{show('inviteQr',renderInviteQr($('inviteQrCanvas'),url));}
  catch{show('inviteQr',false);}
 }
}
function stop(r,message){
 if(current!==r)return;
 current=null;clearTimeout(r.timeout);
 if(r.ws?.readyState===1)try{r.ws.send('end');}catch{}
 try{r.ws?.close();}catch{}
 r.stream?.getTracks().forEach(t=>t.stop());
 if(r.ctx)void r.ctx.close().catch(()=>{});
 $('mute').setAttribute('aria-pressed','false');$('mute').textContent='Mute';show('play',false);$('invite').value='';
 say(message);controls();
}
function play(r,buf){
 if(current!==r||!r.ready||r.ctx.state!=='running')return;
 const frame=new Uint8Array(buf),b=r.ctx.createBuffer(1,frame.length,8000),data=b.getChannelData(0);
 for(let i=0;i<frame.length;i++){const x=(frame[i]-127.5)/127.5;data[i]=Math.sign(x)*Math.expm1(Math.abs(x)*Math.log(256))/255;}
 const t=r.ctx.currentTime;
 if(!r.playAt||r.playAt<t||r.playAt-t>0.30)r.playAt=t+0.065;
 const n=r.ctx.createBufferSource();n.buffer=b;n.connect(r.ctx.destination);n.start(r.playAt);r.playAt+=b.duration;
}
async function start(role){
 if(current)return;
 const host=role==='host';
 const r={role,room:host?crypto.randomUUID():args.get('room'),key:host?randomToken():args.get('key'),invite:host?randomToken():args.get('invite')};
 current=r;controls();say('Allow microphone access.');
 try{
  if(!navigator.mediaDevices?.getUserMedia||!window.AudioContext)throw Error('Voice calling needs a current browser with microphone access.');
  r.ctx=new AudioContext();
  await r.ctx.resume();
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1},video:false});
  if(current!==r){stream.getTracks().forEach(t=>t.stop());return;}
  r.stream=stream;
  await r.ctx.audioWorklet.addModule('./voice-capture.mjs');
  const cipher=await audioCipher(r.key,r.room,r.role);
  if(current!==r)return;
  const mic=r.ctx.createMediaStreamSource(stream),tap=new AudioWorkletNode(r.ctx,'voice-capture',{numberOfOutputs:1});
  const silent=r.ctx.createGain();silent.gain.value=0;mic.connect(tap);tap.connect(silent);silent.connect(r.ctx.destination);
  const socket=new WebSocket(endpoint);
  r.ws=socket;socket.binaryType='arraybuffer';let tx=Promise.resolve(),rx=Promise.resolve(),queued=0;
  tap.port.onmessage=({data})=>{
   if(current!==r||!r.ready||r.muted||socket.readyState!==1||socket.bufferedAmount>4096||queued>=5)return;
   queued++;
   tx=tx.then(()=>cipher.encrypt(data)).then(packet=>{if(socket.readyState===1&&current===r&&r.ready&&!r.muted)socket.send(packet);}).catch(()=>{}).finally(()=>{queued--;});
  };
  say('Connecting to the secure voice relay…');
  r.timeout=setTimeout(()=>stop(r,'The voice relay is unavailable. Try again in a moment.'),15000);
  socket.onopen=()=>socket.send(JSON.stringify({type:role,room:r.room,invite:r.invite}));
  socket.onmessage=({data})=>{
   if(current!==r)return;
   if(data==='created'&&host){
    clearTimeout(r.timeout);const url=new URL(location.pathname,location.origin);
    url.hash=new URLSearchParams({room:r.room,key:r.key,invite:r.invite}).toString();r.url=url.href;$('invite').value=r.url;
    say('Waiting for your guest. Share the link or let them scan the QR code.');controls();
   }else if(data==='ready'){
    clearTimeout(r.timeout);r.ready=true;r.url=null;$('invite').value='';
    if(!host){consumed=true;history.replaceState(null,'',location.pathname);}
    show('play',r.ctx.state!=='running');say('Connected.');controls();
   }else if(data==='ended'){
    stop(r,'Call ended.');
   }else if(data instanceof ArrayBuffer&&r.ready){
    rx=rx.then(()=>cipher.decrypt(data)).then(clear=>play(r,clear)).catch(()=>{});
   }
  };
  socket.onclose=()=>stop(r,r.ready?'Call ended or the connection was interrupted.':host?'The voice relay is unavailable. Try again.':'This invite expired, was already used, or the relay is unavailable.');
  socket.onerror=()=>stop(r,'Could not reach the voice relay. Try again in a moment.');
 }catch(e){stop(r,e.name==='NotAllowedError'?'Microphone permission was denied.':e.name==='NotFoundError'?'No microphone was found.':e.message);}
}
$('start').onclick=()=>void start('host');$('join').onclick=()=>void start('guest');
$('end').onclick=()=>{if(current)stop(current,'Call ended.');};
$('mute').onclick=()=>{
 const r=current;if(!r?.ready)return;r.muted=!r.muted;r.stream.getAudioTracks().forEach(t=>{t.enabled=!r.muted;});
 $('mute').textContent=r.muted?'Unmute':'Mute';$('mute').setAttribute('aria-pressed',String(r.muted));
};
$('play').onclick=()=>{if(current?.ctx)void current.ctx.resume().then(()=>show('play',false));};
$('copy').onclick=async()=>{const url=current?.url;if(!url)return;try{await navigator.clipboard.writeText(url);say('Invite link copied.');}catch{$('invite').select();say('Select and copy the invite link.');}};
window.addEventListener('pagehide',()=>{if(current)stop(current,'Call ended.');});
if(incoming){$('heading').textContent='Join a voice call';say('Tap Join call to use your microphone.');}
else if(location.hash)say('Invalid invite. Ask the host for a fresh link.');
controls();
