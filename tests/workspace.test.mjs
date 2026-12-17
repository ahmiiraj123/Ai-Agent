import test from "node:test";
import assert from "node:assert/strict";
import {createPreview, ask, newChat, addTextFile, getSource, removeDocument} from "../archive/ai-agent-web/workspace.mjs";

test("answer uses the exact cited excerpt from the documents and refuses an unsupported question",()=>{
 const w=createPreview();
 const reply=ask(w,"What is the refund deadline?");
 assert.match(reply.text,/14 calendar days/);
 assert.equal(reply.sources.length,1);
 assert.ok(getSource(w,reply.sources[0]).text.includes(reply.text));
 assert.deepEqual(ask(w,"What is Jupiter's orbital period?").sources,[]);
 assert.match(w.chats[0].messages.at(-1).text,/couldn’t find/i);
});
test("rejects blank/overlong questions and separates chats",()=>{
 const w=createPreview();
 assert.throws(()=>ask(w,"  "),/question/i);
 assert.throws(()=>ask(w,"x".repeat(1201)),/1200/);
 ask(w,"What is the refund deadline?");
 const initial=w.selectedChatId;
 newChat(w);
 assert.notEqual(w.selectedChatId,initial);
 assert.equal(w.chats.filter(c=>c.messages.length===2).length,1);
});
test("accepts preview text files but not unsupported, oversized or blank files",()=>{
 const w=createPreview();
 assert.throws(()=>addTextFile(w,{name:"bad.pdf",size:40},"data"),/TXT or Markdown/);
 assert.throws(()=>addTextFile(w,{name:"bad.txt",size:1048577},"data"),/1 MB/);
 assert.throws(()=>addTextFile(w,{name:"bad.txt",size:5},"   "),/empty/);
 const text="Bamboo Festival\n\nThe bamboo festival starts at noon July 27.";
 const added=addTextFile(w,{name:"bamboo.md",size:64},text);
 const reply=ask(w,"When does the bamboo festival start?");
 assert.equal(reply.sources[0].documentId,added.id);
 assert.match(reply.text,/noon July 27/);
 removeDocument(w,added.id);
 assert.equal(getSource(w,reply.sources[0]),null);
 assert.deepEqual(ask(w,"When does the bamboo festival start?").sources,[]);
});
test("synthetic preview workspaces never share uploaded text",()=>{
 const a=createPreview(), b=createPreview();
 const file=addTextFile(a,{name:"secret.txt",size:48},"Nebulacake pickup is Friday before 6pm.");
 assert.match(ask(a,"Nebulacake pickup").text,/Friday/);
 assert.equal(getSource(b,{documentId:file.id,passage:0}),null);
 assert.deepEqual(ask(b,"Nebulacake pickup").sources,[]);
});

test("the Team plan example returns the cited Team excerpt",()=>{
 const w=createPreview(),r=ask(w,"What does the Team plan include?");
 assert.match(r.text,/five teammates/);
 assert.ok(getSource(w,r.sources[0]).text.includes(r.text));
});
