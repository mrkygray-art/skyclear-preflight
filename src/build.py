# Builds ../index.html from template.html + airports_nasr.js (generated) + data/aircraft.json (generated, as AIRCRAFT_DATA) + core.js + ui.js.
# Run: python3 src/build.py   (regenerate data/aircraft.json with scripts/build-aircraft-json.py)
import os,json
d=os.path.dirname(os.path.abspath(__file__))
t=open(d+'/template.html',encoding='utf-8').read()
ac='const AIRCRAFT_DATA='+json.dumps(json.load(open(d+'/data/aircraft.json',encoding='utf-8')),ensure_ascii=False,separators=(',',':'))+';\n'
t=t.replace('/*CORE*/',open(d+'/airports_nasr.js',encoding='utf-8').read()+ac+open(d+'/core.js',encoding='utf-8').read()).replace('/*UI*/',open(d+'/ui.js',encoding='utf-8').read())
open(d+'/../index.html','w',encoding='utf-8').write(t)
