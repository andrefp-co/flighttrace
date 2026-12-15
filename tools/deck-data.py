"""Run from repository root with NYC footprints GeoJSON, OurAirports airports.csv,
runways.csv and an extracted JSBSim 1.3.3 data root. See docs/FLIGHT-DECK.md."""
import csv, json, sys
from pathlib import Path
nyc, airports, runways, root = map(Path,sys.argv[1:])
def write(name,data):
    Path('deck',name+'.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
buildings=[]
for feature in json.loads(nyc.read_text())['features']:
    prop=feature['properties']
    roof=float(prop.get('height_roof') or 0)*.3048
    if not 4 < roof < 600: continue
    for poly in feature['geometry']['coordinates']:
        ring=poly[0][:-1]
        if len(ring)<3: continue
        buildings.append([round(roof,1),round(float(prop.get('ground_elevation') or 0)*.3048,1),*[round((v-base)*1e6) for a in ring for v,base in zip(a,(-74,40.7))]])
write('manhattan',buildings)
ids='KJFK KLGA KEWR KSEA KPAE KSFO KLAX KORD KMIA KIAD KBWI KJAC KBOS KDEN KATL KLAS KPHX KDFW KOSH PHNL PANC SKBO EGLL LFPG LSZH RJTT YSSY WSSS OMDB EDDF MMMX'.split()
ports={r['ident']:dict(name=r['name'],elevation=round(float(r['elevation_ft'] or 0)*.3048),strips=[]) for r in csv.DictReader(airports.open()) if r['ident'] in ids}
for r in csv.DictReader(runways.open()):
    if r['airport_ident'] not in ports or r['closed']=='1':continue
    try:
        ends=[[r[k+'_ident'],float(r[k+'_latitude_deg']),float(r[k+'_longitude_deg'])] for k in ('le','he')]
        if not all(e[0] for e in ends): continue
        ports[r['airport_ident']]['strips'].append([*ends,round(.3048*float(r['width_ft'] or 100),2)])
    except ValueError: continue
ports={k:ports[k] for k in ids if k in ports and ports[k]['strips']}
write('ports',ports)
print(len(buildings),len(ports),sum(len(p['strips']) for p in ports.values()))
files=['aircraft/'+k+'/'+k+'.xml' for k in ('c172p','787-8')]+['engine/'+k+'.xml' for k in ('eng_io320','prop_75in2f','trent_1000','direct')]
write('models',{k:(root/k).read_text() for k in files})
