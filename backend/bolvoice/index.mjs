const ORIGIN = 'https://ahmiiraj123.github.io';
let minute = 0, calls = 0, inflight = 0;
const MODEL = 'openai/gpt-oss-20b';
export default {
  async fetch(req) {
    const origin = req.headers.get('Origin');
    const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
    const json = (value,status=200,extra={}) => new Response(JSON.stringify(value),{status,headers:{...headers,...extra}});
    const path = new URL(req.url).pathname;
    if (path !== '/') return json({error:'Not found'},404);
    if (origin && origin !== ORIGIN) return json({error:'Origin not allowed'},403);
    if (req.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (req.method === 'GET') return json({status:'online',configured:Boolean(process.env.GROQ_API_KEY),model:MODEL});
    if (req.method !== 'POST') return json({error:'Method not allowed'},405);
    if (!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) return json({error:'JSON required'},415);
    if (Number(req.headers.get('Content-Length')) > 8192) return json({error:'Request too large'},413);
    let data;
    try {
      const reader = req.body?.getReader();
      if (!reader) return json({error:'Missing request body'},400);
      let size=0, chunks=[];
      while (true) {
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>8192){await reader.cancel();return json({error:'Request too large'},413);}
        chunks.push(Buffer.from(value));
      }
      data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {return json({error:'Invalid JSON'},400);}
    if(!data || typeof data.transcript !== 'string' || !data.transcript.trim() || data.transcript.length > 1000 || !['ur-PK','en-GB'].includes(data.language)) return json({error:'Invalid transcript or language'},400);
    const secret = process.env.GROQ_API_KEY;
    if (!secret) return json({error:'Voice service is not configured. Administrator must add GROQ_API_KEY.'},503);
    const now=Math.floor(Date.now()/60000);
    if(now!==minute){minute=now;calls=0;}
    // Best-effort per-instance budget; it does not authenticate callers or enforce an account-wide quota.
    if(calls>=15 || inflight>=2) return json({error:'Voice service is busy. Please try again shortly.'},429,{'Retry-After':'60'});
    calls++;inflight++;
    try {
      const upstream=await fetch('https://api.groq.com/openai/v1/chat/completions',{
        method:'POST',redirect:'error',
        headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
        body:JSON.stringify({model:MODEL,max_completion_tokens:512,reasoning_effort:'low',messages:[
          {role:'system',content:data.language==='ur-PK'?'You are a helpful voice assistant. Reply only in natural Urdu script, never Roman Urdu. Use 1 or 2 short sentences without markdown.':'You are a helpful voice assistant. Reply only in English, using 1 or 2 short sentences without markdown.'},
          {role:'user',content:data.transcript.trim()}]}),signal:AbortSignal.timeout(20000)});
      if(!upstream.ok) return json({error:upstream.status===429?'Groq free-tier quota reached. Try again later.':'Groq service error ('+upstream.status+').'},upstream.status===429?429:502);
      const result=await upstream.json();
      const reply=result.choices?.[0]?.message?.content?.trim();
      if(!reply)return json({error:'Groq returned no reply. Try again.'},502);
      return json({reply});
    } catch(e) {return json({error:e.name==='TimeoutError'?'Groq request timed out. Try again.':'Voice service could not reach Groq.'},502);}
    finally{inflight--;}
  }
};