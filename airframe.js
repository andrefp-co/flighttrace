'use strict'
const Airframe=(()=>{
  function mesh(p){
    const faces=[]
    const face=(color,...v)=>faces.push({color,v})
    function body(rings,color){
      const n=20
      const sections=rings.map(([y,r,h,z])=>Array.from({length:n},(_,j)=>{
        const a=2*j*Math.PI/n
        return [r*Math.cos(a),y,z+h*Math.sin(a)]
      }))
      for(let i=1;i<sections.length;i++){
        const a=sections[i-1],b=sections[i]
        for(let j=0;j<n;j++){
          const k=(j+1)%n
          face(color(i,j),a[j],b[j],b[k],a[k])
        }
      }
      face(color(0,0),...sections[0]);face(color(0,0),...sections.at(-1).slice().reverse())
    }
    body([[-4.3,.07,.09,.37],[-3.7,.13,.15,.32],[-1.1,.43,.44,.07],[.4,.53,.51,0],[1.8,.46,.48,0],[2.45,.36,.39,.03],[2.5,.36,.39,.03],[2.76,.26,.27,.03],[2.94,.02,.03,.03]],
      (i,j)=>i===6||j===0||j===9?28:130+105*Math.sin((j+.5)*Math.PI/10))
    body([[-1.35,.08,.09,.38],[-.38,.41,.41,.43],[.6,.44,.44,.44],[1.4,.32,.13,.41]],
      (i,j)=>i===2&&j===5?180:25+43*Math.sin((j+.5)*Math.PI/10))
    for(const sign of [-1,1]){
      function panel(span,root,taper,sweep,front,base,tail){
        function ring(f){
          const x=span*f*sign,y=front-span*f*Math.tan(sweep*Math.PI/180)
          const c=root*(1-f*(1-taper)),z=base+f*span*.065
          return [[0,0],[.08,.045],[.31,.067],[.85,.016],[1,0],[.31,-.038],[.08,-.027]].map(([u,v])=>[x,y-u*c,z+v*c])
        }
        const cuts=[0,.65,.79,.83,.95,1]
        for(let i=1;i<cuts.length;i++){
          const a=ring(cuts[i-1]),b=ring(cuts[i])
          for(let j=0;j<a.length;j++){
            const k=(j+1)%a.length
            const v=[a[j],b[j],b[k],a[k]]
            face((i===3&&!tail)||i===5?35:[163,248,219,151,76,57,89][j],...sign>0?v.reverse():v)
          }
        }
        face(110,...ring(1));face(90,...ring(0))
      }
      panel(p.span/2,p.root,p.taper,p.sweep,1,-.18,false)
      panel(1.78,.97,.45,17,-2.89,.36,true)
      const fin=[[.04,-2.5,.37],[.02,-3.65,1.76],[.02,-4.18,1.76],[.05,-4.23,.37]]
      face(sign>0?175:220,...fin.map(([x,y,z])=>[x*sign,y,z]))
      face(30,[.04*sign,-3.45,1.46],[.04*sign,-4.19,1.46],[.04*sign,-4.19,1.28],[.04*sign,-3.29,1.28])
    }
    face(95,[-.02,-4.18,1.76],[.02,-4.18,1.76],[.05,-4.23,.37],[-.05,-4.23,.37])
    return faces
  }
  function draw(ctx,faces,cx,cy,scale,az,el,bank=0,pitch=0){
    const C=Math.cos,S=Math.sin
    function project([x,y,z]){
      const a=C(bank)*x+S(bank)*z,b=-S(bank)*x+C(bank)*z
      const u=y*C(pitch)-b*S(pitch),v=y*S(pitch)+b*C(pitch)
      const d=u*C(az)+a*S(az),r=a*C(az)-u*S(az)
      const depth=d*C(el)-v*S(el),k=scale/(1+.018*depth)
      return [cx+r*k,cy-(d*S(el)+v*C(el))*k,depth]
    }
    const sorted=faces.map(({v,color})=>{
      const q=v.map(project)
      return {color,q,d:q.reduce((a,p)=>a+p[2],0)/q.length}
    }).sort((a,b)=>b.d-a.d)
    for(const {color,q} of sorted){
      ctx.beginPath();for(const [x,y] of q)ctx.lineTo(x,y)
      ctx.closePath();ctx.fillStyle='rgb('+[color,color,color].join(',')+')'
      ctx.fill();ctx.lineWidth=.55;ctx.strokeStyle='rgba(0,0,0,.52)';ctx.stroke()
    }
  }
  function obj(faces){
    let n=1,lines=['# SWORT concept surface, metres. X right, Y forward, Z up.']
    for(const {v} of faces){
      for(const p of v)lines.push('v '+p.join(' '))
      lines.push('f '+v.map(()=>n++).join(' '))
    }
    return lines.join('\n')
  }
  return {mesh,draw,obj}
})()
if(typeof module!=='undefined')module.exports=Airframe
