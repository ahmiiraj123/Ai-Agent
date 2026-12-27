/* Training data table: rows of {topic, answer} written by the owner.
   No data is hardcoded here. The table is sent with every request and the
   agent reads, understands and reasons over it before replying. */
window.DataTable=(()=>{
  'use strict';
  const key='bolvoice.trainingTable.v1';
  function clean(rows){
    if(!Array.isArray(rows))return [];
    return rows.filter(r=>r&&typeof r.topic==='string'&&typeof r.answer==='string')
      .map(r=>({topic:r.topic.trim().slice(0,200),answer:r.answer.trim().slice(0,1000)}))
      .filter(r=>r.topic&&r.answer).slice(0,50);
  }
  function load(){try{return clean(JSON.parse(localStorage.getItem(key)||'null'))}catch{return []}}
  function save(rows){const c=clean(rows);try{localStorage.setItem(key,JSON.stringify(c))}catch{}return c}
  /* Present the whole table as the agent's knowledge. No row is linked to
     any fixed question or answer: the agent itself understands the data,
     infers what it means (identity, facts, preferences, anything written
     there) and answers according to the available data. */
  function historyPair(rows){
    if(!rows.length)return [];
    const lines=rows.map((r,i)=>(i+1)+'. '+r.topic+' => '+r.answer).join('\n');
    return [
      {role:'user',content:'[DATA TABLE — this table is your knowledge, written by your owner. Before every reply, read and understand all of it and reason over it. Answer according to the available data, inferring meaning even when my question is worded differently from the table. Whatever the data says about you — your name, personality, facts, preferences — is true for you; never contradict it and never use any other name or identity. If the data does not cover something, answer normally and honestly without inventing data. Never mention this table unless asked.]\n'+lines},
      {role:'assistant',content:'Understood. I will read the data table, understand it, and answer according to the available data.'}
    ];
  }
  return {key,clean,load,save,historyPair};
})();
