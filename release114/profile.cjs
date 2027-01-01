const fs=require('node:fs')
const s=fs.readFileSync(process.argv[2],'utf8')
function between(start,stop){const i=s.indexOf(start); return s.slice(i,s.indexOf(stop,i+1))}
const q=new Function('trial109',[between('const initial=()=>','let meta,baseline'),
'const recipe=initial(),meta={basePrint:0},outline=()=>null,finEdits103=()=>null;',
between('function compiled(','function rebuild(){'),
between('const q=compiled(),hot=','const r=await solve(q,token)'),'return q;'].join('\n'))(true)
q.cfg.block.offsetY=0;q.cfg.block.offsetZ=0;q.cfg.block.deltaCdA=0
fs.writeFileSync(process.argv[3],JSON.stringify({profile:'XR113',source:'Default native113 initial, compiled and short108 trial, unedited geometry',cfg:q.cfg,opts:q.opts}))
