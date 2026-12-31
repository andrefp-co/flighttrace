'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const observe=require('../xr/height-monitor.js')
const pair=(t,delta=0,shared=false)=>[{valid:true,m:1,time:t,domains:['rail A']},{valid:true,m:1+delta,time:t,domains:[shared?'rail A':'rail B']}]
const tick=(state,t,p=pair(t))=>observe(state,p,t,100,.065,3)
test('missing or invalid support cannot silently become a healthy residual',()=>{
 let s=null
 for(let i=0;i<250;i++)s=tick(s,i)
 a.equal(s.held,false)
 for(const bad of [null,{...pair(250)[0],m:NaN},{...pair(250)[1],valid:false},pair(5)[1],pair(251)[0]]){
   const q=tick(s,250,[pair(250)[0],bad])
   a.equal(q.alarm,'support lost');a.equal(q.gap,null);a.equal(q.losses,1)
 }
 a.equal(tick(s,250,pair(250,.1)).alarm,'disagreement')
 a.equal(tick(s,249).alarm,'clock or gap')
 a.equal(tick(s,390).alarm,'clock or gap')
})
test('agreement, including common error, cannot certify absolute height',()=>{
 for(const x of [-.10,0,.10]) {
  let s=null
  for(let t=0;t<4;t++)s=tick(s,t,pair(t,0,true).map(v=>({...v,m:v.m+x})))
  a.equal(s.gap,0);a.equal(s.dependency,'shared');a.equal(s.absoluteVerified,false)
 }
 const p=pair(0);delete p[1].domains
 a.equal(tick(null,0,p).dependency,'unknown')
})
test('one bad observation trips immediately and duplicate frames cannot recover',()=>{
 let s=tick(null,0,pair(0,-.12))
 a.equal(s.conflicts,1)
 for(let t=1;t<10;t++)s=tick(s,t,pair(1))
 a.equal(s.streak,1);a.equal(s.held,true)
 s=tick(s,10);a.equal(s.held,true)
 s=tick(s,11);a.equal(s.held,false);a.ok(s.peakGap>.1)
 a.throws(()=>observe(s,[],0,1,1,3))
})
