import test from 'node:test';
import assert from 'node:assert/strict';
import { explainCallIssue, setMicMuted } from '../public/voice-feedback.mjs';
test('microphone failures explain what to do without echoing browser errors',()=>{
 assert.match(explainCallIssue('NotAllowedError').hint,/permission/i);
 assert.match(explainCallIssue('NotFoundError').title,/microphone/i);
 assert.match(explainCallIssue('NotReadableError').hint,/other apps/i);
 assert.equal(JSON.stringify(explainCallIssue('private raw message')).includes('private raw message'),false);
});
test('a refused invite is distinguishable from an offline device and a dropped call',()=>{
 assert.match(explainCallIssue('invite').hint,/new invite/i);
 assert.match(explainCallIssue('offline').title,/offline/i);
 assert.match(explainCallIssue('interrupted').title,/interrupted/i);
 assert.match(explainCallIssue('timeout').title,/timed out/i);
});
test('mute and unmute toggle every audio track',()=>{
 const tracks=[{enabled:true},{enabled:true}];
 const stream={getAudioTracks:()=>tracks};
 assert.equal(setMicMuted(stream,true),true);
 assert.deepEqual(tracks.map(track=>track.enabled),[false,false]);
 assert.equal(setMicMuted(stream,false),false);
 assert.deepEqual(tracks.map(track=>track.enabled),[true,true]);
});
test('two animal profiles are distinct, stable for both sides, and vary across rooms',async()=>{
 const { profilesForRoom }=await import('../public/voice-feedback.mjs');
 const room='27fe4f93-9fa1-4ad9-9eb3-28056051aa9c';
 const a=profilesForRoom(room);
 assert.notEqual(a.host.name,a.guest.name);
 assert.notEqual(a.host.avatar,a.guest.avatar);
 assert.deepEqual(profilesForRoom(room),a);
 assert.notDeepEqual(profilesForRoom('27fe4f94-9fa1-4ad9-9eb3-28056051aa9c'),a);
});
