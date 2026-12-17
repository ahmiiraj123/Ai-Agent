import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrivateAiPreview} from '../public/preview-ai.mjs';
import {createPreview, previewSources} from '../public/workspace.mjs';
const code='synthetic-owner-preview-code-test-0000';
const uploads=[{id:'p-1',text:'Exact text one',documentId:'doc-private',passage:0,label:'Private Filename.txt'}];

test('off is default, rejects API-like input, and does not call a network without candidate excerpts',async()=>{
 let calls=0;
 const mode=createPrivateAiPreview({fetcher:async()=>{calls++;}});
 assert.equal(mode.enabled(),false);
 await assert.rejects(mode.answer('What?',uploads),/not enabled/i);
 assert.throws(()=>mode.enable('sk-not-a-real-key-never-use0000000'),/access code/i);
 assert.throws(()=>mode.enable('invalid.whitespace or punctuation'),/access code/i);
 mode.enable(code);
 const result=await mode.answer('What?',[]);
 assert.deepEqual(result.sources,[]);
 assert.equal(calls,0);
 mode.disable();
 assert.equal(mode.enabled(),false);
});

test('a live request sends only question and selected excerpt IDs/text, without browser credentials or redirects',async()=>{
 const mode=createPrivateAiPreview({fetcher:async(url,opts)=>{
  assert.equal(url,'/api/preview-answer');assert.equal(opts.method,'POST');
  assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');assert.equal(opts.credentials,'omit');
  assert.equal(opts.headers.Authorization,'Bearer '+code);
  assert.deepEqual(JSON.parse(opts.body),{question:'What?',excerpts:[{id:'p-1',text:'Exact text one'}]});
  return Response.json({answer:'From the file.',citations:['p-1']});
 }});
 mode.enable(code);
 assert.deepEqual(await mode.answer('What?',uploads),{text:'From the file.',sources:[{documentId:'doc-private',passage:0,label:'Private Filename.txt'}]});
});

test('rejects unknown citations and refuses to display uncited generated answers',async()=>{
 for(const [citations,error] of [[['unknown'],true],[[],false]]){
  const mode=createPrivateAiPreview({fetcher:async()=>Response.json({answer:'Do not display.',citations})});
  mode.enable(code);
  if(error)await assert.rejects(mode.answer('What?',uploads),/source/i);
  else {const result=await mode.answer('What?',uploads);assert.notEqual(result.text,'Do not display.');assert.deepEqual(result.sources,[]);}
 }
});

test('unavailable and unauthorized errors are benign, and lock cancels pending work',async()=>{
 for(const [status,error] of [[503,/not configured/i],[401,/access code/i],[502,/temporarily/i]]){
  const mode=createPrivateAiPreview({fetcher:async()=>new Response('secret provider response',{status})});
  mode.enable(code);await assert.rejects(mode.answer('What?',uploads),error);
 }
 let finish;
 const locked=createPrivateAiPreview({fetcher:async()=>new Promise(resolve=>{finish=resolve;} )});
 locked.enable(code);
 const pending=locked.answer('What?',uploads);locked.disable();
 finish(Response.json({answer:'Old reply.',citations:['p-1']}));
 await assert.rejects(pending,/cancelled/i);
});

test('selects local matched text with opaque per-request IDs and bounded sizes',()=>{
 const w=createPreview();
 const sources=previewSources(w,'What is the refund deadline?');
 assert.ok(sources.length>=1&&sources.length<=6);
 assert.match(sources[0].text,/14 calendar days/);
 assert.match(sources[0].id,/^p-[0-9]+$/);
 assert.ok(sources.reduce((n,s)=>n+s.text.length,0)<=8000);
 assert.deepEqual(previewSources(w,'What is Jupiter’s orbital period?'),[]);
});
