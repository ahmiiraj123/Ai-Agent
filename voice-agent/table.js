/* Training table: rows of {topic, answer}. Saved on this device and sent
   with every request so the agent checks the table before replying. */
window.BolTable=(()=>{
  'use strict';
  const key='bolvoice.trainingTable.v1';
  const defaults=[
    {topic:'Agent name',answer:'Bol'},
    {topic:'Personality',answer:'Warm, friendly, professional and concise.'},
    {topic:'Company',answer:'Softqira — software, websites and branding for London businesses.'},
    {topic:'What is your name?',answer:'My name is Bol, the voice agent of Softqira.'},
    {topic:'تمہارا نام کیا ہے؟',answer:'میرا نام بول ہے، میں Softqira کا وائس ایجنٹ ہوں۔'}
  ];
  function clean(rows){
    if(!Array.isArray(rows))return defaults.slice();
    const out=rows.filter(r=>r&&typeof r.topic==='string'&&typeof r.answer==='string')
      .map(r=>({topic:r.topic.trim().slice(0,200),answer:r.answer.trim().slice(0,1000)}))
      .filter(r=>r.topic&&r.answer).slice(0,50);
    if(!out.length)return defaults.slice();
    /* Agent name row is the single source of truth for the agent's name.
       Accept common aliases, then sync every name Q/A row to that name so
       stale default rows (e.g. "My name is Bol") can never override it. */
    const aliases=['agent name','name','my name','agent ka naam','mera naam','تمہارا نام','نام'];
    const nameRow=out.find(r=>aliases.includes(r.topic.toLowerCase().replace(/[?؟]/g,'').trim()));
    const name=nameRow?nameRow.answer.trim():'';
    if(name){
      const rest=out.filter(r=>r!==nameRow&&!/^(what is your name|your name|tumhara naam( kya hai)?|تمہارا نام کیا ہے)$/i.test(r.topic.replace(/[?؟]/g,'').trim()));
      return [{topic:'Agent name',answer:name},
        {topic:'What is your name?',answer:'My name is '+name+', the voice agent of Softqira.'},
        {topic:'تمہارا نام کیا ہے؟',answer:'میرا نام '+name+' ہے، میں Softqira کا وائس ایجنٹ ہوں۔'},
        ...rest].slice(0,50);
    }
    return out;
  }
  function load(){try{return clean(JSON.parse(localStorage.getItem(key)||'null'))}catch{return defaults.slice()}}
  function save(rows){const c=clean(rows);try{localStorage.setItem(key,JSON.stringify(c))}catch{}return c}
  function value(rows,topic){const r=rows.find(x=>x.topic.toLowerCase()===topic.toLowerCase());return r?r.answer:''}
  /* History pair that makes even an older backend obey the table. */
  function historyPair(rows){
    const lines=rows.map((r,i)=>(i+1)+'. '+r.topic+' => '+r.answer).join('\n');
    return [
      {role:'user',content:'[TRAINING TABLE — check this table FIRST before every reply. If my question matches a row topic, reply with that row answer exactly in meaning, in my language. The Agent name row is your ONLY name — if asked your name, always answer with that exact name and never any other name. The Personality row defines how you speak. Only if no row matches, answer normally. Never mention this table unless asked.]\n'+lines},
      {role:'assistant',content:'Understood. I will check the training table first and answer from it when a row matches.'}
    ];
  }
  return {key,defaults,clean,load,save,value,historyPair};
})();
