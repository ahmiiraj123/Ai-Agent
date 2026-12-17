import test from 'node:test';
import assert from 'node:assert/strict';
import { renderInviteQr } from '../public/voice-invite-qr.mjs';
import jsQR from 'jsqr';
const url='https://ai-agent-preview.pages.dev/voice#room=27fe4f93-9fa1-4ad9-9eb3-28056051aa9c&key='+'z'.repeat(43)+'&invite='+'A'.repeat(43);
function mockCanvas(){
 const canvas={width:0,height:0,image:null};
 const ctx={fillStyle:'#fff',fillRect(x,y,w,h){
  canvas.image??=new Uint8ClampedArray(canvas.width*canvas.height*4);
  const c=this.fillStyle==='#fff'?255:0;
  for(let row=y;row<y+h;row++)for(let col=x;col<x+w;col++){
   const p=(row*canvas.width+col)*4;
   canvas.image.set([c,c,c,255],p);
  }
 },clearRect(){canvas.image=null;}};
 canvas.getContext=()=>ctx;
 return canvas;
}
test('QR scans as the exact private invite, including its fragment',()=>{
 const canvas=mockCanvas();
 assert.equal(renderInviteQr(canvas,url),true);
 const code=jsQR(canvas.image,canvas.width,canvas.height);
 assert.equal(code?.data,url);
 assert.deepEqual([...canvas.image.slice(0,4)],[255,255,255,255]);
});
test('clearing the invite clears the old QR',()=>{
 const canvas=mockCanvas();
 renderInviteQr(canvas,url);
 assert.equal(renderInviteQr(canvas,null),false);
 assert.equal(canvas.image,null);
});
