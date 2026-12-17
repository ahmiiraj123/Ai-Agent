import {prepareAdminDocument,openAdminLibrary} from "./admin-store.mjs";
import {findAnswer} from "./local-search.mjs";
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const btn=(text,fn)=>{const b=node("button",text,"outline");b.type="button";b.addEventListener("click",fn);return b;};
const output=$("owner-answer"),status=$("owner-state");
let library,busy=false;
function lock(next){
 busy=next;
 $("owner-upload-btn").disabled=busy||!library;
 $("owner-query-btn").disabled=busy||!library;
}
$("owner-source-close").addEventListener("click",()=>$("owner-source").close());
async function openSource({documentId,passage}){
 try{
  const doc=(await library.list()).find(d=>d.id===documentId);
  if(!doc||typeof doc.passages[passage]!=="string"){output.replaceChildren(node("p","This source is no longer in the local library."));return;}
  $("owner-source-title").textContent=doc.name;
  $("owner-source-text").textContent=doc.passages[passage];
  $("owner-source").showModal();
 }catch{status.textContent="Could not read the source from this browser.";}
}
function draw(docs){
 $("owner-docs").replaceChildren(...docs.map(d=>{
  const li=node("li",undefined,"document"),name=node("span",d.name);
  const remove=btn("Remove",async()=>{
   if(!library||busy||!window.confirm("Remove this file from this browser’s local library?"))return;
   lock(true);
   try{await library.remove(d.id);output.replaceChildren();draw(await library.list());status.textContent="Removed from this browser.";$("owner-file").focus();}
   catch(e){status.textContent=e.message;}
   finally{lock(false);}
  });
  remove.setAttribute("aria-label","Remove "+d.name);li.append(name,remove);return li;
 }));
 status.textContent=docs.length?docs.length+" local file"+(docs.length===1?"":"s")+".":"No files in this local library yet.";
}
$("owner-upload").addEventListener("submit",async e=>{
 e.preventDefault();if(!library||busy)return;
 const input=$("owner-file"),file=input.files[0];if(!file)return;
 if(file.size>1048576){status.textContent="Choose a text file under 1 MB.";return;}
 lock(true);
 try{await library.add(prepareAdminDocument(file.name,await file.arrayBuffer()));input.value="";output.replaceChildren();draw(await library.list());status.textContent="Saved to this browser’s library.";}
 catch(e){status.textContent=e.message;}
 finally{lock(false);}
});
$("owner-query").addEventListener("submit",async e=>{
 e.preventDefault();if(!library||busy)return;
 const q=$("owner-question").value.trim();output.replaceChildren();
 if(!q||q.length>1200){output.append(node("p","Enter a question of up to 1,200 characters."));return;}
 lock(true);
 try{
  const docs=await library.list(),result=findAnswer(docs,q),panel=node("article",undefined,"bubble answer");
  panel.append(node("p","LOCAL TEST ANSWER","label"),node("p",result?.text??"I couldn’t find an answer in your local files.","message-text"));
  for(const cite of result?.sources??[]){
   const doc=docs.find(d=>d.id===cite.documentId);
   if(doc&&typeof doc.passages[cite.passage]==="string")panel.append(btn("Open source: "+doc.name,()=>void openSource(cite)));
  }
  output.append(panel);
 }catch{output.append(node("p","Could not read the local library for this test."));}
 finally{lock(false);}
});
try{library=await openAdminLibrary();draw(await library.list());lock(false);}catch(e){status.textContent=e.message;}
