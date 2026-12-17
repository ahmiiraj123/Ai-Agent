import test from 'node:test';
import assert from 'node:assert/strict';
import {shouldReconnect} from '../public/voice-resume.mjs';
test('recover an existing armed room without regenerating or exceeding expiry',()=>{
 const now=1000;
 assert.equal(shouldReconnect({admitted:true,resumable:true,expiresAt:2000},now),true);
 assert.equal(shouldReconnect({admitted:false,resumable:true,expiresAt:2000},now),false);
 assert.equal(shouldReconnect({admitted:true,resumable:true,expiresAt:now},now),false);
 assert.equal(shouldReconnect({admitted:true,resumable:false,expiresAt:2000},now),false);
});
