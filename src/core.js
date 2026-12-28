/* ===== SkyClear core: data, geometry, sun, METAR/TAF decoders (pure functions, no DOM) ===== */
const CHART={name:"Los Angeles VFR Sectional",from:"2026-12-24",to:"2027-02-18"};
// Map layers still on an older edition than CHART: at these places the chart check uses their dates. Remove an entry when its tiles are rebuilt.
// Format: {name,from,to,box:[south,west,north,east]}. Empty = every layer is on the CHART edition.
const CHART_OLDER=[];
function chartAt(lat,lon){return CHART_OLDER.find(c=>lat>=c.box[0]&&lat<=c.box[2]&&lon>=c.box[1]&&lon<=c.box[3])||CHART}
const NM=1.15078; // statute miles per nautical mile

/* Airports, classes and frequencies read from the Los Angeles Sectional margin tables.
   Positions are airport reference points, approximate to about 0.01 degree. */
/* Airports. AIRPORTS_CHART: read from the margin tables of the Los Angeles Sectional (Ky's chart).
   AIRPORTS_NASR (src/airports_nasr.js, generated): official FAA NASR data for every public-use airport in the chart coverage.
   Checked against the Dec 24, 2026 NASR and chart on 2026-12-27 (CNO, POC, RAL, SNA, ONT corrected). Recheck every cycle.
   A chart entry keeps its chart frequencies; NASR only adds fields the chart list does not have. */
const AIRPORTS_CHART=[
 {id:"LAX",icao:"KLAX",name:"Los Angeles Intl",lat:33.9425,lon:-118.4081,cls:"B",hrs:"Continuous",
  twr:"133.9 239.3 (N complex) · 120.95 379.1 (S complex) · 119.8 239.3 (heli)",gnd:"121.4 (W) · 121.65 (N complex) · 121.75 (S complex) · 327.0",atis:"133.8 (arrivals) · 135.65 (departures)",
  app:"LA Class B: 124.3 124.5 124.9 125.2 127.4 · 128.75 134.9 235.975 263.025 · 269.0 323.275 346.25 363.2"},
 {id:"HHR",icao:"KHHR",name:"Hawthorne Municipal (Jack Northrop Fld)",lat:33.9228,lon:-118.3352,cls:"D",hrs:"0600-2200",twr:"121.1 257.8",gnd:"125.1",atis:"118.4",app:"SoCal Approach, see LA Class B sectors"},
 {id:"SMO",icao:"KSMO",name:"Santa Monica Municipal",lat:34.0158,lon:-118.4513,cls:"D",hrs:"0700-2100",twr:"120.1 257.8",gnd:"121.9",atis:"119.15",app:"SoCal Approach, see LA Class B sectors"},
 {id:"TOA",icao:"KTOA",name:"Zamperini Field (Torrance)",lat:33.8034,lon:-118.3396,cls:"D",hrs:"0700-2000",twr:"124.0 (S) · 133.075 (N) · 257.8",gnd:"120.9",atis:"125.6",app:"SoCal Approach, see LA Class B sectors"},
 {id:"VNY",icao:"KVNY",name:"Van Nuys",lat:34.2098,lon:-118.4899,cls:"D",hrs:"0600-2245",twr:"119.3 (162°-345° and RWY 16R/34L dep) · 120.2 (346°-161° and RWY 16L/34R dep) · 239.0",gnd:"121.7",atis:"127.55",app:"Burbank Class C sectors cover Van Nuys: 120.4 360.6 · 134.2 338.2"},
 {id:"BUR",icao:"KBUR",name:"Hollywood Burbank",lat:34.2007,lon:-118.3587,cls:"C",hrs:"Continuous",twr:"118.7 254.3",gnd:"123.9 348.6 (heli 132.325)",atis:"135.125",
  app:"Burbank Class C: 120.4 360.6 (VNY 280°-BUR 050°) · 134.2 338.2 (VNY 160°-280°) · 135.05 317.5 (BUR 050°-150°) · 124.6 298.85 (BUR 150°-VNY 160°)"},
 {id:"LGB",icao:"KLGB",name:"Long Beach (Daugherty Fld)",lat:33.8180,lon:-118.1518,cls:"D",hrs:"0615-2345",twr:"119.4 (RWY 08R/26L; 30 arr, 12 dep) · 120.5 (RWY 08L/26R; 12 arr, 30 dep) · 257.6",gnd:"133.0 257.6",atis:"127.75",app:"SoCal Approach 125.35 316.125 (Chart Supplement)"},
 {id:"SLI",icao:"KSLI",name:"Los Alamitos AAF",lat:33.7900,lon:-118.0519,cls:"D",hrs:"0700-2200 Mon-Thu, 0700-1600 Fri-Sun, closed federal holidays",twr:"123.85 251.15",gnd:"126.95 257.95",atis:"118.875 379.975",app:"SoCal Approach"},
 {id:"FUL",icao:"KFUL",name:"Fullerton Municipal",lat:33.8720,lon:-117.9801,cls:"D",hrs:"0700-2100",twr:"119.1",gnd:"121.8",atis:"125.05",app:"SoCal Approach"},
 {id:"SNA",icao:"KSNA",name:"John Wayne / Orange County",lat:33.6757,lon:-117.8682,cls:"C",hrs:"0615-2300",twr:"119.9 (RWY 02R/20L) · 126.8 (RWY 02L/20R) · 343.625",gnd:"120.8 (E) · 132.25",atis:"126.0",
  app:"Santa Ana Class C: 121.3 263.1 (315°-045°) · 121.1 132.7 279.575 350.325 (045°-130°) · 128.1 281.4 (130°-190°) · 125.35 316.125 (190°-315° above 3000) · 127.2 269.6 (190°-315°). Service 0615-2300, other times Class G"},
 {id:"ONT",icao:"KONT",name:"Ontario Intl",lat:34.0560,lon:-117.6012,cls:"C",hrs:"Continuous",twr:"120.6 360.775",gnd:"121.9 257.8",atis:"124.25",
  app:"Ontario Class C: 127.0 318.2 (N-NE) · 379.25 (NE-E) · 134.0 278.3 (NE-S) · 278.3 (E-S) · 135.4 377.125 (S-SW) · 125.5 349.0 (SW-N)"},
 {id:"CNO",icao:"KCNO",name:"Chino",lat:33.9747,lon:-117.6366,cls:"D",hrs:"0700-2100",twr:"118.5",gnd:"121.6",atis:"125.85",app:"SoCal Approach"},
 {id:"POC",icao:"KPOC",name:"Brackett Field (La Verne)",lat:34.0916,lon:-117.7818,cls:"D",hrs:"0700-2100",twr:"118.2 (RWY 08R/26L) · 133.3 (RWY 08L/26R)",gnd:"125.0",atis:"124.4",app:"SoCal Approach"},
 {id:"RAL",icao:"KRAL",name:"Riverside Municipal",lat:33.9519,lon:-117.4451,cls:"D",hrs:"0700-2000",twr:"121.0 257.8",gnd:"124.125",atis:"128.8",app:"SoCal Approach"},
 {id:"RIV",icao:"KRIV",name:"March ARB / Riverside",lat:33.8807,lon:-117.2595,cls:"C",hrs:"Continuous",twr:"127.65 253.5",gnd:"121.75 335.8",atis:"134.75 239.05",app:"March Class C: 119.25 133.5 270.275 306.975 (0700-2300 Mon-Fri, 0700-1800 Sat-Sun; other times SoCal 134.0 278.3)"},
 {id:"SBD",icao:"KSBD",name:"San Bernardino Intl",lat:34.0954,lon:-117.2349,cls:"D",hrs:"0700-2100",twr:"119.45",gnd:"121.8",atis:"124.175",app:"SoCal Approach"},
 {id:"OXR",icao:"KOXR",name:"Oxnard",lat:34.2008,lon:-119.2072,cls:"D",hrs:"0700-2100",twr:"134.95 257.8",gnd:"121.9",atis:"118.05",app:"SoCal Approach"},
 {id:"CMA",icao:"KCMA",name:"Camarillo",lat:34.2138,lon:-119.0943,cls:"D",hrs:"0700-2100",twr:"128.2 269.4",gnd:"121.8",atis:"126.025",app:"SoCal Approach"},
 {id:"SBA",icao:"KSBA",name:"Santa Barbara Municipal",lat:34.4262,lon:-119.8404,cls:"C",hrs:"0600-2300",twr:"119.7 254.35",gnd:"121.7",atis:"132.65",app:"Santa Barbara Class C: 120.55 319.15 (151°-329°) · 125.4 291.1 (330°-150°)"},
 {id:"SAN",icao:"KSAN",name:"San Diego Intl",lat:32.7336,lon:-117.1897,cls:"B",hrs:"Continuous",twr:"118.3 338.225",gnd:"123.9",atis:"134.8",app:"San Diego Class B: 132.2 269.1 (029°-061°) · 124.35 279.625 (062°-109°) · 125.15 317.55 (110°-224°) · 119.6 363.1 (225°-293°) · 127.3 323.0 (294°-028°)"},
 {id:"MYF",icao:"KMYF",name:"Montgomery-Gibbs Exec",lat:32.8157,lon:-117.1396,cls:"D",hrs:"0600-2100",twr:"119.2 (RWY 10R/28L) · 125.7 (RWY 10L/28R) · 269.4",gnd:"118.225",atis:"126.9",app:"SoCal Approach"},
 {id:"CRQ",icao:"KCRQ",name:"McClellan-Palomar (Carlsbad)",lat:33.1283,lon:-117.2803,cls:"D",hrs:"0700-2200",twr:"118.6 276.4",gnd:"121.8",atis:"120.15",app:"SoCal Approach"},
 {id:"SEE",icao:"KSEE",name:"Gillespie Field",lat:32.8262,lon:-116.9724,cls:"D",hrs:"0700-2100",twr:"120.7 257.8",gnd:"121.7",atis:"125.45",app:"SoCal Approach"},
 /* no tower: shown on the radar, class and frequencies must be confirmed on the chart */
 {id:"CPM",icao:null,name:"Compton/Woodley",lat:33.8900,lon:-118.2437,cls:null},
 {id:"EMT",icao:null,name:"San Gabriel Valley (El Monte)",lat:34.0861,lon:-118.0347,cls:null},
 {id:"WHP",icao:null,name:"Whiteman (Pacoima)",lat:34.2593,lon:-118.4134,cls:null},
 {id:"CCB",icao:null,name:"Cable (Upland)",lat:34.1116,lon:-117.6883,cls:null},
 {id:"AJO",icao:null,name:"Corona Municipal",lat:33.8978,lon:-117.6026,cls:null}
];
const AIRPORTS=(()=>{
  const N=typeof AIRPORTS_NASR!=="undefined"?AIRPORTS_NASR:[];
  const out=AIRPORTS_CHART.map(c=>{const n=N.find(x=>x.id===c.id);const o=Object.assign({},n||{});Object.keys(c).forEach(k=>{if(c[k]!=null)o[k]=c[k]});if(n&&c.cls==null)o.cls=n.cls;return Object.assign(o,{src:"chart",nasr:!!n})});
  N.forEach(n=>{if(!out.some(o=>o.id===n.id))out.push(Object.assign({src:"nasr"},n))});
  return out;
})();
const PRESETS=[
 {k:"lax",name:"LAX (Los Angeles)",lat:33.9425,lon:-118.4081,elev:128},
 {k:"smo",name:"Santa Monica",lat:34.0100,lon:-118.4960,elev:90},
 {k:"vny",name:"Van Nuys",lat:34.1900,lon:-118.4500,elev:720},
 {k:"lgb",name:"Long Beach",lat:33.7700,lon:-118.1900,elev:25},
 {k:"sna",name:"Santa Ana",lat:33.7460,lon:-117.8670,elev:135},
 {k:"ont",name:"Ontario",lat:34.0640,lon:-117.6500,elev:960},
 {k:"hhr",name:"Hawthorne",lat:33.9164,lon:-118.3526,elev:70}
];

/* ---- geometry ---- */
const toRad=d=>d*Math.PI/180, toDeg=r=>r*180/Math.PI;
function distMi(lat1,lon1,lat2,lon2){const R=3958.8;const dLat=toRad(lat2-lat1),dLon=toRad(lon2-lon1);const a=Math.sin(dLat/2)**2+Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(a))}
function bearing(lat1,lon1,lat2,lon2){const y=Math.sin(toRad(lon2-lon1))*Math.cos(toRad(lat2));const x=Math.cos(toRad(lat1))*Math.sin(toRad(lat2))-Math.sin(toRad(lat1))*Math.cos(toRad(lat2))*Math.cos(toRad(lon2-lon1));return (toDeg(Math.atan2(y,x))+360)%360}
const COMP=["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
const compass=b=>COMP[Math.round(b/22.5)%16];
function dms(v,pos,neg){const h=v>=0?pos:neg;v=Math.abs(v);const d=Math.floor(v);const m=Math.floor((v-d)*60);const s=((v-d)*60-m)*60;return d+"°"+String(m).padStart(2,"0")+"'"+s.toFixed(1).padStart(4,"0")+'" '+h}
function around(lat,lon){return AIRPORTS.map(a=>{const d=distMi(lat,lon,a.lat,a.lon);return Object.assign({},a,{dist:d,nm:d/NM,brg:bearing(lat,lon,a.lat,a.lon)})}).sort((a,b)=>a.dist-b.dist)}
/* Approximate controlled-surface rings. Real boundaries are irregular: the FAA layer or the chart decides. */
const RING={D:4,C:5}; // NM, surface area radius
function ringInfo(a){ if(a.cls==="D")return {r:RING.D,label:"Class D surface area, about 4 NM"}; if(a.cls==="C")return {r:RING.C,label:"Class C surface area, about 5 NM (shelf to about 10 NM)"}; return null }
function approxAir(list){
  const hits=[];
  list.forEach(a=>{
    if(a.cls==="D"&&a.nm<=RING.D)hits.push({cls:"D",a,why:"inside the approximate 4 NM Class D surface area of "+a.id});
    if(a.cls==="C"&&a.nm<=RING.C)hits.push({cls:"C",a,why:"inside the approximate 5 NM Class C surface area of "+a.id});
    if(a.cls==="B"&&a.nm<=6)hits.push({cls:"B",a,why:"within about 6 NM of "+a.id+", where Class B starts at or near the surface"});
  });
  return hits;
}

// ArcGIS numeric fields: never coerce missing/null/blank/boolean values to zero.
function faaFeet(v){
  if(typeof v!=="number"&&typeof v!=="string")return null;
  if(typeof v==="string"&&!v.trim())return null;
  const n=Number(v);
  return Number.isFinite(n)?n:null;
}
function faaGridFeet(v){const n=faaFeet(v);return n!=null&&n>=0&&n<=400?n:null}
const FC_LEAD_HOURS=72;
function furtherCoordinationLead(start,now){
  return start instanceof Date&&!isNaN(start)&&now instanceof Date&&!isNaN(now)&&start-now>=FC_LEAD_HOURS*3600000;
}
/* ---- sun (NOAA sunrise equation) ---- */
function sunTimes(lat,lon,date){
  const jd=date.getTime()/86400000+2440587.5;
  // Solar day nearest to this moment at this longitude (the old Math.ceil on the UTC Julian date jumped to TOMORROW every afternoon in the western US).
  const n=Math.round(jd-2451545.0-0.0009+lon/360);
  const Js=n-lon/360, M=(357.5291+0.98560028*Js)%360, Mr=toRad(M);
  const C=1.9148*Math.sin(Mr)+0.02*Math.sin(2*Mr)+0.0003*Math.sin(3*Mr);
  const lam=(M+C+180+102.9372)%360, lr=toRad(lam);
  const Jt=2451545.0+Js+0.0053*Math.sin(Mr)-0.0069*Math.sin(2*lr);
  const sd=Math.sin(lr)*Math.sin(toRad(23.4397)), cd=Math.cos(Math.asin(sd));
  const f=a=>{const c=(Math.sin(toRad(a))-Math.sin(toRad(lat))*sd)/(Math.cos(toRad(lat))*cd);if(c>1||c<-1)return null;return toDeg(Math.acos(c))};
  const toDate=j=>new Date((j-2440587.5)*86400000);
  const w=f(-0.833), c=f(-6);
  return {sunrise:w==null?null:toDate(Jt-w/360),sunset:w==null?null:toDate(Jt+w/360),civilBegin:c==null?null:toDate(Jt-c/360),civilEnd:c==null?null:toDate(Jt+c/360)};
}

// Use the SELECTED flight window, not the clock at the time of planning.
function plannedLight(lat,lon,start,durMin){
  if(!(start instanceof Date)||isNaN(start)||!Number.isFinite(durMin)||durMin<=0)return {k:"unknown"};
  const end=new Date(+start+durMin*60000),s=sunTimes(lat,lon,start);
  if(!s.sunrise||!s.sunset||!s.civilBegin||!s.civilEnd)return {k:"unknown",...s};
  const k=start>=s.sunrise&&end<=s.sunset?"day":start>=s.civilBegin&&end<=s.civilEnd?"twilight":"night";
  return {k,...s};
}
/* ---- METAR / TAF decoding ---- */
const WXD={MI:"shallow",PR:"partial",BC:"patches of",DR:"low drifting",BL:"blowing",SH:"showers of",TS:"thunderstorm with",FZ:"freezing"};
const WXP={DZ:"drizzle",RA:"rain",SN:"snow",SG:"snow grains",IC:"ice crystals",PL:"ice pellets",GR:"hail",GS:"small hail",UP:"unknown precipitation",BR:"mist",FG:"fog",FU:"smoke",VA:"volcanic ash",DU:"dust",SA:"sand",HZ:"haze",PY:"spray",PO:"dust whirls",SQ:"squalls",FC:"funnel cloud",SS:"sandstorm",DS:"duststorm"};
const COVER={FEW:"Few clouds",SCT:"Scattered clouds",BKN:"Broken clouds",OVC:"Overcast"};
const WXRE=/^(\+|-|VC)?((?:MI|PR|BC|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)+|TS|SH|FZ)$/;
function decWx(t){const m=t.match(WXRE);if(!m)return null;let s="";const pre=m[1]||"";let body=m[2];if(pre==="+")s="Heavy ";else if(pre==="-")s="Light ";else if(pre==="VC")s="In the vicinity: ";const parts=[];while(body.length){const d=body.slice(0,2);if(WXD[d]){parts.push(WXD[d]);body=body.slice(2)}else if(WXP[d]){parts.push(WXP[d]);body=body.slice(2)}else break}return s+parts.join(" ")}
const cToF=c=>Math.round(c*9/5+32);
const tnum=s=>s[0]==="M"?-parseInt(s.slice(1),10):parseInt(s,10);
function hhmmLocal(day,hh,mm,now){const d=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),day,hh,mm));if(d.getTime()-now.getTime()>2*86400000)d.setUTCMonth(d.getUTCMonth()-1);return d.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})+" local"}
/* decode one weather token shared by METAR and TAF; returns {label,text,data} or null */
function decCommon(t,ctx){
  let m;
  if((m=t.match(/^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?KT$/))){const calm=+m[2]===0;return {label:"Wind",text:calm?"Calm":(m[1]==="VRB"?"Variable":"From "+m[1]+"°")+" at "+(+m[2])+" kt"+(m[3]?", gusting "+(+m[3])+" kt":""),data:{wind:{dir:m[1],spd:+m[2],gust:m[3]?+m[3]:null}}}}
  if((m=t.match(/^(\d{3})V(\d{3})$/)))return {label:"Variable wind",text:"Direction varying between "+m[1]+"° and "+m[2]+"°"};
  if(/^(P|M)?\d+(\/\d+)?SM$/.test(t)){const x=t.replace("SM","");const p=x[0]==="P"?"more than ":x[0]==="M"?"less than ":"";const v=x.replace(/^[PM]/,"");let n=v.includes("/")?(+v.split("/")[0])/(+v.split("/")[1]):+v;return {label:"Visibility",text:p+v+" statute mile"+(n===1?"":"s"),data:{vis:p==="more than "?Math.max(n,6.1):n}}}
  if(/^\d{4}$/.test(t)&&ctx&&ctx.allowMeters){const n=+t;const sm=n>=9999?10:n/1609.34;return {label:"Visibility",text:(n>=9999?"10 km or more":n+" m")+" (about "+sm.toFixed(1)+" SM)",data:{vis:sm}}}
  if(t==="CAVOK")return {label:"CAVOK",text:"Visibility 10 km or more, no significant cloud",data:{vis:10,sky:[]}};
  if((m=t.match(/^R(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V([PM])?(\d{4}))?FT$/)))return {label:"Runway visual range",text:"Runway "+m[1]+": "+(m[2]==="P"?"more than ":m[2]==="M"?"less than ":"")+m[3]+" ft"+(m[5]?" varying to "+m[5]+" ft":"")};
  if(t==="NSW")return {label:"Weather",text:"No significant weather"};
  const wx=decWx(t);if(wx&&!/^(TS|SH|FZ)$/.test(t)||(wx&&t.length>2))return {label:"Weather",text:wx,data:{wx:t}};
  if((m=t.match(/^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/)))return {label:"Sky",text:COVER[m[1]]+" at "+(+m[2]*100).toLocaleString()+" ft above ground"+(m[3]?" ("+(m[3]==="CB"?"cumulonimbus":"towering cumulus")+")":""),data:{sky:[{c:m[1],h:+m[2]*100}]}};
  if((m=t.match(/^VV(\d{3})$/)))return {label:"Sky",text:"Vertical visibility "+(+m[1]*100).toLocaleString()+" ft (sky obscured)",data:{sky:[{c:"OVC",h:+m[1]*100}]}};
  if(["SKC","CLR","NSC"].includes(t))return {label:"Sky",text:t==="NSC"?"No significant cloud":"Clear skies",data:{sky:[]}};
  if((m=t.match(/^WS(\d{3})\/(\d{3})(\d{2,3})KT$/)))return {label:"Wind shear",text:"At "+(+m[1]*100)+" ft: wind from "+m[2]+"° at "+(+m[3])+" kt"};
  return null;
}
function flightCat(vis,sky){
  const ceil=(sky||[]).filter(s=>s.c==="BKN"||s.c==="OVC").reduce((a,s)=>Math.min(a,s.h),Infinity);
  const v=vis==null?10:vis;
  if(ceil<500||v<1)return "LIFR"; if(ceil<1000||v<3)return "IFR"; if(ceil<=3000||v<=5)return "MVFR"; return "VFR";
}
function decodeMetar(raw,now){
  now=now||new Date();
  const toks=raw.trim().replace(/\s+/g," ").split(" ");const items=[];const out={raw:raw.trim(),sky:[],wx:[],vis:null,wind:null,temp:null,dew:null,alt:null,station:null};
  let i=0,inRmk=false,m;
  while(i<toks.length){
    let t=toks[i];
    if(inRmk){
      let d=t;
      if(t==="AO2")d="Automated station with precipitation sensor";
      else if(t==="AO1")d="Automated station without precipitation sensor";
      else if((m=t.match(/^SLP(\d{3})$/))){const p=+m[1]/10;d="Sea-level pressure "+((p<50?1000+p:900+p)).toFixed(1)+" hPa"}
      else if((m=t.match(/^T([01])(\d{3})([01])(\d{3})$/))){const a=(m[1]==="1"?-1:1)*(+m[2])/10,b=(m[3]==="1"?-1:1)*(+m[4])/10;d="Precise temperature "+a.toFixed(1)+" °C, dew point "+b.toFixed(1)+" °C"}
      else if(t==="$")d="Station needs maintenance";
      else if(/^P\d{4}$/.test(t))d="Precipitation last hour "+(+t.slice(1)/100).toFixed(2)+" in";
      else d="";
      items.push({tok:t,label:"Remark",text:d||"Additional remark (see raw text)"});i++;continue;
    }
    if(t==="METAR"||t==="SPECI"){items.push({tok:t,label:"Report type",text:t==="METAR"?"Routine observation":"Special observation (conditions changed)"});i++;continue}
    if(!out.station&&/^[A-Z][A-Z0-9]{3}$/.test(t)){out.station=t;const ap=AIRPORTS.find(a=>a.icao===t);items.push({tok:t,label:"Station",text:t+(ap?" · "+ap.name:"")});i++;continue}
    if((m=t.match(/^(\d{2})(\d{2})(\d{2})Z$/))){out.time={day:+m[1],hh:+m[2],mm:+m[3]};items.push({tok:t,label:"Observed",text:"Day "+m[1]+" at "+m[2]+":"+m[3]+" UTC ("+hhmmLocal(+m[1],+m[2],+m[3],now)+")"});i++;continue}
    if(t==="AUTO"||t==="COR"){items.push({tok:t,label:t==="AUTO"?"Automated":"Correction",text:t==="AUTO"?"Fully automated report, no human observer":"Corrected report"});i++;continue}
    if(t==="RMK"){inRmk=true;items.push({tok:t,label:"Remarks",text:"Remarks section follows"});i++;continue}
    if(/^\d$/.test(t)&&/^\d\/\dSM$/.test(toks[i+1]||"")){const f=toks[i+1].replace("SM","").split("/");const n=+t+(+f[0])/(+f[1]);out.vis=n;items.push({tok:t+" "+toks[i+1],label:"Visibility",text:t+" "+f[0]+"/"+f[1]+" statute miles"});i+=2;continue}
    if((m=t.match(/^(M?\d{2})\/(M?\d{2})?$/))){out.temp=tnum(m[1]);out.dew=m[2]?tnum(m[2]):null;items.push({tok:t,label:"Temperature / dew point",text:out.temp+" °C ("+cToF(out.temp)+" °F)"+(out.dew!=null?", dew point "+out.dew+" °C ("+cToF(out.dew)+" °F)":"")});i++;continue}
    if((m=t.match(/^A(\d{4})$/))){out.alt=+m[1]/100;items.push({tok:t,label:"Altimeter",text:(+m[1]/100).toFixed(2)+" inHg"});i++;continue}
    if((m=t.match(/^Q(\d{4})$/))){out.alt=+m[1]*0.02953;items.push({tok:t,label:"Altimeter",text:m[1]+" hPa"});i++;continue}
    const d=decCommon(t,{allowMeters:true});
    if(d){if(d.data){const x=d.data;if(x.wind)out.wind=x.wind;if(x.vis!=null)out.vis=x.vis;if(x.sky)out.sky=out.sky.concat(x.sky);if(x.wx)out.wx.push(x.wx)}items.push({tok:t,label:d.label,text:d.text});i++;continue}
    items.push({tok:t,label:"Other",text:"Not decoded"});i++;
  }
  out.items=items;out.cat=flightCat(out.vis,out.sky);
  out.ceiling=out.sky.filter(s=>s.c==="BKN"||s.c==="OVC").reduce((a,s)=>Math.min(a,s.h),Infinity);if(out.ceiling===Infinity)out.ceiling=null;
  return out;
}
function decodeTaf(raw,now){
  now=now||new Date();
  const lines=raw.trim().split(/\n+/).map(s=>s.trim()).filter(Boolean);const flat=lines.join(" ").replace(/\s+/g," ");const toks=flat.split(" ");
  const groups=[];let cur={head:"Base forecast",tokens:[],items:[]};let i=0,m;
  const out={raw:raw.trim(),station:null,issued:null,valid:null,groups:groups,head:[]};
  while(i<toks.length){
    const t=toks[i];
    if(t==="TAF"||t==="AMD"||t==="COR"){out.head.push({tok:t,label:"Report type",text:t==="TAF"?"Terminal aerodrome forecast":t==="AMD"?"Amended forecast":"Corrected forecast"});i++;continue}
    if(!out.station&&/^[A-Z][A-Z0-9]{3}$/.test(t)){out.station=t;const ap=AIRPORTS.find(a=>a.icao===t);out.head.push({tok:t,label:"Station",text:t+(ap?" · "+ap.name:"")});i++;continue}
    if(!out.issued&&(m=t.match(/^(\d{2})(\d{2})(\d{2})Z$/))){out.issued=t;out.head.push({tok:t,label:"Issued",text:"Day "+m[1]+" at "+m[2]+":"+m[3]+" UTC ("+hhmmLocal(+m[1],+m[2],+m[3],now)+")"});i++;continue}
    if(!out.valid&&(m=t.match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/))){out.valid=t;out.head.push({tok:t,label:"Valid",text:"Day "+m[1]+" "+m[2]+":00 UTC through day "+m[3]+" "+m[4]+":00 UTC"});i++;continue}
    if((m=t.match(/^FM(\d{2})(\d{2})(\d{2})$/))){groups.push(cur);cur={head:"FM "+t.slice(2),tokens:[t],items:[{tok:t,label:"From",text:"Conditions change permanently from day "+m[1]+" at "+m[2]+":"+m[3]+" UTC"}]};i++;continue}
    if(t==="TEMPO"||t==="BECMG"||/^PROB\d{2}$/.test(t)){
      groups.push(cur);let hd=t,txt;
      if(/^PROB/.test(t)){txt=t.slice(4)+"% chance of";if(toks[i+1]==="TEMPO"){hd=t+" TEMPO";txt+=" temporary fluctuations";i++}else txt+=" conditions"}
      else txt=t==="TEMPO"?"Temporary fluctuations (under an hour at a time)":"Gradual change";
      i++;let per="";if((m=(toks[i]||"").match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/))){per=toks[i];txt+=" between day "+m[1]+" "+m[2]+":00 and day "+m[3]+" "+m[4]+":00 UTC";i++}
      cur={head:hd+(per?" "+per:""),tokens:[],items:[{tok:hd+(per?" "+per:""),label:"Change group",text:txt}]};continue}
    if(/^T[XN]M?\d{2}\/\d{4}Z$/.test(t)){cur.items.push({tok:t,label:t[1]==="X"?"Max temperature":"Min temperature",text:t.slice(2).split("/")[0].replace("M","-")+" °C expected"});i++;continue}
    if(/^\d$/.test(t)&&/^\d\/\dSM$/.test(toks[i+1]||"")){const f=toks[i+1].replace("SM","").split("/");cur.items.push({tok:t+" "+toks[i+1],label:"Visibility",text:t+" "+f[0]+"/"+f[1]+" statute miles"});cur.vis=+t+(+f[0])/(+f[1]);i+=2;continue}
    const d=decCommon(t,{});
    if(d){if(d.data){if(d.data.vis!=null)cur.vis=d.data.vis;if(d.data.sky){cur.sky=(cur.sky||[]).concat(d.data.sky)}if(d.data.wind)cur.wind=d.data.wind}cur.items.push({tok:t,label:d.label,text:d.text});i++;continue}
    cur.items.push({tok:t,label:"Other",text:"Not decoded"});i++;
  }
  groups.push(cur);out.groups=groups.filter(g=>g.items.length);
  out.groups.forEach(g=>{g.cat=flightCat(g.vis,g.sky||[])});
  return out;
}

/* ---- parsing fetched/sample text ---- */
function splitMetars(txt){return txt.split(/\n+/).map(s=>s.trim()).filter(l=>/^(METAR |SPECI )?[A-Z][A-Z0-9]{3} \d{6}Z/.test(l))}
function splitTafs(txt){const blocks=[];let cur=null;txt.split(/\n/).forEach(l=>{if(!l.trim())return;if(/^\S/.test(l)){if(cur)blocks.push(cur);cur=l.trim()}else if(cur)cur+="\n  "+l.trim()});if(cur)blocks.push(cur);return blocks.filter(b=>/^(TAF )?[A-Z][A-Z0-9]{3} \d{6}Z|^TAF /.test(b))}
function stationOf(rawLine){const m=rawLine.replace(/^(METAR|SPECI|TAF)( AMD| COR)? /,"").match(/^([A-Z][A-Z0-9]{3})/);return m?m[1]:null}

/* ---- sample weather for the offline preview ---- */
const COASTAL=["KLAX","KHHR","KSMO","KTOA","KLGB","KSLI","KSNA","KFUL","KSAN","KMYF","KCRQ","KOXR","KCMA"];
function p2(n){return String(n).padStart(2,"0")}
function sampleWx(icao,now){
  now=now||new Date();let h=0;for(const c of icao)h=(h*31+c.charCodeAt(0))>>>0;
  const t=new Date(now.getTime()-7*60000);const day=p2(t.getUTCDate()),hh=p2(t.getUTCHours()),mm=p2(Math.floor(t.getUTCMinutes()/10)*10+3>59?53:Math.floor(t.getUTCMinutes()/10)*10+3);
  const coastal=COASTAL.includes(icao);const dir=240+(h%5)*10,spd=5+(h%7),gust=h%3===0?spd+7:null;
  const sky=coastal?"FEW008 BKN014":"FEW200";const vis=coastal?"6SM HZ":"10SM";const temp=coastal?14+(h%4):10+(h%5),dew=coastal?temp-3:temp-9;
  const metar="METAR "+icao+" "+day+hh+mm+"Z "+(p2(dir)+"").padStart(3,"0").slice(-3)+p2(spd)+(gust?"G"+p2(gust):"")+"KT "+vis+" "+sky+" "+p2(temp)+"/"+p2(dew)+" A"+(2995+(h%6))+" RMK AO2 SLP"+(150+(h%9))+" T0"+p2(temp)+"0"+"0"+p2(dew)+"0";
  const st=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate(),t.getUTCHours()));st.setUTCMinutes(0);
  const f=(o)=>{const d=new Date(st.getTime()+o*3600000);return p2(d.getUTCDate())+p2(d.getUTCHours())};
  const taf="TAF "+icao+" "+f(0)+"20Z "+f(0)+"/"+f(24)+" "+p2(dir)+p2(spd)+"KT P6SM "+sky+"\n  FM"+f(6)+"00 27010KT P6SM SCT025\n  TEMPO "+f(10)+"/"+f(14)+" 3SM BR BKN008\n  BECMG "+f(15)+"/"+f(17)+" 25006KT P6SM FEW010\n  PROB30 "+f(20)+"/"+f(23)+" 2SM BR OVC005";
  return {metar:metar,taf:taf};
}

/* ---- Plain-language status and LAANC request rules (pure: no DOM, testable in Node) ----
   explainStatus(st) -> {status, action, why, learnMoreAnchor}. Built from the same state the Airspace
   section uses, so the banner and the checks can't disagree. Missing values are left out, never guessed.
   validateRequest(req, ctx) follows LAANC-claude.md (Ky's LAANC reference): it wins where the two files differ. */
const CLASS_DEF={
  B:"the controlled airspace around the busiest airports",
  C:"controlled airspace around busy airports with a control tower and radar",
  D:"controlled airspace around an airport with a control tower",
  E:"controlled airspace that reaches the ground around some airports"
};
const ABBR={Intl:"International",Muni:"Municipal",Fld:"Field",Rgnl:"Regional",Arpt:"Airport",Exec:"Executive",Afb:"AFB",Aaf:"AAF",Mcas:"MCAS",Nas:"NAS"};
function niceAptName(n){return String(n||"").replace(/\b[A-Za-z]+\b/g,w=>ABBR[w]||w)}
// Label for the banner: the name without any bracketed alternate name, then the code, e.g. "Hawthorne Municipal (HHR)"
function aptLabel(a){const n=niceAptName(a.name).replace(/\s*\([^)]*\)\s*/g," ").trim();return n?n+" ("+a.id+")":a.id}
function listAnd(xs){xs=xs.filter(Boolean);return xs.length<2?(xs[0]||""):xs.slice(0,-1).join(", ")+" and "+xs[xs.length-1]}
const fmtTimeLocal=d=>d.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+" on "+d.toLocaleDateString([], {month:"short",day:"numeric"});
function ceilPhrase(ft,ground){return ft+" ft above the ground (AGL)"+(ground!=null?", which is "+(ground+ft)+" ft above sea level (MSL)":" (MSL unavailable: ground elevation unknown)")}
function savedSentence(c){return c&&(c.src==="saved"||c.src==="saved-lower")?"This uses saved FAA data from "+(c.eff||"an earlier date")+". Confirm in your LAANC app before you fly.":""}
/* st: {ov:{k,t,d}, fails:[{id,label,value}], cautions:[{id,label,value}], controlled, classes:["B"], airports:[{id,name}],
        ceil:{k,ft,src,eff}, groundFt, auth:{state,num,alt,to,from}, left, now} */
const CAUTION_TXT={
  gps:x=>/pin/.test(x.value)?"your launch pin isn't confirmed yet":/±/.test(x.value)?"your GPS position is approximate":"your position was typed in or picked from a preset, not read from GPS",
  notam:()=>"NOTAMs aren't checked by SkyClear, so check them yourself",
  sun:x=>/Night/.test(x.value)?"it's dark, so night rules apply (lights visible for 3 miles and night training)":"it's twilight, so anti-collision lights are required",
  tfr:x=>"a temporary flight restriction is nearby ("+x.value+")",
  apt:()=>"an airport is within 3 miles, so watch for low aircraft",
  ceil:()=>"the altitude limit here isn't confirmed",
  area:x=>"your flight area needs a look ("+x.value+")",
  alt:x=>"your requested altitude is above the LAANC ceiling ("+x.value+")",
  wxage:()=>"the weather report is getting old",
  saved:()=>"the saved FAA ceiling data is more than 30 days old"
};
function cautionTxt(x){const f=CAUTION_TXT[x.id];return f?f(x):String(x.label||"").toLowerCase()+" ("+x.value+")"}
function explainStatus(st){
  const out={status:st.ov.t,action:st.ov.d,why:"",learnMoreAnchor:"#sec-airspace",fixLink:null};
  const c=st.ceil||{},g=st.groundFt,why=[];
  const where=st.airports&&st.airports.length?" near "+listAnd(st.airports.slice(0,3).map(aptLabel)):"";
  const cls=[...new Set(st.classes||[])].filter(k=>CLASS_DEF[k]).sort();
  const clsTxt=cls.length?"Class "+listAnd(cls):"";
  const est=st.approx?"SkyClear's rough airport circles (the FAA airspace data didn't load) put you in ":"You are in ";
  const airspaceIntro=()=>clsTxt?est+clsTxt+" airspace"+where+". "+(cls.length===1?"Class "+cls[0]+" is "+CLASS_DEF[cls[0]]:"These are controlled airspace around airports")+", and drones need FAA permission to fly there.":est+"controlled airspace"+where+", and drones need FAA permission to fly there.";
  const k=st.ov.k;
  if(k==="hold"){
    const a=st.auth||{};
    if(a.state==="expired"){out.action="Your authorization has expired. Get a new one before launch.";why.push("Your authorization expired at "+fmtTimeLocal(a.to)+".");why.push("Enter a new LAANC authorization number, with its approved altitude and time window, to change this to GO.")}
    else if(a.state==="incomplete"){out.action="Finish entering your LAANC authorization.";why.push("You entered an authorization number. Add the approved altitude and the approved start and end time from your LAANC app, so SkyClear can check that it covers this flight.")}
    else if(a.state==="window"){out.action="Your authorization doesn't cover this flight's time.";why.push("Your LAANC authorization runs "+(a.from?"from "+fmtTimeLocal(a.from)+" ":"")+"until "+fmtTimeLocal(a.to)+", which doesn't cover the planned flight time. Change the planned time or get a new authorization.")}
    else if(a.state==="plan"){out.action="Complete the planned flight altitude and time before checking authorization.";why.push("An authorization is entered, but the planned altitude or flight window is not confirmed.")}
    else if(a.state==="low"){out.action="Your authorization doesn't cover the planned altitude.";why.push("Your LAANC authorization allows up to "+a.alt+" ft AGL, which is lower than the "+a.planned+" ft AGL you planned. Lower the planned altitude or get a new authorization.")}
    else{
      why.push(airspaceIntro());
      why.push("LAANC is the FAA's quick online approval for drone flights near airports.");
      if(c.k==="ok"||c.k==="saved")why.push("Once LAANC approves you, you can fly up to "+ceilPhrase(c.ft,g)+" at this spot, and no higher than what was approved.");
      else if(c.k==="nogrid")why.push("The FAA has no LAANC grid at this spot, so LAANC can't approve it automatically. You would need an FAA authorization through DroneZone instead.");
      else if(c.k==="unk")why.push("The highest altitude LAANC allows here couldn't be confirmed right now.");
      why.push("Enter your LAANC authorization number to change this to GO.");
    }
  }else if(k==="stop"){
    out.action="Do not fly here right now. "+st.ov.d;
    const f=(st.fails||[]).slice(0,2);
    f.forEach(x=>{
      if(x.id==="tfr")why.push("You are inside an active temporary flight restriction (TFR), an area where the FAA has limited flying for now. Check the TFR on tfr.faa.gov before you fly.");
      else if(x.id==="ceil")why.push("The FAA's LAANC grid is 0 ft here"+where+", so no positive altitude is eligible for automatic LAANC. Part 107 pilots may request Further Coordination at least 72 hours before the planned start, where available, or apply through FAA DroneZone. Do not fly without an applicable authorization.");
      else if(x.id==="gps")why.push("Your GPS position is missing or more than 5 minutes old, so SkyClear can't be sure where you are. Press Use my GPS again at the launch spot.");
      else if(["wind","gust","vis","cloud","precip","wxage"].includes(x.id))why.push("The weather is outside safe or legal limits: "+x.label.toLowerCase()+" is "+x.value+".");
      else why.push(x.label+": "+x.value+".");
    });
    why.push("This changes to GO only when "+(f.length>1?"these are":"this is")+" fixed.");
  }else if(k==="info"){
    why.push("The checks SkyClear can do on its own"+(st.cautions&&st.cautions.length?" are done, with "+st.cautions.length+" caution"+(st.cautions.length>1?"s":"")+" to read":" passed")+". "+st.left+" pilot confirmation"+(st.left>1?"s":"")+" in the Pre-flight checklist on the Pilot & LAANC tab "+(st.left>1?"are":"is")+" still not ticked.");
    if(st.auth&&st.auth.state==="ok")why.push("Your LAANC authorization "+st.auth.num+" covers this flight up to "+st.auth.alt+" ft AGL until "+fmtTimeLocal(st.auth.to)+".");
    else if(!st.controlled&&c.ft!=null)why.push("No FAA airspace permission is needed here. Stay at or below "+ceilPhrase(c.ft,g)+".");
  }else if(k==="warn"){
    why.push("You may fly, but read these first: "+(st.cautions||[]).slice(0,3).map(cautionTxt).join("; ")+".");
    if(st.auth&&st.auth.state==="ok")why.push("Your LAANC authorization "+st.auth.num+" covers this flight up to "+st.auth.alt+" ft AGL until "+fmtTimeLocal(st.auth.to)+".");
  }else if(k==="go"){
    if(st.auth&&st.auth.state==="ok")why.push("Your LAANC authorization "+st.auth.num+" covers this flight. Fly no higher than "+st.auth.alt+" ft AGL"+(g!=null?" ("+(g+st.auth.alt)+" ft MSL)":" (MSL unavailable: ground elevation unknown)")+", and land by "+fmtTimeLocal(st.auth.to)+".");
    else if(c.ft!=null)why.push("No FAA airspace permission is needed here. Stay at or below "+ceilPhrase(c.ft,g)+".");
  }
  // TFR within 5 miles (TFR import brief): named in the banner unless it is already the NO-GO reason
  const tn=st.tfrNear;
  if(tn&&!(k==="stop"&&(st.fails||[]).some(x=>x.id==="tfr")))why.push(tn.inside?(tn.above?"You are under a temporary flight restriction (TFR), "+tn.name+", that starts above drone altitude. Check its limits on tfr.faa.gov.":"You are inside a temporary flight restriction (TFR) area, "+tn.name+", that is not active during your planned flight. Check its times on tfr.faa.gov."):"A temporary flight restriction (TFR), "+tn.name+", is "+tn.mi+" miles away. Stay out of it.");
  // TFR data that is stale or missing (data source disclosure check): say so in the banner
  // Obstacles (Phase 1 step 2): a note only; it never changes the status or the action
  const on=st.obsNote;
  if(on&&on.count)why.push("Obstacle note, not a blocker: the FAA lists "+on.count+" obstacle"+(on.count>1?"s":"")+" within "+on.r+" mi; the tallest is a "+on.agl+" ft AGL "+on.type+" "+on.mi+" mi "+on.dir+".");
  const ts=st.tfrStale;
  if(ts)why.push(ts.notChecked?"TFRs could not be checked. Check tfr.faa.gov before flying.":ts.failed?"The last FAA TFR update failed, so TFR data may be out of date. Check tfr.faa.gov before flying.":"TFR data is "+ts.min+" min old. Check tfr.faa.gov before flying.");
  // Pilot tab fix button (Pilot tab brief section 4): LAANC first when that is the hold, then missing profile items
  const miss=st.missing||{};
  const laancHold=(k==="hold"||k==="stop"&&(st.fails||[]).some(x=>x.id==="ceil"))&&(!st.auth||st.auth.state!=="ok");
  if(laancHold)out.fixLink={label:"Go to LAANC request",tab:"pilot",section:"laanc"};
  else if(k!=="stop"){
    if(miss.cert){out.fixLink={label:"Add your pilot certificate",tab:"pilot",section:"pilot"};why.push("Your pilot certificate number is missing. Add it on the Pilot & LAANC tab.")}
    else if(miss.reg){out.fixLink={label:"Add your aircraft details",tab:"pilot",section:"aircraft"};why.push("Your aircraft registration number is missing. Add it on the Pilot & LAANC tab.")}
    else if(miss.rid){out.fixLink={label:"Add your Remote ID",tab:"pilot",section:"rid"};why.push("Your Remote ID is missing. Add it on the Pilot & LAANC tab.")}
    else if(k==="info"&&st.left>0)out.fixLink={label:"Finish the pre-flight checklist",tab:"pilot",section:"checklist"};
  }
  const sv=savedSentence(c);if(sv&&k!=="stop"||sv&&(st.fails||[]).some(x=>x.id==="ceil"))why.push(sv);
  out.why=why.join(" ");
  return out;
}

/* Tabs and hash routing (Pilot tab brief). "#pilot:laanc" = Pilot tab scrolled to a section.
   Old links keep working: "#laanc" opens the Pilot & LAANC tab at the LAANC request; "#flight" = "#preflight". */
const TAB_HASH={pre:"preflight",pilot:"pilot",fl:"flights",wx:"weather",near:"nearyou",req:"requirements",res:"resources",help:"help"};
const HELP_SECTIONS=["flights","location","area","profile","devices","reading"]; // "How to use SkyClear" (#help:flights)
const PILOT_SECTIONS=["pilot","aircraft","rid","checklist","laanc","providers"];
const NEAR_SECTIONS=["where","around","towers","catfr"]; // Near You tab (#nearyou:towers)
const RES_SECTIONS=["guides"]; // LAANC provider guides live on Resources (#resources:guides)
const PRE_SECTIONS=["map","area","weather","aircraft","airspace","altitude","chart"]; // Pre-flight section links (#preflight:weather)
function parseHash(h){
  h=String(h||"").replace(/^#/,"").toLowerCase();
  const [a,b]=h.split(":");
  if(a==="laanc")return {tab:"pilot",section:"laanc"};
  if(a==="pilot"&&b==="guides")return {tab:"res",section:"guides"}; // old link: the guides moved to Resources
  if((a==="flight"||a==="preflight")&&NEAR_SECTIONS.includes(b))return {tab:"near",section:b}; // old links: these sections moved to Near You
  if(a==="flight"||a==="preflight"||a==="")return {tab:"pre",section:PRE_SECTIONS.includes(b)?b:null};
  const tab=Object.keys(TAB_HASH).find(k=>TAB_HASH[k]===a);
  if(!tab)return {tab:"pre",section:null};
  return {tab,section:tab==="pilot"&&PILOT_SECTIONS.includes(b)||tab==="help"&&HELP_SECTIONS.includes(b)||tab==="near"&&NEAR_SECTIONS.includes(b)||tab==="res"&&RES_SECTIONS.includes(b)?b:null};
}
function tabHash(tab,section){return "#"+(TAB_HASH[tab]||"preflight")+(section?":"+section:"")}
/* What the Pilot tab still needs. p = profile fields; laanc = {needed, done} (needed: LAANC applies here; done: request
   complete or a covering authorization is entered). Returns [{id, section, msg}] in plain words. */
function pilotIssues(p,laanc,extra){
  const out=[];
  if(!String(p.pilot||"").trim())out.push({id:"pilot",section:"pilot",msg:"Your name is missing."});
  if(!String(p.cert||"").trim())out.push({id:"cert",section:"pilot",msg:"Your pilot certificate number is missing."});
  if(!String(p.model||"").trim())out.push({id:"model",section:"aircraft",msg:"The aircraft make and model is missing."});
  if(!String(p.reg||"").trim())out.push({id:"reg",section:"aircraft",msg:"The aircraft registration number is missing."});
  if(!p.ridType||(p.ridType!=="fria"&&!String(p.ridId||"").trim()))out.push({id:"rid",section:"rid",msg:"Remote ID is missing."});
  if(laanc&&laanc.needed&&!laanc.done)out.push({id:"laanc",section:"laanc",msg:"Your LAANC request isn't finished."});
  // Review fix 1: the requested altitude vs the LAANC grid ceiling (only where LAANC applies, and only until an authorization covers it)
  const ac=extra&&extra.alt;
  if(laanc&&laanc.needed&&!laanc.authOk&&ac&&ALT_ISSUE[ac.k])out.push({id:"alt",section:"laanc",msg:ALT_ISSUE[ac.k](ac)});
  // Review fix 4: a planned start in the past (any airspace)
  const sc=extra&&extra.start;if(sc&&sc.k==="past")out.push({id:"start",section:laanc&&laanc.needed?"laanc":"flight",msg:"The planned start is in the past."});
  return out;
}

/* LAANC request rules (LAANC-claude.md sections 6-8). req: {start:Date|null, durMin, alt, purpose, phone, email}
   ctx: {pilot, cert, certDate, trnDate, model, reg, regExp, ridType, ridId, lat, lon, groundFt, classes, ceil:{k,ft,src,eff}, wxOk, now, sunrise, sunset} */
// Keep the planned end fixed. Only the unexpired part of an active flight needs checking.
function tfrWindow(start,minutes,now){
  if(!Number.isFinite(start))return {reason:"Set the flight date and time first."};
  if(!Number.isInteger(minutes)||minutes<1||minutes>7*1440)return {reason:"Set a duration between one minute and seven days."};
  const end=start+minutes*60000;
  if(end<=now)return {reason:"This flight has ended. Choose a new flight time or select Now to check again."};
  if(end>now+100*86400000)return {reason:"Check when the flight ends within the next 100 days."};
  const from=Math.max(start,Math.floor(now/300000)*300000);
  return {from:new Date(from).toISOString(),to:new Date(end).toISOString()};
}

// A missing ceiling cannot be overridden. Further Coordination is explicit per request.
function requestLimit(ceil,ftype,override){
  if(!ceil||!["ok","saved","zero"].includes(ceil.k)||!Number.isFinite(ceil.ft)||ceil.ft<0)return null;
  return ftype==="commercial"&&override===true?400:Math.min(400,ceil.ft);
}
function validateRequest(req,ctx){
  const missing=[],errors=[],warnings=[],now=ctx.now||new Date();
  const need=(ok,field,where)=>{if(!ok)missing.push({field,where})};
  const nm=String(ctx.pilot||"").trim().split(/\s+/);
  need(nm.length>=2,"Pilot first and last name","the Pilot section on the Pilot & LAANC tab");
  const rec=req.ftype==="recreational";
  need(req.ftype==="recreational"||req.ftype==="commercial","Flight type (recreational or commercial)","this section");
  need(!!ctx.cert,rec?"TRUST certificate number":"Remote Pilot Certificate number","the Pilot section on the Pilot & LAANC tab");
  if(!rec)need(!!ctx.certDate,"Certificate issue date","the Pilot section on the Pilot & LAANC tab");
  need(!!ctx.model,"Aircraft make and model","the Aircraft section on the Pilot & LAANC tab");
  need(!!ctx.reg,"FAA registration number","the Aircraft section on the Pilot & LAANC tab");
  need(!!ctx.ridType,"Remote ID method","the Remote ID section on the Pilot & LAANC tab");
  need(isFinite(ctx.lat)&&isFinite(ctx.lon),"Launch position","the location bar at the top");
  need(ctx.groundFt!=null,"Ground elevation","it is Unknown: press Retry next to it, or Refresh");
  need(ctx.classes&&ctx.classes.length>0,"Airspace class","wait for the FAA airspace lookup, or press Refresh");
  need(ctx.ceil&&ctx.ceil.ft!=null||ctx.ceil&&ctx.ceil.k==="nogrid","LAANC grid ceiling","it could not be loaded; press Refresh");
  need(!!ctx.wxOk,"Live weather summary","the weather is not live right now; press Refresh");
  need(req.start instanceof Date&&!isNaN(req.start),"Planned start time","this section");
  need(req.durMin>0,"Duration","this section");
  need(req.alt>0,"Requested altitude","this section");
  need(!!String(req.purpose||"").trim(),"Purpose of flight","this section");
  need(String(req.phone||"").replace(/\D/g,"").length>=10,"Contact phone number","the Pilot section on the Pilot & LAANC tab");
  if(req.start instanceof Date&&!isNaN(req.start)){
    if(req.start.getTime()<now.getTime()-60000)errors.push("The start time is in the past. Pick a time from now on.");
    if(req.start.getTime()>now.getTime()+90*86400000)errors.push("LAANC requests can be made up to 90 days ahead. Pick an earlier start.");
  }
  if(req.alt>400)errors.push("LAANC covers flights at or below 400 ft AGL.");
  let fc=false;const c=ctx.ceil||{};
  const limit=requestLimit(c,req.ftype,req.furtherCoordination);
  if(limit==null)errors.push("A confirmed grid ceiling is required to copy a LAANC request.");
  if(c.k==="nogrid")warnings.push("LAANC isn't available at this spot (no FAA grid). Use the FAA DroneZone manual airspace authorization instead, and apply well ahead: the FAA asks for about 60 days.");
  if(rec&&c.ft!=null&&req.alt>0&&req.alt<=400&&req.alt>c.ft){
    errors.push(c.ft===0?"Recreational flights can't get LAANC approval here: the grid is 0 ft and Further Coordination is for Part 107 pilots only.":"Recreational flights can't use Further Coordination. Lower the altitude to "+c.ft+" ft AGL or less (the grid here).");
  }else if(c.ft!=null&&req.alt>0&&req.alt<=400&&req.alt>c.ft){
    fc=req.ftype==="commercial"&&req.furtherCoordination===true;
    if(!fc)errors.push("Reduce the altitude or explicitly select Further Coordination for a Part 107 request.");
    warnings.push(c.ft===0?"Automatic approval isn't available here: the grid is 0 ft, so only a Further Coordination request applies. It is reviewed by FAA air traffic, is not instant, and is for Part 107 pilots only.":"LAANC can approve up to "+c.ft+" ft here automatically. "+req.alt+" ft would be a Further Coordination request: reviewed by FAA air traffic, not instant, and for Part 107 pilots only.");
    if(fc&&!furtherCoordinationLead(req.start,now))errors.push("Further Coordination requires at least 72 hours before the planned start. Reschedule before preparing a new request.");
  }
  if(c.src==="saved"||c.src==="saved-lower")warnings.push("This ceiling is from saved FAA data"+(c.eff?" ("+c.eff+")":"")+". Confirm it in your LAANC app before you submit.");
  if(ctx.regExp){const d=new Date(ctx.regExp+"T23:59:59");if(!isNaN(d)&&d<now)errors.push("The drone's FAA registration expired on "+ctx.regExp+". Renew it in FAA DroneZone.")}
  if(ctx.trnDate&&!rec){const d=new Date(ctx.trnDate+"T00:00:00");if(!isNaN(d)){const due=new Date(d);due.setMonth(due.getMonth()+25);due.setDate(0);if(due<now)warnings.push("Your recurrent training date is more than 24 calendar months ago. Check that your Part 107 currency is up to date.")}}
  let night=false;if(req.start instanceof Date&&ctx.sunrise&&ctx.sunset){const t=req.start.getTime(),end=t+(req.durMin||0)*60000;night=t<ctx.sunrise.getTime()||end>ctx.sunset.getTime()}
  if(night)warnings.push(rec?"Part of this flight is outside daylight (night operation): you need anti-collision lights visible for 3 statute miles.":"Part of this flight is outside daylight (night operation): you need anti-collision lights visible for 3 statute miles and current night training.");
  return {missing,errors,warnings,fc,night,ok:!missing.length&&!errors.length};
}
/* AirHub (Airspace Link) description: one paragraph the pilot pastes into the request's description box.
   f = {ftype, purpose, model, reg, ridType, ridId, light, alt, near, lat, lon, pilot, cert}. Missing values show as [BRACKETS]. */
const FTYPE_TXT={recreational:"Recreational flight (49 U.S.C. 44809)",commercial:"Commercial flight (14 CFR Part 107)"};
function nearFromLabel(label){
  const ST=/^(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|[A-Z]{2})$/i;
  let parts=String(label||"").split(",").map(x=>x.trim()).filter(x=>x&&!/^(united states|usa|us)$/i.test(x)&&!/^\d{5}(-\d{4})?$/.test(x)&&!/county$/i.test(x)&&!ST.test(x));
  if(parts.length>1&&/^\d+[A-Z]?$/i.test(parts[0]))parts=[parts[0]+" "+parts[1],...parts.slice(2)];
  return parts.slice(0,2).join(", ");
}
function airhubSummary(f){
  const missing=[],v=(x,label)=>{const t=String(x==null?"":x).trim();if(t)return t;missing.push(label);return "["+label.toUpperCase()+"]"};
  const head="FLIGHT TYPE: "+(FTYPE_TXT[f.ftype]||(missing.push("Flight type"),"[RECREATIONAL OR COMMERCIAL]"));
  const pur=String(f.purpose||"").trim(),purTxt=pur?" for "+(/^[A-Z][a-z]/.test(pur)?pur[0].toLowerCase()+pur.slice(1):pur):(missing.push("Purpose")," for [PURPOSE]");
  const drone=". DRONE: "+v(f.model,"Drone model")+", Reg "+v(f.reg,"Registration")+", ";
  const rid=String(f.ridId||"").trim()?"Remote ID "+String(f.ridId).trim():f.ridType==="fria"?"Remote ID: flown inside a FRIA":(missing.push("Remote ID number"),f.ridType==="std"?"Remote ID [SERIAL NUMBER]":f.ridType==="mod"?"Remote ID module [SERIAL NUMBER]":"Remote ID [REMOTE ID]");
  const light=f.light||(missing.push("Time of flight"),"[DAY OR NIGHT]");
  const alt=Number.isFinite(f.alt)&&f.alt>0?"max "+f.alt+" ft AGL":(missing.push("Max altitude"),"max [ALTITUDE] ft AGL");
  const loc=v(f.near,"Location");
  const gps=Number.isFinite(f.lat)&&Number.isFinite(f.lon)?f.lat.toFixed(5)+", "+f.lon.toFixed(5):(missing.push("GPS"),"[GPS]");
  const text=head+purTxt+drone+rid+". FLIGHT: "+light+", visual line of sight, "+alt+
    ". LOCATION: within the area shown near "+loc+". GPS: "+gps+(f.area?". "+faAirhubText(f.area):"")+". PILOT: "+v(f.pilot,"Pilot name")+", CERT NUMBER: "+v(f.cert,"Cert number")+".";
  return {text,missing};
}
/* Day or night for a planned window, from that day's sunrise and sunset. */
function lightTxt(start,end,sunrise,sunset){
  if(!(start instanceof Date)||!(sunrise instanceof Date)||!(sunset instanceof Date))return "";
  const s=start.getTime(),e=end.getTime(),r=sunrise.getTime(),t=sunset.getTime();
  if(s>=r&&e<=t)return "Daytime";if(e<=r||s>=t)return "Night";if(s<r)return e<=t?"Night into daytime":"Night and daytime";return "Daytime into night";
}
/* ---- Flights list (Ky's "multiple flights" brief, 2026-12-03) ----
   Saved in localStorage "skyclear.flights.v1" as {version:1, activeId, flights:[...]}. The pilot profile and the aircraft
   list stay in their own keys. A flight never holds certificate numbers or other pilot identifiers. */
const FLIGHTS_VERSION=1,FLIGHT_STALE_MIN=60;
function flightId(){return "f-"+Date.now().toString(36)+Math.floor(Math.random()*1679616).toString(36).padStart(4,"0")}
const FL_LOC_KEYS=["lat","lon","acc","alt","src","label","presetElev","pin","pinOk","fixAt","geoSrc"];
function flightLoc(L){const o={};FL_LOC_KEYS.forEach(k=>{const v=L&&L[k];if(v!=null&&(typeof v==="number"?Number.isFinite(v):typeof v==="string"||typeof v==="boolean"))o[k]=v});return o}
// Read the saved text. Unreadable or unknown versions are NOT used and must not be overwritten.
function parseFlightStore(raw){
  if(raw==null||raw==="")return {ok:true,data:null};
  let o;try{o=JSON.parse(raw)}catch(e){return {ok:false,reason:"the saved flights could not be read"}}
  if(!o||typeof o!=="object"||!Array.isArray(o.flights))return {ok:false,reason:"the saved flights are not in a known format"};
  if(o.version!==FLIGHTS_VERSION)return {ok:false,reason:"the saved flights are from a different SkyClear version ("+String(o.version)+")"};
  const flights=o.flights.filter(f=>f&&typeof f.id==="string"&&f.loc&&Number.isFinite(f.loc.lat)&&Number.isFinite(f.loc.lon));
  if(flights.length!==o.flights.length)return {ok:false,reason:"some saved flights are damaged"};
  return {ok:true,data:{version:FLIGHTS_VERSION,activeId:typeof o.activeId==="string"?o.activeId:null,flights}};
}
function newFlight(o,now){
  const t=(now||new Date()).toISOString();
  return {id:flightId(),createdAt:t,updatedAt:t,name:o.name||"",start:o.start||"",durH:o.durH!=null?String(o.durH):"1",durM:o.durM!=null?String(o.durM):"0",alt:o.alt!=null?String(o.alt):"",altSrc:o.altSrc==="map"||o.altSrc==="user"?o.altSrc:"",
    ftype:o.ftype||"",purpose:o.purpose||"",purposeOther:o.purposeOther||"",near:o.near||"",loc:flightLoc(o.loc),acId:o.acId||"",model:o.model||"",manual:Object.assign({},o.manual||{}),
    laanc:o.laanc||"",laancAlt:o.laancAlt||"",laancFrom:o.laancFrom||"",laancTo:o.laancTo||"",check:null,archived:false,archivedAt:null,area:o.area?faParse(JSON.parse(JSON.stringify(o.area))):null};
}
// Copy to a new date/time: same place, drone, altitude, purpose and name; the checklist, authorization and last check start fresh.
function duplicateFlight(f,start,now){
  return newFlight({name:f.name,start,durH:f.durH,durM:f.durM,alt:f.alt,altSrc:f.altSrc,ftype:f.ftype,purpose:f.purpose,purposeOther:f.purposeOther,near:f.near,loc:f.loc,acId:f.acId,model:f.model,area:f.area?Object.assign({},f.area,{id:faId()}):null},now);
}
const ymd=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
function flightDay(f){if(/^\d{4}-\d{2}-\d{2}/.test(f.start||""))return f.start.slice(0,10);const d=new Date(f.createdAt);return isNaN(d)?"":ymd(d)}
function flightStale(check,now,maxMin){if(!check||!check.at)return true;const t=new Date(check.at).getTime();return !Number.isFinite(t)||(now.getTime()-t)>(maxMin||FLIGHT_STALE_MIN)*60000}
// Today, the next 7 days (today first), earlier, later and archived. Each list sorted by planned start.
function groupFlights(flights,now){
  const by=(a,b)=>(a.start||a.createdAt||"").localeCompare(b.start||b.createdAt||"");
  const live=flights.filter(f=>!f.archived).sort(by),today=ymd(now),days=[];
  for(let i=0;i<7;i++){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i);days.push({date:ymd(d),d,flights:live.filter(f=>flightDay(f)===ymd(d))})}
  const last=days[6].date;
  return {today:live.filter(f=>flightDay(f)===today),days,earlier:live.filter(f=>flightDay(f)<today),later:live.filter(f=>flightDay(f)>last),
    archived:flights.filter(f=>f.archived).sort((a,b)=>(b.archivedAt||"").localeCompare(a.archivedAt||""))};
}
/* Registration and Remote ID per drone (Ky, 2026-12-03): {version:1, drones:{<aircraft id>:{reg,regExp,ridType,ridId,updatedAt}}}. */
const DRONES_VERSION=1,DRONE_KEYS=["reg","regExp","ridType","ridId"];
function parseDroneStore(raw){
  if(raw==null||raw==="")return {ok:true,data:{version:DRONES_VERSION,drones:{}}};
  let o;try{o=JSON.parse(raw)}catch(e){return {ok:false,reason:"saved drone details could not be read"}}
  if(!o||o.version!==DRONES_VERSION||!o.drones||typeof o.drones!=="object"||Array.isArray(o.drones))return {ok:false,reason:"saved drone details are not in a known format"};
  return {ok:true,data:{version:DRONES_VERSION,drones:o.drones}};
}
function droneDetails(src){const o={};DRONE_KEYS.forEach(k=>o[k]=String(src&&src[k]||""));return o}
// Another drone's registration the pilot could reuse (recreational flyers use one number for all their recreational drones).
function otherReg(drones,curId,names){for(const [id,d] of Object.entries(drones||{})){if(id!==curId&&d&&String(d.reg||"").trim())return {id,reg:d.reg,name:(names&&names(id))||id}}return null}
/* ---- QR code encoder (ISO/IEC 18004, byte mode, versions 1-40). Written for SkyClear (no third-party code), Ky's
   "QR code option" (2026-12-04). qrEncode(text, "L"|"M") -> {version, size, modules: boolean[size][size]} (true = dark). */
const QR_ECC_PER_BLOCK={
  L:[-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
  M:[-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28]};
const QR_BLOCKS={
  L:[-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],
  M:[-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49]};
const QR_FMT={L:1,M:0};
function qrRawModules(v){let r=(16*v+128)*v+64;if(v>=2){const n=Math.floor(v/7)+2;r-=(25*n-10)*n-55;if(v>=7)r-=36}return r}
function qrDataCodewords(v,e){return Math.floor(qrRawModules(v)/8)-QR_ECC_PER_BLOCK[e][v]*QR_BLOCKS[e][v]}
function qrMul(x,y){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11D);z^=((y>>>i)&1)*x}return z&0xFF}
function qrDivisor(deg){const r=new Array(deg).fill(0);r[deg-1]=1;let root=1;for(let i=0;i<deg;i++){for(let j=0;j<r.length;j++){r[j]=qrMul(r[j],root);if(j+1<r.length)r[j]^=r[j+1]}root=qrMul(root,2)}return r}
function qrRemainder(data,div){const r=div.map(()=>0);for(const b of data){const f=b^r.shift();r.push(0);div.forEach((c,i)=>{r[i]^=qrMul(c,f)})}return r}
function qrAlignPos(v){if(v===1)return [];const n=Math.floor(v/7)+2,step=v===32?26:Math.ceil((v*4+4)/(n*2-2))*2,r=[6];for(let p=v*4+17-7;r.length<n;p-=step)r.splice(1,0,p);return r}
function qrEncode(text,ecl){
  const e=ecl||"M",bytes=Array.from(new TextEncoder().encode(String(text)));
  let v=1;for(;v<=40;v++){const cc=v<10?8:16;if(4+cc+8*bytes.length<=qrDataCodewords(v,e)*8)break}
  if(v>40)throw new Error("Too much data for a QR code");
  // data bits
  const bits=[],put=(val,len)=>{for(let i=len-1;i>=0;i--)bits.push((val>>>i)&1)};
  put(4,4);put(bytes.length,v<10?8:16);bytes.forEach(b=>put(b,8));
  const cap=qrDataCodewords(v,e)*8;put(0,Math.min(4,cap-bits.length));put(0,(8-bits.length%8)%8);
  const data=[];for(let i=0;i<bits.length;i+=8)data.push(parseInt(bits.slice(i,i+8).join(""),2));
  for(let pad=0xEC;data.length<cap/8;pad^=0xEC^0x11)data.push(pad);
  // error correction + interleave
  const nb=QR_BLOCKS[e][v],el=QR_ECC_PER_BLOCK[e][v],raw=Math.floor(qrRawModules(v)/8),nShort=nb-raw%nb,shortLen=Math.floor(raw/nb),div=qrDivisor(el),blocks=[];
  for(let i=0,k=0;i<nb;i++){const d=data.slice(k,k+shortLen-el+(i<nShort?0:1));k+=d.length;const ecc=qrRemainder(d,div);if(i<nShort)d.push(0);blocks.push(d.concat(ecc))}
  const cw=[];for(let i=0;i<blocks[0].length;i++)blocks.forEach((b,j)=>{if(i!==shortLen-el||j>=nShort)cw.push(b[i])});
  // function patterns
  const size=v*4+17,M=[...Array(size)].map(()=>new Array(size).fill(false)),F=[...Array(size)].map(()=>new Array(size).fill(false));
  const set=(x,y,d)=>{M[y][x]=d;F[y][x]=true};
  for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  [[3,3],[size-4,3],[3,size-4]].forEach(([cx,cy])=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy)),x=cx+dx,y=cy+dy;if(x>=0&&x<size&&y>=0&&y<size)set(x,y,d!==2&&d!==4)}});
  const ap=qrAlignPos(v),na=ap.length;
  for(let i=0;i<na;i++)for(let j=0;j<na;j++){if((i===0&&j===0)||(i===0&&j===na-1)||(i===na-1&&j===0))continue;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(ap[i]+dx,ap[j]+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}
  const drawFormat=mask=>{const d=QR_FMT[e]<<3|mask;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);const b=(d<<10|r)^0x5412,g=i=>((b>>>i)&1)===1;
    for(let i=0;i<=5;i++)set(8,i,g(i));set(8,7,g(6));set(8,8,g(7));set(7,8,g(8));for(let i=9;i<15;i++)set(14-i,8,g(i));
    for(let i=0;i<8;i++)set(size-1-i,8,g(i));for(let i=8;i<15;i++)set(8,size-15+i,g(i));set(8,size-8,true)};
  drawFormat(0);
  if(v>=7){let r=v;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1F25);const b=v<<12|r;for(let i=0;i<18;i++){const bit=((b>>>i)&1)===1,a=size-11+i%3,c=Math.floor(i/3);set(a,c,bit);set(c,a,bit)}}
  // data
  let i=0;for(let right=size-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<size;vert++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?size-1-vert:vert;
    if(!F[y][x]&&i<cw.length*8){M[y][x]=((cw[i>>>3]>>>(7-(i&7)))&1)===1;i++}}}
  // mask: the lowest penalty (runs, 2x2 blocks, dark balance)
  const inv=(m,x,y)=>[(x+y)%2===0,y%2===0,x%3===0,(x+y)%3===0,(Math.floor(x/3)+Math.floor(y/2))%2===0,x*y%2+x*y%3===0,(x*y%2+x*y%3)%2===0,((x+y)%2+x*y%3)%2===0][m];
  const apply=m=>{for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(!F[y][x]&&inv(m,x,y))M[y][x]=!M[y][x]};
  const penalty=()=>{let p=0,dark=0;for(let a=0;a<size;a++){let rx=1,ry=1;for(let b=0;b<size;b++){if(M[a][b])dark++;if(b){if(M[a][b]===M[a][b-1]){rx++;if(rx===5)p+=3;else if(rx>5)p++}else rx=1;if(M[b][a]===M[b-1][a]){ry++;if(ry===5)p+=3;else if(ry>5)p++}else ry=1}}}
    for(let y=0;y<size-1;y++)for(let x=0;x<size-1;x++){const c=M[y][x];if(c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1])p+=3}
    return p+Math.floor(Math.abs(dark*20-size*size*10)/(size*size))*10};
  let best=0,bp=Infinity;for(let m=0;m<8;m++){apply(m);drawFormat(m);const s=penalty();if(s<bp){bp=s;best=m}apply(m)}
  apply(best);drawFormat(best);
  return {version:v,size,modules:M};
}
function qrSVG(q,px){const b=4,n=q.size+b*2;let d="";q.modules.forEach((row,y)=>row.forEach((on,x)=>{if(on)d+="M"+(x+b)+" "+(y+b)+"h1v1h-1z"}));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${px||n*4}" height="${px||n*4}" shape-rendering="crispEdges" role="img"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`}
/* ---- Profile transfer by QR code (Ky, 2026-12-04) ----
   Payload {v:1, at, p:{pilot,cert,certDate,trnDate,phone,email,ftype}, a:<picked aircraft id>, d:{<aircraft id>:{reg,regExp,ridType,ridId}}, m:[hand-added aircraft]}.
   It travels only after "#sc1=" in a link (the part after # is never sent to a server). The receiving device checks every
   field against a whitelist, never runs anything from it, and shows a preview before saving. Flights are not included. */
const XFER_VERSION=1,XFER_PREFIX="sc1=";
const XFER_P=["pilot","cert","certDate","trnDate","phone","email","ftype"],XFER_M=["make","model","windValue","windUnit","gustValue","tempMin","tempMax","tempUnit","saved"];
function b64urlFromBytes(u8){let s="";for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}
function bytesFromB64url(t){if(!/^[A-Za-z0-9_-]*$/.test(t))throw new Error("The link is damaged.");const s=atob(t.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((t.length+3)%4));const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u}
function buildTransfer(src,now){
  const p={};XFER_P.forEach(k=>{if(String(src.profile[k]||"").trim())p[k]=String(src.profile[k])});
  const d={};Object.entries(src.drones||{}).forEach(([id,x])=>{const o={};DRONE_KEYS.forEach(k=>{if(String(x&&x[k]||"").trim())o[k]=String(x[k])});if(Object.keys(o).length)d[id]=o});
  const m=(src.manual||[]).map(e=>{const o={id:e.id};XFER_M.forEach(k=>{if(e[k]!=null&&String(e[k])!=="")o[k]=String(e[k])});if(e.hasIP)o.hasIP=true;if(e.rainApproved)o.rainApproved=true;return o});
  return {v:XFER_VERSION,at:(now||new Date()).toISOString(),p,a:src.acId||"",d,m};
}
// Check a received payload: only known fields, plain short strings, sensible formats. Returns {ok, data, dropped:[...], error}.
function checkTransfer(o){
  const str=(v,max)=>typeof v==="string"&&v.length<=max,date=v=>v===""||/^\d{4}-\d{2}-\d{2}$/.test(v),idOk=v=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(v);
  if(!o||typeof o!=="object"||Array.isArray(o))return {ok:false,error:"This isn't a SkyClear profile."};
  if(o.v!==XFER_VERSION)return {ok:false,error:"This profile came from a different SkyClear version."};
  const p={},dropped=[],src=o.p&&typeof o.p==="object"?o.p:{};
  for(const k of XFER_P){const v=src[k];if(v==null)continue;
    if(!str(v,k==="email"?200:120)||((k==="certDate"||k==="trnDate")&&!date(v))||(k==="ftype"&&!["","recreational","commercial"].includes(v))){dropped.push(k);continue}p[k]=v}
  const d={};if(o.d&&typeof o.d==="object"&&!Array.isArray(o.d)){Object.entries(o.d).slice(0,50).forEach(([id,x])=>{
    if(!idOk(id)||!x||typeof x!=="object"){dropped.push("drone "+id);return}
    const r={};for(const k of DRONE_KEYS){const v=x[k]==null?"":x[k];if(!str(v,80)||(k==="regExp"&&!date(v))||(k==="ridType"&&!["","std","mod","fria"].includes(v))){dropped.push("drone "+id+" "+k);r[k]="";continue}r[k]=v}d[id]=r})}
  const m=[];if(Array.isArray(o.m))o.m.slice(0,30).forEach(e=>{
    if(!e||typeof e!=="object"||!/^pilot-[a-z0-9]{1,20}$/.test(e.id||"")){dropped.push("a hand-added aircraft");return}
    const x={id:e.id};XFER_M.forEach(k=>{if(str(e[k],80))x[k]=e[k]});x.hasIP=e.hasIP===true;x.rainApproved=e.rainApproved===true;
    if(manualProfile(x).ok)m.push(x);else dropped.push("aircraft "+(x.make||"")+" "+(x.model||""))});
  const a=idOk(o.a)?o.a:"";
  if(!Object.keys(p).length&&!Object.keys(d).length&&!m.length)return {ok:false,error:"The profile is empty."};
  return {ok:true,data:{v:XFER_VERSION,at:str(o.at,40)?o.at:"",p,a,d,m},dropped};
}
const maskTail=(v,n)=>{v=String(v||"");return v.length<=n?v:"•".repeat(Math.min(6,v.length-n))+v.slice(-n)};
/* Authorization coverage: GO only when the number, approved altitude and window all cover the flight. */
function authState(a,plan,now){
  if(!a||String(a.num||"").trim().length<6)return {state:"none"};
  const num=String(a.num).trim().toUpperCase();
  if(!(a.alt>0)||!(a.to instanceof Date)||isNaN(a.to)||!(a.from instanceof Date)||isNaN(a.from)||a.from>=a.to)return {state:"incomplete",num};
  const from=a.from instanceof Date&&!isNaN(a.from)?a.from:null;
  if(a.to.getTime()<=now.getTime())return {state:"expired",num,alt:a.alt,from,to:a.to};
  const s=plan&&plan.start instanceof Date&&!isNaN(plan.start)?plan.start:now,e=new Date(s.getTime()+((plan&&plan.durMin)||0)*60000);
  if((from&&s<from)||e>a.to)return {state:"window",num,alt:a.alt,from,to:a.to};
  if(!plan||!Number.isFinite(plan.alt)||plan.alt<=0||!Number.isFinite(plan.durMin)||plan.durMin<=0||!(plan.start instanceof Date)||isNaN(plan.start))return {state:"plan",num,alt:a.alt,from,to:a.to};
  if(a.alt<plan.alt)return {state:"low",num,alt:a.alt,planned:plan.alt,from,to:a.to};
  return {state:"ok",num,alt:a.alt,from,to:a.to};
}

// What to call the pilot's certificate on the record. TRUST completion numbers start with TRST/TRUST and never cover a Part 107 flight.
function certLabel(cert,ftype){
  if(/^\s*TRU?ST/i.test(String(cert||"")))return ftype==="commercial"?"TRUST certificate (recreational only, not valid for Part 107)":"TRUST certificate";
  return ftype==="recreational"?"Certificate (TRUST or Part 107)":"Remote Pilot Cert";
}
/* First lines of the pre-flight record (Ky, 2026-12-27): the number an officer or FAA inspector asks for, then whether
   it covers this flight. a = authState(); o = {controlled, airspaceLive, alt: planned ft AGL, fmt(date)}. A number that doesn't cover the
   flight is shown with the reason, never as approved. */
const REC_AUTH="FAA LAANC AUTHORIZATION: ",REC_AUTH_ST="Authorization status: ";
function recAuthLines(a,o){
  const f=o.fmt;
  if(!a||a.state==="none"){
    if(o.controlled)return [REC_AUTH+"NOT ENTERED",REC_AUTH_ST+"REQUIRED here (controlled airspace). No authorization number has been entered."];
    return o.airspaceLive?[REC_AUTH+"NOT REQUIRED",REC_AUTH_ST+"The FAA airspace layer shows no controlled airspace at the surface here."]
      :[REC_AUTH+"NOT CONFIRMED",REC_AUTH_ST+"FAA airspace data could not be loaded, so SkyClear can't say whether authorization is needed."];
  }
  const span=a.alt>0&&a.to?"Approved up to "+a.alt+" ft AGL, "+(a.from?"from "+f(a.from)+" ":"")+"until "+f(a.to)+".":"";
  const st={ok:(o.alt>0?"COVERS THIS FLIGHT. ":"FLIGHT ALTITUDE NOT SET, so coverage is not confirmed. ")+span,expired:"EXPIRED. "+span,window:"DOES NOT COVER THE PLANNED TIME. "+span,
    low:"APPROVED ALTITUDE IS BELOW THE PLANNED "+a.planned+" FT. "+span,incomplete:"INCOMPLETE. Enter the approved altitude and both start and end times." ,plan:"PLANNED FLIGHT INCOMPLETE. Enter a valid altitude, start time and duration. "+span}[a.state]||"NOT CONFIRMED.";
  return [REC_AUTH+a.num,REC_AUTH_ST+st];
}

/* ---- Weather tab helpers (Ky's Weather tab brief, 2026-11-30). Pure, tested in tools/tests/weather.test.js ---- */
// Wind from a decoded METAR/TAF ({dir:"270"|"VRB", spd, gst}). Direction is where the wind blows FROM, degrees true.
function windInfo(w){
  if(!w||!isFinite(w.spd))return {kind:"none",text:"Wind not reported"};
  if(w.spd===0)return {kind:"calm",spd:0,gst:null,text:"Calm"};
  const g=w.gust!=null?w.gust:w.gst,gst=isFinite(g)&&g>0?g:null; // decoder field is "gust"
  if(w.dir==="VRB")return {kind:"variable",spd:w.spd,gst,text:"Variable at "+w.spd+" kt"+(gst?", gusting "+gst+" kt":"")};
  const dir=+w.dir;
  if(!isFinite(dir)||dir<0||dir>360)return {kind:"none",spd:w.spd,gst,text:"Wind direction not reported, "+w.spd+" kt"};
  const d=dir%360;
  return {kind:"dir",dir:d,spd:w.spd,gst,text:"From "+String(d===0?360:d).padStart(3,"0")+"° at "+w.spd+" kt"+(gst?", gusting "+gst+" kt":"")};
}
const COMPASS16=["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
const compass16=d=>COMPASS16[Math.round(((d%360)+360)%360/22.5)%16];
// Heading in degrees true, 0-360 (360 and 0 are both north). Returns a number 0-359 or null.
function parseHeading(v){const s=String(v==null?"":v).trim();if(!/^\d{1,3}(\.\d+)?$/.test(s))return null;const n=+s;if(n<0||n>360)return null;return Math.round(n)%360}
// Head/tail wind for an outbound heading and its reciprocal. Positive = headwind, negative = tailwind (knots).
// Both wind direction and heading are degrees true, so no magnetic correction is needed.
function windComponents(wi,hdg){
  if(!wi||wi.kind!=="dir")return {ok:false,reason:wi&&wi.kind==="calm"?"Calm wind: no headwind or tailwind.":wi&&wi.kind==="variable"?"The wind direction is variable, so the headwind and tailwind can't be worked out.":"The wind direction isn't reported, so the headwind and tailwind can't be worked out."};
  const h=parseHeading(hdg);if(h==null)return {ok:false,reason:"Enter a heading from 0 to 360 degrees true."};
  const comp=(spd,hd)=>{const v=spd*Math.cos((wi.dir-hd)*Math.PI/180);return Math.round(v*10)/10===0?0:Math.round(v*10)/10};
  const back=(h+180)%360;
  return {ok:true,out:{hdg:h,head:comp(wi.spd,h),gust:wi.gst?comp(wi.gst,h):null},back:{hdg:back,head:comp(wi.spd,back),gust:wi.gst?comp(wi.gst,back):null}};
}
// "DDHH" (day + hour, UTC) near a reference date -> Date. Picks the month that puts it closest to the reference.
function tafTime(dd,hh,ref){
  let best=null;
  for(const k of [-1,0,1]){
    const day=new Date(Date.UTC(ref.getUTCFullYear(),ref.getUTCMonth()+k,+dd));if(day.getUTCDate()!==+dd)continue; // no 31st this month
    const d=new Date(day.getTime()+(+hh)*3600000); // hour 24 = midnight at the end of that day
    if(!best||Math.abs(d-ref)<Math.abs(best-ref))best=d}
  return best;
}
// TAF periods with real times, and which of them overlap a planned window [from, to].
// Returns {valid:{from,to}, covers:"full"|"partial"|"none", groups:[{head,kind,from,to,cat,wind,vis,sky}]} or null.
function tafWindow(raw,from,to,ref){
  if(!raw)return null;ref=ref||new Date();
  const t=decodeTaf(raw,ref);
  const vm=String(t.valid||"").match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/);if(!vm)return null;
  const vf=tafTime(vm[1],vm[2],ref),vt=tafTime(vm[3],vm[4],ref);if(!vf||!vt||vt<=vf)return null;
  const per=[];let base=null;
  t.groups.forEach(g=>{
    let m;
    if(g.head==="Base forecast"){base={head:g.head,kind:"base",from:vf,g}}
    else if((m=g.head.match(/^FM (\d{2})(\d{2})(\d{2})$/))){const d=tafTime(m[1],m[2],ref);if(d)d.setUTCMinutes(+m[3]);per.push({head:"From "+m[1]+"/"+m[2]+m[3]+"Z",kind:"FM",from:d,g})}
    else if((m=g.head.match(/^(TEMPO|BECMG|PROB\d{2}(?: TEMPO)?) (\d{2})(\d{2})\/(\d{2})(\d{2})$/))){per.push({head:g.head,kind:m[1].split(" ")[0].replace(/\d+/,""),from:tafTime(m[2],m[3],ref),to:tafTime(m[4],m[5],ref),g,overlay:true})}
  });
  // main line: base, then each FM replaces it until the next FM or the end of the forecast
  const main=[base,...per.filter(p=>p.kind==="FM")].filter(Boolean);
  main.forEach((p,i)=>{p.to=i+1<main.length?main[i+1].from:vt});
  const all=[...main,...per.filter(p=>p.overlay)].filter(p=>p.from&&p.to);
  const hit=all.filter(p=>p.from<to&&p.to>from).sort((a,b)=>(a.overlay?1:0)-(b.overlay?1:0)||a.from-b.from)
    .map(p=>({head:p.head,kind:p.kind,from:p.from,to:p.to,overlay:!!p.overlay,cat:p.g.cat,wind:p.g.wind||null,vis:p.g.vis!=null?p.g.vis:null,sky:p.g.sky||[],items:p.g.items}));
  const covers=from>=vf&&to<=vt?"full":(to>vf&&from<vt?"partial":"none");
  return {station:t.station,valid:{from:vf,to:vt},covers,groups:covers==="none"?[]:hit};
}

// Forecast-only planning. Never moves a flight or changes the readiness decision.
function bestFlightWindows({wx,stations,loc,minutes,altitude,limits,aircraft,now=new Date()}){
  const hour=3600000,step=15*60000,end=+now+24*hour,duration=minutes*60000;
  const empty=reason=>({windows:[],reason});
  if(!loc||loc.src==="pending")return empty("Choose a launch point first.");
  if(wx.mode==="loading")return empty("Loading forecasts…");
  if(wx.mode!=="live")return empty("Live weather unavailable. Sample reports are excluded.");
  if(!Number.isFinite(+wx.at)||!wx.at||now-wx.at>hour)return empty("Weather is over an hour old. Refresh on the Weather tab.");
  if(!Number.isInteger(minutes)||minutes<=0||minutes>1440)return empty("Enter a flight duration from 1 to 1,440 minutes.");
  const station=stations.find(s=>wx.taf?.[s.icao]);
  if(!station)return empty("No forecast available from the nearby stations.");
  const raw=wx.taf[station.icao].split(/\s+RMK\b/)[0].trim().replace(/=$/,"");
  const issued=wx.tafAt?.[station.icao];
  if(!issued||!Number.isFinite(+issued)||now-issued>8*hour||issued-now>15*60000)
    return empty("The nearest forecast is old or has no reliable issue time.");
  if(/\b(?:NIL|CNL|BECMG)\b/.test(raw))return empty("Forecast canceled, missing or changing gradually. Review the full report.");
  const w=tafWindow(raw,now,new Date(end),now);
  if(!w||w.station!==station.icao||w.covers==="none")return empty("No usable forecast covers the next 24 hours.");
  const main=w.groups.filter(g=>!g.overlay);
  const aircraftKt=key=>{
    const l=acLimit(aircraft,key,["takeoff_landing","inflight","both","unspecified"]);
    return l?toKt(l.value,l.unit):Infinity;
  };
  const windLimit=Math.min(limits.wind,aircraftKt("wind"),aircraftKt("wind_launch_land"));
  const gustLimit=Math.min(limits.gust,aircraftKt("gust"),windLimit);
  const height=Number.isFinite(altitude)&&altitude>0?altitude:400;
  const options=[],sunByDay=new Map();
  let daylight=0;
  for(let start=Math.ceil(Math.max(+now,+w.valid.from)/step)*step;start+duration<=Math.min(end,+w.valid.to);start+=step){
    const finish=start+duration;
    const day=Math.floor((start+loc.lon/360*24*hour)/(24*hour));
    if(!sunByDay.has(day))sunByDay.set(day,sunTimes(loc.lat,loc.lon,new Date((day+.5-loc.lon/360)*24*hour)));
    const sun=sunByDay.get(day);
    if(!sun.sunrise||!sun.sunset||start<sun.sunrise||finish>sun.sunset)continue;
    daylight++;
    if(!main.some(g=>g.from<=start&&g.to>start)||!main.some(g=>g.from<finish&&g.to>=finish))continue;
    let wind=0,gust=0,vis=Infinity,cloud=Infinity,skip=false;
    for(const g of w.groups){
      if(g.from>=finish||g.to<=start)continue;
      if(!g.overlay&&(!g.wind||!Number.isFinite(g.vis)||!g.items.some(i=>i.label==="Sky"||i.label==="CAVOK"))){skip=true;break}
      if(g.items.some(i=>i.label==="Other"||i.label==="Wind shear"||i.label==="Weather"&&i.tok!=="NSW"||/(CB|TCU)$/.test(i.tok)||/^M.*SM$/.test(i.tok))){skip=true;break}
      if(g.wind){wind=Math.max(wind,g.wind.spd);gust=Math.max(gust,g.wind.gust||0)}
      if(g.vis!=null)vis=Math.min(vis,g.vis);
      for(const layer of g.sky)cloud=Math.min(cloud,layer.h);
    }
    if(skip||wind>=windLimit||gust>=gustLimit||vis<Math.max(5,limits.minVis)||cloud<height+500)continue;
    options.push({from:new Date(start),to:new Date(finish),wind,gust,vis,cloud});
  }
  // Rank by worst wind including gusts, then steady wind, visibility, cloud base and start time.
  options.sort((a,b)=>Math.max(a.wind,a.gust)-Math.max(b.wind,b.gust)||a.wind-b.wind||b.vis-a.vis||b.cloud-a.cloud||a.from-b.from);
  const windows=[];
  for(const candidate of options){
    if(windows.every(x=>candidate.from>=x.to||candidate.to<=x.from))windows.push(candidate);
    if(windows.length===3)break;
  }
  return {station,issued,minutes,windows,height,windLimit,gustLimit,until:new Date(Math.min(end,+w.valid.to)),
    reason:windows.length?"":daylight?"No complete window met the weather filters. Review the forecast below.":"No full daylight window fits this duration within forecast coverage."};
}

/* ---- Obstacles (Ky's Phase 1 design, step 2): FAA Digital Obstacle File rows from data/dof/c/*.json,
   [lat, lon, agl, amsl, typeIndex, lighting, verified, accuracyFt, qty]. Pure, tested in tools/tests/obstacles.test.js ---- */
const OBS_LIGHT={N:"not lit",U:"lighting unknown",R:"red lights",W:"white lights",D:"red and white lights",M:"medium white strobes",H:"high-intensity white strobes",S:"high-intensity white strobes",F:"floodlit",C:"red and white lights",L:"lit (type not listed)"};
function obsTypeName(t){t=String(t||"obstacle").toLowerCase();return t==="t-l twr"?"transmission line tower":t==="bldg"?"building":t==="bldg-twr"?"building tower":t==="ctrl twr"?"control tower":t==="gen util"?"utility structure":t==="elec sys"?"electrical system":t==="met"?"weather tower":t}
// Obstacles within rMi of a point, nearest first, with distance (mi) and bearing (deg) from the point.
function obsNear(rows,types,lat,lon,rMi){
  const out=[];
  for(const o of rows||[]){const mi=distMi(lat,lon,o[0],o[1]);if(mi>rMi)continue;
    out.push({lat:o[0],lon:o[1],agl:o[2],amsl:o[3],type:obsTypeName(types&&types[o[4]]),lt:o[5],ver:!!o[6],acc:o[7],qty:o[8]||1,mi,brg:bearing(lat,lon,o[0],o[1])})}
  return out.sort((a,b)=>a.mi-b.mi);
}
function obsSummary(list){
  if(!list||!list.length)return {count:0,tallest:null,nearest:null};
  return {count:list.length,tallest:list.reduce((a,o)=>o.agl>a.agl?o:a,list[0]),nearest:list[0]};
}

/* ---- Plain-English TFR box helpers (Ky, 2026-12-01: a new or experienced drone pilot should understand what a TFR
   restricts, where, when, for how long, and which FAA "Areas" it covers). Pure, tested in tools/tests/tfrtext.test.js ---- */
const TFR_TYPE_TXT={VIP:"VIP movement",SECURITY:"Security",HAZARDS:"Hazard (for example a fire, rescue or launch)","SPACE OPERATIONS":"Space launch or reentry",SPECIAL:"Special event","AIR SHOWS/SPORTS":"Air show or sporting event"};
// "261204 Simi Valley, CA VIP" -> {vip:true, place:"Simi Valley, CA", date:Date, text:"VIP visit to Simi Valley, CA on Fri, Dec 4, 2026"}
function tfrPlainTitle(name,type){
  const n=String(name||"").trim(),m=n.match(/^(\d{2})(\d{2})(\d{2})\s+(.+?)\s+VIP$/i);
  if(m){const d=new Date(2000+ +m[1],+m[2]-1,+m[3]);if(d.getMonth()===+m[2]-1)return {vip:true,place:m[4],date:d,text:"VIP visit to "+m[4]+" on "+d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",year:"numeric"})}}
  const ty=String(type||"").toUpperCase();
  return {vip:ty==="VIP",place:null,date:null,text:n||((TFR_TYPE_TXT[ty]||"Temporary flight restriction"))};
}
// Shape of a GeoJSON polygon ring: centre, average radius and whether it is (close to) a circle.
function shapeInfo(coords){
  const pts=(coords||[]).slice(0,-1);if(pts.length<3)return null;
  const lat=pts.reduce((s,p)=>s+p[1],0)/pts.length,lon=pts.reduce((s,p)=>s+p[0],0)/pts.length;
  const ds=pts.map(p=>distMi(lat,lon,p[1],p[0])),r=ds.reduce((s,x)=>s+x,0)/ds.length,mx=Math.max(...ds),mn=Math.min(...ds);
  return {lat,lon,rMi:r,maxMi:mx,circle:pts.length>=16&&r>0&&(mx-mn)/r<0.05};
}
// Names for rings that share a centre (within 1 mi): inner / middle / outer. Input: [{lat,lon,rMi}], output: names by index.
function ringNames(infos){
  const out=infos.map(()=>"");
  infos.forEach((a,i)=>{if(!a)return;const grp=infos.map((b,j)=>[b,j]).filter(([b])=>b&&distMi(a.lat,a.lon,b.lat,b.lon)<1);
    if(grp.length<2)return;grp.sort((x,y)=>x[0].rMi-y[0].rMi);const k=grp.findIndex(([,j])=>j===i);
    out[i]=k===0?"inner":k===grp.length-1?"outer":"middle"});
  return out;
}
// 4500000 -> "1 h 15 min"; 172800000 -> "2 days"
function durTxt(ms){
  if(!(ms>0))return "";const m=Math.round(ms/60000),d=Math.floor(m/1440),h=Math.floor((m%1440)/60),mm=m%60;
  return [d?d+" day"+(d>1?"s":""):"",h?h+" h":"",!d&&mm?mm+" min":""].filter(Boolean).join(" ")||"under a minute";
}

/* ---- Aircraft vs weather (Ky's aircraft picker brief, 2026-12-03). Pure, tested in tools/tests/aircraft.test.js ----
   Profiles come from src/data/aircraft.json (scripts/build-aircraft-json.py) or from manualProfile(). Limits keep their
   source units; values are converted only to compare (full precision) and rounded only for display.
   Ky's decisions: these results never change the overall status; with no aircraft picked nothing here runs. */
const MS_KT=1.943844492,MS_MPH=2.236936292,M_FT=0.3048;
const AC_WIND_UNITS={"m/s":1,"kt":1/MS_KT,"mph":1/MS_MPH,"km/h":1/3.6}; // multiply to get m/s
const toMs=(v,u)=>v*AC_WIND_UNITS[u];
const toKt=(v,u)=>u==="kt"?v:toMs(v,u)*MS_KT; // no round trip for knots: 20 kt must stay exactly 20
const toC=(v,u)=>u==="°F"?(v-32)/1.8:v;
const r1=x=>Math.round(x*10)/10;
const fmtC=c=>r1(c)+" °C ("+r1(c*1.8+32)+" °F)";
const fmtWindLimit=l=>l.unit==="kt"?r1(l.value)+" kt":r1(l.value)+" "+l.unit+", about "+r1(toKt(l.value,l.unit))+" kt";
const AC_PHASE_TXT={unspecified:"rating, flight phase not stated",inflight:"in flight",takeoff_landing:"takeoff and landing only",both:"in flight and at takeoff/landing",oop_chart:"flight over people, manual chart"};
const AC_RANK={firm:4,advisory:3,unknown:2,ok:1,info:0};
const AC_SEVERE=[{re:/GR|GS/,t:"Hail"},{re:/TS/,t:"Thunderstorm"},{re:/^(\+|-|VC)?FZ|PL/,t:"Freezing precipitation or icing"}];
const AC_WET=/DZ|RA|SN|SG|PL|IC|GR|GS|UP/;
// Lowest value of a key among the given phases (most restrictive for the configuration). Returns the limit row or null.
function acLimit(p,key,phases){
  const ls=(p&&p.limits||[]).filter(l=>l.key===key&&(!phases||phases.includes(l.phase))&&Number.isFinite(l.value));
  if(!ls.length)return null;
  const v=l=>key==="temp_min"?-toC(l.value,l.unit):key==="temp_max"?toC(l.value,l.unit):key==="density_alt_max"?l.value:toMs(l.value,l.unit);
  return ls.reduce((a,b)=>v(b)<v(a)?b:a);
}
// Pilot-entered aircraft -> profile. e: {id, make, model, windValue, gustValue, windUnit, tempMin, tempMax, tempUnit, hasIP, rainApproved}
// Blank = no limit (unknown). Returns {ok, errors, profile}.
function manualProfile(e){
  const errors=[],num=v=>v==null||String(v).trim()===""?null:+v;
  const make=String(e.make||"").trim(),model=String(e.model||"").trim();
  if(!make)errors.push("Enter the make.");if(!model)errors.push("Enter the model.");
  const wu=e.windUnit||"m/s",tu=e.tempUnit||"°C";
  if(!(wu in AC_WIND_UNITS))errors.push("Pick a wind unit.");if(tu!=="°C"&&tu!=="°F")errors.push("Pick a temperature unit.");
  const w=num(e.windValue),g=num(e.gustValue),tmin=num(e.tempMin),tmax=num(e.tempMax);
  [[w,"Wind limit"],[g,"Gust limit"]].forEach(([v,n])=>{if(v!=null&&!(v>0))errors.push(n+" must be a number above 0.")});
  [[tmin,"Minimum temperature"],[tmax,"Maximum temperature"]].forEach(([v,n])=>{if(v!=null&&!Number.isFinite(v))errors.push(n+" must be a number.")});
  if(tmin!=null&&tmax!=null&&Number.isFinite(tmin)&&Number.isFinite(tmax)&&tmin>=tmax)errors.push("The minimum temperature must be below the maximum.");
  if(errors.length)return {ok:false,errors,profile:null};
  const lim=(key,value,unit,phase,metric)=>({key,value,unit,metric,phase,handling:"advisory",conditions:"Pilot-entered from the flight manual.",url:null});
  const limits=[];
  if(w!=null)limits.push(lim("wind",w,wu,"unspecified","Max wind (pilot-entered)"));
  if(g!=null)limits.push(Object.assign(lim("gust",g,wu,"inflight","Gust limit (pilot-entered)"),{handling:"firm"})); // Ky: a pilot-entered gust limit is firm
  if(tmin!=null)limits.push(lim("temp_min",tmin,tu,"both","Minimum flight temperature (pilot-entered)"));
  if(tmax!=null)limits.push(lim("temp_max",tmax,tu,"both","Maximum flight temperature (pilot-entered)"));
  return {ok:true,errors:[],profile:{id:e.id||null,source:"pilot",manufacturer:make,model,aircraft:make+" "+model,configuration:"Pilot-entered",
    ingress:e.hasIP?"IP rated (pilot-entered)":null,rainApproved:!!e.rainApproved,precipitation:null,caveats:null,urls:{spec:null,faa:null,extra:null},limits}};
}
// Density altitude estimate (FAA Pilot's Handbook rule of thumb): pressure altitude + 120 ft per °C above standard.
function densityAltFt(elevFt,altInHg,tempC){
  if(![elevFt,altInHg,tempC].every(v=>Number.isFinite(v)))return null;
  const pa=elevFt+(29.92-altInHg)*1000,isa=15-2*elevFt/1000;
  return pa+120*(tempC-isa);
}
// Weather sources for aircraftWx from a decoded METAR and a tafWindow() result. meta: {station, name, distMi, brg, obsAt, age:"ok"|"stale"|"old", tafIssued}
function acWxSources(metar,taf,meta){
  meta=meta||{};const out=[];
  if(metar)out.push({kind:"observed",station:meta.station||metar.station,name:meta.name||"",distMi:meta.distMi,brg:meta.brg,at:meta.obsAt||null,age:meta.age||null,
    wind:metar.wind?{spd:metar.wind.spd,gust:metar.wind.gust||null}:null,tempC:metar.temp,altInHg:metar.alt,wx:(metar.wx||[]).slice(),ltg:/\bRMK\b.*\b(LTG|TSB|TSE)/.test(metar.raw||"")});
  if(taf&&taf.groups)taf.groups.forEach(g=>out.push({kind:"forecast",station:taf.station,name:meta.name||"",distMi:meta.distMi,brg:meta.brg,at:meta.tafIssued||null,period:{head:g.head,kind:g.kind,from:g.from,to:g.to},
    wind:g.wind?{spd:g.wind.spd,gust:g.wind.gust||null}:undefined,tempC:undefined,altInHg:undefined,wx:(g.items||[]).filter(i=>i.label==="Weather"&&i.tok!=="NSW").map(i=>i.tok)}));
  return out;
}
const acSrcTxt=s=>(s.kind==="observed"?"observed at ":"forecast for ")+s.station+(s.kind==="forecast"&&s.period?" ("+(s.period.kind==="base"?"main forecast":s.period.head)+")":"");
/* Compare a profile with the weather. srcs: from acWxSources (observed and/or forecast periods for the planned window).
   opts: {groundFt, altAglFt}. Returns {items:[{metric,status,title,text,phase,src}], checked, unknown, triggered, summary}.
   status: firm (at or above a documented gust limit, or a hazard), advisory, unknown, info, ok. */
function aircraftWx(p,srcs,opts){
  opts=opts||{};srcs=(srcs||[]).filter(Boolean);
  const items=[],add=(metric,status,title,text,extra)=>items.push(Object.assign({metric,status,title,text},extra||{}));
  const pre=s=>s.kind==="observed"?"Observed":"Forecast";
  const has=(s,k)=>s[k]!==undefined; // a forecast period never carries temperature or altimeter: not evaluated, not unknown
  const windSrcs=srcs.filter(s=>has(s,"wind"));
  if(!srcs.length)add("source","unknown","Weather","Local conditions need review: no weather report or forecast is loaded, so nothing could be compared.");
  else srcs.filter(s=>s.kind==="observed").forEach(s=>add("source",s.age&&s.age!=="ok"?"unknown":"info","Weather source",
    "Observed at "+s.station+(s.name?" "+s.name:"")+(Number.isFinite(s.distMi)?", "+r1(s.distMi)+" mi from your launch point":"")+(s.at?", observed "+s.at.toISOString().slice(11,16)+"Z":"")+
    (s.age==="old"?". Over 2 hours old.":s.age==="stale"?". Over 75 minutes old.":s.age==="unknown"?". Observation time not reported.":".")+" Airport observations can differ from the launch site and flight altitude.",{src:s}));
  // --- sustained wind (rating or in-flight) ---
  const wFly=acLimit(p,"wind",["unspecified","inflight","both"]);
  const wTol=acLimit(p,"wind_launch_land",["takeoff_landing","both"])||acLimit(p,"wind",["takeoff_landing"]);
  const gLim=acLimit(p,"gust",["inflight","both","unspecified"]);
  const windRow=(metric,lim,title)=>{
    if(!lim)return;
    const kt=toKt(lim.value,lim.unit),known=windSrcs.filter(s=>s.wind&&Number.isFinite(s.wind.spd));
    if(!known.length)return add(metric,"unknown",title,"Wind not reported, so it can't be compared with the "+AC_PHASE_TXT[lim.phase]+" limit ("+fmtWindLimit(lim)+").",{phase:lim.phase,limit:lim});
    const worst=known.reduce((a,b)=>b.wind.spd>a.wind.spd?b:a);
    const over=worst.wind.spd>=kt,lab=lim.phase==="takeoff_landing"?" (takeoff and landing only)":"";
    add(metric,over?"advisory":"ok",title+lab,over?pre(worst)+" wind "+worst.wind.spd+" kt is "+(worst.wind.spd>kt?"above":"at")+" the published limit of "+fmtWindLimit(lim)+" ("+AC_PHASE_TXT[lim.phase]+"). "+(pre(worst)==="Forecast"&&worst.wind.spd>kt?"Forecast exceeds the published limit. ":"")+"Check the flight manual.":
      "Highest wind "+worst.wind.spd+" kt ("+acSrcTxt(worst)+") is below the published "+fmtWindLimit(lim)+" ("+AC_PHASE_TXT[lim.phase]+").",{phase:lim.phase,limit:lim,src:worst});
  };
  if(wFly)windRow("wind",wFly,"Wind vs aircraft");
  else add("wind","unknown","Wind vs aircraft","No published sustained-wind limit for this aircraft"+(wTol?" in flight":"")+". Unknown: check the flight manual.");
  windRow("wind_tol",wTol,"Wind at takeoff and landing");
  // --- gusts: documented gust limit = firm; otherwise shown beside the wind rating for manual review ---
  const gusts=windSrcs.filter(s=>s.wind&&s.wind.gust>0),gw=gusts.length?gusts.reduce((a,b)=>b.wind.gust>a.wind.gust?b:a):null;
  const anyWind=windSrcs.some(s=>s.wind&&Number.isFinite(s.wind.spd));
  if(gLim){const kt=toKt(gLim.value,gLim.unit);
    if(!anyWind)add("gust","unknown","Gusts vs aircraft","Wind not reported, so gusts can't be compared with the gust limit ("+fmtWindLimit(gLim)+").",{limit:gLim});
    else if(!gw)add("gust","ok","Gusts vs aircraft","No gusts reported. Gust limit "+fmtWindLimit(gLim)+".",{limit:gLim});
    else{const over=gw.wind.gust>=kt;add("gust",over?"firm":"ok","Gusts vs aircraft",over?pre(gw)+" gusts "+gw.wind.gust+" kt are "+(gw.wind.gust>kt?"above":"at")+" the "+(p.source==="pilot"?"pilot-entered":"published")+" gust limit of "+fmtWindLimit(gLim)+". "+(pre(gw)==="Forecast"&&gw.wind.gust>kt?"Forecast exceeds the published limit. ":"")+"Check the flight manual.":
      "Highest gust "+gw.wind.gust+" kt ("+acSrcTxt(gw)+") is below the gust limit of "+fmtWindLimit(gLim)+".",{limit:gLim,src:gw})}}
  else{const rating=wFly||wTol;
    if(!anyWind)add("gust","unknown","Gusts vs aircraft","Wind not reported, so gusts are unknown.");
    else if(!gw)add("gust","ok","Gusts vs aircraft","No gusts reported."+(rating?"":" This aircraft has no published gust limit."));
    else if(!rating)add("gust","unknown","Gusts vs aircraft",pre(gw)+" gusts "+gw.wind.gust+" kt. This aircraft has no published wind or gust limit to compare. Check the flight manual.",{src:gw});
    else add("gust","advisory","Gusts vs aircraft","Gusts "+gw.wind.gust+" kt vs rated "+fmtWindLimit(rating)+" ("+AC_PHASE_TXT[rating.phase]+"). The rating is not a gust limit: review it against the flight manual.",{limit:rating,src:gw,phase:rating.phase});}
  // --- temperature (observed only; forecasts carry none) ---
  const tSrcs=srcs.filter(s=>has(s,"tempC")),tMin=acLimit(p,"temp_min"),tMax=acLimit(p,"temp_max");
  const tKnown=tSrcs.filter(s=>Number.isFinite(s.tempC));
  if(!tMin&&!tMax)add("temp","unknown","Temperature vs aircraft","No published flight temperature range for this aircraft. Unknown: check the flight manual.");
  else if(!tKnown.length)add("temp","unknown","Temperature vs aircraft","Air temperature not reported, so it can't be compared with the published range.");
  else{const s=tKnown[0],t=s.tempC,lo=tMin?toC(tMin.value,tMin.unit):null,hi=tMax?toC(tMax.value,tMax.unit):null;
    const rng=(lo!=null?fmtC(lo):"unknown")+" to "+(hi!=null?fmtC(hi):"unknown");
    const out=(lo!=null&&t<lo)||(hi!=null&&t>hi);
    add("temp",out?"advisory":(lo==null||hi==null)?"unknown":"ok","Temperature vs aircraft",out?pre(s)+" temperature "+fmtC(t)+" is outside the published flight range ("+rng+"). Check the flight manual.":
      pre(s)+" temperature "+fmtC(t)+" is inside the published flight range ("+rng+")."+(lo==null||hi==null?" One end of the range is unknown.":""),{src:s});}
  if(tMin||tMax)add("battery","info","Battery and charging","Battery and charging temperature limits can be narrower than the flight range. Check the flight manual.");
  // --- density altitude (only where a ceiling is published) ---
  const da=acLimit(p,"density_alt_max");
  if(da){const s=tSrcs.find(x=>Number.isFinite(x.tempC)&&Number.isFinite(x.altInHg)),elev=Number.isFinite(opts.groundFt)?opts.groundFt+(Number.isFinite(opts.altAglFt)?opts.altAglFt:0):null;
    const d=s&&elev!=null?densityAltFt(elev,s.altInHg,s.tempC):null,limFt=da.value/M_FT;
    if(d==null)add("da","unknown","Density altitude","Can't estimate density altitude (needs ground elevation, temperature and altimeter). Published ceiling "+Math.round(limFt).toLocaleString()+" ft ("+da.value+" m).",{limit:da});
    else add("da",d>=limFt?"advisory":"ok","Density altitude","Estimated density altitude about "+Math.round(d).toLocaleString()+" ft at "+Math.round(elev).toLocaleString()+" ft MSL"+(d>=limFt?", at or above":", below")+" the published ceiling of "+Math.round(limFt).toLocaleString()+" ft ("+da.value+" m). Estimate from the airport temperature and altimeter."+(d>=limFt?" Check the flight manual.":""),{limit:da,src:s,daFt:d});}
  // --- flight over people chart end points (Skydio X10 parachute) ---
  const oop=(p&&p.limits||[]).filter(l=>l.key==="oop_wind");
  if(oop.length){const cats=[...new Set(oop.map(l=>l.oopCategory))].sort();
    const txt=cats.map(c=>{const ls=oop.filter(l=>l.oopCategory===c),sl=ls.find(l=>l.chartPoint==="sea_level"),hi=ls.find(l=>l.chartPoint==="da_15000ft");
      return "Category "+c+": "+(sl?fmtWindLimit(sl)+" at sea level":"")+(sl&&hi?" down to ":"")+(hi?fmtWindLimit(hi)+" at 15,000 ft density altitude":"")}).join("; ");
    const ws=windSrcs.filter(s=>s.wind&&Number.isFinite(s.wind.spd)),wmax=ws.length?Math.max(...ws.map(s=>s.wind.spd)):null,low=Math.min(...oop.map(l=>toKt(l.value,l.unit)));
    const reach=wmax!=null&&wmax>=low;
    add("oop",reach?"advisory":"info","Flight over people (parachute)",(reach?"Wind "+wmax+" kt is at or above at least one chart end point. ":"")+"If you fly over people: "+txt+". These are only the end points: use the parachute manual chart for the actual density altitude.");}
  // --- precipitation ---
  const wxAll=srcs.filter(s=>Array.isArray(s.wx));
  const wet=wxAll.map(s=>({s,codes:s.wx.filter(c=>AC_WET.test(c))})).find(x=>x.codes.length);
  if(!wxAll.length)add("rain","unknown","Precipitation vs aircraft","No weather report, so precipitation is unknown.");
  else if(!wet)add("rain","ok","Precipitation vs aircraft","No precipitation reported.");
  else{const wt=wet.codes.map(c=>decWx(c)||c).join(", ").toLowerCase(),w=wt[0].toUpperCase()+wt.slice(1)+" ("+acSrcTxt(wet.s)+"). ";
    if(p.rainApproved)add("rain","advisory","Precipitation vs aircraft",w+"You marked this aircraft approved for rain per its flight manual. Check the flight manual limits.",{src:wet.s});
    else if(p.ingress)add("rain","advisory","Precipitation vs aircraft",w+"Water-resistant ("+p.ingress+"). Check the flight manual for precipitation limits.",{src:wet.s});
    else add("rain","firm","Precipitation vs aircraft",w+"Not rated for precipitation. Avoid."+(p.precipitation?" Manufacturer note: "+p.precipitation+".":""),{src:wet.s});}
  // --- hazards for any aircraft ---
  srcs.forEach(s=>{(s.wx||[]).forEach(c=>AC_SEVERE.forEach(h=>{if(h.re.test(c)&&!items.some(i=>i.metric==="severe"&&i.title===h.t))add("severe","firm",h.t,(x=>x[0].toUpperCase()+x.slice(1))((decWx(c)||c).toLowerCase())+" ("+acSrcTxt(s)+"). Avoid flying in it with any aircraft.",{src:s})}));
    if(s.ltg&&!items.some(i=>i.title==="Lightning"))add("severe","firm","Lightning","Lightning or thunderstorm noted in the "+acSrcTxt(s)+" remarks. Avoid flying in it with any aircraft.",{src:s})});
  const NAMES={wind:"wind",wind_tol:"takeoff and landing wind",gust:"gusts",temp:"temperature",da:"density altitude",rain:"precipitation"};
  const checked=[...new Set(items.filter(i=>NAMES[i.metric]&&i.status!=="unknown").map(i=>NAMES[i.metric]))];
  const unknown=[...new Set(items.filter(i=>NAMES[i.metric]&&i.status==="unknown").map(i=>NAMES[i.metric]))];
  const triggered=items.filter(i=>i.status==="firm"||i.status==="advisory");
  const summary=triggered.length?triggered.length+" item"+(triggered.length>1?"s":"")+" to review":!checked.length?"Nothing could be evaluated"+(unknown.length?". Unknown: "+listAnd(unknown):"")+".":"No evaluated threshold triggered"+(checked.length?". Checked: "+listAnd(checked):"")+(unknown.length?". Unknown: "+listAnd(unknown):"")+".";
  items.sort((a,b)=>AC_RANK[b.status]-AC_RANK[a.status]);
  return {items,checked,unknown,triggered:triggered.length,worst:items.length?items[0].status:"unknown",summary};
}

/* ---- Flight area (Ky's brief "Draw flight area", 2026-12-05) ----
   Saved on each flight as flight.area = {version, id, type, verts:[[lat,lon],...] | center:{lat,lon}+radiusM, createdAt, updatedAt}.
   Geometry: distances use the haversine great-circle formula (Earth radius 6,371,008.8 m); areas, corners and overlap tests use a
   local flat projection centered on the area (east and north in meters, x scaled by cos(latitude)). For areas a few miles
   across the error is far below 0.1%. Area checks are advice only: they never change the go / no-go status. */
const FA_VERSION=1,FA_TYPES=["circle","square","rectangle","octagon","polygon"],FA_R=6371008.8,FA_FT=0.3048,FA_ACRE_M2=4046.8564224,FA_SQFT_M2=0.09290304;
const FA_WARN_ACRES=640,FA_WARN_MI=1,FA_CIRCLE_PTS=32;
const faRad=d=>d*Math.PI/180;
function faDistM(a,b){const dLat=faRad(b[0]-a[0]),dLon=faRad(b[1]-a[1]),s=Math.sin(dLat/2)**2+Math.cos(faRad(a[0]))*Math.cos(faRad(b[0]))*Math.sin(dLon/2)**2;return 2*FA_R*Math.asin(Math.min(1,Math.sqrt(s)))}
function faProj(lat0,lon0){const k=Math.cos(faRad(lat0)),m=Math.PI/180*FA_R;return {fwd:(lat,lon)=>[(lon-lon0)*m*k,(lat-lat0)*m],inv:(x,y)=>[lat0+y/m,lon0+x/(m*k)]}}
function faId(){return "a-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8)}
function faMean(v){let a=0,b=0;v.forEach(p=>{a+=p[0];b+=p[1]});return [a/v.length,b/v.length]}
// Destination point from a start, a distance (m) and a bearing (deg), on the sphere.
function faDest(lat,lon,distM,brgDeg){const d=distM/FA_R,t=faRad(brgDeg),p1=faRad(lat),l1=faRad(lon);
  const p2=Math.asin(Math.sin(p1)*Math.cos(d)+Math.cos(p1)*Math.sin(d)*Math.cos(t)),l2=l1+Math.atan2(Math.sin(t)*Math.sin(d)*Math.cos(p1),Math.cos(d)-Math.sin(p1)*Math.sin(p2));
  return [p2*180/Math.PI,((l2*180/Math.PI+540)%360)-180]}
function faCirclePts(c,radiusM,n){n=n||FA_CIRCLE_PTS;const out=[];for(let i=0;i<n;i++)out.push(faDest(c.lat,c.lon,radiusM,i*360/n));return out}
// Regular shapes from a center and a center-to-corner distance (m); rot = degrees clockwise from north.
function faRegular(c,distM,sides,rot){const out=[],off=sides===4?45:180/sides;for(let i=0;i<sides;i++)out.push(faDest(c.lat,c.lon,distM,off+(rot||0)+i*360/sides));return out}
// Rectangle from two opposite corners, sides north-south and east-west.
function faRectangle(a,b){const P=faProj((a[0]+b[0])/2,(a[1]+b[1])/2),A=P.fwd(a[0],a[1]),B=P.fwd(b[0],b[1]);
  return [P.inv(Math.min(A[0],B[0]),Math.max(A[1],B[1])),P.inv(Math.max(A[0],B[0]),Math.max(A[1],B[1])),P.inv(Math.max(A[0],B[0]),Math.min(A[1],B[1])),P.inv(Math.min(A[0],B[0]),Math.min(A[1],B[1]))]}
function faRotate(verts,deg,center){const c=center||faMean(verts),P=faProj(c[0],c[1]),t=-faRad(deg),co=Math.cos(t),si=Math.sin(t);
  return verts.map(v=>{const [x,y]=P.fwd(v[0],v[1]);return P.inv(x*co-y*si,x*si+y*co)})}
function faMove(verts,dLat,dLon){return verts.map(v=>[v[0]+dLat,v[1]+dLon])}
// The boundary as [lat,lon] points (circle -> 32-point polygon). Not closed.
function faRing(area){if(!area)return [];if(area.type==="circle")return faCirclePts(area.center,area.radiusM);return (area.verts||[]).map(v=>[v[0],v[1]])}
function faCenter(area){if(!area)return null;if(area.type==="circle")return [area.center.lat,area.center.lon];
  const v=area.verts||[];if(v.length<3)return v.length?faMean(v):null;
  const c0=faMean(v),P=faProj(c0[0],c0[1]),q=v.map(p=>P.fwd(p[0],p[1]));let A=0,cx=0,cy=0;
  for(let i=0;i<q.length;i++){const [x1,y1]=q[i],[x2,y2]=q[(i+1)%q.length],f=x1*y2-x2*y1;A+=f;cx+=(x1+x2)*f;cy+=(y1+y2)*f}
  if(Math.abs(A)<1e-9)return c0;return P.inv(cx/(3*A),cy/(3*A))}
function faSegX(p1,p2,p3,p4){const d=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const d1=d(p3,p4,p1),d2=d(p3,p4,p2),d3=d(p1,p2,p3),d4=d(p1,p2,p4);
  if(((d1>0&&d2<0)||(d1<0&&d2>0))&&((d3>0&&d4<0)||(d3<0&&d4>0)))return true;
  const on=(a,b,c)=>Math.min(a[0],b[0])<=c[0]+1e-9&&c[0]<=Math.max(a[0],b[0])+1e-9&&Math.min(a[1],b[1])<=c[1]+1e-9&&c[1]<=Math.max(a[1],b[1])+1e-9;
  return (Math.abs(d1)<1e-9&&on(p3,p4,p1))||(Math.abs(d2)<1e-9&&on(p3,p4,p2))||(Math.abs(d3)<1e-9&&on(p1,p2,p3))||(Math.abs(d4)<1e-9&&on(p1,p2,p4))}
function faSelfIntersects(verts){const n=verts.length;if(n<4)return false;const c=faMean(verts),P=faProj(c[0],c[1]),q=verts.map(v=>P.fwd(v[0],v[1]));
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){if(j===i+1||(i===0&&j===n-1))continue;if(faSegX(q[i],q[(i+1)%n],q[j],q[(j+1)%n]))return true}return false}
function faValidate(area){
  if(!area)return {ok:false,errors:["No flight area drawn."]};const e=[];
  if(!FA_TYPES.includes(area.type))e.push("Unknown shape.");
  if(area.type==="circle"){const c=area.center;if(!c||!Number.isFinite(c.lat)||!Number.isFinite(c.lon))e.push("The circle has no center.");if(!(area.radiusM>0))e.push("The circle needs a radius above 0 ft.")}
  else{const v=area.verts||[];if(v.some(p=>!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])))e.push("A corner has a bad coordinate.");
    else if(v.length<3)e.push("The area needs at least 3 corners.");else if(faSelfIntersects(v))e.push("The edges cross each other. Move a corner so the outline doesn't cross itself.")}
  return {ok:!e.length,errors:e}}
function faMetrics(area){
  if(!area)return null;const ring=faRing(area),c=faCenter(area);if(!c||ring.length<3)return {ring,center:c,areaM2:0,acres:0,sqft:0,perimM:0,perimFt:0,corners:ring.length,radiusFt:null};
  let areaM2,perimM;
  if(area.type==="circle"){areaM2=Math.PI*area.radiusM**2;perimM=2*Math.PI*area.radiusM}
  else{const P=faProj(c[0],c[1]),q=ring.map(v=>P.fwd(v[0],v[1]));let A=0;for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length];A+=a[0]*b[1]-b[0]*a[1]}areaM2=Math.abs(A)/2;
    perimM=0;for(let i=0;i<ring.length;i++)perimM+=faDistM(ring[i],ring[(i+1)%ring.length])}
  return {ring,center:c,areaM2,acres:areaM2/FA_ACRE_M2,sqft:areaM2/FA_SQFT_M2,perimM,perimFt:perimM/FA_FT,corners:area.type==="circle"?0:ring.length,radiusFt:area.type==="circle"?area.radiusM/FA_FT:null}}
function faPtInRing(q,x,y){let ins=false;for(let i=0,j=q.length-1;i<q.length;j=i++){const [xi,yi]=q[i],[xj,yj]=q[j];if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))ins=!ins}return ins}
function faContains(area,lat,lon){if(!area)return false;if(area.type==="circle")return faDistM([area.center.lat,area.center.lon],[lat,lon])<=area.radiusM;
  const v=area.verts||[];if(v.length<3)return false;const P=faProj(lat,lon);return faPtInRing(v.map(p=>P.fwd(p[0],p[1])),0,0)}
// Do two outlines ([lat,lon] rings) overlap? Projected around the first one's center.
function faRingsOverlap(a,b){if(a.length<3||b.length<3)return false;const c=faMean(a),P=faProj(c[0],c[1]),A=a.map(v=>P.fwd(v[0],v[1])),B=b.map(v=>P.fwd(v[0],v[1]));
  if(A.some(p=>faPtInRing(B,p[0],p[1]))||B.some(p=>faPtInRing(A,p[0],p[1])))return true;
  for(let i=0;i<A.length;i++)for(let j=0;j<B.length;j++)if(faSegX(A[i],A[(i+1)%A.length],B[j],B[(j+1)%B.length]))return true;return false}
// Grid squares (1/cell degree, keys "x,y" like the saved FAA data) that the area touches.
function faCells(area,cell){cell=cell||120;const ring=faRing(area);if(ring.length<3)return [];
  let s=90,n=-90,w=180,e=-180;ring.forEach(v=>{s=Math.min(s,v[0]);n=Math.max(n,v[0]);w=Math.min(w,v[1]);e=Math.max(e,v[1])});
  const out=[];for(let x=Math.floor(w*cell);x<=Math.floor(e*cell);x++)for(let y=Math.floor(s*cell);y<=Math.floor(n*cell);y++){
    if(out.length>=2500)return out;const sq=[[y/cell,x/cell],[(y+1)/cell,x/cell],[(y+1)/cell,(x+1)/cell],[y/cell,(x+1)/cell]];if(faRingsOverlap(ring,sq))out.push(x+","+y)}
  return out}
// The farthest point of the area from a spot, in meters.
function faFarthestM(area,lat,lon){const r=faRing(area);return r.reduce((m,v)=>Math.max(m,faDistM([lat,lon],v)),0)}
// Size warning: over 640 acres, or any part over 1 mile from the launch point.
function faWarnings(area,launch){const m=faMetrics(area),w=[];if(!m||!m.areaM2)return w;
  if(m.acres>FA_WARN_ACRES)w.push("This area is "+Math.round(m.acres).toLocaleString()+" acres, more than one square mile ("+FA_WARN_ACRES+" acres). That is unusually large for a small drone: you need to keep it in sight the whole time.");
  if(launch){const far=faFarthestM(area,launch.lat,launch.lon)/1609.344;if(far>FA_WARN_MI)w.push("Part of the area is "+far.toFixed(1)+" mi from the launch point. Beyond about "+FA_WARN_MI+" mi it is hard to keep a small drone in sight.")}
  return w}
/* The three area checks (advice only). inp = {tfrs:[{name,ring:[[lat,lon]..],active}], tfrState, tfrRadiusMi, cellCeil:fn(key)->{k:"ok",ceil}|{k:"nogrid"}|{k:"outside"},
   gridSource, controlled, obstacles:[{lat,lon,agl,type}], obsState, obsRadiusMi, launch:{lat,lon}}. Returns {list:[{id,k:"ok"|"note"|"unk",title,txt}], suggestFt}. */
function faChecks(area,inp){
  const out=[],v=faValidate(area);if(!v.ok)return {list:[],suggestFt:null};
  const ring=faRing(area),L=inp.launch,far=L?faFarthestM(area,L.lat,L.lon)/1609.344:0;
  // TFRs
  if(inp.tfrState!=="live")out.push({id:"tfr",k:"unk",title:"TFRs",txt:"Not checked: the FAA TFR list isn't loaded."});
  else{const hits=(inp.tfrs||[]).filter(t=>t.ring&&t.ring.length>2&&faRingsOverlap(ring,t.ring)),beyond=inp.tfrRadiusMi&&far>inp.tfrRadiusMi;
    if(hits.length){const names=[...new Set(hits.map(t=>t.name+(t.active===false?" (not active during your flight)":"")))];out.push({id:"tfr",k:"note",title:"TFRs",txt:"The area overlaps "+(names.length===1?"a TFR: ":names.length+" TFRs: ")+names.join("; ")+"."})}
    else out.push({id:"tfr",k:beyond?"unk":"ok",title:"TFRs",txt:"No TFR overlaps the area."+(beyond?" Only checked within "+inp.tfrRadiusMi+" mi of the launch point; part of the area is beyond that.":"")})}
  // Ceiling grid
  let suggestFt=null;const cells=faCells(area,120);
  if(!inp.cellCeil)out.push({id:"ceil",k:"unk",title:"Lowest LAANC ceiling",txt:"Not checked: the saved FAA ceiling grid isn't loaded."});
  else{const vals=[],none=[],outside=[];cells.forEach(k=>{const r=inp.cellCeil(k);if(!r||r.k==="outside")outside.push(k);else if(r.k==="ok")vals.push(r.ceil);else none.push(k)});
    const src=inp.gridSource?" Source: "+inp.gridSource+".":"";
    if(!vals.length&&!none.length)out.push({id:"ceil",k:"unk",title:"Lowest LAANC ceiling",txt:"Not checked: no live or saved FAA grid data for this area."});
    else if(!vals.length){suggestFt=inp.controlled?null:400;out.push({id:"ceil",k:inp.controlled?"note":"ok",title:"Lowest LAANC ceiling",txt:inp.controlled?"No LAANC grid squares under the area, but the launch point is in controlled airspace: LAANC can't approve it automatically. Check the FAA UAS Facility Map.":"No LAANC grid under the area (outside the airport grids), so the Part 107 limit of 400 ft AGL applies."+src})}
    else{const lo=Math.min(...vals),hi=Math.max(...vals);suggestFt=Math.max(0,Math.min(400,lo));
      const parts=[cells.length+" grid square"+(cells.length===1?"":"s")+" touched"+(hi!==lo?", ceilings "+lo+" to "+hi+" ft":", all "+lo+" ft")];
      if(none.length)parts.push(none.length+" with no grid");if(outside.length)parts.push(outside.length+" not checked (no FAA data), so a lower ceiling there can't be ruled out");
      out.push({id:"ceil",k:lo<=0?"note":outside.length?"unk":"ok",title:"Lowest LAANC ceiling",ft:lo,txt:(lo<=0?"0 ft: part of the area has no automatic LAANC (further coordination needed). ":"Up to "+lo+" ft AGL for the whole area. ")+parts.join(", ")+"."+src})}}
  // Obstacles
  if(inp.obsState!=="live")out.push({id:"obs",k:"unk",title:"Obstacles",txt:inp.obsState==="outside"?"Not checked: outside SkyClear's obstacle data.":"Not checked: the FAA obstacle file isn't loaded."});
  else{const ins=(inp.obstacles||[]).filter(o=>faContains(area,o.lat,o.lon)),beyond=inp.obsRadiusMi&&far>inp.obsRadiusMi,lim=beyond?" Only checked within "+inp.obsRadiusMi+" mi of the launch point.":"";
    if(!ins.length)out.push({id:"obs",k:beyond?"unk":"ok",title:"Obstacles",txt:"None in the FAA obstacle file inside the area."+lim});
    else{const t=ins.reduce((a,o)=>o.agl>a.agl?o:a,ins[0]);out.push({id:"obs",k:"note",title:"Obstacles",count:ins.length,tallest:t.agl,txt:ins.length+" inside the area; the tallest is a "+t.agl+" ft AGL "+String(t.type||"obstacle").toLowerCase()+"."+lim})}}
  return {list:out,suggestFt}}
function faGeoJSON(area,props){const ring=faRing(area).map(v=>[+v[1].toFixed(7),+v[0].toFixed(7)]);if(ring.length)ring.push(ring[0].slice());
  const c=faCenter(area);return {type:"Feature",properties:Object.assign({app:"SkyClear",shape:area.type,center:c?[+c[1].toFixed(7),+c[0].toFixed(7)]:null},area.type==="circle"?{radius_ft:Math.round(area.radiusM/FA_FT)}:{},props||{}),geometry:{type:"Polygon",coordinates:[ring]}}}
function faShapeName(t){return {circle:"Circle",square:"Square",rectangle:"Rectangle",octagon:"Octagon",polygon:"Polygon"}[t]||"Area"}
function faFmtArea(m){return m.acres>=10?Math.round(m.acres).toLocaleString()+" acres":m.acres.toFixed(2)+" acres"}
function faFmtLen(ft){return ft>=5280?(ft/5280).toFixed(2)+" mi":Math.round(ft).toLocaleString()+" ft"}
function faCoordsText(area){const m=faMetrics(area);if(!m||!m.center)return "";const c=m.center,L=[];
  L.push("SkyClear flight area: "+faShapeName(area.type)+(area.type==="circle"?", radius "+Math.round(m.radiusFt).toLocaleString()+" ft":", "+m.corners+" corners"));
  L.push("Center: "+c[0].toFixed(6)+", "+c[1].toFixed(6));L.push("Area: "+faFmtArea(m)+" ("+Math.round(m.sqft).toLocaleString()+" sq ft), perimeter "+faFmtLen(m.perimFt));
  L.push(area.type==="circle"?"Boundary ("+m.ring.length+" points):":"Corners:");m.ring.forEach((v,i)=>L.push((i+1)+". "+v[0].toFixed(6)+", "+v[1].toFixed(6)));return L.join("\n")}
// The flight area as one sentence for the Pre-flight record summary (no line breaks): circle = center + radius, other shapes = every corner.
function faAirhubText(area){if(!area||!faValidate(area).ok)return "";const m=faMetrics(area);if(!m||!m.center)return "";const p=v=>v[0].toFixed(6)+", "+v[1].toFixed(6);
  const size=faFmtArea(m)+", perimeter "+faFmtLen(m.perimFt);
  return area.type==="circle"?"FLIGHT AREA: circle, radius "+Math.round(m.radiusFt).toLocaleString("en-US")+" ft ("+size+"), center "+p(m.center)
   :"FLIGHT AREA: "+faShapeName(area.type).toLowerCase()+", "+m.corners+" corners ("+size+"), corners "+m.ring.map(p).join("; ")}
function faSummary(area){const m=faMetrics(area);if(!m||!m.center)return "";return faShapeName(area.type)+(area.type==="circle"?", radius "+Math.round(m.radiusFt).toLocaleString()+" ft":", "+m.corners+" corners")+", "+faFmtArea(m)+", center "+m.center[0].toFixed(5)+", "+m.center[1].toFixed(5)}
// Clean an area read from storage; anything malformed is dropped (null), never thrown.
function faParse(a){if(!a||typeof a!=="object"||a.version!==FA_VERSION||!FA_TYPES.includes(a.type))return null;
  const now=new Date().toISOString(),base={version:FA_VERSION,id:typeof a.id==="string"?a.id:faId(),type:a.type,createdAt:a.createdAt||now,updatedAt:a.updatedAt||a.createdAt||now};
  if(a.type==="circle"){const c=a.center;if(!c||!Number.isFinite(c.lat)||!Number.isFinite(c.lon)||!(a.radiusM>0))return null;return Object.assign(base,{center:{lat:c.lat,lon:c.lon},radiusM:+a.radiusM})}
  if(!Array.isArray(a.verts)||a.verts.some(p=>!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])))return null;
  return Object.assign(base,{verts:a.verts.map(p=>[+p[0],+p[1]])})}
function faNew(type,geo,now){const t=(now||new Date()).toISOString();return faParse(Object.assign({version:FA_VERSION,id:faId(),type,createdAt:t,updatedAt:t},geo))}


/* ---- Review fix 2: the lowest LAANC ceiling across the drawn area ----
   One grid square: live = undefined (no live answer for the area), null (live answered: no cell here) or {ft};
   saved = {k:"ok",ceil}|{k:"nogrid"}|{k:"outside"}|null. Same rule as ceilState: the lower value wins. */
function cellCeil(live,saved){
  const sv=saved&&saved.k==="ok"&&Number.isFinite(saved.ceil)?saved.ceil:null;
  if(live&&Number.isFinite(live.ft)){if(sv!=null&&sv<live.ft)return {k:"ok",ft:sv,src:"saved-lower",live:live.ft,saved:sv};return {k:"ok",ft:live.ft,src:"live",saved:sv}}
  if(live===null)return sv!=null?{k:"ok",ft:sv,src:"saved",live:null,saved:sv}:{k:"nogrid",ft:null,src:"live"};
  if(sv!=null)return {k:"ok",ft:sv,src:"saved",saved:sv};
  if(saved&&saved.k==="nogrid")return {k:"nogrid",ft:null,src:"saved"};
  return {k:"unk",ft:null,src:null};
}
/* cells = [{key,k,ft,src}] (from cellCeil), launch = the launch point's ceiling {k,ft,src} (ceilState).
   The applicable ceiling is the MINIMUM over the area's squares and the launch point. Any square or a launch point
   that couldn't be checked makes the whole answer "unk" (amber), with the lowest value that WAS found kept as lowestKnown.
   A controlled launch point with no grid stays "nogrid" (stricter). Returns {k, ft, n, unknown, nogrid, lowestKeys, lowestKnown, saved}. */
function areaCeil(cells,launch){
  launch=launch||{};cells=cells||[];
  const known=cells.filter(c=>c.k==="ok"&&Number.isFinite(c.ft)),unk=cells.filter(c=>c.k==="unk"),nog=cells.filter(c=>c.k==="nogrid");
  const vals=known.map(c=>c.ft);if(Number.isFinite(launch.ft))vals.push(launch.ft);
  const lo=vals.length?Math.min(...vals):null;
  const r={n:cells.length,unknown:unk.length,nogrid:nog.length,lowestKeys:known.filter(c=>c.ft===lo).map(c=>c.key),lowestKnown:lo,launchFt:Number.isFinite(launch.ft)?launch.ft:null,
    saved:known.some(c=>c.src!=="live")||(launch.src&&launch.src!=="live")||false};
  const launchUnk=!Number.isFinite(launch.ft)&&launch.k!=="nogrid";
  if(unk.length||launchUnk)return Object.assign(r,{k:"unk",ft:null});
  if(launch.k==="nogrid")return Object.assign(r,{k:"nogrid",ft:null});
  if(lo==null)return Object.assign(r,{k:"unk",ft:null});
  return Object.assign(r,{k:lo<=0?"zero":"ok",ft:Math.min(400,Math.max(0,lo))});
}
// "Lowest ceiling 100 ft AGL (4 cells)" and its variants, for the request row and the area section.
function areaCeilTxt(r){if(!r)return "";const cells=r.n+" cell"+(r.n===1?"":"s");
  if(r.k==="unk")return "Ceiling unknown: "+(r.unknown?r.unknown+" of "+cells+" not checked":"the launch point isn't checked")+(r.lowestKnown!=null?" (lowest found "+r.lowestKnown+" ft AGL)":"");
  if(r.k==="nogrid")return "No LAANC grid at the launch point (controlled airspace)"+(r.lowestKnown!=null?"; lowest in the area "+r.lowestKnown+" ft AGL ("+cells+")":"");
  return "Lowest ceiling "+r.ft+" ft AGL ("+cells+")"+(r.k==="zero"?": no automatic LAANC in part of the area":"");
}
/* ---- Review fix 6: GPS accuracy ----
   GPS_WARN_M = 30 m (Ky, 2026-12-08: also the Pre-flight GPS caution threshold). gpsAccWarn: the amber note next to the launch point.
   nearCellEdges: the LAANC grid cells (1/120 degree, keys like the saved data) whose edge is within the accuracy radius:
   [{key, dir:"N"|"S"|"E"|"W"|"NE"|..., distM}], nearest first. */
const GPS_WARN_M=30;
function gpsAccWarn(acc){if(!Number.isFinite(acc)||acc<=GPS_WARN_M)return null;const n=Math.round(acc);return {acc:n,txt:"Location accuracy is ±"+n+" m. Confirm or drag the pin."}}
function nearCellEdges(lat,lon,acc){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||!(acc>0))return [];
  const x=Math.floor(lon*120),y=Math.floor(lat*120),mLat=111320,mLon=111320*Math.cos(lat*Math.PI/180);
  const dW=(lon-x/120)*mLon,dE=((x+1)/120-lon)*mLon,dS=(lat-y/120)*mLat,dN=((y+1)/120-lat)*mLat,out=[];
  const ns=dN<=acc?["N",1,dN]:dS<=acc?["S",-1,dS]:null,ew=dE<=acc?["E",1,dE]:dW<=acc?["W",-1,dW]:null;
  if(ns)out.push({key:x+","+(y+ns[1]),dir:ns[0],distM:Math.round(ns[2])});
  if(ew)out.push({key:(x+ew[1])+","+y,dir:ew[0],distM:Math.round(ew[2])});
  if(ns&&ew&&Math.hypot(ns[2],ew[2])<=acc)out.push({key:(x+ew[1])+","+(y+ns[1]),dir:ns[0]+ew[0],distM:Math.round(Math.hypot(ns[2],ew[2]))});
  return out.sort((a,b)=>a.distM-b.distM)}
/* ---- Review fix 5: ground elevation is "Unknown", never 0 ----
   parseElev reads the USGS EPQS answer: a missing, empty, non-numeric or no-data (-1000000) value is null, never 0.
   elevView: {ft, at, err} -> {k:"ok"|"unk"|"loading", ft, txt}. mslTxt: AGL + ground, or "MSL unavailable". */
function parseElev(j){const v=j?.value;if(typeof v!=="number"&&(typeof v!=="string"||!v.trim()))return null;const n=Number(v);return Number.isFinite(n)&&n>-500&&n<30000?n:null}
function elevView(e){e=e||{};if(Number.isFinite(e.ft))return {k:"ok",ft:e.ft,txt:e.ft+" ft MSL"};if(e.err)return {k:"unk",ft:null,txt:"Unknown",why:"The ground elevation lookup failed ("+e.err+")."};return {k:"loading",ft:null,txt:"Loading…"}}
function mslTxt(agl,ground){return Number.isFinite(agl)&&Number.isFinite(ground)?(ground+agl)+" ft MSL":"MSL unavailable"}
/* ---- Review fix 4: planned start ----
   The default start is the next quarter hour in the device's local time (always in the future). A start more than a minute
   in the past is an error everywhere it can be typed (LAANC request, Flights panel) and in the to-do list. */
function nextQuarter(now){const d=new Date((now||new Date()).getTime());d.setSeconds(0,0);d.setMinutes(Math.floor(d.getMinutes()/15)*15+15);return d}
function startCheck(start,now){now=now||new Date();
  if(!(start instanceof Date)||isNaN(start))return {k:"none",txt:""};
  const min=Math.round((now.getTime()-start.getTime())/60000);
  if(start.getTime()<now.getTime()-60000)return {k:"past",min,txt:"This start time is in the past ("+(min<90?min+" min":min<2880?Math.round(min/60)+" h":Math.round(min/1440)+" days")+" ago). Pick a time from now on."};
  if(start.getTime()>now.getTime()+90*86400000)return {k:"far",txt:"LAANC requests can be made up to 90 days ahead."};
  return {k:"ok",txt:""};
}
// "PST (America/Los_Angeles)": the device time zone the planned start is read in.
function tzLabel(d){d=d||new Date();let ab="",zone="";
  try{ab=(new Intl.DateTimeFormat("en-US",{timeZoneName:"short"}).formatToParts(d).find(p=>p.type==="timeZoneName")||{}).value||""}catch(e){}
  try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(e){}
  if(!ab){const o=-d.getTimezoneOffset(),h=Math.floor(Math.abs(o)/60),m=Math.abs(o)%60;ab="UTC"+(o<0?"-":"+")+String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")}
  return ab+(zone&&zone!==ab?" ("+zone+")":"")}
/* ---- Review fix 3: the map's altitude after a shape edit ----
   cur = the requested altitude ("" = default), src = "map" | "user" | "", mapVal = the area's lowest ceiling (null = none usable),
   declined = "from|to" the pilot already said Keep to. Returns {action:"none"|"set"|"ask", value}. */
function altSyncDecision(cur,src,mapVal,declined){
  if(mapVal==null||!(mapVal>0)||cur===""||cur==null||+cur===mapVal)return {action:"none"};
  if(src==="map")return {action:"set",value:mapVal};
  if(declined===(+cur)+"|"+mapVal)return {action:"none"};
  return {action:"ask",from:+cur,value:mapVal};
}
/* ---- Review fix 1: requested altitude vs the LAANC grid ceiling ----
   ceil = {k, ft} (k as in ceilState: ok, saved, zero, nogrid, unk, checking). Returns
   {k:"none"|"ok"|"over"|"unk"|"nogrid", alt, ft, txt}. Unknown never passes: it is "unk" (amber), not "ok". */
function altCeilState(alt,ceil){
  alt=Number(alt);const c=ceil||{};
  if(!(alt>0))return {k:"none",txt:""};
  if(c.ft==null||!Number.isFinite(c.ft)){
    if(c.k==="nogrid")return {k:"nogrid",alt,ft:null,txt:"No LAANC grid here: LAANC can't auto-approve any altitude at this spot. Use an FAA DroneZone authorization."};
    return {k:"unk",alt,ft:null,txt:"Ceiling unknown. SkyClear couldn't confirm the facility map ceiling, so it can't tell whether "+alt+" ft can be auto-approved. Check the FAA UAS Facility Map or your LAANC app."};
  }
  if(alt>c.ft)return {k:"over",alt,ft:c.ft,txt:"Requested "+alt+" ft exceeds the facility map ceiling of "+c.ft+" ft. LAANC will likely not auto-approve."};
  return {k:"ok",alt,ft:c.ft,txt:"Requested "+alt+" ft is at or below the facility map ceiling of "+c.ft+" ft."};
}
const ALT_ISSUE={over:a=>"Requested "+a.alt+" ft is above the "+a.ft+" ft ceiling.",unk:()=>"Ceiling unknown: confirm it before you request.",nogrid:()=>"No LAANC grid here: LAANC can't auto-approve."};
/* ---- Saved FAA ceiling grid: rebuilt on this device from the FAA UAS Facility Map service (Ky, 2026-12-08) ----
   Same rules as tools/build_uasfm.py: 1/120-degree squares, key = round(west*120)+","+round(south*120), value = [lowest ceiling ft, facility index...];
   overlapping squares keep the LOWEST ceiling and every facility. Used by the Refresh button (ui.js refreshSaved); pure so tests can run it. */
function uasfmEffTxt(v){
  if(v==null||v==="")return "";
  if(typeof v==="number"&&isFinite(v)){const d=new Date(v);return (d.getUTCMonth()+1)+"/"+d.getUTCDate()+"/"+d.getUTCFullYear()}
  return String(v);
}
function uasfmEffDate(txt){const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(txt||""));return m?new Date(+m[3],+m[1]-1,+m[2]):null}
function uasfmLatest(m){let best=null;for(const t of (Array.isArray(m)?m:[m])){const d=uasfmEffDate(t);if(d&&(!best||d>best))best=d}return best}
function uasfmNew(){return {cells:{},names:{},eff:{},total:0,bad:0}}
function uasfmAdd(acc,features){
  for(const f of features||[]){
    acc.total++;
    const p=f&&f.attributes,r=f&&f.geometry&&f.geometry.rings&&f.geometry.rings[0],ft=p&&p.CEILING!=null&&p.CEILING!==""?Number(p.CEILING):NaN;
    if(!p||!r||r.length<4||!Number.isFinite(ft)){acc.bad++;continue}
    let w=Infinity,s=Infinity,e=-Infinity;
    for(const q of r){if(q[0]<w)w=q[0];if(q[0]>e)e=q[0];if(q[1]<s)s=q[1]}
    const x=Math.round(w*120),y=Math.round(s*120);
    if(Math.abs(w*120-x)>0.02||Math.abs(s*120-y)>0.02||Math.abs((e-w)*120-1)>0.02){acc.bad++;continue} // every feature must be one grid square
    const key=x+","+y,cell=acc.cells[key]||(acc.cells[key]={ft:Infinity,ids:new Set()});
    if(ft<cell.ft)cell.ft=ft;
    for(let i=1;i<=5;i++){const k=p["APT"+i+"_ICAO"]||p["APT"+i+"_FAAID"];if(k){cell.ids.add(String(k));acc.names[k]=p["APT"+i+"_NAME"]||""}}
    const ef=uasfmEffTxt(p.MAP_EFF);if(ef)acc.eff[ef]=1;
  }
}
function uasfmFinish(acc,builtFrom){
  const fac=new Map(),c={};
  for(const k in acc.cells){const v=acc.cells[k];c[k]=[v.ft].concat([...v.ids].sort().map(id=>{if(!fac.has(id))fac.set(id,fac.size);return fac.get(id)}))}
  const eff=Object.keys(acc.eff).sort((a,b)=>(uasfmEffDate(a)||0)-(uasfmEffDate(b)||0));
  return {v:1,cell:120,mapEff:eff.length===1?eff[0]:eff,builtFrom:builtFrom||"FAA UAS Facility Map service",fac:[...fac.keys()].map(id=>[id,acc.names[id]||""]),c};
}
// Refuse a refresh that looks wrong. old = {n: squares in the data now in use, eff: its effective Date} or null. Returns {ok, reason?, n, eff}.
function uasfmCheck(doc,acc,old){
  const n=Object.keys(doc.c).length,ne=uasfmLatest(doc.mapEff);
  if(!acc.total||!n)return {ok:false,reason:"the FAA sent back no map squares"};
  if(acc.bad>Math.max(5,acc.total*0.01))return {ok:false,reason:acc.bad+" of "+acc.total+" squares were not in the expected format"};
  if(!ne)return {ok:false,reason:"the FAA data had no map effective date"};
  if(old&&old.n&&n<old.n*0.9)return {ok:false,reason:"only "+n.toLocaleString("en-US")+" squares came back (you have "+old.n.toLocaleString("en-US")+")"};
  if(old&&old.eff&&ne<old.eff)return {ok:false,reason:"the FAA's map is older than the one you already have"};
  return {ok:true,n,eff:ne};
}
if(typeof module!=="undefined")module.exports={faaFeet,faaGridFeet,furtherCoordinationLead,plannedLight,CHART,chartAt,certLabel,recAuthLines,bestFlightWindows,tfrWindow,requestLimit,uasfmEffTxt,uasfmEffDate,uasfmLatest,uasfmNew,uasfmAdd,uasfmFinish,uasfmCheck,altCeilState,GPS_WARN_M,gpsAccWarn,nearCellEdges,parseElev,elevView,mslTxt,nextQuarter,startCheck,tzLabel,altSyncDecision,cellCeil,areaCeil,areaCeilTxt,FA_VERSION,FA_TYPES,FA_WARN_ACRES,FA_WARN_MI,faDistM,faProj,faDest,faCirclePts,faRegular,faRectangle,faRotate,faMove,faRing,faCenter,faSelfIntersects,faValidate,faMetrics,faContains,faRingsOverlap,faCells,faFarthestM,faWarnings,faChecks,faGeoJSON,faShapeName,faCoordsText,faSummary,faParse,faNew,faAirhubText,XFER_VERSION,XFER_PREFIX,buildTransfer,checkTransfer,b64urlFromBytes,bytesFromB64url,maskTail,qrEncode,qrSVG,DRONES_VERSION,DRONE_KEYS,parseDroneStore,droneDetails,otherReg,FLIGHTS_VERSION,FLIGHT_STALE_MIN,flightId,flightLoc,parseFlightStore,newFlight,duplicateFlight,flightDay,flightStale,groupFlights,PRE_SECTIONS,airhubSummary,nearFromLabel,lightTxt,FTYPE_TXT,parseHash,tabHash,pilotIssues,TAB_HASH,explainStatus,validateRequest,authState,niceAptName,AIRPORTS,PRESETS,distMi,bearing,compass,around,approxAir,sunTimes,decodeMetar,decodeTaf,sampleWx,flightCat,splitMetars,splitTafs,stationOf,dms,aircraftWx,acWxSources,manualProfile,densityAltFt,acLimit,toKt,toMs,CHART,NM,RING,ringInfo,windInfo,windComponents,parseHeading,tafWindow,tafTime,compass16,obsNear,obsSummary,obsTypeName,OBS_LIGHT,tfrPlainTitle,shapeInfo,ringNames,durTxt};
