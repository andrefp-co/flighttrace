"""Run with Python 3.9+ and Go 1.23+ on PATH from a clean source checkout."""
import os,pathlib,zipfile,subprocess,hashlib
here=pathlib.Path(__file__).resolve().parent
root=here.parent
out=pathlib.Path(os.environ.get('FT_OUT',here/'out')).resolve()
out.mkdir(exist_ok=True)
def add(z,name,data,mode=0o644):
 info=zipfile.ZipInfo(name,(2026,1,1,0,0,0))
 info.external_attr=(0o100000|mode)<<16
 info.compress_type=zipfile.ZIP_DEFLATED
 z.writestr(info,data)
with zipfile.ZipFile(here/'web.zip','w') as archive:
 for p in sorted(root.rglob('*')):
  rel=p.relative_to(root)
  if p.is_symlink() or not p.is_file() or any(s.startswith('.') for s in rel.parts):continue
  if len(rel.parts)==1:
   if p.suffix not in ('.html','.js','.css','.webmanifest','.svg','.csv','.jpg','.json') and p.name!='LICENSE':continue
  elif rel.parts[0] not in ('brand','deck','vendor','data','docs'):continue
  if rel.suffix=='.sha256' or str(rel).startswith('docs/images') or p.name in ('package.json','package-lock.json'):continue
  add(archive,rel.as_posix(),p.read_bytes())
goroot=pathlib.Path(subprocess.check_output(['go','env','GOROOT'],text=True).strip())
for system in ['linux','windows']:
 name='flighttrace'+('.exe' if system=='windows' else '')
 subprocess.run(['go','build','-trimpath','-buildvcs=false','-ldflags=-s -w','-o',str(out/name),'main.go'],cwd=here,env=dict(os.environ,CGO_ENABLED='0',GOOS=system,GOARCH='amd64'),check=True)
 path=out/('FlightTrace-'+system+'-x64.zip')
 with zipfile.ZipFile(path,'w') as z:
  add(z,name,(out/name).read_bytes(),0o755)
  add(z,'START.md',(root/'docs/CONSOLE.md').read_bytes())
  add(z,'GO-LICENSE.txt',(goroot/'LICENSE').read_bytes())
  add(z,'LICENSE',(root/'LICENSE').read_bytes())
 print(path,hashlib.sha256(path.read_bytes()).hexdigest(),flush=True)
