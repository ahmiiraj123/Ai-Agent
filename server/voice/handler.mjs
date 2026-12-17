import {createHash} from 'node:crypto';
const origin='https://ai-agent-preview.pages.dev';
const token=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
const ciphertext=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{23,22000}$/.test(s);
const hash=v=>createHash('sha256').update(v).digest('hex');
export function createHandler(run, relay=null){
 return async function handle(req){
  const cors=req.headers.get('origin')===origin;
  const headers={'Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff',
   ...(cors?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'OPTIONS, POST','Access-Control-Allow-Headers':'Content-Type'}:{})};
  const reply=(data,status=200)=>Response.json(data,{status,headers});
  if(!cors)return reply({error:'origin'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST'||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return reply({error:'request'},400);
  let p; const reader=req.body?.getReader();if(!reader)return reply({error:'request'},400);
  try{
   const decoder=new TextDecoder('utf-8',{fatal:true}); let raw='',size=0;
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
    if(size>23500){await reader.cancel().catch(()=>{});return reply({error:'size'},413);}
    raw+=decoder.decode(value,{stream:true});
   }
   p=JSON.parse(raw+decoder.decode());
  }catch{return reply({error:'request'},400);}finally{reader.releaseLock();}
  if(!p||typeof p!=='object'||!uuid(p.room)||!token(p.token))return reply({error:'request'},400);
  const required={reserve:['action','invite','room','token'],publish:['action','room','signal','token'],relay:['action','room','token'],start:['action','invite','room','signal','token'],join:['action','guest','room','signal','token'],read:['action','room','token'],end:['action','room','token']};
  if(!Object.hasOwn(required,p.action)||Object.keys(p).sort().join()!==required[p.action].join()||
   (['start','join','publish'].includes(p.action)&&!ciphertext(p.signal))||
   (['start','join','reserve'].includes(p.action)&&(!token(p.invite??p.guest)||(p.invite??p.guest)===p.token)))
   return reply({error:'request'},400);
  try{
   if(p.action==='relay'&&!relay)return reply({iceServers:[]});
   const result=await run(p.action,{room:p.room,token:hash(p.token),other:p.invite||p.guest?hash(p.invite??p.guest):null,signal:p.signal??null});
   if(!result)return reply({error:'unavailable'},404);
   if(result.error==='busy')return reply(result,429);
   if(p.action==='relay')return reply({iceServers:await relay()});
   return reply(result);
  }catch{return reply({error:'unavailable'},503);}
 };
}
