import {neon} from '@neondatabase/serverless';
import {createHash,timingSafeEqual} from 'node:crypto';
const origin='https://ai-agent-preview.pages.dev', sql=neon(process.env.DATABASE_URL);
const beta=process.env.BETA_ACCESS_CODE??'';
const codeDigest=s=>createHash('sha256').update(s).digest();
const id=/^[a-zA-Z0-9_-]{43}$/, uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const actions=new Set(['enter','state','publish','fallback','relay_ready','leave','skip','block','report']);
export default {async fetch(req){
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store','Vary':'Origin'};
 const reply=(data,status=200)=>Response.json(data,{headers,status});
 if(req.headers.get('origin')!==origin)return reply({error:'Origin not accepted'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST'||!req.body)return reply({error:'Invalid request'},400);
 let p;try{
  const reader=req.body.getReader(), d=new TextDecoder();let size=0, raw='';
  try{for(;;){const x=await reader.read();if(x.done)break;if((size+=x.value.length)>23000){await reader.cancel();return reply({error:'Request too large'},413);}raw+=d.decode(x.value,{stream:true});}}
  finally{reader.releaseLock();}
  p=JSON.parse(raw+d.decode());
 }catch{return reply({error:'Invalid request'},400);}
 if(!p||!beta||typeof p.code!=='string'||p.code.length>128||!timingSafeEqual(codeDigest(p.code),codeDigest(beta)))return reply({error:'Please check your beta access code'},401);
 if(!actions.has(p.op)||!id.test(p.client??'')||(p.room!=null&&!uuid.test(p.room))||
   (p.op==='enter'&&(!p.room||!(/^[a-zA-Z0-9_-]{87}$/.test(p.pub??''))))||
   (p.value!=null&&(typeof p.value!=='string'||p.value.length>22017)))return reply({error:'Invalid request'},400);
 const key=createHash('sha256').update(p.client).digest('hex');
 try{
  const [row]=await sql`select callroom_random.action(${p.op}::text,${key}::text,${p.pub??null}::text,${p.room??null}::uuid,${p.value??null}::text) as data`;
  return reply(row.data);
 }catch{return reply({error:'Matching service unavailable'},503);}
}};
