import {createPreview,ask,newChat,getSource,addTextFile,removeDocument,LIMITS,recordAnswer,previewSources} from "./workspace.mjs";
import {createPrivateAiPreview,PREVIEW_QUESTION_MAX} from "./preview-ai.mjs";
const w=createPreview(), $=id=>document.getElementById(id), ai=createPrivateAiPreview();
const localNotice=$("mode-notice").textContent;
let currentAsk=0;
function stopAsking(){
 currentAsk++;
 ai.cancel();
 $("ask-button").disabled=false;
 $("ask-status").textContent="";
}
function drawMode(){
 const enabled=ai.enabled();
 $("preview-form").hidden=enabled;$("preview-disable").hidden=!enabled;
 $("preview-badge").textContent=enabled?"Private AI preview":"Local preview";
 $("mode-notice").textContent=enabled?"Private AI preview is on. Asking sends the question and selected excerpts to OpenAI. Use sample files only.":localNotice;
 $("question").maxLength=enabled?PREVIEW_QUESTION_MAX:LIMITS.questionChars;
}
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
  const li=ui("li"), button=action(c.title,()=>{stopAsking();w.selectedChatId=c.id;draw();$("question").focus();},"chat");
  if(c.id===w.selectedChatId)button.setAttribute("aria-current","true");li.append(button);return li;
 }));
 $("doc-count").textContent=String(w.documents.length);
 $("docs").replaceChildren(...w.documents.map(d=>{
  const li=ui("li",undefined,"document");
  const open=action(d.name,()=>inspect({documentId:d.id,passage:0}),"doc-link");
  const remove=action("×",()=>{stopAsking();removeDocument(w,d.id);$("messages").replaceChildren();draw();$("file").focus();$("upload-status").textContent="Removed "+d.name+" from the preview.";},"remove");
  remove.setAttribute("aria-label","Remove "+d.name);li.append(open,remove);return li;
 }));
 $("welcome").hidden=!!chat.messages.length;
 // Appending to the log lets assistive technology announce only new messages.
 if($("messages").dataset.chat!==chat.id||oldCount>chat.messages.length){
  $("messages").dataset.chat=chat.id;$("messages").replaceChildren();
 }
 chat.messages.slice($("messages").childElementCount).forEach(m=>{
  const article=ui("article",undefined,"bubble "+m.kind);
  article.append(ui("p",m.kind==="question"?"YOU":m.mode==="ai"?"PRIVATE AI PREVIEW":"DOCUMENT PREVIEW","label"),ui("p",m.text,"message-text"));
  if(m.sources?.length){
   const sourceList=ui("div",undefined,"citations");sourceList.append(ui("small","SOURCE"));
   for(const source of m.sources)sourceList.append(action(source.label,()=>inspect(source),"outline"));
   article.append(sourceList);
  }
  $("messages").append(article);
 });
}
$("new-chat").addEventListener("click",()=>{stopAsking();newChat(w);draw();$("question").focus();});
for(const example of document.querySelectorAll(".sample"))example.addEventListener("click",()=>{$("question").value=example.textContent;$("question").focus();});
$("preview-form").addEventListener("submit",event=>{
 event.preventDefault();
 const field=$("preview-code"), value=field.value;
 field.value="";
 try{
  ai.enable(value);drawMode();
  $("preview-status").textContent="Private AI preview selected. Your access code is checked when you ask a question.";
  $("question").focus();
 }catch(error){
  $("preview-status").textContent=error.message;
  field.focus();
 }
});
$("preview-disable").addEventListener("click",()=>{
 stopAsking();ai.disable();$("preview-code").value="";
 $("preview-status").textContent="Local preview is on. No question or excerpts will be sent.";
 drawMode();$("question").focus();
});
window.addEventListener("pagehide",()=>{
 stopAsking();ai.disable();$("preview-code").value="";$("preview-status").textContent="";drawMode();
});
$("ask").addEventListener("submit",async event=>{
 event.preventDefault();
 if($("ask-button").disabled)return;
 $("ask-status").textContent="";
 const question=$("question").value.trim();
 if(!ai.enabled()){
  try{ask(w,question);$("question").value="";draw();}
  catch(error){$("ask-status").textContent=error.message;}
  $("question").focus();return;
 }
 if(!question||question.length>PREVIEW_QUESTION_MAX){
  $("ask-status").textContent="Ask a question of up to 1000 characters.";return;
 }
 const run=++currentAsk,chatId=w.selectedChatId;
 $("ask-button").disabled=true;
 $("ask-status").textContent="Checking the selected excerpts…";
 try{
  const reply=await ai.answer(question,previewSources(w,question));
  if(run!==currentAsk||chatId!==w.selectedChatId||!ai.enabled())return;
  recordAnswer(w,question,{kind:"answer",mode:"ai",...reply},chatId);
  if($("question").value.trim()===question)$("question").value="";
  $("ask-status").textContent="";draw();
 }catch(error){
  if(run===currentAsk)$("ask-status").textContent=error.message;
 }finally{
  if(run===currentAsk){$("ask-button").disabled=false;$("question").focus();}
 }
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
