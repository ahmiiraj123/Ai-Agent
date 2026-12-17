export const LIBRARY_DB="private-agents-owner-library-v1";
const STORE="owner-documents",FILE_LIMIT=1048576,MAX_DOCS=25,MAX_BYTES=5242880;
export function prepareAdminDocument(fileName,buffer,id=globalThis.crypto.randomUUID()){
 if(typeof fileName!=="string"||fileName.length>200||!/\.(txt|md)$/i.test(fileName))throw Error("Choose a TXT or Markdown file.");
 if(!(buffer instanceof ArrayBuffer)||!buffer.byteLength||buffer.byteLength>FILE_LIMIT)throw Error("Choose a non-empty text file under 1 MB.");
 let text;try{text=new TextDecoder("utf-8",{fatal:true}).decode(buffer);}catch{throw Error("Save this file as UTF-8 text before adding it.");}
 if(!text.trim()||text.includes("\0"))throw Error("The file is empty or does not contain valid text.");
 const passages=text.trim().split(/\n[ \t]*\n/).flatMap(p=>p.length>700?p.match(/[\s\S]{1,700}/g):[p]).map(p=>p.trim()).filter(Boolean);
 return {id,name:fileName.trim(),bytes:buffer.byteLength,passages};
}
export function openAdminLibrary(factory=globalThis.indexedDB){
 if(!factory)return Promise.reject(Error("This browser does not allow local library storage."));
 return new Promise((resolve,reject)=>{
  const r=factory.open(LIBRARY_DB,1);
  r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:"id"});
  r.onerror=()=>reject(Error("Could not open the local library."));
  r.onblocked=()=>reject(Error("Close other library tabs, then reopen this page."));
  r.onsuccess=()=>{
   const db=r.result;db.onversionchange=()=>db.close();
   const tx=(mode,step)=>new Promise((done,bad)=>{
    const t=db.transaction(STORE,mode);let output,issue;
    t.oncomplete=()=>done(output);
    t.onabort=()=>bad(issue??Error("Could not save the change to this browser."));
    step(t.objectStore(STORE),v=>output=v,e=>{issue=e;t.abort();});
   });
   resolve({
    list:()=>tx("readonly",(s,put)=>{const q=s.getAll();q.onsuccess=()=>put(q.result);}),
    add:item=>tx("readwrite",(s,put,abort)=>{
     const q=s.getAll();
     q.onsuccess=()=>{
      if(q.result.length>=MAX_DOCS||q.result.reduce((n,d)=>n+d.bytes,0)+item.bytes>MAX_BYTES)
       return abort(Error("Library limit reached: 25 files or 5 MB total. Remove a file and try again."));
      if(q.result.some(d=>d.name===item.name))return abort(Error("A file with this name is already in the library."));
      s.add(item);
     };
    }),
    remove:id=>tx("readwrite",s=>{s.delete(id);})
   });
  };
 });
}
