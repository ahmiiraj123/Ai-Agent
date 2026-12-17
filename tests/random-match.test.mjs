import test,{after} from 'node:test';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
import {readFileSync} from 'node:fs';
const db=new PGlite();
await db.exec(readFileSync(new URL('../server/random/schema.sql',import.meta.url),'utf8'));
const id=c=>c.repeat(64), key='x'.repeat(87), room='12345678-1234-4234-8234-123456789012';
async function run(action,c,pub=key,match=room,value=null){return (await db.query('select callroom_random.action($1,$2,$3,$4,$5) as data',[action,id(c),pub,match,value])).rows[0].data;}
test('opt-in users pair once, nonparticipant cannot read signals, and blocked users do not rematch',async()=>{
 assert.equal((await run('enter','a')).state,'waiting');
 const m=await run('enter','b');assert.equal(m.state,'matched');
 assert.equal((await run('state','a')).room,m.room);
 assert.equal((await run('state','c')).state,'idle');
 assert.equal((await run('publish','c',key,m.room,'opaque')).state,'idle');
 assert.equal((await run('fallback','a',key,m.room)).fallback,true);
 assert.equal((await run('relay_ready','b',key,m.room)).relayReady,false);
 assert.equal((await run('relay_ready','a',key,m.room)).relayReady,true);
 assert.equal((await run('state','b')).relayReady,true);
 assert.equal((await run('block','a',key,m.room)).state,'ended');
 assert.equal((await run('enter','b',key,'22345678-1234-4234-8234-123456789012')).state,'waiting');
 assert.equal((await run('enter','a',key,'32345678-1234-4234-8234-123456789012')).state,'waiting');
});

after(()=>db.close());
