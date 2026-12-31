import io,unittest,zlib,socket,struct,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'xr'))
import mid360_capture as p
def fixture(n,k=1,sync=1):
 xyz=struct.pack('<iiiBB' if k==1 else '<hhhBB',1500 if k==1 else 150,0,0,1,0)*96
 body=struct.pack('<Q',n*500000)+xyz
 return struct.pack('<BHHHHBBB12sI',0,28+len(body),4950,96,n,0,k,sync,bytes(12),zlib.crc32(body))+body
class Tests(unittest.TestCase):
 def test_cartesian(self):
  self.assertEqual(p.parse(fixture(2,1)),p.parse(fixture(2,2)))
  self.assertEqual(p.parse(fixture(3))[4][0],(1.5,0.,0.,1,0))
 def test_invalid(self):
  for k in (1,2):
   a=fixture(2,k)
   for i in range(len(a)):
    with self.assertRaises(ValueError):p.parse(a[:i])
   for i in range(24,len(a)):
    with self.assertRaisesRegex(ValueError,'crc'):p.parse(a[:i]+bytes([a[i]^1])+a[i+1:])
   for i in [0,1,3,5,10,11]:
    with self.assertRaises(ValueError):p.parse(a[:i]+(bytes(2)+a[i+2:] if i==3 else bytes([255])+a[i+1:]))
  for v in [b'a',p.R.pack(20,3)+b'a']:
   with self.assertRaises(ValueError):p.audit(io.BytesIO(v))
 def test_passive_loopback(self):
  with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as a,socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as b:
   a.bind(('127.0.0.1',0));f=io.BytesIO()
   for packet in (fixture(1),fixture(2,2),fixture(2),fixture(5),fixture(6,sync=0),b'bad'):
    b.sendto(packet,a.getsockname())
   self.assertEqual(p.receive(a,'127.0.0.1',f,6,2),6)
   f.seek(0);s=p.audit(f)
   for k,v in dict(decoded=5,points=480,nonMonotonic=1,syncChanges=1,unsynchronised=1,reject_short=1,timestampGaps=1,counterDiscontinuities=2).items():self.assertEqual(s[k],v)
if __name__=='__main__':unittest.main()
