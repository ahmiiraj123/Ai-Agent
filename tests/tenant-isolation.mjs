import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const {PGlite}=await import(process.env.PGLITE_MODULE ?? "@electric-sql/pglite");
const db=new PGlite();
await db.exec(readFileSync(new URL("../db/schema.sql",import.meta.url),"utf8"));
const q=(sql,args=[])=>db.query(sql,args);
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,"0");
const [A,B,C,D1,D2,X1,X2,M1,M2]=Array.from({length:9},(_,i)=>uuid(i+1));
await q("insert into private_agents.workspaces(id,owner_subject,link_slug) values($1,'alice','alice-agent'),($2,'bob','bob-agent'),($3,'chris','chris-agent')",[A,B,C]);
await q("insert into private_agents.entitlements(workspace_id,state) values($1,'sandbox'),($2,'sandbox'),($3,'inactive')",[A,B,C]);
async function as(actor,f){
 await db.exec("begin; set local role private_agents_app");
 try{if(actor!==null)await q("select set_config('private_agents.actor_id',$1,true)",[actor]);await f();await db.exec("commit");}
 catch(e){await db.exec("rollback");throw e;}
}
async function denied(sql,params=[]){
 await db.exec("savepoint attempt");
 try{await assert.rejects(q(sql,params),e=>['42501','23503'].includes(e.code));}
 finally{await db.exec("rollback to savepoint attempt; release savepoint attempt");}
}
async function seed(w,d,c,m,filename,content){
 await q("insert into private_agents.documents(id,workspace_id,filename,content_type) values($1,$2,$3,'text/plain')",[d,w,filename]);
 await q("insert into private_agents.document_chunks(workspace_id,document_id,ordinal,body) values($1,$2,0,$3)",[w,d,content]);
 await q("insert into private_agents.conversations(id,workspace_id) values($1,$2)",[c,w]);
 await q("insert into private_agents.messages(id,workspace_id,conversation_id,speaker,body) values($1,$2,$3,'assistant','A cited answer')",[m,w,c]);
 await q("insert into private_agents.message_citations(workspace_id,message_id,document_id,chunk_ordinal) values($1,$2,$3,0)",[w,m,d]);
}
await as("alice",async()=>seed(A,D1,X1,M1,"alice.txt","shared keyword red-private"));
await as("bob",async()=>seed(B,D2,X2,M2,"bob.txt","shared keyword blue-secret"));
await as("alice",async()=>{
 const ws=(await q("select * from private_agents.my_workspace()")).rows;
 assert.deepEqual(ws.map(r=>r.workspace_id),[A]);
 assert.equal((await q("select id,link_slug from private_agents.workspaces where link_slug='bob-agent'")).rows.length,0);
 for(const [table,field,id] of [["documents","id",D2],["document_chunks","document_id",D2],["conversations","id",X2],["messages","id",M2],["message_citations","document_id",D2]])
  assert.equal((await q(`select * from private_agents.${table} where ${field}=$1`,[id])).rows.length,0);
 assert.deepEqual((await q("select filename,body from private_agents.search_chunks('shared keyword')")).rows,[{filename:"alice.txt",body:"shared keyword red-private"}]);
 assert.equal((await q("select * from private_agents.search_chunks('blue-secret')")).rows.length,0);
 assert.equal((await q("delete from private_agents.documents where id=$1",[D2])).affectedRows,0);
 await denied("insert into private_agents.documents(workspace_id,filename,content_type) values ($1,'bad','text/plain')",[B]);
 await denied("insert into private_agents.messages(workspace_id,conversation_id,speaker,body) values($1,$2,'user','bad')",[A,X2]);
 await denied("insert into private_agents.message_citations(workspace_id,message_id,document_id,chunk_ordinal) values($1,$2,$3,0)",[A,M1,D2]);
 await denied("update private_agents.entitlements set state='active'");
 await denied("update private_agents.workspaces set owner_subject='mallory'");
});
await as("bob",async()=>{
 assert.deepEqual((await q("select filename from private_agents.search_chunks('shared keyword',2)")).rows,[{filename:"bob.txt"}]);
});
await as(null,async()=>{
 assert.equal((await q("select * from private_agents.my_workspace()")).rows.length,0);
 assert.equal((await q("select * from private_agents.search_chunks('shared keyword')")).rows.length,0);
 await denied("insert into private_agents.conversations(workspace_id) values($1)",[A]);
});
await as("chris",async()=>{
 const [w]=(await q("select * from private_agents.my_workspace()")).rows;
 assert.equal(w.entitled,false);
 assert.equal((await q("select * from private_agents.documents")).rows.length,0);
 await denied("insert into private_agents.conversations(workspace_id) values($1)",[C]);
});
await q("update private_agents.entitlements set expires_at=now()-interval '1 second' where workspace_id=$1",[A]);
await as("alice",async()=>{
 assert.equal((await q("select * from private_agents.documents")).rows.length,0);
 assert.equal((await q("select * from private_agents.search_chunks('shared keyword')")).rows.length,0);
});
await db.close();
console.log("Private agents: tenant/RLS, active and inactive entitlement, guessed IDs, safe citations and grounded retrieval passed.");
