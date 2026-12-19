'use strict'
// WebGL2 overlay. Coordinates use metres in model space and kilometres for the cloud deck.
const Renderer = (() => {
  let pixels,
    device,
    failed = false
  const vertex = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec2 material;
uniform vec4 pose;
uniform vec4 jet;
uniform float time;
uniform vec3 center;
uniform vec3 scale;
out vec3 normal,local,viewPos;
flat out vec2 mat;
mat2 spin(float t){return mat2(cos(t),sin(t),-sin(t),cos(t));}
vec3 rotate(vec3 v){
 v.xz=spin(-pose.z)*v.xz;
 v.yz=spin(pose.w)*v.yz;
 v.xy=spin(pose.x)*v.xy;
 v.yz=spin(pose.y)*v.yz;
 return v.xzy;
}
void main(){
 local=p;mat=material;
 vec3 norm=n;
 if(jet.w<0.&&material.y==47.){
   vec2 pivot=sign(p.xy)*vec2(.174,.17);
   mat2 rotor=spin(sign(pivot.x*pivot.y)*time*14.);
   local.xy=pivot+rotor*(p.xy-pivot);
   norm.xy=rotor*n.xy;
 }
 if(jet.w>0.&&material.x==jet.w){
   mat2 rot=spin(time*30.);
   local.xz=rot*(local.xz-vec2(0.,1.12946))+vec2(0.,1.12946);
   norm.xz=rot*norm.xz;
 }
 normal=rotate(norm);
 vec3 pos=rotate(local-center)*scale.z;
 float depth=1.+pos.z*.46;
 viewPos=pos+vec3(0,0,1./.46);
 gl_Position=vec4(pos.xy*scale.xy-vec2(0,.04)*depth,pos.z*.73,depth);
}`
  const surface = `#version 300 es
precision highp float;
in vec3 normal,local,viewPos;
flat in vec2 mat;
uniform vec4 light;
uniform vec4 jet;
uniform float time;
uniform sampler2D mark;
out vec4 frag;
float panel(float x){float a=max(.0001,fwidth(x));return 1.-smoothstep(0.,a,abs(fract(x+.5)-.5));}
void main(){
 vec3 N=normalize(normal),V=normalize(viewPos);
 if(dot(N,V)>0.)N=-N;
 vec3 L=normalize(light.xyz),R=reflect(V,N);
 float dusk=light.w,night=max(0.,dusk-1.);
 float id=mat.x,tone=mat.y;
 float x=abs(local.x),y=jet.x*.5-local.y,z=local.z;
 vec3 paint=vec3(max(tone,0.)/255.);
 float gloss=.32,shine=0.,ao=1.;
 if(jet.w<0.){
   if(tone==47.&&length(abs(local.xy)-vec2(.174,.17))>.116)paint=vec3(.98,.67,.18);
   if(tone==115.&&z>.083&&z<.092){paint=local.y>0.?vec3(.21,.92,.7):vec3(.96,.38,.16);shine=.18;}
   if(id==0.&&abs(local.x)<.025&&local.z>.10)paint=vec3(.07,.09,.10);
 }
 if(jet.w>0.&&id==0.){
 float d=abs(z-1.16+.065*local.y);
 paint=mix(vec3(.024,.094,.19),vec3(.93,.945,.96),smoothstep(.082,.09,d));
 if(abs(d-.125)<.011) paint=vec3(.55,.36,.12);
 }
 if(jet.x>1.){
 if(id==0.){
 float stripe=z-.0025*pow(max(0.,y-jet.x*.53),2.);
 float radius=length(vec2(local.x,z-5.34));
 float mask=smoothstep(2.15,2.55,radius);
 if(stripe<4.55)paint=mix(paint,vec3(.065,.093,.136),mask);
 if(abs(stripe-4.74)<.052) paint=vec3(.94,.64,.25);
 if(y>6.&&y<jet.x-12.){
 paint*=1.-.07*panel(y/3.2);
 float door=min(abs(y-9.8),min(abs(y-jet.y-.6),abs(y-jet.x+19.)));
 vec2 box=abs(vec2(door,z-5.38))-vec2(.4,.91);
 float trim=length(max(box,0.))+min(max(box.x,box.y),0.)-.105;
 paint*=.54+.46*smoothstep(.012,.045+fwidth(trim),abs(trim));
 }
 vec2 uv=vec2((y-10.9)/8.,(z-6.18)/1.42);
 if(local.x>0.)uv.x=1.-uv.x;
 if(all(greaterThan(uv,vec2(0)))&&all(lessThan(uv,vec2(1))))paint=mix(paint,vec3(.045,.07,.11),texture(mark,vec2(uv.x*359./1024.,1.-(1.-uv.y)*72./512.)).a);
 ao*=1.-.38*exp(-abs(z-4.)*1.4)*smoothstep(0.,1.,y-jet.y)*smoothstep(0.,2.,jet.y+15.-y);
 }
 if(id==1.||id==2.||id==9.){paint=vec3(.018,.052,.09);gloss=.92;shine=.07+.7*night;}
 if(id==3.||id==10.||id==4.||id==11.){
 float u=y-jet.y-.66*x;
 float seam=panel(x/3.4)*.13+panel(u/1.7)*.075;
 if(id==3.||id==10.){
 float lead=.67*x-.37;
 float chord=x<11.9?14.-.69*x:5.8-.239*(x-11.9);
 float q=(y-jet.y-lead)/max(1.,chord);
 if(x<27.&&x>3.){
 float gap=min(abs(q-.14),abs(q-.74));
 seam+=.47*(1.-smoothstep(.001,.004+fwidth(q),gap));
 if(q>.74||q<.14)seam+=.29*panel((x-.6)/2.47);
 if(q<.105){paint=vec3(.58,.65,.72);gloss=.97;}
 if(q>.52&&q<.74&&x<21.)seam+=.12*panel((x+.19)/1.67);
 }
 }
 paint*=max(.16,1.-seam);
 if(x>27.)paint=mix(paint,vec3(.045,.065,.09),smoothstep(27.,27.1,x));
 if(x>26.6&&x<26.8)paint=vec3(.94,.64,.25);
 ao*=1.-.44*exp(-abs(x-2.9));
 ao*=1.-.23*exp(-abs(x-jet.z)*.75-abs(y-jet.y-5.)*.34);
 }
 if(id==6.||id==13.){
 float s=y-jet.y;
 paint=s<.34?vec3(.58,.62,.68):vec3(.095,.165,.25);
 if(s<.34)gloss=.96;
 paint*=1.-.38*panel((s-.33)/2.06);
 paint*=1.-.21*panel(atan(z-2.87,x-jet.z)*1.91);
 if(abs(s-.56)<.04)paint=vec3(.83,.87,.89);
 }
 if(id==7.||id==14.){
 float a=atan(z-2.87,x-jet.z);
 paint=vec3(.065+.046*sin(18.*a+time*19.+length(vec2(z-2.87,x-jet.z))*4.));
 }
 if(id==16.){
 float s=y-jet.x+.62*z;
 paint=vec3(.04,.085,.145);
 if(abs(s-6.35)<.28)paint=vec3(.78,.88,.93);
 if(abs(s-7.)<.09)paint=vec3(.94,.64,.25);
 vec2 badgeUV=vec2((y-jet.x+6.26)/3.42,(z-9.24)/3.93);
 if(all(greaterThan(badgeUV,vec2(0.)))&&all(lessThan(badgeUV,vec2(1.)))){
 vec4 badge=texture(mark,vec2((540.+badgeUV.x*444.)/1024.,1.-(1.-badgeUV.y)*510./512.));
 paint=mix(paint,badge.rgb,badge.a);
 }
 }
 }else if(tone<0.){paint=vec3(.03,.07,.13);gloss=.95;}
 float fres=pow(1.-max(0.,-dot(N,V)),4.);
 float ndl=max(0.,dot(N,L));
 vec3 sky=mix(vec3(.48,.67,.91),vec3(1.,.59,.36),min(1.,dusk));
 vec3 sun=mix(vec3(1.,.965,.89),vec3(1.,.65,.36),min(1.,dusk));
 vec3 env=mix(vec3(.17,.21,.25),sky,smoothstep(-.12,.22,R.y));
 env+=vec3(.49,.47,.44)*exp(-abs(R.y+.045)*15.);
 // Roughness-dependent GGX sun lobe with a Schlick Fresnel term.
 vec3 H=normalize(L-V);
 float nv=max(.001,-dot(N,V)),nh=max(0.,dot(N,H));
 float a2=pow(mix(.52,.17,gloss),4.);
 float dist=a2/(3.141593*pow(nh*nh*(a2-1.)+1.,2.));
 float spec=dist*ndl/(4.*max(.12,nv+ndl-nv*ndl));
 spec=1.-exp(-spec*(.08+.43*pow(1.-max(0.,dot(H,L)),5.)));
 float horizon=1.-smoothstep(.0,.035+.08*(1.-gloss),abs(R.y));
 env+=horizon*vec3(.33,.32,.29);
 if(gloss>.9){
  float streak=pow(max(0.,dot(R,normalize(vec3(.45,.82,-.28)))),18.);
  env+=sky*streak*.84;
 }
 if(id==1.&&jet.x>50.){
  // Glossy flight deck glass, with an angular sky reflection and dark gasket.
  float seal=min(min(abs(y-1.12),abs(y-2.13)),min(abs(y-3.15),abs(y-4.02)));
  float glass=smoothstep(.02,.055+fwidth(y)*.4,seal);
  paint=vec3(.012,.024,.033);
  shine=.007;
  env*=glass*(1.1+1.6*smoothstep(-.07,.28,R.y));
  spec*=glass*.48;
 }
 vec3 color=paint*(vec3(.38,.42,.49)+.17*N.y+sun*ndl*.84)*ao;
 color+=env*(.09+.34*fres)*gloss+sun*spec*gloss*1.3+vec3(.095,.105,.118)*fres;
 // Smooth highlight shoulder preserves curved metal detail in direct sun.
 vec3 hot=max(color-.85,0.);
 color=min(color,vec3(.85))+.15*(1.-exp(-hot/.15));
 color*=mix(vec3(1.),vec3(.16,.25,.41),night);
 color+=shine*vec3(1.,.79,.48)*(.85+.15*sin(y*37.));
 if(jet.x>50.){
  if(id==16.)color+=vec3(.36,.37,.36)*smoothstep(.15,.6,paint.r);
  if((id==3.||id==10.)&&x>29.35){
    vec3 nav=local.x<0.?vec3(1.,.095,.025):vec3(.03,.94,.48);
    color=mix(color,nav,smoothstep(29.35,29.95,x)*(.75+.2*night));
  }
 }
 frag=vec4(color,1.);
}`
  const quad = `#version 300 es
void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);}`
  const clouds = `#version 300 es
precision highp float;
uniform highp sampler3D rnd;
uniform vec4 cam,weather,sky;
out vec4 frag;
float field(vec3 p){
 return .51*texture(rnd,p).r+.245*texture(rnd,p*2.19).r+.135*texture(rnd,p*5.12).r+.073*texture(rnd,p*12.7).r+.037*texture(rnd,p*33.).r;
}
void main(){
 vec2 uv=(gl_FragCoord.xy-vec2(cam.x*.5,cam.y*.57-cam.x*.84*cam.z))/(.84*cam.x);
 vec2 dir=mat2(cos(cam.w),-sin(cam.w),sin(cam.w),cos(cam.w))*vec2(uv.x,1.);
 float delta=weather.z-3.1;
 if(abs(delta)<.01||uv.y*delta>=0.)discard;
 float d=-delta/uv.y;
 if(d>190.)discard;
 float alpha=0.,lum=0.;
 float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 for(int j=0;j<48;j++){
 if(float(j)>=sky.z)break;
 float f=(float(j)+mix(.5,jitter,.55))/sky.z;
 float z=(.5-f)*min(2.85,abs(delta)*1.8)*sign(delta);
 vec3 p=vec3(weather.xy+dir*((z-delta)/uv.y),z*1.8)/430.;
 float bulk=field(p);
 float detail=field(p*3.93);
 float density=bulk*.77+detail*.23-weather.w+.066-.28*pow(abs(f-.5)*2.,2.);
 if(density<=0.)continue;
 vec3 sun=vec3(sin(5.28),cos(5.28),mix(1.4,.35,sky.x));
 float nearLight=field(p+sun*.0014);
 float depth=max(0.,nearLight-weather.w+.035)+.65*max(0.,field(p+sun*.004)-weather.w+.02);
 float light=exp(-6.5*depth);
 float rim=pow(max(0.,dot(normalize(vec3(dir,uv.y)),normalize(sun))),8.);
 float shade=clamp(.24+(.74+.16*rim)*light-.19*f+2.4*(bulk-nearLight)+.5*(detail-.5),.07,1.);
 float a=(1.-alpha)*min(.96,density*86./sky.z);
 alpha+=a;lum+=a*shade;
 if(alpha>.985)break;
 }
 if(alpha<.001)discard;
 vec3 tint=mix(vec3(.29,.39,.50),vec3(1.,.993,.976),lum/alpha);
 tint=mix(tint,mix(vec3(.32,.32,.43),vec3(1.,.81,.61),lum/alpha),sky.x);
 tint*=1.-sky.y*.75;
 float haze=smoothstep(24.,165.,d);
 frag=vec4(mix(tint,vec3(.8,.865,.94)*(1.-sky.y*.77),haze*.74),alpha*(1.-haze)*smoothstep(.02,.8,abs(delta)));
}`
  function init() {
    const canvas = document.createElement('canvas'),
      gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false })
    if (!gl) throw Error('WebGL2 unavailable')
    function program(vs, fs) {
      const p = gl.createProgram()
      for (const [type, src] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ]) {
        const s = gl.createShader(type)
        gl.shaderSource(s, src)
        gl.compileShader(s)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
        gl.attachShader(p, s)
        gl.deleteShader(s)
      }
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
      return p
    }
    const plane = program(vertex, surface),
      deck = program(quad, clouds)
    // Uniform locations are stable for a linked program. Do the WebGL
    // lookups once, including for offline high-resolution exports.
    const locations = (program, keys) =>
      Object.fromEntries(keys.map((key) => [key, gl.getUniformLocation(program, key)]))
    const jetLocations = locations(plane, ['pose', 'light', 'center', 'scale', 'jet', 'time'])
    const cloudLocations = locations(deck, ['cam', 'weather', 'sky'])
    const buf = gl.createBuffer(),
      noise = gl.createTexture(),
      logo = gl.createTexture()
    let seed = 52
    const bytes = Uint8Array.from(
      { length: 128 ** 3 },
      () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 24
    )
    gl.bindTexture(gl.TEXTURE_3D, noise)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 128, 128, 128, 0, gl.RED, gl.UNSIGNED_BYTE, bytes)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    const text = document.createElement('canvas')
    // Pack the original wordmark and tail insignia into a single local decal atlas.
    text.width = 1024
    text.height = 512
    const ctx = text.getContext('2d')
    const word = document.getElementById('swPrint'),
      badge = document.getElementById('swEmblem')
    if (word.naturalWidth) ctx.drawImage(word, 0, 0, 359, 72)
    if (badge.naturalWidth) ctx.drawImage(badge, 540, 0, 444, 510)
    gl.bindTexture(gl.TEXTURE_2D, logo)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, text)
    gl.generateMipmap(gl.TEXTURE_2D)
    let last, count
    function mesh(g) {
      if (last === g) return
      const data = [],
        normals = new Map()
      for (const f of g.faces)
        for (const v of new Set(f.v)) {
          if (!normals.has(v)) normals.set(v, [])
          normals.get(v).push(f.n[0])
        }
      for (const f of g.faces)
        for (const i of f.v[2] === f.v[3] ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) {
          const p = f.v[i],
            n = f.n[i],
            sum = n.slice()
          for (const m of normals.get(p))
            if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > 0.73)
              for (let j = 0; j < 3; j++) sum[j] += m[j]
          const len = Math.hypot(...sum) || 1
          data.push(...p, ...sum.map((v) => v / len), f.id, f.color)
        }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)
      for (let i = 0; i < 3; i++) {
        gl.enableVertexAttribArray(i)
        gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 32, 12 * i)
      }
      last = g
      count = data.length / 8
    }
    return function (ctx, w, h, g, s, az, el, lighting, cover, zoom, full, ultra, quality = 1) {
      if (gl.isContextLost()) throw Error('Graphics context lost')
      const ratio = full
        ? 1
        : ultra
          ? Math.min(2, 3840 / w)
          : quality * Math.min(2, window.devicePixelRatio || 1, 1920 / w)
      const W = Math.round(w * ratio),
        H = Math.round(h * ratio)
      pixels = W + ' × ' + H
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W
        canvas.height = H
      }
      gl.viewport(0, 0, W, H)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      const angle = (s.heading * Math.PI) / 180 + az,
        dusk = lighting === 'Dusk',
        night = lighting === 'Night'
      mesh(g)
      if (cover) {
        gl.disable(gl.DEPTH_TEST)
        gl.useProgram(deck)
        gl.bindTexture(gl.TEXTURE_3D, noise)
        gl.uniform4f(cloudLocations.cam, W, H, -el * 0.49, angle)
        gl.uniform4f(
          cloudLocations.weather,
          s.lon * 111.195 * Math.cos((s.lat * Math.PI) / 180) + s.time * 0.012,
          s.lat * 111.195,
          s.alt / 1000,
          cover
        )
        gl.uniform4f(
          cloudLocations.sky,
          +dusk,
          +night,
          full ? 48 : ultra ? 32 : quality < 0.85 ? 9 : 20,
          0
        )
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      gl.enable(gl.DEPTH_TEST)
      gl.useProgram(plane)
      gl.bindTexture(gl.TEXTURE_2D, logo)
      const a = 5.28 - angle
      gl.uniform4f(
        jetLocations.pose,
        az,
        el,
        (s.bank * Math.PI) / 180,
        ((s.pitch ?? s.path + (s.alpha || 0)) * Math.PI) / 180
      )
      gl.uniform4f(
        jetLocations.light,
        Math.sin(a),
        dusk ? 0.29 : 0.87,
        Math.cos(a),
        night ? 2 : +dusk
      )
      gl.uniform3fv(jetLocations.center, g.center)
      const scale = Math.min(W * 0.74, H * 0.88) * zoom
      gl.uniform3f(jetLocations.scale, (2 * scale) / W, (2 * scale) / H, 1 / Math.max(...g.size))
      const m = Fleet.models[g.vehicle]
      gl.uniform4f(
        jetLocations.jet,
        m?.kind === 'transport' ? m.length : 0,
        m?.intake || 0,
        m?.engineOffset || 0,
        m?.profile === 'drone' ? -1 : g.propId || 0
      )
      gl.uniform1f(jetLocations.time, s.time)
      gl.drawArrays(gl.TRIANGLES, 0, count)
      ctx.drawImage(canvas, 0, 0, w, h)
    }
  }
  function draw(...args) {
    if (failed) return false
    try {
      device ??= init()
      device(...args)
      return true
    } catch (e) {
      failed = true
      console.warn('Using CPU rendering', e)
      return false
    }
  }
  return { draw, available: () => !failed, resolution: () => pixels }
})()
