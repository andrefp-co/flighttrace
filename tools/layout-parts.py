"""Build quick-placement entries from the repository's KiCad library data."""
import gzip,json
symbols={row[0]:row for row in json.load(gzip.open('data/symbols.gz'))}
fps=dict(json.load(gzip.open('data/footprints.gz')))
parts={}
def add(name,fp,prefix,w,h,z,pins=()):
    pads=[]
    for num,shape,x,y,a,b,rot in fps[fp]:
        if not num:continue
        if rot%180: a,b=b,a
        pads.append([num,x,y,a,b])
    parts[name]=dict(fp=fp,prefix=prefix,w=w,h=h,z=z,pads=pads,pins={num:label for num,label,*_ in pins})
for key,w,h,z in [('MCU_ST_STM32F4:STM32F405RGTx',10,10,1.6),('Sensor_Motion:ICM-20602',3,3,0.9),('Sensor_Pressure:BMP280',2,2.5,1),('Memory_Flash:W25Q32JVSS',5.3,5.3,2.1),('Regulator_Linear:AP2112K-3.3',1.6,2.9,1.3)]:
    name,fp,pins,parent=symbols[key]
    while not pins and parent: _,_,pins,parent=symbols[parent]
    add(key.split(':')[1],fp,'U',w,h,z,pins)
for prefix,typ in [('C','Capacitor'),('R','Resistor')]:
    for code,w,h in [('0402_1005',1,0.5),('0603_1608',1.6,0.8),('0805_2012',2,1.25)]:
        add(prefix+' '+code[:4],typ+'_SMD:'+prefix+'_'+code+'Metric',prefix,w,h,h)
add('L 0805','Inductor_SMD:L_0805_2012Metric','L',2,1.25,1.2)
add('D SOD123','Diode_SMD:D_SOD-123','D',2.7,1.6,1.2,[('1','K'),('2','A')])
for i in [2,3,4,6,8]:
    add('JST SH '+str(i),'Connector_JST:JST_SH_SM0%dB-SRSS-TB_1x0%d-1MP_P1.00mm_Horizontal'%(i,i),'J',i+2,4.25,3)
add('Crystal 3225','Crystal:Crystal_SMD_3225-4Pin_3.2x2.5mm','Y',3.2,2.5,1)
open('data/layout-parts.js','w').write('// KiCad library data, CC BY-SA 4.0 with exception. Envelope heights are estimates.\nconst LayoutParts='+json.dumps(parts,separators=(',',':'))+'\nif(typeof module!=="undefined")module.exports=LayoutParts\n')
