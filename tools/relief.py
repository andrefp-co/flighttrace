"""Pack numeric ETOPO1 elevation samples from NOAA ERDDAP. No imagery."""
from scipy.io import netcdf_file
import numpy as np
from pathlib import Path
import base64, gzip, sys
with netcdf_file(sys.argv[1],mmap=False) as f:
    a=f.variables['altitude'].data
    assert a.shape==(1081,2161) and f.variables['latitude'].data[0]==-90
    z=np.where(a<0,0,1+np.round(np.clip(a,0,8128)/32)).astype('uint8')
    encoded=base64.b64encode(gzip.compress(z.tobytes(),9,mtime=0)).decode()
    Path('data/relief.js').write_text("globalThis.ftRelief='"+encoded+"'\n")
