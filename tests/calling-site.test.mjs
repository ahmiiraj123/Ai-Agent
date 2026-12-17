import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
test('the home page and legacy invite path are the same calling-only experience',()=>{
 const html=read('public/index.html');
 assert.equal(html,read('public/voice.html'));
 assert.match(html,/<title>Callroom<\/title>/);
 for(const id of ['start','join','mute','end','inviteQr','participants','statusWrap'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.doesNotMatch(html,/AI-AGENT|workspace|admin\.html|app\.mjs|document Q&A/i);
});
test('retired agent files are archived outside publication',()=>{
 for(const name of ['admin.html','admin.mjs','app.mjs','workspace.mjs','local-search.mjs','admin-store.mjs','owner.css','styles.css']){
  assert.equal(existsSync(new URL('public/'+name,root)),false,name);
  assert.equal(existsSync(new URL('archive/ai-agent-web/'+name,root)),true,name);
 }
});
