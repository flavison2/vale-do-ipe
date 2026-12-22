import assert from 'node:assert/strict';
import {pinchRatio,nextPinch,cameraRect,mapPoint,hitTest} from './gestures.js';

const p=Array.from({length:21},()=>({x:.5,y:.5}));
p[0]={x:.5,y:.7};p[9]={x:.5,y:.5};p[4]={x:.5,y:.5};p[8]={x:.51,y:.5};
assert(pinchRatio(p,1280,720)<.27);
p[8]={x:.65,y:.5};assert(pinchRatio(p,1280,720)>.27);
assert(nextPinch(false,.25,.27));
assert(nextPinch(true,.34,.27));
assert(!nextPinch(true,.4,.27));
const r=cameraRect(500,500,1280,720);
assert(Math.abs(r.h-500)<1e-6);
assert.equal(mapPoint({x:.5,y:.5},r).x,250);
assert(Math.abs(mapPoint({x:.2,y:.5},r,true).x-mapPoint({x:.8,y:.5},r).x)<1e-6);
assert.equal(hitTest([{id:'a',x:0,y:0,w:10,h:10}],5,5).id,'a');
assert.equal(hitTest([{id:'a',x:0,y:0,w:10,h:10}],-5,5),undefined);
console.log('Testes de geometria e pinça aprovados.');
