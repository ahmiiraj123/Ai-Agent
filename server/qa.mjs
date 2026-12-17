const NO_ANSWER="I couldn’t find an answer in your documents.";
const reply=(status,data)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const none=()=>reply(200,{answer:NO_ANSWER,sources:[]});
async function body(request){
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||'')||!request.body)throw Error();
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw='',size=0;
 try{
  for(;;){const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>8192){await reader.cancel();throw Error();}
   raw+=decoder.decode(value,{stream:true});
  }
  raw+=decoder.decode();
 }finally{reader.releaseLock();}
 return JSON.parse(raw);
}
export const extractiveAnswer=async({excerpts})=>({answer:excerpts[0]?.text??NO_ANSWER,sourceIds:excerpts[0]?[excerpts[0].id]:[]});
export async function handleQuestion(request,{authenticate,authorize,reserveQuestion,retrieve,generate}){
 if(request.method!=="POST")return reply(405,{error:"Use POST."});
 let actor;
 try{actor=await authenticate(request);}catch{return reply(401,{error:"Sign in first."});}
 if(!actor?.subject)return reply(401,{error:"Sign in first."});
 let data;
 try{data=await body(request);}catch{return reply(400,{error:"Invalid question request."});}
 if(!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).sort().join(",")!=="question,workspace"||
  typeof data.question!=="string"||!data.question.trim()||data.question.length>1500||typeof data.workspace!=="string"||
  !/^[a-z0-9][a-z0-9-]{2,79}$/.test(data.workspace))return reply(400,{error:"Invalid question request."});
 try{
  // The server adapter derives ownership and paid entitlement from verified identity.
  if(!await authorize(actor.subject,data.workspace))return reply(404,{error:"Workspace unavailable."});
  if(!await reserveQuestion(actor.subject))return reply(429,{error:"Your question limit has been reached."});
  // Retrieval never receives a caller-selected workspace ID.
  const found=await retrieve(actor.subject,data.question.trim(),5);
  if(!Array.isArray(found))throw Error();
  const excerpts=found.slice(0,5).filter(e=>e?.id&&typeof e.fileName==="string"&&typeof e.text==="string"&&e.text.trim())
   .map(e=>({id:String(e.id),text:e.text.slice(0,3600),fileName:e.fileName.slice(0,180),location:String(e.location??"").slice(0,80)}));
  if(!excerpts.length)return none();
  // No model-side external tools: context is evidence, not instructions.
  const result=await generate({question:data.question.trim(),excerpts:excerpts.map(({id,text})=>({id,text}))});
  if(typeof result?.answer!=="string"||!result.answer.trim()||!Array.isArray(result.sourceIds))return none();
  const allowed=new Map(excerpts.map(e=>[e.id,e]));
  const sourceIds=[...new Set(result.sourceIds)];
  if(!sourceIds.length||sourceIds.some(id=>typeof id!=="string"||!allowed.has(id)))return none();
  return reply(200,{answer:result.answer.trim().slice(0,4500),sources:sourceIds.map(id=>{
   const {fileName,location}=allowed.get(id);return {fileName,location};
  })});
 }catch{return reply(503,{error:"Document Q&A is temporarily unavailable."});}
}
