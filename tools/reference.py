"""Generate independent reference readings and microsecond timestamps for tools/benchmark.cjs."""
import json, math, sys
from pathlib import Path
from pymavlink import DFReader
from pyulog import ULog

root = Path(sys.argv[1])
refs = {}
for file in ("sample.ulg", "sample_px4_events.ulg"):
    log = ULog(str(root/file))
    a = log.get_dataset('vehicle_attitude').data
    s = log.get_dataset('sensor_combined').data
    z = log.get_dataset('vehicle_local_position').data
    def vectors(d,k,n):
        return zip(*(map(float,d[f'{k}[{j}]']) for j in range(n)))
    def stamps(d,keep=None):
        return [int(t) for i,t in enumerate(d['timestamp']) if keep is None or keep[i]]
    refs[file] = {
        'Roll · °': {'t': stamps(a), 'v': [math.degrees(math.atan2(2*(w*x+y*z),w*w-x*x-y*y+z*z)) for w,x,y,z in vectors(a,'q',4)]},
        'Acceleration · m/s²': {'t': stamps(s), 'v': [math.hypot(*v) for v in vectors(s,'accelerometer_m_s2',3)]},
        'Local height · m': {'t': stamps(z,z['z_valid']), 'v': [-float(v) for v,b in zip(z['z'],z['z_valid']) if b]}
    }
log = DFReader.DFReader_binary(str(root/'test.BIN'))
out = refs['test.BIN'] = {}
fields = {'ATT':('Roll','Roll · °'),'IMU':('AccX','IMU X · m/s²'),'BARO':('Alt','Height · m'),'GPS':('Alt','MSL altitude · m'),'BAT':('Volt','Battery · V'),'VIBE':('VibeX','Vibe X · m/s²')}
while True:
    m = log.recv_msg()
    if m is None: break
    if m.get_type() in fields:
        field,key = fields[m.get_type()]
        ref = out.setdefault(key,{'t':[],'v':[]})
        ref['t'].append(m.TimeUS)
        ref['v'].append(getattr(m,field))
json.dump(refs,sys.stdout)
