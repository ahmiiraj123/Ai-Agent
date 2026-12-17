import {createHash,randomUUID} from 'node:crypto';
export const tokenOk=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(v);
export const roomOk=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const packetBytes=356;
const sha=v=>createHash('sha256').update(v).digest('hex');
export function bridge(socket,db,resumable=false){
 let room,channel,id,role,joined=false,closed=false,owned=false,connected=false,frames=0,second=0,notifies=0;
 async function notify(type,payload){await db.query('select pg_notify($1,$2)',[channel,JSON.stringify({type,id,payload})]);}
 async function close(end=!resumable){
  if(closed)return;closed=true;
  try{if(end&&connected&&owned&&room){
   const updated=await db.query("update public.voice_relay_rooms set ended=true,invite_hash='',guest_id=null,host_resume=null,guest_resume=null,expires=now()+interval '10 minutes' where id=$1 and not ended returning id",[room]);
   if(updated.rowCount)await notify('ended');
  }}catch{}finally{await db.end().catch(()=>{});}
 }
 db.on('error',()=>{try{socket.close(1011);}catch{}void close();});
 db.on('notification',event=>{
  if(closed||socket.readyState!==1||event.channel!==channel)return;
  try{
   const data=JSON.parse(event.payload);
   if(data.id===id)return;
   if(data.type==='paired'&&role==='host'&&!joined){joined=true;socket.send('ready');}
   else if(data.type==='ended'){owned=false;socket.send('ended');socket.close(1000);}
   else if(data.type==='audio'&&joined&&socket.bufferedAmount<3500){
    const packet=Buffer.from(data.payload,'base64');if(packet.length===packetBytes)socket.send(packet);
   }
  }catch{}
 });
 return {
  async auth(message){
   if(closed||id||!roomOk(message?.room)||!tokenOk(message?.invite)||!['host','guest'].includes(message?.type)||
    (resumable&&!tokenOk(message?.ticket)))return false;
   room=message.room;role=message.type;id=randomUUID();channel='v_'+room.replaceAll('-','');
   await db.connect();connected=true;
   if(closed||socket.readyState!==1){await db.end().catch(()=>{});return false;}
   await db.query('LISTEN "'+channel+'"');
   const ticket=resumable?sha(message.ticket):null;
   if(resumable){
    const column=role==='host'?'host_resume':'guest_resume';
    const old=await db.query('select guest_id from public.voice_relay_rooms where id=$1 and '+column+'=$2 and not ended and expires>now()',[room,ticket]);
    if(old.rowCount){
     owned=true;joined=!!old.rows[0].guest_id;
     socket.send(joined?'ready':'created');
     return true;
    }
    if(message.resume===true)return false;
   }
   if(role==='host'){
    await db.query('begin');
    try{
     await db.query('select pg_advisory_xact_lock(59194713)');
     await db.query('delete from public.voice_relay_rooms where expires<=now()');
     const a=await db.query("insert into public.voice_relay_rooms(id,invite_hash,host_resume) select $1,$2,$3 where exists(select 1 from callroom_random.matches where id=$1 and fallback and not ended and expires>now()) and (select count(*) from public.voice_relay_rooms where not ended)<12 on conflict do nothing returning id",[room,sha(message.invite),ticket]);
     await db.query('commit');
     if(!a.rowCount)return false;
     owned=true;socket.send('created');return true;
    }catch(e){await db.query('rollback').catch(()=>{});throw e;}
   }
   const a=await db.query("update public.voice_relay_rooms set guest_id=$3,invite_hash='',guest_resume=$4 where id=$1 and invite_hash=$2 and guest_id is null and (host_resume is not null)=$5 and not ended and expires>now() returning id",[room,sha(message.invite),id,ticket,resumable]);
   if(!a.rowCount)return false;
   owned=true; joined=true; await notify('paired');socket.send('ready');return true;
  },
  async frame(data){
   if(!joined||closed||!(data instanceof ArrayBuffer)||data.byteLength!==packetBytes)return;
   const now=Date.now();if(now-second>1000){second=now;frames=0;}
   if(++frames>62||notifies>=10)return;
   notifies++;try{await notify('audio',Buffer.from(data).toString('base64'));}finally{notifies--;}
  },
  close
 };
}
