import {createPreview,ask,newChat,getSource,addTextFile,removeDocument,LIMITS} from "./workspace.mjs";
const w=createPreview(), $=id=>document.getElementById(id);
const ui=(tag,text,cls)=>{
 const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;
};
const action=(text,handler,cls)=>{
 const b=ui("button",text,cls);b.type="button";b.addEventListener("click",handler);return b;
};
function inspect(source){
 const found=getSource(w,source);if(!found)return;
 $("source-title").textContent=found.name;$("source-body").textContent=found.text;$("source").showModal();
}
function draw(){
 const chat=w.chats.find(c=>c.id===w.selectedChatId), oldCount=$("messages").childElementCount;
 $("chats").replaceChildren(...w.chats.map(c=>{
  const li=ui("li"), button=action(c.title,()=>{w.selectedChatId=c.id;draw();$("question").focus();},"chat");
  if(c.id===w.selectedChatId)button.setAttribute("aria-current","true");li.append(button);return li;
 }));
 $("doc-count").textContent=String(w.documents.length);
 $("docs").replaceChildren(...w.documents.map(d=>{
  const li=ui("li",undefined,"document");
  const open=action(d.name,()=>inspect({documentId:d.id,passage:0}),"doc-link");
  const remove=action("×",()=>{removeDocument(w,d.id);$("messages").replaceChildren();draw();$("file").focus();$("upload-status").textContent="Removed "+d.name+" from the preview.";},"remove");
  remove.setAttribute("aria-label","Remove "+d.name);li.append(open,remove);return li;
 }));
 $("welcome").hidden=!!chat.messages.length;
 // Appending to the log lets assistive technology announce only new messages.
 if($("messages").dataset.chat!==chat.id||oldCount>chat.messages.length){
  $("messages").dataset.chat=chat.id;$("messages").replaceChildren();
 }
 chat.messages.slice($("messages").childElementCount).forEach(m=>{
  const article=ui("article",undefined,"bubble "+m.kind);
  article.append(ui("p",m.kind==="question"?"YOU":"DOCUMENT PREVIEW","label"),ui("p",m.text,"message-text"));
  if(m.sources?.length){
   const sourceList=ui("div",undefined,"citations");sourceList.append(ui("small","SOURCE"));
   for(const source of m.sources)sourceList.append(action(source.label,()=>inspect(source),"outline"));
   article.append(sourceList);
  }
  $("messages").append(article);
 });
}
$("new-chat").addEventListener("click",()=>{newChat(w);draw();$("question").focus();});
for(const example of document.querySelectorAll(".sample"))example.addEventListener("click",()=>{$("question").value=example.textContent;$("question").focus();});
$("ask").addEventListener("submit",event=>{
 event.preventDefault();$("ask-status").textContent="";
 try{ask(w,$("question").value);$("question").value="";draw();}
 catch(error){$("ask-status").textContent=error.message;}
 $("question").focus();
});
$("upload").addEventListener("submit",async event=>{
 event.preventDefault();const file=$("file").files[0],button=event.currentTarget.querySelector("button");
 $("upload-status").textContent="";if(!file)return;
 if(file.size>LIMITS.fileBytes){$("upload-status").textContent="Choose a text file under 1 MB.";return;}
 button.disabled=true;
 try{addTextFile(w,file,await file.text());$("file").value="";draw();$("upload-status").textContent="Added "+file.name+" to this preview.";}
 catch(error){$("upload-status").textContent=error.message;}
 finally{button.disabled=false;}
});
if(matchMedia("(max-width: 760px)").matches)$("rail").open=false;
draw();
