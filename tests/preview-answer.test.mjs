import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/preview-answer.js';
const origin='https://ai-agent-preview.pages.dev', token='test_00000000000000000000000000000000000000';
const env={OPENAI_API_KEY:'synthetic_provider_key_for_tests_only',AGENT_PREVIEW_ACCESS_TOKEN:token};
const input={question:'What is the limit?',excerpts:[{id:'document:1',text:'The limit is twelve units.'}]};
const req=({method='POST',site=origin,bearer=token,body=JSON.stringify(input),extra={}}={})=>new Request(origin+'/api/preview-answer',{method,headers:{Origin:site,Authorization:'Bearer '+bearer,'Content-Type':'application/json',...extra},...(method==='GET'?{}:{body})});
const reply=value=>new Response(JSON.stringify({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(value)}]}]}),{headers:{'Content-Type':'application/json'}});
test('rejects wrong method, missing secrets, origin, token, and invalid body before fetch', async()=>{
 const saved=globalThis.fetch;let count=0;globalThis.fetch=async()=>{count++;throw Error('no call')};
 try{
  for(const [request,bindings,status] of [
   [req({method:'GET'}),env,405],[req(),{},503],[req(),{...env,AGENT_PREVIEW_ACCESS_TOKEN:'short'},503],
   [req({site:'https://evil.example'}),env,403],[req({bearer:'wrong'}),env,401],
   [req({body:'!'}),env,400],[req({body:'x'.repeat(33000)}),env,413],
   [req({extra:{'Content-Type':'text/plain'}}),env,415],
   [req({body:JSON.stringify({...input,excerpts:[...input.excerpts,...input.excerpts]})}),env,400],
   [req({body:JSON.stringify({...input,excerpts:[{id:'x',text:'x'.repeat(2001)}]})}),env,400],
  ])assert.equal((await onRequest({request,env:bindings})).status,status);
  assert.equal(count,0);
 }finally{globalThis.fetch=saved;}
});
test('calls only official Responses URL, no provider storage/tools; verifies quotation and maps no cites to fallback',async()=>{
 const saved=globalThis.fetch;
 let value={answer:'Twelve units.',citations:[{id:'document:1',quote:'twelve units'}]},sent=0;
 globalThis.fetch=async(url,opts)=>{
  sent++;assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(opts.redirect,'error');
  const body=JSON.parse(opts.body);assert.equal(body.store,false);assert.equal(body.tools,undefined);assert.equal(body.max_output_tokens,600);
  assert.equal(body.text.format.strict,true); assert.equal(body.input[0].role,'user');
  assert.deepEqual(JSON.parse(body.input[0].content[0].text),input);
  return reply(value);
 };
 try{
  const first=await onRequest({request:req(),env});
  assert.equal(first.status,200);assert.match(first.headers.get('Cache-Control'),/no-store/);
  assert.deepEqual(await first.json(),{answer:'Twelve units.',citations:['document:1']});
  for(const citations of [[{id:'imagined',quote:'twelve units'}],[{id:'document:1',quote:'fifteen units'}]]){
   value={answer:'False answer',citations};
   const bad=await onRequest({request:req(),env});assert.equal(bad.status,502);assert.deepEqual(await bad.json(),{error:'provider_unavailable'});
  }
  value={answer:'invented model response',citations:[]};
  const unsupported=await onRequest({request:req(),env});assert.equal(unsupported.status,200);
  assert.deepEqual((await unsupported.json()).citations,[]);assert.equal(sent,4);
 }finally{globalThis.fetch=saved;}
});
test('does not echo errors, keys, or excerpts when upstream fails',async()=>{
 const saved=globalThis.fetch;
 globalThis.fetch=async()=>new Response('synthetic_provider_key_for_tests_only',{status:500});
 try{
  const r=await onRequest({request:req(),env});assert.equal(r.status,502);
  assert.deepEqual(await r.json(),{error:'provider_unavailable'});
 }finally{globalThis.fetch=saved;}
});
