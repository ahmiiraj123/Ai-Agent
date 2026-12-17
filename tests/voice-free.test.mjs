import test from 'node:test';
import assert from 'node:assert/strict';
import {tokenOk,roomOk} from '../server/voice-free/shared-rooms.mjs';
import { audioCipher } from '../public/relay-crypto.mjs';
import { randomBytes, randomUUID } from 'node:crypto';
const token=()=>randomBytes(32).toString('base64url');
test('relay challenges require unpredictable token and valid random room ID',()=>{
 assert.equal(tokenOk(token()),true);
 assert.equal(tokenOk('guess'),false);
 assert.equal(roomOk(randomUUID()),true);
 assert.equal(roomOk('a;select 1'),false);
});
test('audio packet relays as ciphertext and cannot be replayed, tampered or reflected',async()=>{
 const id=randomUUID(),key=token(), h=await audioCipher(key,id,'host'),g=await audioCipher(key,id,'guest');
 const raw=new Uint8Array(320).fill(48);const packet=await h.encrypt(raw);
 assert.equal(packet.byteLength,356);
 assert.notDeepEqual(new Uint8Array(packet).slice(20,340),raw);
 const broken=packet.slice(0);new Uint8Array(broken)[22]^=1;
 await assert.rejects(g.decrypt(broken));
 await assert.rejects(h.decrypt(packet));
 assert.deepEqual(new Uint8Array(await g.decrypt(packet)),raw);
 await assert.rejects(g.decrypt(packet),/sequence/);
});
