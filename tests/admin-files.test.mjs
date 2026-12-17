import test from "node:test";
import assert from "node:assert/strict";
import {prepareAdminDocument,openAdminLibrary,LIBRARY_DB} from "../archive/ai-agent-web/admin-store.mjs";
import {findAnswer} from "../archive/ai-agent-web/local-search.mjs";
import {createPreview,ask} from "../archive/ai-agent-web/workspace.mjs";
test("uses private library sources and never shares them with the public sample",()=>{
 const raw=new TextEncoder().encode("Fountain Workshop\n\nThe fountain workshop costs £35.").buffer;
 const doc=prepareAdminDocument("Fountain rates.txt",raw,"owner-1");
 const answer=findAnswer([doc],"How much does the fountain workshop cost?");
 assert.match(answer.text,/£35/);
 assert.equal(answer.sources[0].documentId,doc.id);
 assert.deepEqual(ask(createPreview(),"How much does the fountain workshop cost?").sources,[]);
 assert.equal(LIBRARY_DB,"private-agents-owner-library-v1");
});
test("rejects unsupported, oversized, invalid UTF-8 and blocked local storage",async()=>{
 assert.throws(()=>prepareAdminDocument("picture.pdf",new ArrayBuffer(20),"id"),/TXT/);
 assert.throws(()=>prepareAdminDocument("large.txt",new ArrayBuffer(1048577),"id"),/1 MB/);
 assert.throws(()=>prepareAdminDocument("invalid.txt",Uint8Array.of(255).buffer,"id"),/UTF-8/);
 await assert.rejects(openAdminLibrary(null),/does not allow/);
});
