const ORIGIN = 'https://ahmiiraj123.github.io';
const MODEL = 'openai/gpt-oss-20b';
const WHISPER = 'whisper-large-v3-turbo';
const MAX_AUDIO = 4 * 1024 * 1024;
const MAX_TEXT_BODY = 8192;
const AUDIO_TYPES = {
  'audio/webm':'webm', 'video/webm':'webm', 'audio/ogg':'ogg',
  'application/ogg':'ogg', 'audio/mp4':'m4a', 'video/mp4':'mp4',
  'audio/x-m4a':'m4a', 'audio/m4a':'m4a', 'audio/mpeg':'mp3',
  'audio/wav':'wav', 'audio/x-wav':'wav', 'audio/flac':'flac'
};
let minute = 0, calls = 0, inflight = 0;
const urduScript = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;
const hindiScript = /[\u0900-\u097f]/;
const validHint = value => ['auto','ur-PK','en-GB'].includes(value);
function typedLanguage(text, hint) {
  if (urduScript.test(text) || hindiScript.test(text)) return 'ur-PK';
  return hint === 'ur-PK' ? 'ur-PK' : 'en-GB';
}
function spokenLanguage(text, detected, hint) {
  const value = String(detected || '').toLowerCase().trim();
  // Hindi and Urdu share a spoken register; Whisper sometimes writes Urdu in Devanagari.
  if (['urdu','ur','hindi','hi'].includes(value) || urduScript.test(text) || hindiScript.test(text)) return 'ur-PK';
  if (['english','en'].includes(value)) return 'en-GB';
  return typedLanguage(text, hint);
}
async function readLimited(req, max) {
  if (Number(req.headers.get('Content-Length')) > max) throw Object.assign(new Error('Request too large'), {status:413});
  const reader = req.body?.getReader();
  if (!reader) throw Object.assign(new Error('Missing request body'), {status:400});
  let size = 0;
  const chunks = [];
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw Object.assign(new Error('Request too large'), {status:413});
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}
function upstreamError(response, operation) {
  if (response.status === 429) return {status:429,error:'Groq free-tier quota reached. Try again later.'};
  return {status:502,error:operation + ' failed (Groq HTTP ' + response.status + '). Try again.'};
}
export default {
  async fetch(req) {
    const origin = req.headers.get('Origin');
    const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Profile'};
    const json = (value,status=200,extra={}) => new Response(JSON.stringify(value),{status,headers:{...headers,...extra}});
    const url = new URL(req.url);
    if (url.pathname !== '/') return json({error:'Not found'},404);
    if (origin && origin !== ORIGIN) return json({error:'Origin not allowed'},403);
    if (req.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (req.method === 'GET') return json({status:'online',configured:Boolean(process.env.GROQ_API_KEY),model:MODEL,transcriptionModel:WHISPER,audio:true,version:'memory-tts-v2',memory:true,tts:true});
    if (req.method !== 'POST') return json({error:'Method not allowed'},405);
    const type = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    const isAudio = Object.hasOwn(AUDIO_TYPES,type);
    if (!isAudio && type !== 'application/json') return json({error:'Send JSON text or a supported audio recording (WebM, Ogg, MP4, WAV, MP3).'},415);
    let transcript, language, recording, hint = url.searchParams.get('language') || 'auto';
    let profile={}, history=[];
    try{const h=req.headers.get('X-Profile');if(h)profile=JSON.parse(Buffer.from(h,'base64').toString('utf8'))}catch{}
    if (!validHint(hint)) return json({error:'Invalid language preference'},400);
    try {
      const bytes = await readLimited(req,isAudio ? MAX_AUDIO : MAX_TEXT_BODY);
      if (isAudio) {
        if (bytes.length < 128) return json({error:'Recording is empty or too short. Speak for a moment and try again.'},400);
        recording = bytes;
      } else {
        let data;
        try {data = JSON.parse(bytes.toString('utf8'));} catch {return json({error:'Invalid JSON'},400);}
        if (!data || typeof data.transcript !== 'string' || !data.transcript.trim() || data.transcript.length > 1000 || !validHint(data.language || 'auto')) return json({error:'Invalid transcript or language'},400);
        transcript = data.transcript.trim();
        if(data.profile&&typeof data.profile==='object')profile=data.profile;
        if(Array.isArray(data.history))history=data.history.slice(-20);
        language = typedLanguage(transcript,data.language || 'auto');
      }
    } catch(e) { return json({error:e.status ? e.message : 'Could not read request body'},e.status || 400); }
    const secret = process.env.GROQ_API_KEY;
    if (!secret) return json({error:'Voice service is not configured. Administrator must add GROQ_API_KEY.'},503);
    const now = Math.floor(Date.now()/60000);
    if (now !== minute) {minute=now;calls=0;}
    // Best-effort per-instance budget; no claim of account-wide quota or caller authentication.
    if (calls >= 15 || inflight >= 2) return json({error:'Voice service is busy. Please try again shortly.'},429,{'Retry-After':'60'});
    calls++; inflight++;
    try {
      if (isAudio) {
        const form = new FormData();
        form.append('file',new Blob([recording],{type}), 'recording.' + AUDIO_TYPES[type]);
        form.append('model',WHISPER);
        form.append('response_format','verbose_json');
        form.append('temperature','0');
        if (hint !== 'auto') form.append('language',hint === 'ur-PK' ? 'ur' : 'en');
        const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{
          method:'POST',redirect:'error',headers:{Authorization:'Bearer '+secret},body:form,signal:AbortSignal.timeout(30000)
        });
        if (!response.ok) {const e=upstreamError(response,'Audio transcription');return json({error:e.error},e.status);}
        const speech = await response.json();
        transcript = typeof speech.text === 'string' ? speech.text.trim() : '';
        const segments = Array.isArray(speech.segments) ? speech.segments : [];
        if (!transcript || (segments.length && segments.every(s => typeof s.no_speech_prob === 'number' && s.no_speech_prob > 0.85))) return json({error:'No clear speech detected. Please record again.'},422);
        if (transcript.length > 1000) return json({error:'Recording contains too much speech. Try a shorter message.'},422);
        language = spokenLanguage(transcript,speech.language,hint);
      }
      const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions',{
        method:'POST',redirect:'error',
        headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
        body:JSON.stringify({model:MODEL,max_completion_tokens:512,reasoning_effort:'low',messages:[
          {role:'system',content:'Your name is '+(String(profile.name||'Bol').slice(0,40))+'. You are the Softqira voice agent. Never say you are ChatGPT or an OpenAI model. '+(String(profile.personality||'Friendly, short and helpful.').slice(0,500))+' '+(String(profile.instructions||'').slice(0,1000))+(Array.isArray(profile.facts)&&profile.facts.length?' Known facts: '+profile.facts.slice(0,30).join('; ').slice(0,2000):'')+(language==='ur-PK'?' Reply only in natural Urdu script, never Roman Urdu.':' Reply only in English.')+' Use 1 or 2 short sentences without markdown.'},
          ...history.filter(h=>h&&typeof h.text==='string').map(h=>({role:h.role==='agent'?'assistant':'user',content:String(h.text).slice(0,500)})),
          {role:'user',content:transcript}]}),signal:AbortSignal.timeout(20000)
      });
      if (!upstream.ok) {const e=upstreamError(upstream,'AI reply');return json({error:e.error},e.status);}
      const result = await upstream.json();
      const reply = result.choices?.[0]?.message?.content?.trim();
      if (!reply) return json({error:'Groq returned no reply. Try again.'},502);
      const bye=/\b(bye|goodbye|allah hafiz|khuda hafiz)\b/i.test(transcript)||/اللہ حافظ|خدا حافظ|بند کرو|الوداع/.test(transcript);
      let audioBase64=null;
      try{
        const tl=profile.voice==='ur'?'ur':profile.voice==='en'?'en':language==='ur-PK'?'ur':'en';
        const chunks=[];let rest=reply.replace(/\s+/g,' ').trim();
        while(rest.length>170){let cut=rest.lastIndexOf(' ',170);if(cut<60)cut=170;chunks.push(rest.slice(0,cut));rest=rest.slice(cut).trim()}
        if(rest)chunks.push(rest);
        const parts=[];
        for(const c of chunks){
          const t=await fetch('https://translate.google.com/translate_tts?ie=UTF-8&tl='+tl+'&client=tw-ob&q='+encodeURIComponent(c),{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(10000)});
          if(!t.ok)throw new Error('tts '+t.status);
          parts.push(Buffer.from(await t.arrayBuffer()));
        }
        audioBase64=Buffer.concat(parts).toString('base64');
      }catch{}
      return json({reply,transcript,language,audio:isAudio,audioBase64,bye});
    } catch(e) {
      return json({error:e.name==='TimeoutError'||e.name==='AbortError'?'Groq request timed out. Try again.':'Voice service could not reach Groq.'},502);
    } finally {inflight--;}
  }
};