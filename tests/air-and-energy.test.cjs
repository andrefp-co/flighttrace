const test=require('node:test'),assert=require('node:assert/strict')
const {density,dischargeBudget,reservoir,balance}=require('../xr/air-and-energy.js')
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9)
const args={openV:24,floorV:20,ohm:.08,limitC:60,bandC:10,maxA:60,priorityW:100}
test('pressure and temperature are separate inputs',()=>{
 near(density(0,15),1.225);near(density(5,55),1.0750405317469904)
 assert(density(1100,25)<density(100,25));assert(density(100,55)<density(100,5))
 for(const v of [Infinity,NaN,12000])assert.throws(()=>density(v,25))
})
test('thermal and voltage ceilings both apply, auxiliaries first',()=>{
 const hot=dischargeBudget({...args,packC:55});near(hot.A,30);near(hot.remainingW,548)
 const cool=dischargeBudget({...args,packC:35});near(cool.busV,20);near(cool.A,50)
 for(let t of [60,70])near(dischargeBudget({...args,packC:t}).unservedW,100)
 near(dischargeBudget({...args,openV:20,ohm:0,packC:20}).remainingW,0)
 assert.throws(()=>dischargeBudget({...args,ohm:-1,packC:40}))
})
test('phase change stores a finite amount and is reversible in the idealization',()=>{
 const r=reservoir({grams:15,cp:2,latentJg:180,loC:41,hiC:44})
 near(r.joules(44)-r.joules(41),2790)
 for(let i=-60;i<=90;i+=.05)near(r.temperature(r.joules(i)),i)
 assert.throws(()=>reservoir({grams:1,cp:1,latentJg:10,loC:0,hiC:0}))
})
test('hot ambient adds energy to a cold assembly',()=>{
 near(balance({jouleHeatingJ:800,heatRejectedJ:-300,packRiseK:3,heatCapacityJK:350,bufferChangeJ:50}),0)
})
const {pressureSpeedCeiling}=require('../xr/air-and-energy.js')
test('the cold speed ceiling preserves pressure without increasing the hot target',()=>{
 for(const h of [0,5,120,2000]){
  const ref=density(h,25)
  for(let c=-5;c<=55;c++){
   const rho=density(h,c),v=pressureSpeedCeiling(17,ref,rho)
   assert.ok(v<=17)
   near(v*v*rho,Math.min(17*17*ref,17*17*rho))
   near(v,17*Math.sqrt(Math.min(1,(273.15+c)/298.15)))
  }
 }
 assert.throws(()=>pressureSpeedCeiling(12,1,0))
})
