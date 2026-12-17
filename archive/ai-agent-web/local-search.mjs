// Local-only lexical retrieval. No network, model calls, storage, or inferred facts.
const groups={
 refund:['refunds','reimburse','reimbursed','reimbursement','money back','payment returned','پیسے واپس','رقم واپس','paise wapas','refund ka'],
 delivery:['ship','shipping','shipment','delivered','dispatch','dispatches','delivery'],
 support:['help desk','helpdesk','customer support','customer service','support team','madad','مدد'],
 cost:['price','prices','fees','charges','charge','costs','keemat','qeemat','قیمت'],
 deadline:['due by','time limit','deadline','return window','cutoff','last date','by when','kitne din','kitni dair','آخری تاریخ'],
 work:['business','working'],
 teammate:['teammates','member','members','users','seats'],
 include:['includes','included','including'],
 start:['starts','begins','opening','opens','open'],
 receive:['arrives','arrival','get it','receive','received'],
 approve:['approved','approval']
};
const stop=new Set("a an and are as at be by can could did do does for from had has have how i in is it its my of on or should tell than that the there these they this to was were what when where which who will with would you your about please before after until long much many ke ki ka liye hai hain kitne kya aur hai mein ho kab".split(" "));
const escape=text=>text.replace(/[.*+?^$${}()|[\]\\]/g,"\\$&");
const aliases=Object.entries(groups).flatMap(([canonical,words])=>[...words,canonical].map(word=>[word,canonical])).sort((a,b)=>b[0].length-a[0].length);
const regex=aliases.map(([a,c])=>[new RegExp("(?<![\\p{L}\\p{N}])"+escape(a)+"(?![\\p{L}\\p{N}])","gu"),c]);
function normalize(s){
 let text=String(s).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}+£$€:.\s-]/gu," ");
 for(const [pattern,canonical] of regex)text=text.replace(pattern,canonical);
 return text;
}
function tokens(s){return [...new Set((normalize(s).match(/[\p{L}\p{N}]+/gu)??[]).filter(x=>!stop.has(x)))];}
const duration=/\b(?:[0-9]+|one|two|three|four|five|six|seven|eight|nine|ten|fourteen|thirty)\s+(?:(?:calendar|business|working)\s+)?(?:day|week|month|hour|minute)s?\b/i;
const time=/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|noon|midnight|january|february|march|april|may|june|july|august|september|october|november|december)\b|\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\b\d{4}-\d{2}-\d{2}\b/i;
const price=/(?:[£$€]\s*\d|\b\d+(?:\.\d+)?\s*(?:gbp|usd|pkr|rupees|pounds|dollars)\b|\b(?:no charge|free of charge)\b)/i;
const quantity=/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i;
function mode(q){
 const n=normalize(q);
 if(/\b(?:how much|cost)\b|کتنی قیمت/.test(n))return "price";
 if(/\b(?:how long|deadline|kitne din)\b|کتنے دن/.test(n))return "duration";
 if(/\bhow many\b/.test(n))return "quantity";
 if(/\b(?:when|kab|what time)\b|کب/.test(n))return "time";
 return "detail";
}
const generic=new Set(["deadline","cost","start","receive","approve","available","availability","window","request","ask","arrive","count"]);
const sourceEvidence={price,duration,time,quantity};
const sentence=text=>text.split(/(?<=[.!?])\s+|\n+/).map(x=>x.trim()).filter(Boolean);
function clause(documents,question){
 const intent=mode(question), raw=tokens(question), terms=raw.filter(w=>!generic.has(w));
 if(!terms.length)return null;
 const ranked=[];
 for(const doc of documents){
  if(!Array.isArray(doc.passages))continue;
  const title=new Set(tokens(doc.name.replace(/\.[a-z0-9]+$/i,"")));
  for(const [passage,body] of doc.passages.entries()){
   const context=new Set(tokens(body)), all=new Set([...context,...title]);
   const aligned=terms.filter(t=>all.has(t)).length;
   if(aligned!==terms.length||!terms.some(t=>context.has(t)))continue;
   for(const fragment of sentence(body)){
    const ft=new Set(tokens(fragment));
    if(!terms.some(t=>ft.has(t))&&intent==="detail")continue;
    const evidence=sourceEvidence[intent];
    if(evidence&&!evidence.test(fragment)&&!(intent==="time"&&duration.test(fragment)))continue;
    const processing=/\b(?:approve|receive)\b/.test(normalize(question));
    const periodScore=intent==="duration"?(processing?(/\b(?:approve|original payment method)\b/.test(normalize(fragment))?10:-7):(/\b(?:request|delivery)\b/.test(normalize(fragment))?8:0)):0;
    const score=terms.filter(t=>ft.has(t)).length*5+raw.filter(t=>ft.has(t)).length*2+terms.filter(t=>title.has(t)).length+periodScore;
    ranked.push({text:fragment,score,doc,passage});
   }
  }
 }
 ranked.sort((a,b)=>b.score-a.score||a.text.length-b.text.length);
 const best=ranked[0];if(!best)return null;
 return {text:best.text,sources:[{documentId:best.doc.id,passage:best.passage,label:best.doc.name}]};
}
export function findAnswer(documents,question){
 if(!Array.isArray(documents)||typeof question!=="string")return null;
 const parts=question.split(/\?\s*|\s+and\s+(?=(?:when|where|what|who|why|how)\s)/i).map(t=>t.replace(/^\s*and\s+/i,"").trim()).filter(Boolean);
 if(parts.length<1||parts.length>3)return null;
 const answers=parts.map(p=>clause(documents,p));
 if(answers.some(x=>!x))return null;
 return {text:[...new Set(answers.map(a=>a.text))].join("\n\n"),sources:[...new Map(answers.flatMap(a=>a.sources).map(s=>[s.documentId+":"+s.passage,s])).values()]};
}
