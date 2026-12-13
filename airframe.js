'use strict'
// Body axes in metres. Each surface patch carries analytic or averaged normals.
const Airframe=(()=>{
  const {sin,cos,PI}=Math
  const parts=['Fuselage','Canopy','Wings','Tailplane','Fin','Propeller']
  const sub=(a,b)=>a.map((x,i)=>x-b[i])
  const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x]
  const unit=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l)}
  const stations=[[-4.38,.008,.02,.36],[-4.24,.09,.115,.35],[-3.65,.16,.19,.29],[-2.65,.245,.26,.20],
      [-1.72,.36,.37,.12],[-1,.49,.46,.085],[-.45,.556,.513,.04],[.25,.58,.55,.01],[1,.558,.54,0],
      [1.55,.51,.50,0],[1.59,.507,.494,0],[2.04,.48,.45,0],[2.29,.446,.41,.01],[2.4,.385,.36,.015],[2.44,.18,.18,.01]]
  function mesh(p){
    const faces=[]
    let part=0
    function patch(grid,paint,wrap=false){
      const N=grid.length,M=grid[0].length
      const normals=grid.map((row,i)=>row.map((pt,j)=>{
        const along=sub(grid[Math.min(i+1,N-1)][j],grid[Math.max(0,i-1)][j])
        const around=sub(row[wrap?(j+1)%M:Math.min(j+1,M-1)],row[wrap?(j+M-1)%M:Math.max(j-1,0)])
        return unit(cross(along,around))
      }))
      for(let i=0;i<N-1;i++)for(let j=0;j<(wrap?M:M-1);j++){
        const k=(j+1)%M
        faces.push({part,color:paint(i,j),v:[grid[i][j],grid[i+1][j],grid[i+1][k],grid[i][k]],
          n:[normals[i][j],normals[i+1][j],normals[i+1][k],normals[i][k]]})
      }
    }
    function tube(rings,paint,segments=40){
      patch(rings.map(([y,r,h,z])=>Array.from({length:segments},(_,j)=>{
        const t=j*2*PI/segments
        return [r*cos(t),y,z+h*sin(t)]
      })),paint,true)
    }
    tube(p.stations||stations,
      (i,j)=>i===9?85:i===12&&(j===1||j===18||j===19||j===0)?20:[0,19,39,20].includes(j)&&i<12?32:[37,22].includes(j)&&i<12?75:j>20?163:231)
    // Twin recessed cowl openings, with a dark lip and inset face.
    if(!p.stations)for(const sign of [-1,1]){
      const rim=[[2.335,1.12],[2.41,1.04],[2.422,.86],[2.42,.01]]
      patch(rim.map(([y,r])=>Array.from({length:18},(_,i)=>{
        const t=2*Math.PI*i/18
        return [sign*(.286+.084*r*cos(t)),y-.02*cos(t),.105+.068*r*sin(t)]
      })),i=>[183,73,13][i],true)
      for(const y of [1.68,1.79,1.90,2.01]){
        patch([0,.024].map(z=>[0,.045,.18,.21].map(v=>[
          sign*(.53-.07*(y-1.6)-.24*v*v*4),y+z+.25*v,.09+v
        ])),()=>46)
      }
    }
    part=1
    tube([[-1.48,.04,.03,.51],[-1.24,.225,.115,.508],[-.85,.35,.235,.49],[-.36,.42,.346,.485],
      [-.31,.427,.355,.485],[.12,.46,.42,.47],[.45,.46,.435,.465],[.49,.46,.433,.465],
      [.82,.436,.384,.45],[1.16,.369,.278,.44],[1.49,.28,.102,.43],[1.62,.08,.03,.43]],
      (i,j)=>[3,6,10].includes(i)||j===0||j===19?165:-1)
    for(const sign of [-1,1]){
      function panel(id,span,root,taper,sweep,front,base,rise,vertical=false){
        part=id
        const cuts=[0,.07,.12,.19,.43,.435,.58,.585,.77,.79,.81,.88,.94,.946,.98,1]
        const profile=[0,.009,.03,.08,.15,.26,.39,.52,.65,.72,.725,.84,.97,1]
        const surfaces=[]
        for(const side of [-1,1]){
          const surface=cuts.map(f=>profile.map(u=>{
            const chord=root*(1-f*(1-taper))
            const thick=5*(id===2?(p.thickness??12)/100:.095)*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4)
            const y=front-span*f*Math.tan(sweep*PI/180)-chord*u
            const z=chord*(side*thick+(id===2?.045*u*(1-u):0))
            return vertical?[z,y,base+span*f]:[sign*span*f,y,base+f*rise+z]
          }))
          surfaces.push(surface)
          patch(surface,(i,j)=>{
            if(j===9||((i===4||i===6||i===12)&&j>9))return 86
            if(id===4)return i>9||i===8?32:j>9?170:221
            if(id===2&&(i===8||i===10||i>=13))return 35
            return j>9?196:228
          })
        }
        patch(surfaces.map(grid=>grid.at(-1).map(v=>v.slice())),()=>94)
      }
      panel(2,p.span/2,p.root,p.taper,p.sweep,1.05,-.21,p.span/2*Math.tan((p.dihedral??4)*PI/180))
      panel(3,(p.tailSpan??3.7)/2,1.04,.45,16,-2.94,.35,.09)
      if(sign===1)panel(4,1.55,1.61,.28,36,-2.62,.28,0,true)
    }
    part=5
    tube([[2.41,.24,.24,0],[2.49,.245,.245,0],[2.55,.185,.185,0],[2.68,.14,.14,0],[2.79,.06,.06,0],[2.81,.001,.001,0]],i=>i===0?20:205,24)
    for(let blade=0;blade<3;blade++){
      const t=blade*2*PI/3+.3
      patch([.15,.36,.61,.87,.93,.97].map(r=>[-1,0,1].map(side=>{
        const u=side*(r>.93?.033:.067)+r*r*.065
        return [r*cos(t)-u*sin(t),2.51+side*.025,r*sin(t)+u*cos(t)]
      })),i=>i===3?235:38)
    }
    return faces
  }

  // Subpixel sampling and per-pixel depth keep intersecting surfaces correctly occluded.
  let buffer,pixels,depth,raw,ids
  function draw(ctx,faces,cx,cy,scale,az,el,bank=0,pitch=0,options={}){
    const w=ctx.canvas.clientWidth||ctx.canvas.width,h=ctx.canvas.clientHeight||ctx.canvas.height
    if(!w||!h||!faces)return
    const factor=w===3840?1:Math.min(options.cad?2.2:2,1800/w,1400/h)
    const W=Math.ceil(w*factor),H=Math.ceil(h*factor)
    if(!buffer)buffer=document.createElement('canvas')
    const b=buffer.getContext('2d')
    if(buffer.width!==W||buffer.height!==H||!pixels){
      buffer.width=W;buffer.height=H
      pixels=b.createImageData(W,H);depth=new Float32Array(W*H);ids=new Uint16Array(W*H);raw=new Uint32Array(pixels.data.buffer)
    }
    raw.fill(0);ids.fill(0);depth.fill(Infinity)
    const cb=cos(bank),sb=sin(bank),cp=cos(pitch),sp=sin(pitch),ca=cos(az),sa=sin(az),ce=cos(el),se=sin(el)
    const spn=sin(options.phase||0),cpn=cos(options.phase||0)
    function rotate([x,y,z],prop){
      if(prop)[x,z]=[x*cpn-z*spn,z*cpn+x*spn]
      const a=cb*x+sb*z,b=-sb*x+cb*z
      const u=y*cp-b*sp,v=y*sp+b*cp,d=u*ca+a*sa
      return [a*ca-u*sa,d*se+v*ce,d*ce-v*se]
    }
    function triangle(A,B,C,id,glass){
      const [ax,ay,az,al]=A,[bx,by,bz,bl]=B,[cx,cy,cz,cl]=C
      const minX=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),maxX=Math.min(W-1,Math.floor(Math.max(ax,bx,cx)))
      const minY=Math.max(0,Math.ceil(Math.min(ay,by,cy))),maxY=Math.min(H-1,Math.floor(Math.max(ay,by,cy)))
      const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay)
      if(Math.abs(det)<1e-7)return
      const ux=(cy-ay)/det,vx=(ay-by)/det
      for(let y=minY;y<=maxY;y++){
        let u=(minX-ax)*ux-(y-ay)*(cx-ax)/det,v=(minX-ax)*vx+(y-ay)*(bx-ax)/det
        for(let x=minX;x<=maxX;x++,u+=ux,v+=vx){
          if(u<-.00001||v<-.00001||u+v>1.00001)continue
          const i=y*W+x,z=az+u*(bz-az)+v*(cz-az)
          if(z>=depth[i])continue
          depth[i]=z;ids[i]=id+1
          const value=Math.min(255,Math.max(0,al+u*(bl-al)+v*(cl-al)))|0
          if(options.aerial){
            const blue=Math.min(255,value+(glass?27:Math.max(0,9-value*.06)))|0
            const green=Math.min(255,value+(glass?13:1))
            raw[i]=0xff000000|(blue<<16)|(green<<8)|value
          }else raw[i]=0xff000000|value*65793
        }
      }
    }
    const projected=new Map(),normal=new Map()
    for(const f of faces){
      const id=f.id??f.part
      if(options.hidden?.has(id))continue
      const q=[]
      for(let i=0;i<4;i++){
        const v=f.v[i],n=f.n[i]
        let point=projected.get(v),light=normal.get(n)
        if(!point){
          const shift=options.explode?[[0,0,0],[0,0,1.15],[Math.sign(v[0]||f.v[1][0])*1.13,0,-.55],[0,-1,-.6],[0,-1,1.1],[0,1.1,0]][f.part]||[0,0,.5]:null
          let rel=options.center?v.map((a,j)=>a-options.center[j]):v
          if(f.spin&&options.phase){
            const [px,,pz]=f.spin
            const x=v[0]-px,z=v[2]-pz
            rel=[rel[0]-x+x*cpn-z*spn,rel[1],rel[2]-z+z*cpn+x*spn]
          }
          const [x,y,z]=rotate(shift?rel.map((a,j)=>a+shift[j]):rel,f.part===5&&f.id==null)
          const k=scale*factor/(options.ortho?1:Math.max(.35,1+z*(options.perspective??.027)))
          point=[cx*factor+x*k,cy*factor-y*k,z];projected.set(v,point)
        }
        if(!light){
          let [x,y,z]=rotate(n,f.part===5&&(f.id==null||f.spin))
          if(z>0){x=-x;y=-y;z=-z}
          const sun=Math.max(0,-.42*x+.77*y-.48*z)
          const glint=Math.pow(Math.max(0,-.25*x+.45*y-.857*z),42)
          const reflection=-2*y*z,env=Math.tanh(14*(reflection-.17))
          const strip=80*Math.exp(-Math.pow((reflection-.64)*16,2))*Math.max(0,.6-x)
          const rim=24*(1+z)**3
          light=[.38+.6*sun+.12*y,glint*84+rim+strip*.22,46+env*29+rim*2+glint*180+strip]
          normal.set(n,light)
        }
        q.push([...point,f.color<0?light[2]:f.color*light[0]+light[1]])
      }
      triangle(q[0],q[1],q[2],id,f.color<0);triangle(q[0],q[2],q[3],id,f.color<0)
    }
    if(options.pick){
      const selected=options.selected+1
      for(let i=W;i<raw.length-W;i++){
        const id=ids[i]
        if(!id)continue
        const edge=ids[i-1]!==id||ids[i+1]!==id||ids[i-W]!==id||ids[i+W]!==id
        const val=raw[i]&255
        if(id===selected&&edge)raw[i]=0xffffffff
        else if(edge)raw[i]=0xff000000|(val*.56|0)*65793
        else if(depth[i]-Math.min(depth[i-1],depth[i+1],depth[i-W],depth[i+W])>3/scale)
          raw[i]=0xff000000|(val*.68|0)*65793
      }
      options.pick(ids.slice(),W,H)
    }
    b.putImageData(pixels,0,0)
    ctx.save();ctx.imageSmoothingQuality='high';if(options.shadow){ctx.shadowColor='#0009';ctx.shadowBlur=24;ctx.shadowOffsetY=26}ctx.drawImage(buffer,0,0,w,h);ctx.restore()
  }
  function obj(faces){
    let n=1,lines=['# SWORT concept surface, metres. X right, Y forward, Z up.']
    let active=-1
    for(const {part,v,id,label} of faces){
      if(active!==(id??part)){active=id??part;lines.push("g "+(label||parts[part]).replace(/[^a-z0-9_-]/gi,'_'))}
      const poly=v[2]===v[3]?v.slice(0,3):v
      for(const p of poly)lines.push('v '+p.join(' '))
      lines.push('f '+poly.map(()=>n++).join(' '))
    }
    return lines.join('\n')
  }
  return {mesh,draw,obj,parts,stations}
})()
if(typeof module!=='undefined')module.exports=Airframe
