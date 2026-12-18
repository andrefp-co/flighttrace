"""Build the browser index from KiCad 10 libraries and FreeCAD material cards."""
import re, json, gzip, pathlib
P=pathlib.Path
base=P('/usr/share/kicad')
def save(name,rows):
    data=json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode()
    buf=gzip.compress(data,compresslevel=7,mtime=0)
    print(name,len(rows),len(buf))
    (P('data')/(name+'.gz')).write_bytes(buf)
def field(s,k):
    m=re.search(r'\(property "'+k+r'" "([^"]*)"',s)
    return m[1] if m else ''
symbols={}
for f in sorted((base/'symbols').glob('*.kicad_sym')):
    for s in f.read_text().split('\n\t(symbol "')[1:]:
        name=f.stem+':'+s.split('"')[0]
        parent=re.search(r'\(extends "([^"]+)"',s)
        pins=[]
        for pin in s.split('\n\t\t\t(pin ')[1:]:
            num=re.search(r'\(number "([^"]*)"',pin)
            label=re.search(r'\(name "([^"]*)"',pin)
            if num and label:pins.append([num[1],label[1],pin.split()[0]])
        symbols[name]=[name,field(s,'Footprint'),pins, f.stem+':'+parent[1] if parent else '']
save('symbols',list(symbols.values()))
pads=[]
for f in sorted((base/'footprints').glob('*.pretty/*.kicad_mod')):
    points=[]
    for pin in f.read_text().split('\n\t(pad "')[1:]:
        pos=re.search(r'\(at ([-.\d ]+)\)',pin)
        size=re.search(r'\(size ([-.\d ]+)\)',pin)
        if pos and size:
            loc=list(map(float,pos[1].split()))
            points.append([pin.split('"')[0],pin.split('"')[1].split()[1],*loc[:2],*map(float,size[1].split()),loc[2] if len(loc)>2 else 0])
    pads.append([f.parent.stem+':'+f.stem,points])
save('footprints',pads)
materials=[]
for f in sorted(P('/usr/share/freecad/Mod/Material/Resources/Materials/Standard').rglob('*.FCMat')):
    data=f.read_text()
    d=re.search(r'Density: "([.\d]+) kg/m\^3"',data)
    if d:materials.append([f.parent.name+':'+f.stem,float(d[1])])
save('materials',materials)
