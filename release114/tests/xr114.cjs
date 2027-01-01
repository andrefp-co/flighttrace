'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const load=name=>fs.readFileSync(path.resolve(process.argv[2],'xr/r23',name),'utf8')
const ui=load('native113.js')
function between(s,a,b){let i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j)}
const prepare=new Function('trial109','block',[
 between(ui,'const initial=()=>','let meta,baseline'),
 'const recipe=initial(),meta={basePrint:0},outline=()=>null,finEdits103=()=>null;',
 'Object.assign(recipe.block,block);if(["hot","conditioned","bothHigh","bothLow"].includes(trial109)){recipe.inputs.ambient=55;recipe.inputs.aux=86.8;}',
 between(ui,'function compiled(','function rebuild(){'),
 between(ui,'const q=compiled(),hot=','const r=await solve(q,token)'),
 'return q;'].join('\n'))
const faultKeys=Object.keys(JSON.parse(JSON.stringify(new Function(between(ui,'const faultNames=','\n')+';return faultNames')())))
assert.equal(faultKeys.length,14)
const part={z:25,offsetY:54,offsetZ:-30}
let runs=0
for(const [mode,name] of [[true,'trial-power113'],['base110','trial-fixed113'],['light','trial-light109'],[false,'physics114'],['hot','trial-wet113'],['conditioned','trial-wet113']]){
 const fn=require(path.resolve(process.argv[2],'xr/r23',name+'.js')).calculate
 function solve(block,fault='none'){const q=prepare(mode,block);q.cfg.fault=fault;runs++;return fn(q)}
 const a=solve({}),base=solve({z:25}),m=solve(part),low=solve({...part,deltaCdA:-.0017}),high=solve({...part,deltaCdA:.0017})
 const area=m=>m.aero.cd0*m.aircraft.areaM2
 assert.ok(Math.abs((m.kg-a.kg)-.05)<1e-8)
 assert.ok(Math.abs(area(m)-area(low)-.0017)<1e-10)
 assert.ok(Math.abs(area(high)-area(m)-.0017)<1e-10)
 assert.ok(m.cgMm[1]>base.cgMm[1]&&m.cgMm[2]<base.cgMm[2])
 assert.throws(()=>solve({...part,deltaCdA:-.1}))
 assert.throws(()=>solve({...part,deltaCdA:Infinity}))
 const wh=mode===false||mode==='light'?62.16:79.92
 for(const key of faultKeys){const r=solve({},key);assert.ok(Math.abs(r.pack98.wh-wh)<1e-6,key+' '+r.pack98.wh);assert.ok(r.result.end)}
 if(mode==='hot'||mode==='conditioned')assert.equal(a.result.startTemp_C,mode==='hot'?55:35)
 console.log(name,mode,wh,'Wh',a.result.startTemp_C,'C',a.result.end,'liftoff m', [a,m,low,high].map(x=>x.result.liftoffX_m))
 if(mode===true){assert.ok(Math.abs(a.result.liftoffX_m-58.844896895)<1e-6);assert.notEqual(low.result.liftoffX_m,high.result.liftoffX_m)}
}
const cad=JSON.parse(load('cad113.json')).parts
assert.equal(cad.length,302)
assert.ok(cad.every(p=>p.material))
assert.ok(cad.find(p=>p.id==='P181').material.startsWith('HOLD'))
assert.equal(cad.filter(p=>p.material.startsWith('Budget traced')).length,58)
assert.equal(cad.filter(p=>p.material.startsWith('HOLD · Fastener gauge')).length,8)
assert.equal(cad.filter(p=>['L01','L02'].includes(p.id)&&p.group==='equipment').length,2)
assert.equal(cad.filter(p=>p.material.startsWith('LW-ASA ·')).length,2)
const rows=load('c113/paired114.csv').trim().split(/\r?\n/).map(s=>s.split(',')),keys=rows.shift()
for(const [name,n] of Object.entries({lost:1642,gained:0,under:1999,xr112Under:3641}))assert.equal(rows.reduce((a,x)=>a+Number(x[keys.indexOf(name)]),0),n)
assert.ok(rows.filter(x=>x[3]==='55').every(x=>x[keys.indexOf('startC')]==='35'))
console.log('PASS',runs,'worker calls incl. 12 expected input rejections, 84 fault cases, 302 parts and 5832 paired archive records')
