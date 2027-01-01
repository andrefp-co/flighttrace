"""Least-squares warm start for a fixed-grid v1912 case, using solver snapshots.

The forecast is an initialization only. Run the full solver and inspect residuals and
forces independently after this script. Never treat forecast fields as predictions.
"""
from pathlib import Path as P
from continue_sst import solve,manifest,mesh_identity
import numpy as np
import re,sys,os,hashlib,shutil,json
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
fields=('U','p','k','omega','nut','phi')
reList=re.compile(rb'nonuniform List<(vector|scalar)>\s+(\d+)\s+\(')
def parse(p):
 raw=p.read_bytes()
 if b'format      binary;' not in raw[:1000] or b'LSB;label=32;scalar=64' not in raw[:1000]:
  raise ValueError('Require native v1912 binary field output with 64-bit little-endian scalars')
 out=[];offset=0
 while m:=reList.search(raw,offset):
  offset=m.end()
  n=int(m[2])*(3 if m[1]==b'vector' else 1)
  vals=np.frombuffer(raw,dtype='<f8',count=n,offset=offset)
  if not np.isfinite(vals).all():raise ValueError(f'Invalid field {p}')
  out.append((offset,vals))
  offset+=8*n
  if raw[offset:offset+1]!=b')':raise ValueError(f'Unsupported field format at {p}')
 if not out:raise ValueError(p)
 return raw,out
def gram(paths):
 X=np.stack([parse(p)[1][0][1] for p in paths])
 R=np.diff(X,axis=0)
 G=R@R.T
 return G
def coefficients(root,times,regularization=1e-6):
 grams={f:gram([root/str(i)/f for i in times])for f in ('U','p','k','omega')}
 # The units differ, so minimize the summed relative L2 changes of momentum, pressure and turbulence.
 G=sum(A/max(float(A[-1,-1]),1e-24)for A in grams.values())
 T=np.ones(len(G))
 for _ in range(14):
  H=G+regularization*np.median(np.diag(G))*np.eye(len(G))
  w=np.linalg.solve(H,T)
  w/=w.sum()
  if np.linalg.norm(w,ord=1)<=4:break
  regularization*=10
 else:raise RuntimeError('Unsafe extrapolation weights')
 ratios={k:float(np.sqrt(max(0.,w@g@w/max(g[-1,-1],1e-24)))) for k,g in grams.items()}
 return w,ratios,regularization
def blend(paths,w,name):
 vals=[]
 for j,(f,c) in enumerate(zip(paths,w)):
  raw,nums=parse(f)
  if j==0:
   vals=[c*a for _,a in nums]
  else:
   if len(nums)!=len(vals):raise ValueError('Boundary layout changed')
   for a,(_,b) in zip(vals,nums):a+=c*b
 out=bytearray(raw)
 for a,(offset,_) in zip(vals,nums):
  if name in ('k','omega','nut') and (a<0).any():raise ValueError(f'Negative {name}')
  if not np.isfinite(a).all():raise ValueError(name)
  out[offset:offset+a.nbytes]=a.astype('<f8').tobytes()
 return re.sub(rb'location\s+"\d+";',b'location    "0";',out,count=1)
def init(root,out,times,limit=48,stride=4):
 if out.exists() or out.resolve().is_relative_to(root.resolve()) or len(times)<4 or len(set(np.diff(times)))!=1 or min(np.diff(times))<=0:raise ValueError('Require a new case path and uniformly spaced checkpoints')
 w,ratios,reg=coefficients(root,times)
 print(root,ratios,w,flush=True)
 if max(ratios.values())>1.2:raise ValueError('Mixing did not improve the sampled changes')
 out.mkdir(parents=True)
 for folder in ('system','constant'):shutil.copytree(root/folder,out/folder)
 (out/'0').mkdir()
 for name in fields:
  raw=blend([root/str(i)/name for i in times[1:]],w,name)
  (out/'0'/name).write_bytes(raw)
 control=out/'system/controlDict'
 s=re.sub(r'endTime \d+;',f'endTime {limit};',control.read_text())
 control.write_text(re.sub(r'writeInterval \d+;',f'writeInterval {stride};',s))
 log={'source':root.name,'times':times,'weights':w.tolist(),'regularization':reg,'relativeProjectedChanges':ratios,'sourceHashes':{str(i):{f:sha(root/str(i)/f)for f in fields}for i in times},'initialHashes':{f:sha(out/'0'/f)for f in fields}}
 (out/'initialization.json').write_text(json.dumps(log,indent=2))

def prepare(root,out):
 meta=json.loads((root/'FlightTrace.json').read_text())
 if meta['conditions']['model']!='kOmegaSST' or 'Mesh OK.' not in (root/'check.log').read_text():
  raise ValueError('Require a verified SST mesh')
 for name,want in meta['files'].items():
  p=root/name
  if not p.resolve().is_relative_to(root.resolve()) or sha(p)!=want:
   raise ValueError('Case hash mismatch')
 if 'residualControl { p 1e-5; U 1e-6; "(k|omega)" 1e-5; }' not in (root/'system/fvSolution').read_text():
  raise ValueError('Unexpected residual criteria')
 init(root,out,list(range(100,401,50)),limit=120,stride=2)
 manifest(out,meta)
 if mesh_identity(root)!=mesh_identity(out):raise ValueError('Mesh identity mismatch')

if __name__=='__main__':
 if not __debug__:raise RuntimeError('Run with assertions enabled')
 root,out=map(P,sys.argv[1:])
 prepare(root,out)
 solve(root,out)
