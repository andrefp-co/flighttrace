// Run FLIGHTTRACE_SITE=/path/to/site node --test release114/tests/survey_engine.cjs
// The production worker is loaded unchanged. No network or filesystem writes.
const {test} = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const site = path.resolve(process.env.FLIGHTTRACE_SITE || path.join(__dirname, '../../..', 'live'))
globalThis.self = globalThis
for (const name of ['sensor-mask.js', 'height-sensors.js', 'survey-engine-925.js'])
  require(path.join(site, name))

function run(opts, agl=25) {
  const rows = Array.from({length:1501}, (_,i)=>[i/100,i*.16,0,agl,0,0,0])
  return surveySim(rows,{maxPoints:0, ...opts})
}

test('SV-02 and SN-04..05, 100% spatial coverage can coincide with a LiDAR-only gap', () => {
  const {stats:s, samples} = run({scenario:'blackout'})
  assert.equal(s.coveragePct,100)
  assert.equal(s.shots,197741)
  assert.equal(s.radarRecorded,1500)
  assert.equal(s.radarLost,0)
  assert.equal(s.channels.lidar.longestGapMs,250)
  assert.equal(s.channels.lidar.perSecond[7],75)
  assert.equal(s.channels.lidarRadar.missing,25)
  assert.equal(s.channels.lidarRadar.compared,1475)
  assert.equal(s.geometryBlocked,0)
  assert.equal(s.cropped,0)
  assert(samples.slice(750,775).every(r=>r.lidarM===null && r.radarM!==null && r.cameraM!==null))
})

test('SV-02, angular crop remains distinct from CAD obstruction', () => {
  const {stats:s} = run({scenario:'mask',sensor:'SF45/B'})
  assert.equal(s.geometryBlocked,0)
  assert(s.cropped > 0)
  const wall = {id:'shield',pos:[-500,-500,-100,500,-500,-100,500,500,-100,
                                    -500,-500,-100,500,500,-100,-500,500,-100]}
  const {stats:t} = run({airframe:[wall],sensor:'SF45/B'})
  assert.equal(t.cropped,0)
  assert.equal(t.raysTested,15000)
  assert.equal(t.blockedBy.shield,t.shots)
  assert.equal(t.geometryBlocked,t.shots)
  assert.equal(t.returns,0)
  assert.equal(t.channels.lidar.valid,0)
  assert.equal(t.channels.radar.valid,1500)
})

test('SN-03, latency retains source timestamps and actual paired sample count', () => {
  const {samples,stats:s} = run({sensor:'SF45/B',channels:{radarDelay:250,cameraDelay:50}})
  assert.equal(s.radarRecorded,1475)
  assert.equal(s.radarLost,0)
  assert.equal(s.channels.camera.valid,1495)
  assert.equal(samples[24].radarM,null)
  assert.equal(samples[25].radarTime,0)
  assert.equal(samples[4].cameraM,null)
  assert.equal(samples[5].cameraTime,0)
  assert.equal(samples[9].cameraTime,0)
  assert.equal(samples[10].cameraTime,.05)
  assert.equal(s.absoluteVerified,false)
})

test('SN-03..05, shared and sensor-specific faults have different timelines', () => {
  const {stats:s}=run({sensor:'SF45/B',radarMs:250,channels:{cameraDrop:500}})
  assert.equal(s.channels.lidar.valid,1500)
  assert.equal(s.channels.camera.valid,1450)
  assert.equal(s.radarLost,25)
  assert.equal(s.channels.radarCamera.compared,1450)
  const {stats:t}=run({sensor:'SF45/B',sharedMs:250})
  assert.equal(t.radarRecorded,1475)
  assert.equal(t.radarLost,25)
  for(const id of ['lidar','camera','radar']){
    assert.equal(t.channels[id].valid,1475)
    assert.equal(t.channels[id].longestGapMs,250)
  }
})

test('SV-03, out-of-range flight is a recorded failure, never zero height', () => {
  for(const sensor of ['SF45/B','Mid-360']){
    const {stats:s}=run({sensor},60)
    assert.equal(s.returns,0)
    assert.equal(s.channels.lidar.valid,0)
    assert.equal(s.channels.lidar.longestGapMs,15000)
    assert.equal(s.channels.radar.valid,0)
    assert.equal(s.radarInRange,0)
    assert.equal(s.radarLost,0)
    assert.equal(s.radarOutOrUnavailable,1500)
    assert.equal(s.channels.camera.valid,1500)
  }
})

const read = source => cloudRead(new TextEncoder().encode(source),'grid.csv')
test('SV-07, preserve weights on coarsening and reject spurious resolution', () => {
  const grid = read('x,y,z,intensity,error,count,cell_m,aggregation\n.5,.5,0,2,0,1,1,mean\n1.5,.5,10,12,5,9,1,mean')
  assert.deepEqual(cloudRaster(grid,2,'mean').points,[[1,1,9,11,4.5,10]])
  assert.throws(()=>cloudRaster(grid,.5,'mean'),/whole multiple/)
  assert.throws(()=>cloudRaster(grid,1.1,'mean'),/whole multiple/)
  assert.throws(()=>cloudRaster(grid,1,'min'),/original aggregation/)
  for (const n of [0,1.5,-1,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>read('x,y,z,count\n0,0,0,'+n),/Invalid point count/)
  assert.throws(()=>read('x,y,z,count,cell_m\n0,0,0,2,3'),/Incomplete grid metadata/)
})

test('SV-04, XR113 P137F capacity defaults, measured capacity and invalid input checks', () => {
  const {calculate}=require(path.join(site,'xr/r23/trial-power113.js'))
  const request=structuredClone(require(path.join(site,'survey-xr113.json')))
  request.cfg.aux=86.8
  const base=calculate(request)
  assert.equal(base.pack98.wh,79.92)
  assert.equal(base.pack98.amps,45)
  assert.equal(base.pack98.mohm,30)
  request.opts.surveyWh=74
  const depleted=calculate(request)
  assert.equal(depleted.pack98.wh,74)
  assert.equal(depleted.aircraft.massKg,base.aircraft.massKg)
  assert.notEqual(depleted.rows[100].bus_V,base.rows[100].bus_V)
  for(const invalid of [0,-1,NaN,Infinity,null,80,'74']){
    request.opts.surveyWh=invalid
    assert.throws(()=>calculate(request),/P137F energy/)
  }
})
