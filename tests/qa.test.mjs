import assert from "node:assert/strict";
import test from "node:test";
import {handleQuestion,extractiveAnswer} from "../server/qa.mjs";
const request=body=>new Request("https://agents.test/api/qa",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
const excerpt={id:"ours",fileName:"Policy.txt",location:"Section 2",text:"Office hours are 9 to 5."};
const defaults={authenticate:async()=>({subject:"alice"}),authorize:async(subject,slug)=>subject==="alice"&&slug==="alice-sandbox",
 reserveQuestion:async()=>true,retrieve:async()=>[excerpt],generate:extractiveAnswer};
test("private workspace slug is not proof of access; no lookup or billable call",async()=>{
 const result=await handleQuestion(request({workspace:"bob-sandbox",question:"What is the policy?"}),{...defaults,retrieve:()=>assert.fail("private-doc lookup ran")});
 assert.equal(result.status,404);
});
test("logged-out requests and client-supplied identity fail before document lookup",async()=>{
 let res=await handleQuestion(request({workspace:"alice-sandbox",question:"Ask"}),{...defaults,authenticate:async()=>null,retrieve:()=>assert.fail("lookup ran")});
 assert.equal(res.status,401);
 res=await handleQuestion(request({workspace:"alice-sandbox",question:"Ask",userId:"somebody"}),defaults);
 assert.equal(res.status,400);
});
test("lack of evidence safely returns no answer; citations are limited to retrieved excerpts",async()=>{
 let res=await handleQuestion(request({workspace:"alice-sandbox",question:"Office hours?"}),{...defaults,retrieve:async()=>[],generate:()=>assert.fail("model ran")});
 assert.deepEqual(await res.json(),{answer:"I couldn’t find an answer in your documents.",sources:[]});
 res=await handleQuestion(request({workspace:"alice-sandbox",question:"Office hours?"}),defaults);
 assert.deepEqual((await res.json()).sources,[{fileName:"Policy.txt",location:"Section 2"}]);
 res=await handleQuestion(request({workspace:"alice-sandbox",question:"Office hours?"}),{...defaults,generate:async()=>({answer:"from another customer",sourceIds:["foreign"]})});
 assert.deepEqual((await res.json()).sources,[]);
});
test("quota is enforced before search or generation",async()=>{
 const res=await handleQuestion(request({workspace:"alice-sandbox",question:"Office hours?"}),{...defaults,reserveQuestion:async()=>false,retrieve:()=>assert.fail("lookup ran")});
 assert.equal(res.status,429);
});
