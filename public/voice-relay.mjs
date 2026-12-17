import {explainCallIssue,profilesForRoom,setMicMuted} from './voice-feedback.mjs';
import {renderInviteQr} from './voice-invite-qr.mjs';
import {randomToken,validToken} from './call-crypto.mjs';
import {audioCipher} from './relay-crypto.mjs';
const endpoint='wss://br-dark-thunder-bghnig5l-voicerelay.compute.c-9.eu-central-1.aws.neon.tech/relay';
const $=x=>document.getElementById(x);
function say(title,hint='',tone='idle'){
 if(typeof title==='object')({title,hint,tone}=title);
 $('state').textContent=title;
 $('hint').textContent=hint;
 $('hint').hidden=!hint;
 $('statusWrap').dataset.tone=tone;
}
function person(prefix,profile){
 $(prefix+'Name').textContent=profile?.name??'Guest';
 $(prefix+'Avatar').textContent=profile?.avatar??'…';
 $(prefix+'Avatar').dataset.color=profile?.tone??'neutral';
}
function syncSound(r){
 const paused=current===r&&r.ready&&r.ctx?.state!=='running';
 show('play',!!paused);
 if(paused)say('Sound is paused','Tap Enable sound to hear the other person.','busy');
 else if(r.soundPaused&&current===r&&r.ready)say('Connected','Sound is enabled.','success');
 r.soundPaused=paused;
}

const args=new URLSearchParams(location.hash.slice(1));
const uuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s??'');
const incoming=uuid(args.get('room'))&&validToken(args.get('key'))&&validToken(args.get('invite'));
let current=null,consumed=false,lastQrUrl=null;
const show=(id,on)=>{$(id).hidden=!on;};
function controls(){
 show('start',!current&&!incoming);show('join',!current&&incoming&&!consumed);
 show('end',!!current);show('mute',!!current?.stream);
 show('participants',!!current);
 if(current){
  const pair=current.profiles;
  person('you',pair[current.role]);
  person('peer',current.ready?pair[current.role==='host'?'guest':'host']:null);
  $('micState').textContent=current.stream?(current.muted?'You · Mic muted':'You · Mic on'):'You · Setting up mic';
  $('peerState').textContent=current.ready?'Connected':'Not connected';
 }
 $('muteLabel').textContent=current?.muted?'Unmute mic':'Mute mic';
 $('mute').setAttribute('aria-pressed',String(!!current?.muted));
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
 show('play',false);$('invite').value='';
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
 if(navigator.onLine===false){say(explainCallIssue('offline'));return;}
 const host=role==='host';
 const r={role,room:host?crypto.randomUUID():args.get('room'),key:host?randomToken():args.get('key'),invite:host?randomToken():args.get('invite')};
 r.profiles=profilesForRoom(r.room);
 current=r;controls();say('Allow microphone access','Choose Allow in your browser’s prompt.','busy');
 try{
  if(!navigator.mediaDevices?.getUserMedia||!window.AudioContext||!window.AudioWorkletNode){stop(r,explainCallIssue('unsupported'));return;}
  r.ctx=new AudioContext();
  await r.ctx.resume();
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1},video:false});
  if(current!==r){stream.getTracks().forEach(t=>t.stop());return;}
  r.stream=stream;controls();
  for(const track of stream.getAudioTracks())track.addEventListener('ended',()=>stop(r,explainCallIssue('micEnded')),{once:true});
  r.ctx.addEventListener('statechange',()=>{if(current===r&&r.ready)syncSound(r);});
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
  say('Connecting securely','Keep this tab open while we set up your call.','busy');
  r.timeout=setTimeout(()=>stop(r,explainCallIssue(navigator.onLine===false?'offline':'timeout')),15000);
  socket.onopen=()=>{r.opened=true;socket.send(JSON.stringify({type:role,room:r.room,invite:r.invite}));};
  socket.onmessage=({data})=>{
   if(current!==r)return;
   if(data==='created'&&host){
    clearTimeout(r.timeout);const url=new URL('/',location.origin);
    url.hash=new URLSearchParams({room:r.room,key:r.key,invite:r.invite}).toString();r.url=url.href;$('invite').value=r.url;
    say('Waiting for your guest','Share the invite link or have them scan the QR code.','busy');controls();
   }else if(data==='ready'){
    clearTimeout(r.timeout);r.ready=true;r.url=null;$('invite').value='';
    if(!host){consumed=true;history.replaceState(null,'',location.pathname);}
    say('Connected','Both participants are in the room. Keep this tab open.','success');controls();syncSound(r);
   }else if(data==='ended'){
    stop(r,{title:'Call ended',hint:'The private invite is no longer active.',tone:'idle'});
   }else if(data instanceof ArrayBuffer&&r.ready){
    rx=rx.then(()=>cipher.decrypt(data)).then(clear=>play(r,clear)).catch(()=>{});
   }
  };
  socket.onclose=({code})=>{
   const issue=navigator.onLine===false?'offline':r.ready||r.url?'interrupted':!host&&r.opened&&code===1008?'invite':'relay';
   const message=!host&&r.opened&&code===1006&&!r.ready&&navigator.onLine!==false
    ?{title:'Couldn’t join the call',hint:'Check your connection. If it’s working, ask the host for a fresh invite.',tone:'error'}
    :explainCallIssue(issue);
   stop(r,message);
  };
  socket.onerror=()=>{if(!r.opened)stop(r,explainCallIssue(navigator.onLine===false?'offline':'relay'));};
 }catch(e){stop(r,explainCallIssue(e.name));}
}
$('start').onclick=()=>void start('host');$('join').onclick=()=>void start('guest');
$('end').onclick=()=>{if(current)stop(current,'Call ended.');};
$('mute').onclick=()=>{
 const r=current;if(!r?.stream)return;r.muted=setMicMuted(r.stream,!r.muted);controls();
};
$('play').onclick=()=>{const r=current;if(r?.ctx)void r.ctx.resume().then(()=>{if(current!==r)return;syncSound(r);if(r.ctx.state==='running')say('Connected','Sound is enabled.','success');}).catch(()=>{if(current===r)say('Sound is still paused','Tap Enable sound again or check your device’s audio output.','error');});};
$('copy').onclick=async()=>{const url=current?.url;if(!url)return;try{await navigator.clipboard.writeText(url);say('Invite link copied','Send it only to the person you want to call.','success');}catch{$('invite').select();say('Copy the selected link','Your browser didn’t allow automatic copying.','busy');}};
window.addEventListener('pagehide',()=>{if(current)stop(current,'Call ended.');});
window.addEventListener('offline',()=>{if(current)stop(current,explainCallIssue('offline'));});
if(incoming){document.body.dataset.mode='guest';$('heading').textContent='Join a voice call';$('intro').textContent='You’ve received a private one-to-one invitation.';say('You’re invited','Tap Join call and allow microphone access.');}
else if(location.hash)say(explainCallIssue('invalid'));
controls();
