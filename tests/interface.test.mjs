import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
class FakeNode {
 constructor(tag="div",text){this.tag=tag;this.textContent=text??"";this.children=[];this.events={};this.dataset={};this.attrs={};this.value="";this.files=[];}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(k,v){this.events[k]=v;}
 get childElementCount(){return this.children.length;}
 showModal(){this.open=true;}
 focus(){this.focused=true;}
 querySelector(tag){return this.children.find(n=>n.tag===tag);}
 dispatch(name){return this.events[name]?.({preventDefault(){},currentTarget:this});}
 descendants(){return this.children.flatMap(child=>[child,...child.descendants()]);}
}
test("preview entry point supports sample Q&A, citation, chat, upload, and removal",async()=>{
 const html=readFileSync(new URL("../archive/ai-agent-web/index.html",import.meta.url),"utf8");
 const css=readFileSync(new URL("../archive/ai-agent-web/styles.css",import.meta.url),"utf8");
 assert.match(html,/name="viewport"/);
 assert.match(css,/@media\(max-width:760px\)/);
 assert.match(html,/role="log" aria-live="polite"/);
 assert.match(html,/connect-src 'none'/);
 const nodes=Object.fromEntries([...html.matchAll(/<([a-z]+)[^>]* id="([^"]+)"/g)].map(m=>[m[2],new FakeNode(m[1])]));
 const sample=new FakeNode("button","What is the refund deadline?");
 nodes.upload.append(new FakeNode("button"));
 globalThis.document={getElementById:id=>nodes[id],querySelectorAll:()=>[sample],createElement:tag=>new FakeNode(tag)};
 globalThis.matchMedia=()=>({matches:true});
 await import("../archive/ai-agent-web/app.mjs");
 assert.equal(nodes.rail.open,false);
 assert.equal(nodes.docs.children.length,3);
 sample.dispatch("click");
 assert.equal(nodes.question.value,sample.textContent);
 nodes.ask.dispatch("submit");
 assert.equal(nodes.messages.children.length,2);
 assert.ok(nodes.messages.descendants().some(n=>/14 calendar days/.test(n.textContent)));
 nodes.messages.descendants().find(n=>n.textContent==="Returns policy.txt").dispatch("click");
 assert.equal(nodes.source.open,true);
 assert.match(nodes["source-body"].textContent,/14 calendar days/);
 nodes["new-chat"].dispatch("click");
 assert.equal(nodes.messages.children.length,0);
 assert.equal(nodes.chats.children.length,2);
 nodes.file.files=[{name:"fixture.txt",size:63,text:async()=>"Nebulacake delivery happens Monday after lunch."}];
 await nodes.upload.dispatch("submit");
 assert.equal(nodes.docs.children.length,4);
 nodes.question.value="When is Nebulacake delivery?";
 nodes.ask.dispatch("submit");
 assert.ok(nodes.messages.descendants().some(n=>/Monday after lunch/.test(n.textContent)));
 nodes.docs.descendants().find(n=>n.attrs["aria-label"]==="Remove fixture.txt").dispatch("click");
 assert.ok(nodes.messages.descendants().some(n=>/answer was removed/.test(n.textContent)));
 assert.equal(nodes.docs.children.length,3);
});
