import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
await db.exec(readFileSync(new URL('../db/voice-rooms.sql',import.meta.url),'utf8'));
const id='12345678-1234-4234-8234-123456789012';
const [host,invite,guest,other]=['a','b','c','d'].map(x=>x.repeat(64));
async function action(a,t,x=null,s=null){
 return (await db.query('select agent_voice.room_action($1,$2,$3,$4,$5) result',[a,id,t,x,s])).rows[0].result;
}
assert.deepEqual(await action('start',host,invite,'cipher-offer'),{ok:true});
assert.equal(await action('read',other),null);
assert.deepEqual(await action('read',invite),{offer:'cipher-offer'});
assert.deepEqual(await action('join',invite,guest,'cipher-answer'),{ok:true});
assert.equal(await action('join',invite,other,'other-answer'),null);
assert.equal(await action('read',invite),null);
assert.deepEqual(await action('read',host),{answer:'cipher-answer'});
assert.equal(await action('end',other),null);
assert.deepEqual(await action('end',guest),{ok:true});
assert.equal(await action('read',host),null);
assert.deepEqual(await action('start',host,invite,'cipher-offer'),{ok:true});
await db.query("update agent_voice.rooms set expires=now()-interval '1 second'");
assert.equal(await action('read',host),null);
assert.equal(await action('join',invite,guest,'cipher-answer'),null);
await db.close(); console.log('Voice room authorization, one-time join, expiry and end passed');
