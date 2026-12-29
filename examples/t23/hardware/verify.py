"""Compare independent KiCad XML, saved PCB and web drawing. Distances in mm."""
from pathlib import Path
import csv,json,itertools,math,collections,xml.etree.ElementTree as ET
import pcbnew as k
if not __debug__: raise SystemExit("Run with assertions enabled")
file=Path('T23.xml')
tree=ET.parse(file)
src=tree.find('design/source')
src.text=Path(src.text).name # keep export portable
tree.write(file,encoding='utf-8',xml_declaration=True)
sch={(p.get('ref'),p.get('pin')):n.get('name').lstrip('/') for n in tree.findall('nets/net') for p in n.findall('node')}
sfp={c.get('ref'):(c.findtext('value'),c.findtext('footprint'))for c in tree.findall('components/comp')}
web=json.loads(Path('T23.json').read_text())
meta={c['ref']:(c['value'],c['footprint'])for c in web['components']}
parts={(c['ref'],p['pin']):p for c in web['components'] for p in c['pads']}
expected={'J1':'SOURCE_TX GND','R1':'SOURCE_TX RX_TAP','J2':'RX_TAP GND VIO_3V3','C1':'GND VIO_3V3','R2':'LED_A VIO_3V3','D1':'GND LED_A','TP1':'RX_TAP','TP2':'GND'}
assert sch=={(r,str(i)):n for r,a in expected.items()for i,n in enumerate(a.split(),1)}=={a:p['net']for a,p in parts.items()}
b=k.LoadBoard('T23.kicad_pcb')
assert meta==sfp=={f.GetReference():(f.GetValue(),f.GetFPIDAsString())for f in b.GetFootprints()}
def xy(p):
 x,y=k.ToMM(p)
 return (round(x-100,5),round(y-80,5))
assert b.GetCopperLayerCount()==2
assert [(xy(d.GetStart()),xy(d.GetEnd()))for d in b.GetDrawings()if d.GetLayer()==k.Edge_Cuts]==[((0,0),(36,22))]
assert (web['width'],web['height'])==(36,22)
graph={net:collections.defaultdict(set)for net in web['nets']}
boxes=[]; mapped={}; rows=[]
def join(net,a,z):
 graph[net][a].add(z)
 graph[net][z].add(a)
for f in b.GetFootprints():
 ref=f.GetReference()
 assert f.GetOrientationDegrees()==0
 for p in f.Pads():
  pin=p.GetNumber(); key=(ref,pin); n=p.GetNetname().lstrip('/')
  mapped[key]=n; val=parts[key]
  x,y=xy(p.GetPosition()); w,h=k.ToMM(p.GetSize());drill=k.ToMM(p.GetDrillSize())[0]
  assert all(abs(m-val[s])<.00001 for m,s in zip([x,y,w,h,drill],['x','y','w','h','drill']))
  rows.append([ref,pin,n,x,y,w,h,drill])
  layers={b.GetLayerName(i)for i in [k.F_Cu,k.B_Cu] if p.IsOnLayer(i)}
  assert layers==({'F.Cu','B.Cu'} if drill else {'F.Cu'})
  for l in layers:
   graph[n][(l,(x,y))]
   boxes.append((l,n,ref+'.'+pin,x-w/2,y-h/2,x+w/2,y+h/2))
  if drill:join(n,('F.Cu',(x,y)),('B.Cu',(x,y)))
assert mapped==sch and len(rows)==15
actual=[]
for i,t in enumerate(b.GetTracks()):
 n=t.GetNetname().lstrip('/');l=t.GetLayerName(); w=k.ToMM(t.GetWidth())
 a,z=xy(t.GetStart()),xy(t.GetEnd())
 join(n,(l,a),(l,z))
 actual.append((n,l,w,sorted([a,z])))
 boxes.append((l,n,'track '+str(i),min(a[0],z[0])-w/2,min(a[1],z[1])-w/2,max(a[0],z[0])+w/2,max(a[1],z[1])+w/2))
assert sorted(actual)==sorted((t['net'],t['layer'],t['width'],sorted([tuple(a),tuple(z)]))for t in web['tracks']for a,z in zip(t['points'],t['points'][1:]))
for n,g in graph.items():
 stack=[next(iter(g))]; seen=set()
 while stack:
  node=stack.pop(); seen.add(node); stack.extend(g[node]-seen)
 assert seen==set(g),n
gaps=[]
for a,z in itertools.combinations(boxes,2):
 if a[0]!=z[0] or a[1]==z[1]:continue
 dx=max(a[3]-z[5],z[3]-a[5],0)
 dy=max(a[4]-z[6],z[4]-a[6],0)
 gaps.append((math.hypot(dx,dy),a[0],a[2],z[2]))
gap,l,i,j=min(gaps)
edge=min(min(a[3],a[4],36-a[5],22-a[6])for a in boxes)
assert gap>.2 and edge>.5
assert 'ERC messages: 0' in Path('erc.txt').read_text()
assert all(('Found 0 '+s) in Path('drc.txt').read_text() for s in ['DRC violations','unconnected pads','Footprint errors'])
with open('pins.csv','w',newline='')as f:
 csv.writer(f).writerows([['ref','pin','net','x_mm','y_mm','w_mm','h_mm','drill_mm']]+sorted(rows))
result=dict(status='PASS',parts=len(meta),pins=len(rows),connected_nets=len(graph),segments=len(actual),segments_length_mm={n:round(sum(math.dist(*pts)for net,_,_,pts in actual if net==n),4)for n in graph},different_net_box_pairs=len(gaps),box_gap_lower_bound_mm=round(gap,5),closest=[l,i,j],edge_gap_lower_bound_mm=round(edge,5))
Path('checks.json').write_text(json.dumps(result,indent=2)+'\n')
print(result)
