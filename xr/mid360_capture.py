"""Mid-360 Cartesian packet recorder and transport audit. Read only. No sensor commands.
Protocol: https://livox-wiki-en.readthedocs.io/en/latest/tutorials/new_product/mid360/livox_eth_protocol_mid360.html
"""
import argparse,collections,ipaddress,json,socket,struct,time,zlib
H=struct.Struct('<BHHHHBBB12sIQ')
R=struct.Struct('<QH')
T={1:(struct.Struct('<iiiBB'),.001),2:(struct.Struct('<hhhBB'),.01)}
def parse(raw):
 if len(raw)<H.size: raise ValueError('short')
 version,size,dt,n,seq,frame,kind,sync,_,crc,stamp=H.unpack_from(raw)
 if version!=0 or sync>2 or kind not in T:raise ValueError('unsupported')
 fmt,scale=T[kind]
 if n!=96 or len(raw)!=size or size!=H.size+n*fmt.size:raise ValueError('size')
 if zlib.crc32(raw[28:])!=crc:raise ValueError('crc')
 if dt==0:raise ValueError('duration')
 xyz=[(x*scale,y*scale,z*scale,r,tag) for x,y,z,r,tag in fmt.iter_unpack(raw[H.size:])]
 return stamp,seq,sync,dt*100,xyz
def receive(sock,source,out,count,seconds):
 # Record arrival clock and raw UDP payload, including packets that fail checks.
 address=str(ipaddress.IPv4Address(source))
 if not 0<count<=1000000 or not 0<seconds<=3600:raise ValueError('invalid capture bounds')
 end=time.monotonic()+seconds
 saved=0
 while saved<count:
  remaining=end-time.monotonic()
  if remaining<=0:break
  sock.settimeout(remaining)
  try:d,peer=sock.recvfrom(65535)
  except socket.timeout:break
  ns=time.monotonic_ns()
  if peer[0]!=address:continue
  out.write(R.pack(ns,len(d))+d);saved+=1
 return saved
def records(f):
 while True:
  h=f.read(R.size)
  if not h:return
  if len(h)!=R.size:raise ValueError('partial header')
  t,n=R.unpack(h);raw=f.read(n)
  if len(raw)!=n:raise ValueError('partial packet')
  yield t,raw
def audit(f):
 s=collections.Counter(packets=0,decoded=0,points=0,allZeroXYZ=0,unsynchronised=0)
 last=None;arrival=-1
 for host,raw in records(f):
  s['packets']+=1
  if host<arrival:s['hostClockRegression']+=1
  arrival=host
  try:t,seq,sync,duration,xyz=parse(raw)
  except ValueError as e:s['reject_'+str(e)]+=1;continue
  s['decoded']+=1;s['unsynchronised']+=int(sync==0)
  if last:
   old,prior,clock,span=last
   if clock!=sync:s['syncChanges']+=1
   elif t<=old:s['nonMonotonic']+=1
   elif t-old>2*span:s['timestampGaps']+=1
   if seq==0:s['counterResets']+=1
   elif seq!=prior+1:s['counterDiscontinuities']+=1
  last=t,seq,sync,duration
  for x,y,z,r,tag in xyz:
   s['points']+=1
   if x==y==z==0:s['allZeroXYZ']+=1
   if tag:s['tagNonzero']+=1
 return dict(s)
def main():
 ap=argparse.ArgumentParser(description=__doc__)
 ap.add_argument('file');ap.add_argument('--source',help='source IPv4 for a new passive capture. Omit to audit an existing file')
 ap.add_argument('--bind');ap.add_argument('--port',type=int);ap.add_argument('--count',type=int,default=5000);ap.add_argument('--seconds',type=float,default=10)
 a=ap.parse_args()
 if a.source:
  if not a.bind or not a.port:ap.error('supply the configured interface address and destination port')
  with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as sock:
   sock.bind((str(ipaddress.IPv4Address(a.bind)),a.port))
   with open(a.file,'xb')as f:receive(sock,a.source,f,a.count,a.seconds)
 with open(a.file,'rb')as f:print(json.dumps(audit(f),indent=2))
if __name__=='__main__':main()
