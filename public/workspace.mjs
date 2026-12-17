import {findAnswer} from "./local-search.mjs";
const exampleDocuments=[
 {name:"Returns policy.txt",text:"Return window\n\nCustomers can request a refund within 14 calendar days after delivery. Contact support with your order number and keep the original packaging.\n\nApproved refunds are returned to the original payment method within five business days."},
 {name:"Support hours.txt",text:"Help desk\n\nOur support team is available Monday to Friday, 9 am to 5 pm UK time. The help desk is closed on UK bank holidays.\n\nIf you contact us outside those hours, leave your order number and we’ll reply on the next working day."},
 {name:"Product guide.txt",text:"Starter and Team plans\n\nThe Starter plan includes one workspace and one owner. The Team plan includes up to five teammates and a shared workspace.\n\nBoth sample plans can be changed monthly."}
];
const makeId=w=>String(++w.serial);
export const LIMITS=Object.freeze({fileBytes:1048576,questionChars:1200});
export function createPreview(){
 const w={preview:true,serial:0,documents:[],chats:[],selectedChatId:null};
 for(const d of exampleDocuments)addTextFile(w,{name:d.name,size:d.text.length},d.text);
 newChat(w);
 return w;
}
export function newChat(w){
 const item={id:makeId(w),title:"New conversation",messages:[]};
 w.chats.unshift(item);w.selectedChatId=item.id;return item;
}
export function addTextFile(w,file,text){
 if(!file?.name||typeof text!=="string"||!/\.(txt|md)$/i.test(file.name))throw Error("Choose a TXT or Markdown file for this preview.");
 if(file.size>LIMITS.fileBytes||new TextEncoder().encode(text).length>LIMITS.fileBytes)throw Error("Choose a text file under 1 MB.");
 if(!text.trim())throw Error("This file is empty.");
 const passages=text.trim().split(/\n\s*\n/).flatMap(section=>section.length>700?section.match(/[\s\S]{1,700}/g):section).map(p=>p.trim()).filter(Boolean);
 const item={id:makeId(w),name:file.name,passages};
 w.documents.push(item);return item;
}
export function removeDocument(w,id){
 w.documents=w.documents.filter(d=>d.id!==id);
 // Remove saved demo answers containing now-removed file text as well.
 for(const c of w.chats)c.messages=c.messages.map(m=>m.sources?.some(x=>x.documentId===id)?{kind:"answer",text:"This answer was removed because one of its source documents was deleted.",sources:[]}:m);
}
export function getSource(w,source){
 const doc=w.documents.find(d=>d.id===source.documentId);
 const text=doc?.passages[source.passage];
 return typeof text==="string"?{name:doc.name,text}:null;
}
export function ask(w,value){
 const question=typeof value==="string"?value.trim():"";
 if(!question)throw Error("Enter a question.");
 if(question.length>LIMITS.questionChars)throw Error("Keep your question within 1200 characters.");
 const chat=w.chats.find(c=>c.id===w.selectedChatId)??newChat(w);
 if(!chat.messages.length)chat.title=question;
 chat.messages.push({kind:"question",text:question});
 const found=findAnswer(w.documents,question);
 const answer={kind:"answer",...(found??{text:"I couldn’t find an answer in your files. Try a more specific question or add a relevant document.",sources:[]})};
 chat.messages.push(answer);return answer;
}
