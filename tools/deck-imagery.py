"""Cache public USGS aerial tiles by area for FlightTrace."""
import math, concurrent.futures, json, base64, urllib.request
from pathlib import Path

def tile(request):
    x,y,z=request
    url=f'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'
    with urllib.request.urlopen(url,timeout=60) as r:
        data=r.read()
    if data.startswith(bytes([137,80,78,71])):return None
    if data[:2]!=bytes([255,216]): raise ValueError((x,y,z,data[:40]))
    return [x,y,z,base64.b64encode(data).decode()]

def box(lon,lat,z,cols,rows):
    x=int((lon+180)/360*2**z)
    y=int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*2**(z-1))
    return [(x+i,y+j,z) for i in cols for j in rows]

with concurrent.futures.ThreadPoolExecutor(6) as pool:
    for name,requests in {
        'metro':box(-73.778,40.641,13,range(-2,2),range(-2,3)),
        'ortho':box(-74,40.705,13,range(-2,3),range(-3,2)),
    }.items():
        path=Path('deck',name+'.json')
        if not path.exists():
            path.write_text(json.dumps(list(filter(None,pool.map(tile,requests))),separators=(',',':'))+'\n')
