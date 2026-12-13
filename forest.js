'use strict'
// Isolation Forest over time-aligned channel values. Training and scoring stay local.
const Forest = (() => {
  const review = typeof module === 'undefined' ? Review : require('./analysis')
  const seed = 7319, trees = 96, tolerance = 0.125
  function rank(signals, names, start, end) {
    if (names.length < 2 || names.length > 6) throw Error('Plot two to six channels for a joint scan.')
    const step = Math.max(.25, (end-start)/4095)
    const rows = []
    let attempted = 0
    for (let i=0; i<4096; i++) {
      const t = start+i*step
      if (t>end) break
      attempted++
      const points = names.map(name=>review.reading(signals[name],t,start,end))
      if (points.some(p=>!p || Math.abs(p.t-t)>tolerance)) continue
      rows.push({time:t, values:points.map(p=>p.v), times:points.map(p=>p.t)})
    }
    if (rows.length<32) throw Error('Only '+rows.length+' aligned frames. Need 32. Expand the interval or choose channels sampled together.')
    let state = seed
    const random = () => {
      state = (Math.imul(state,1664525)+1013904223)>>>0
      return state/4294967296
    }
    const size = Math.min(128,rows.length), depthLimit = Math.ceil(Math.log2(size))
    const correction = [0,0]
    for (let i=2;i<=size;i++) correction.push(correction[i-1]+2/i)
    function grow(points, depth) {
      const leaf = {length:depth+correction[points.length]}
      if (points.length<2 || depth>=depthLimit) return leaf
      const axes = names.map((_,i)=>i)
      while (axes.length) {
        const axis = axes.splice(Math.floor(random()*axes.length),1)[0]
        let min=Infinity,max=-Infinity
        for (const p of points) {
          min=Math.min(min,p.values[axis])
          max=Math.max(max,p.values[axis])
        }
        if (min===max) continue
        const cut = min+(max-min)*random(), left=[],right=[]
        for (const p of points) (p.values[axis]<=cut?left:right).push(p)
        if (!left.length || !right.length) continue
        return {axis,cut,left:grow(left,depth+1),right:grow(right,depth+1)}
      }
      return leaf
    }
    const pool = rows.slice(), lengths = new Float64Array(rows.length)
    for (let i=0;i<trees;i++) {
      for (let j=0;j<size;j++) {
        const k=j+Math.floor(random()*(pool.length-j))
        const swap=pool[j];pool[j]=pool[k];pool[k]=swap
      }
      const tree=grow(pool.slice(0,size),0)
      rows.forEach((row,index)=>{
        let n=tree
        while (n.axis!==undefined) n=row.values[n.axis]<=n.cut?n.left:n.right
        lengths[index]+=n.length
      })
    }
    const scored=rows.map((row,i)=>({...row,score:2**(-lengths[i]/trees/correction[size])}))
    const ranked=scored.slice().sort((a,b)=>b.score-a.score)
    const picks=[]
    if (ranked[0].score-ranked.at(-1).score>1e-10) {
      for (const row of ranked) {
        if (picks.every(p=>Math.abs(p.time-row.time)>=Math.max(2,step*2))) picks.push(row)
        if (picks.length===8) break
      }
    }
    const battery=names.indexOf('Battery · V')
    const lows=[]
    if(battery>=0){
      for(const row of scored.slice().sort((a,b)=>a.values[battery]-b.values[battery])){
        if(lows.every(p=>Math.abs(p.time-row.time)>=Math.max(2,step*2))) lows.push(row)
        if(lows.length===8)break
      }
    }
    return {lows,method:'Isolation Forest',version:1,seed,trees,size,tolerance,step,start,end,names,
      attempted,accepted:rows.length,picks,scored}
  }
  return {rank}
})()
if (typeof module!=='undefined') module.exports=Forest
