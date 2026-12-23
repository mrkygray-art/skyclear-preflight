# Builds ../index.html from template.html + airports_nasr.js (generated) + data/aircraft.json (generated, as AIRCRAFT_DATA) + help_spots.json (HELP_SPOTS) + core.js + store.js + help.js + area.js + terrain.js + ui.js.
# Run: python3 src/build.py   (regenerate data/aircraft.json with scripts/build-aircraft-json.py)
import os,json
d=os.path.dirname(os.path.abspath(__file__))
t=open(d+'/template.html',encoding='utf-8').read()
hs='const HELP_SPOTS='+json.dumps(json.load(open(d+'/data/help_spots.json',encoding='utf-8')),separators=(',',':'))+';\n'
ac='const AIRCRAFT_DATA='+json.dumps(json.load(open(d+'/data/aircraft.json',encoding='utf-8')),ensure_ascii=False,separators=(',',':'))+';\n'
t=t.replace('/*CORE*/',open(d+'/airports_nasr.js',encoding='utf-8').read()+ac+hs+open(d+'/core.js',encoding='utf-8').read()).replace('/*UI*/',open(d+'/store.js',encoding='utf-8').read()+open(d+'/help.js',encoding='utf-8').read()+open(d+'/area.js',encoding='utf-8').read()+open(d+'/terrain.js',encoding='utf-8').read()+open(d+'/ui.js',encoding='utf-8').read())
t=t.replace('/*KYDOG*/',open(d+'/kydog.js',encoding='utf-8').read())
t=t.replace('/*PILOT_SYNC*/',open(d+'/pilot-sync.js',encoding='utf-8').read())
t=t.replace('/*SPOTTER*/',open(d+'/spotter.js',encoding='utf-8').read())
open(d+'/../index.html','w',encoding='utf-8').write(t)
