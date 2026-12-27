/* Authentication uses a short-lived opaque session token, not a Groq or database key.
   sessionStorage is tab-scoped so navigating between voice and training preserves sign-in. */
window.BolProfile=(()=>{
  'use strict';
  const api='https://br-dark-thunder-bghnig5l-bolvoice.compute.c-9.eu-central-1.aws.neon.tech/';
  const key='bolvoice.profile.session.v3';
  let session=null;try{session=JSON.parse(sessionStorage.getItem(key)||'null')}catch{}
  function set(value){session=value;try{value?sessionStorage.setItem(key,JSON.stringify(value)):sessionStorage.removeItem(key)}catch{}}
  async function request(path,options={}){
    const headers=new Headers(options.headers||{});
    if(session?.token)headers.set('Authorization','Bearer '+session.token);
    const res=await fetch(new URL(path,api),{...options,headers});
    const data=await res.json().catch(()=>({}));
    if(res.status===401&&session){set(null);window.dispatchEvent(new Event('bol-profile-change'))}
    if(!res.ok)throw new Error(data.error||'Service request failed ('+res.status+').');
    return data;
  }
  async function auth(username,password,register){
    const data=await request(register?'auth/register':'auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
    set({username:data.username,token:data.token});window.dispatchEvent(new Event('bol-profile-change'));return data;
  }
  async function logout(){try{if(session)await request('auth/logout',{method:'POST'})}finally{set(null);window.dispatchEvent(new Event('bol-profile-change'))}}
  return {api,request,auth,logout,get session(){return session},headers(){return session?.token?{'Authorization':'Bearer '+session.token}:{}}};
})();
