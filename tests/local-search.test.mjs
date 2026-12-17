import assert from "node:assert/strict";
import test from "node:test";
import { findAnswer } from "../archive/ai-agent-web/local-search.mjs";
const docs=[
 {id:"return",name:"Returns policy.txt",passages:["Customers can request a refund within 14 calendar days after delivery. Contact support with your order number.","Approved refunds are returned to the original payment method within five business days."]},
 {id:"support",name:"Support hours.txt",passages:["Our support team is available Monday to Friday, 9 am to 5 pm UK time. The help desk is closed on UK bank holidays."]},
 {id:"plans",name:"Product guide.txt",passages:["The Starter plan includes one workspace and one owner. The Team plan includes up to five teammates and a shared workspace."]},
 {id:"shipping",name:"Shipping.txt",passages:["Delivery costs £4 for UK orders. Orders are dispatched within two business days."]}
];
test("understands paraphrases and preserves the exact evidence and citation",()=>{
 for(const q of ["What is the refund deadline?","By when can I ask for my money back?","Refund ke liye kitne din hain?"]){
  const r=findAnswer(docs,q);assert.match(r.text,/14 calendar days/);
  assert.equal(r.sources[0].documentId,"return");
  assert.ok(docs[0].passages[r.sources[0].passage].includes(r.text));
 }
});
test("distinguishes a return window from refund processing",()=>{
 const r=findAnswer(docs,"After approval how long until the refund arrives?");
 assert.match(r.text,/five business days/);
 assert.equal(r.sources[0].passage,1);
});
test("finds times, a price, and quantities without confusing them",()=>{
 assert.match(findAnswer(docs,"When is the help desk open?").text,/9 am to 5 pm/);
 assert.match(findAnswer(docs,"How much does UK shipping cost?").text,/£4/);
 assert.match(findAnswer(docs,"How many teammates can the Team plan have?").text,/five teammates/i);
});
test("rejects unrelated facts and unsupported scopes",()=>{
 assert.equal(findAnswer(docs,"What is Jupiter's orbital period?"),null);
 assert.equal(findAnswer(docs,"How much is shipping to Dubai?"),null);
 assert.equal(findAnswer(docs,"What is the refund fee?"),null);
});
test("answers both independently supported clauses and cites both",()=>{
 const r=findAnswer(docs,"What is the refund deadline? And when is the help desk open?");
 assert.match(r.text,/14 calendar days/);assert.match(r.text,/9 am to 5 pm/);
 assert.deepEqual(r.sources.map(s=>s.documentId),["return","support"]);
 assert.equal(findAnswer(docs,"What is the refund deadline? And when does Jupiter rise?"),null);
});

test("currency decimals are preserved in the quoted source",()=>{
 const r=findAnswer([{id:"p",name:"Rates.txt",passages:["Delivery costs £4.50 for UK orders. No weekend dispatch."]}],"How much is UK shipping?");
 assert.match(r.text,/£4.50/);
});
