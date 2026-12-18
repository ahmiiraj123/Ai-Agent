import {iceConfig,waitForCandidates} from './voice-ice.mjs';

export const callMode=args=>args.get('v')==='2'&&args.get('mode')==='video'?'video':'audio';
export const cameraConstraints={facingMode:'user',width:{ideal:640},height:{ideal:360},frameRate:{ideal:20,max:24}};
export const mediaConstraints=mode=>({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1},video:mode==='video'?cameraConstraints:false});
const tag=new Uint8Array([91,199,43,11,226,88,149,14,79,52,251,193]);
const size=320, header=16, capacity=size-header, limit=64;
export function encodeSignal(message){
 const data=new TextEncoder().encode(JSON.stringify(message));
 const n=Math.ceil(data.length/capacity);
 if(n<1||n>limit)throw new RangeError('Video setup message is too large');
 return Array.from({length:n},(_,i)=>{
  const part=data.subarray(i*capacity,(i+1)*capacity),out=new Uint8Array(size);
  out.set(tag);out.set([i,n,part.length>>8,part.length&255],12);out.set(part,header);
  return out;
 });
}
export function createSignalReceiver(){
 let pending=null;
 return data=>{
  if(data.length!==size||!tag.every((byte,i)=>data[i]===byte))return undefined;
  const i=data[12],n=data[13],length=data[14]*256+data[15];
  if(i===0)pending=null;
  if(n<1||n>limit||i>=n||length<1||length>capacity||(i<n-1&&length!==capacity)){
   pending=null;return null;
  }
  if(i===0)pending={n,next:0,buffer:new Uint8Array(n*capacity)};
  if(!pending||i!==pending.next||n!==pending.n){pending=null;return null;}
  pending.buffer.set(data.subarray(header,header+length),i*capacity);
  pending.next++;
  if(i<n-1)return null;
  const buffer=pending.buffer;pending=null;
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,i*capacity+length)));}
  catch{return null;}
 };
}

export function createVideoSession({role,track,send,onRemote,onStatus,config=iceConfig}){
 let pc=null,sender=null,timeout=null,closed=false,id=null;
 const dispose=()=>{clearTimeout(timeout);if(pc){pc.onconnectionstatechange=null;pc.ontrack=null;pc.close();}pc=sender=null;};
 const startPeer=nextId=>{
  dispose();id=nextId;
  const peer=pc=new RTCPeerConnection(config);
  onRemote(null);onStatus('Connecting video…');
  const timedOut=()=>{if(pc===peer)onStatus('Video couldn’t connect on this network. Audio still works.');};
  timeout=setTimeout(timedOut,18000);
  peer.onconnectionstatechange=()=>{
   if(pc!==peer)return;
   if(peer.connectionState==='connected'){
    clearTimeout(timeout);onStatus('Video connected');
   }else if(peer.connectionState==='failed')timedOut();
   else if(peer.connectionState==='disconnected')onStatus('Video interrupted. Audio still works.');
  };
  peer.ontrack=({track:remote})=>{
   if(pc!==peer||remote.kind!=='video')return;
   const update=()=>{if(pc===peer)onRemote(remote.muted?null:new MediaStream([remote]));};
   remote.addEventListener('mute',update);remote.addEventListener('unmute',update);update();
  };
  return peer;
 };
 async function signal(peer,type){
  try{
   // Gathering is bounded. Send even host-only candidates; they can work on a LAN.
   await waitForCandidates(peer,3500).catch(()=>{});
   if(pc===peer&&!closed)await send({id,type,sdp:peer.localDescription.sdp});
  }catch{if(pc===peer)onStatus('Video setup stopped. Audio still works.');}
 }
 return {
  async start(){
   if(closed||role!=='host')return;
   if(pc&&['connected','connecting'].includes(pc.connectionState))return;
   const peer=startPeer(crypto.randomUUID());
   try{
    sender=peer.addTransceiver('video',{direction:'sendrecv'}).sender;
    if(track)await sender.replaceTrack(track);
    if(pc!==peer)return;
    await peer.setLocalDescription(await peer.createOffer());await signal(peer,'offer');
   }
   catch{if(pc===peer)onStatus('Video setup failed. Audio still works.');}
  },
  async receive(m){
   if(closed||typeof m?.id!=='string'||m.id.length!==36||typeof m.sdp!=='string')return;
   try{
    if(m.type==='offer'&&role==='guest'&&m.id!==id){
     const peer=startPeer(m.id);
     await peer.setRemoteDescription({type:'offer',sdp:m.sdp});
     if(pc!==peer)return;
     // Answer on the offered video m-line; another transceiver would not send.
     const video=peer.getTransceivers().find(t=>t.receiver.track.kind==='video');
     if(!video)throw new Error('No video track offered');
     sender=video.sender;video.direction='sendrecv';
     if(track)await sender.replaceTrack(track);
     if(pc!==peer)return;
     await peer.setLocalDescription(await peer.createAnswer());
     await signal(peer,'answer');
    }else if(m.type==='answer'&&role==='host'&&m.id===id&&pc?.signalingState==='have-local-offer'){
     await pc.setRemoteDescription({type:'answer',sdp:m.sdp});
    }
   }catch{onStatus('Video setup failed. Audio still works.');}
  },
  async setTrack(next){if(sender)await sender.replaceTrack(next);track=next;},
  close(){closed=true;dispose();onRemote(null);}
 };
}
