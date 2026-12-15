"""Build from https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_land.zip
Run python tools/coast.py ne_10m_land.shp with Pillow and pyshp installed.
"""
import base64
import gzip
import sys
from pathlib import Path

import shapefile
from PIL import Image, ImageDraw

mask = Image.new("1", (21600, 10800))
draw = ImageDraw.Draw(mask)
local = Image.new("1",(4800,4800))
puget = ImageDraw.Draw(local)
with shapefile.Reader(sys.argv[1]) as land:
    for shape in land.iterShapes():
        for i, start in enumerate(shape.parts):
            stop = shape.parts[i + 1] if i + 1 < len(shape.parts) else len(shape.points)
            ring = shape.points[start:stop]
            area = sum(x * b - y * a for (x, y), (a, b) in zip(ring, ring[1:]))
            puget.polygon([((x + 126)*960,(y - 45)*960) for x,y in ring],int(area < 0))
            draw.polygon([((x + 180) * 60, (y + 90) * 60) for x, y in ring], int(area < 0))
data = base64.b64encode(gzip.compress(mask.tobytes()+local.tobytes(), 6, mtime=0)).decode()
Path("data/coast.js").write_text("// Made with Natural Earth, 1:10m land. See tools/coast.py\nglobalThis.ftCoast='"+data+"'\n")
