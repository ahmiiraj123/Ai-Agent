import assert from 'node:assert/strict';
import test from 'node:test';
import {encodeCameraFrame,decodeCameraFrame} from '../public/private-video-fallback.mjs';
import {encodeSignal} from '../public/private-video.mjs';
const bytes=(n)=>new Uint8Array(n).fill(97);
const jpg=(n)=>{const data=bytes(n);data.set([255,216]);data.set([255,217],n-2);return data;};
test('backup frame fits less than 8 of the voice relay packets',()=>{
 const data=jpg(1450);
 const message=encodeCameraFrame(data);
 assert.ok(encodeSignal(message).length<=7);
 assert.deepEqual(decodeCameraFrame(message),data);
});
test('rejects oversized or non-image relay messages',()=>{
 assert.equal(encodeCameraFrame(jpg(1451)),null);
 assert.equal(encodeCameraFrame(bytes(120)),null);
 assert.equal(decodeCameraFrame({type:'backup-frame',jpeg:'a'.repeat(2000)}),null);
 assert.equal(decodeCameraFrame({type:'backup-frame',jpeg:'not-base64!'}),null);
});
