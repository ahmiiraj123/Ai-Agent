import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeSignal,createSignalReceiver,callMode,mediaConstraints} from '../public/private-video.mjs';

test('only explicit video invites and starts request a camera',()=>{
 assert.equal(callMode(new URLSearchParams('v=2')), 'audio');
 assert.equal(callMode(new URLSearchParams('v=2&mode=video')), 'video');
 assert.equal(mediaConstraints('audio').video,false);
 assert.ok(mediaConstraints('video').video);
 assert.ok(mediaConstraints('video').audio);
});
test('signaling uses existing fixed-size authenticated relay frames and reassembles UTF-8',()=>{
 const message={type:'offer',sdp:'aé'.repeat(630)};
 const packets=encodeSignal(message); const read=createSignalReceiver();
 assert.ok(packets.length>1);
 for(const packet of packets) assert.equal(packet.byteLength,320);
 assert.equal(read(new Uint8Array(320)),undefined);
 for(const packet of packets.slice(0,-1)) assert.equal(read(packet),null);
 assert.deepEqual(read(packets.at(-1)),message);
});
test('invalid fragments are swallowed only as video control, not played as audio',()=>{
 const frames=encodeSignal({sdp:'a'.repeat(600)});const read=createSignalReceiver();
 assert.equal(read(frames.at(-1)),null);
 assert.throws(()=>encodeSignal('x'.repeat(24000)),RangeError);
});
