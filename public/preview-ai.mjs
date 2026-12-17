export const PREVIEW_QUESTION_MAX=1000;
export const NO_EVIDENCE="I couldn’t find enough evidence in the selected excerpts to answer that question.";
export function createPrivateAiPreview({fetcher=(...args)=>fetch(...args)}={}){
 let code='',active;
 function cancel(){
  active?.abort();
  active=null;
 }
 return {
  enabled:()=>!!code,
  enable(value){
   if(typeof value!=="string"||!/^[A-Za-z0-9_-]{32,256}$/.test(value)||/^sk-/i.test(value)){
    throw Error("Enter the owner preview access code, not an OpenAI API key.");
   }
   cancel();code=value;
  },
  disable(){cancel();code='';},
  cancel,
  async answer(question,candidates){
   if(!code)throw Error("Private AI preview is not enabled.");
   if(typeof question!=='string'||!question.trim()||question.length>PREVIEW_QUESTION_MAX)throw Error("Ask a question of up to 1000 characters.");
   if(!candidates.length)return {text:NO_EVIDENCE,sources:[]};
   const chosen=new Map(), excerpts=[];
   let total=0;
   for(const row of candidates.slice(0,6)){
    if(typeof row?.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(row.id)||chosen.has(row.id)||
     typeof row.text!=='string'||!row.text.trim()||row.text.length>2000||total+row.text.length>8000)
     throw Error("The selected source excerpts could not be prepared.");
    chosen.set(row.id,row);total+=row.text.length;
    excerpts.push({id:row.id,text:row.text});
   }
   const body=JSON.stringify({question,excerpts});
   if(new TextEncoder().encode(body).length>32768)throw Error("The selected excerpts are too large for this preview.");
   cancel();
   const controller=new AbortController();active=controller;
   let response,value;
   try{
    response=await fetcher('/api/preview-answer',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+code},
     body,credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])});
    if(controller.signal.aborted)throw Error("Cancelled");
    if(response.ok)value=await response.json();
   }catch{
    if(controller.signal.aborted)throw Error("Private AI request cancelled.");
    throw Error("Private AI preview is temporarily unavailable. You can switch back to local mode.");
   }finally{if(active===controller)active=null;}
   if(controller.signal.aborted)throw Error("Private AI request cancelled.");
   if(response.status===401||response.status===403)throw Error("The owner preview access code was not accepted. Switch to local mode to re-enter it.");
   if(response.status===503||response.status===404||response.status===405)throw Error("Private AI preview is not configured here. Local mode is still available.");
   if(response.status===429)throw Error("Private AI preview is busy. Try again later or use local mode.");
   if(response.status===413)throw Error("The question and excerpts are too large for this preview.");
   if(!response.ok)throw Error("Private AI preview is temporarily unavailable. You can switch back to local mode.");
   if(!value||typeof value.answer!=='string'||!value.answer.trim()||value.answer.length>5000||
    !Array.isArray(value.citations)||value.citations.length>chosen.size||value.citations.some(id=>!chosen.has(id)))
    throw Error("The private AI reply did not contain valid source citations.");
   if(!value.citations.length)return {text:NO_EVIDENCE,sources:[]};
   return {text:value.answer,sources:[...new Set(value.citations)].map(id=>{
    const {documentId,passage,label}=chosen.get(id);return {documentId,passage,label};
   })};
  }
 };
}
