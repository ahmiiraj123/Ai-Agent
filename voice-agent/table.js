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
    return out.length?out:defaults.slice();
  }
  function load(){try{return clean(JSON.parse(localStorage.getItem(key)||'null'))}catch{return defaults.slice()}}
  function save(rows){const c=clean(rows);try{localStorage.setItem(key,JSON.stringify(c))}catch{}return c}
  function value(rows,topic){const r=rows.find(x=>x.topic.toLowerCase()===topic.toLowerCase());return r?r.answer:''}
  /* History pair that makes even an older backend obey the table. */
  function historyPair(rows){
    const lines=rows.map((r,i)=>(i+1)+'. '+r.topic+' => '+r.answer).join('\n');
    return [
      {role:'user',content:'[TRAINING TABLE — check this table FIRST before every reply. If my question matches a row topic, reply with that row answer exactly in meaning, in my language. The Agent name and Personality rows define who you are. Only if no row matches, answer normally. Never mention this table unless asked.]\n'+lines},
      {role:'assistant',content:'Understood. I will check the training table first and answer from it when a row matches.'}
    ];
  }
  return {key,defaults,clean,load,save,value,historyPair};
})();
