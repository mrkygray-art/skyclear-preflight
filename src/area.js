/* ---- Draw flight area (Ky's brief, 2026-12-05) ----
   "Draw flight area" in the map tools turns the drawing panel on. Shapes: Circle, Square, Octagon (tap the center and drag
   out), Rectangle (drag corner to corner), Polygon (tap corners, tap the first corner to close). Once drawn, square, rectangle
   and octagon are editable polygons: drag a corner, tap an edge dot to add one, tap a corner to delete it, drag the center
   handle to move, drag the ↻ handle to rotate. A circle keeps a center and a radius handle. Typing coordinates is the
   keyboard alternative. The area lives on the open flight (S.area -> flight.area via flSync; saved through Store).
   Checks (TFR overlap, lowest ceiling-grid square, obstacles inside) are advice only and never change the status. */
let FA_ON=false,FA_TOOL=null,FA_DRAFT=null,FA_UNDO=[],FA_SEL=null,FA_LAYER=null,FA_MSG="",FA_PTRS=new Set();
const FA_TOOLS=[["circle","Circle"],["square","Square"],["rectangle","Rectangle"],["octagon","Octagon"],["polygon","Polygon"]];
const FA_HINT={circle:"Tap the center of the area and drag outward to set the radius.",square:"Tap the center and drag outward to a corner. The drag direction sets the turn.",
  octagon:"Tap the center and drag outward to a corner. The drag direction sets the turn.",rectangle:"Drag from one corner to the opposite corner.",
  polygon:"Tap the map to place corners. Tap the first corner (or Finish shape) to close it."};
const FA_STYLE={color:"#4cc3ff",weight:3,fillColor:"#4cc3ff",fillOpacity:.14,pane:"areaPane"},FA_BAD={color:"#ff6161",fillColor:"#ff6161"};
function faInit(){
  if(!MAP||FA_LAYER)return;MAP.createPane("areaPane");MAP.getPane("areaPane").style.zIndex=440;
  FA_LAYER=L.layerGroup().addTo(MAP);const c=MAP.getContainer();
  // While a tool is active, taps draw; they must not also open the obstacle, ceiling or TFR popups.
  c.addEventListener("click",e=>{if(FA_TOOL&&!e.target.closest(".leaflet-control,.fa-h,.leaflet-popup")){e.stopPropagation();e.preventDefault()}},true);
  c.addEventListener("pointerdown",faDown);c.addEventListener("pointermove",faMoveEv);c.addEventListener("pointerup",faUp);c.addEventListener("pointercancel",e=>{FA_PTRS.delete(e.pointerId)});
  faDraw();
}
const faLL=e=>{const l=MAP.mouseEventToLatLng(e);return [l.lat,l.lng]};
const faPx=(a,b)=>MAP.latLngToContainerPoint(a).distanceTo(MAP.latLngToContainerPoint(b));
function faDown(e){
  if(!FA_TOOL||e.target.closest(".leaflet-control,.fa-h,.leaflet-popup"))return;
  FA_PTRS.add(e.pointerId);if(FA_PTRS.size>1){if(FA_DRAFT&&FA_DRAFT.drag){FA_DRAFT=null;faDraw()}return} // two fingers: let the map zoom
  const p=faLL(e);
  if(FA_TOOL==="polygon"){FA_DRAFT=FA_DRAFT||{tool:"polygon",pts:[]};FA_DRAFT.down=[e.clientX,e.clientY];return}
  FA_DRAFT={tool:FA_TOOL,a:p,b:p,drag:true};try{MAP.getContainer().setPointerCapture(e.pointerId)}catch(x){}e.preventDefault();faDraw();
}
function faMoveEv(e){
  if(!FA_TOOL||!FA_DRAFT||FA_PTRS.size>1)return;const p=faLL(e);
  if(FA_DRAFT.tool==="polygon"){FA_DRAFT.hover=p;faDraw();return}
  if(FA_DRAFT.drag){FA_DRAFT.b=p;faDraw()}
}
function faUp(e){
  const multi=FA_PTRS.size>1;FA_PTRS.delete(e.pointerId);if(!FA_TOOL||!FA_DRAFT||multi)return;const p=faLL(e);
  if(FA_DRAFT.tool==="polygon"){
    const d=FA_DRAFT.down;FA_DRAFT.down=null;if(!d||Math.hypot(e.clientX-d[0],e.clientY-d[1])>10)return; // a pan or a swipe, not a tap
    const pts=FA_DRAFT.pts;if(pts.length>=3&&faPx(pts[0],p)<24){faFinishPolygon();return}
    pts.push(p);FA_MSG="";faDraw();faPanel();return}
  FA_DRAFT.b=p;FA_DRAFT.drag=false;const {a,b,tool}=FA_DRAFT,dm=faDistM(a,b);
  if(dm<3||faPx(a,b)<8){FA_DRAFT=null;FA_MSG=tool==="rectangle"?"Drag from one corner to the opposite corner.":"Drag outward from the center to set the size.";faDraw();faPanel();return}
  let area;
  if(tool==="circle")area=faNew("circle",{center:{lat:a[0],lon:a[1]},radiusM:dm});
  else if(tool==="rectangle")area=faNew("rectangle",{verts:faRectangle(a,b)});
  else{const br=bearing(a[0],a[1],b[0],b[1]),sides=tool==="square"?4:8;area=faNew(tool,{verts:faRegular({lat:a[0],lon:a[1]},dm,sides,br-(sides===4?45:180/sides))})}
  faToolOff();FA_MSG="";faSet(area);
}
function faFinishPolygon(){const pts=FA_DRAFT&&FA_DRAFT.pts||[];if(pts.length<3){FA_MSG="Place at least 3 corners first.";faPanel();return}
  const a=faNew("polygon",{verts:pts});faToolOff();const v=faValidate(a);FA_MSG=v.ok?"":v.errors[0];faSet(a)}
function faToolOn(t){if(FA_TOOL===t){faToolOff();faPanel();faDraw();return}FA_TOOL=t;FA_DRAFT=null;FA_SEL=null;FA_MSG="";MAP.closePopup();
  MAP.dragging.disable();MAP.doubleClickZoom.disable();MAP.getContainer().classList.add("fa-drawing");faPanel();faDraw()}
function faToolOff(){FA_TOOL=null;FA_DRAFT=null;FA_PTRS.clear();if(MAP){MAP.dragging.enable();MAP.doubleClickZoom.enable();MAP.getContainer().classList.remove("fa-drawing")}}
// Every change goes through here: remember the old area for Undo, stamp updatedAt, save (render -> flSync -> Store), redraw.
let FA_EDITED=false;
function faSet(a,noUndo){FA_EDITED=true;if(!noUndo){FA_UNDO.push(S.area?JSON.stringify(S.area):"null");if(FA_UNDO.length>40)FA_UNDO.shift()}
  if(a){a.updatedAt=new Date().toISOString()}S.area=a||null;FA_SEL=null;render();faDraw();faPanel();faAltAfterEdit()}
/* Review fix 3: after the pilot edits the shape, follow the map's value (the lowest ceiling over the area) if the altitude came from the map;
   if the pilot typed it, ask first. Waits for the live FAA area check so it asks once, with the final value. */
function faMapAlt(){const RC=reqCeil(ceilState(LAST.controlled));return RC.basis==="area"&&(RC.k==="ok")&&RC.ft>0?RC.ft:null}
function faAltAfterEdit(){
  if(!FA_EDITED||FA_LIVE.state==="loading")return;FA_EDITED=false;
  const r=S.req,d=altSyncDecision(r.alt,r.altSrc,faMapAlt(),r.altDeclined);
  if(d.action==="none"){if(r.altAsk){r.altAsk=null;render();faPanel()}return}
  if(d.action==="set"){r.alt=String(d.value);r.altAsk=null}else r.altAsk={from:d.from,to:d.value};
  render();faPanel()}
function faUndo(){if(FA_DRAFT&&FA_DRAFT.tool==="polygon"&&FA_DRAFT.pts.length){FA_DRAFT.pts.pop();faDraw();faPanel();return}
  if(!FA_UNDO.length){FA_MSG="Nothing to undo.";faPanel();return}const prev=JSON.parse(FA_UNDO.pop());FA_MSG="";faSet(prev?faParse(prev):null,true)}
function faClear(){if(FA_DRAFT){FA_DRAFT=null;faDraw()}if(!S.area){faPanel();return}faSet(null);FA_MSG="Area cleared. Undo brings it back."; faPanel()}
// The open flight changed (another flight opened, or an import): forget Undo for the old one.
function faReset(){faToolOff();FA_EDITED=false;S.req.altAsk=null;FA_UNDO=[];FA_SEL=null;FA_MSG="";faDraw();faPanel()}
function faEditVerts(verts,keepType){const a=S.area;if(!a||a.type==="circle")return;const n=JSON.parse(JSON.stringify(a));n.verts=verts;if(!keepType)n.type="polygon";faSet(n)}
const faIcon=(cls,html,sz)=>L.divIcon({className:"fa-h "+cls,html:html||"<i></i>",iconSize:[sz||44,sz||44],iconAnchor:[(sz||44)/2,(sz||44)/2]});
function faDraw(){
  if(!FA_LAYER)return;FA_LAYER.clearLayers();const a=S.area;
  if(a){const v=faValidate(a),st=Object.assign({},FA_STYLE,v.ok?{}:FA_BAD,{interactive:false});
    const shape=a.type==="circle"?L.circle([a.center.lat,a.center.lon],Object.assign({radius:a.radiusM},st)):L.polygon(a.verts,st);shape.addTo(FA_LAYER);
    if(FA_ON&&!FA_TOOL)faHandles(a,shape)}
  const d=FA_DRAFT;if(!d)return;const ds=Object.assign({},FA_STYLE,{dashArray:"6 6",interactive:false});
  if(d.tool==="polygon"){const pts=d.pts.slice();if(pts.length)L.polyline(d.hover?pts.concat([d.hover]):pts,ds).addTo(FA_LAYER);
    pts.forEach((p,i)=>L.marker(p,{icon:faIcon("fa-v"+(i===0&&pts.length>=3?" fa-first":""),"<i>"+(i+1)+"</i>",i===0&&pts.length>=3?44:30),interactive:i===0&&pts.length>=3,keyboard:false}).on("click",e=>{L.DomEvent.stopPropagation(e);faFinishPolygon()}).addTo(FA_LAYER));return}
  if(!d.a||!d.b)return;const dm=faDistM(d.a,d.b);if(dm<1)return;
  if(d.tool==="circle")L.circle(d.a,Object.assign({radius:dm},ds)).addTo(FA_LAYER);
  else if(d.tool==="rectangle")L.polygon(faRectangle(d.a,d.b),ds).addTo(FA_LAYER);
  else{const br=bearing(d.a[0],d.a[1],d.b[0],d.b[1]),s=d.tool==="square"?4:8;L.polygon(faRegular({lat:d.a[0],lon:d.a[1]},dm,s,br-(s===4?45:180/s)),ds).addTo(FA_LAYER)}
}
function faHandles(a,shape){
  if(a.type==="circle"){const c=[a.center.lat,a.center.lon],rp=faDest(c[0],c[1],a.radiusM,90);
    const mv=L.marker(c,{icon:faIcon("fa-move","<i>✥</i>"),draggable:true,title:"Drag to move the circle"}).addTo(FA_LAYER);
    const rh=L.marker(rp,{icon:faIcon("fa-v fa-rad","<i>↔</i>"),draggable:true,title:"Drag to change the radius"}).addTo(FA_LAYER);
    mv.on("drag",e=>{const l=e.target.getLatLng();shape.setLatLng(l);rh.setLatLng(faDest(l.lat,l.lng,a.radiusM,90))});
    mv.on("dragend",e=>{const l=e.target.getLatLng(),n=JSON.parse(JSON.stringify(a));n.center={lat:l.lat,lon:l.lng};faSet(n)});
    rh.on("drag",e=>{const l=e.target.getLatLng();shape.setRadius(faDistM(c,[l.lat,l.lng]))});
    rh.on("dragend",e=>{const l=e.target.getLatLng(),r=faDistM(c,[l.lat,l.lng]);const n=JSON.parse(JSON.stringify(a));n.radiusM=Math.max(1,r);faSet(n)});return}
  const verts=a.verts.map(v=>v.slice()),cen=faCenter(a)||faMean(verts),n=verts.length;
  const mids=[];const midAt=i=>{const p=verts[i],q=verts[(i+1)%n];return [(p[0]+q[0])/2,(p[1]+q[1])/2]};
  verts.forEach((v,i)=>{
    const m=L.marker(v,{icon:faIcon("fa-v"+(FA_SEL===i?" fa-sel":""),"<i>"+(i+1)+"</i>"),draggable:true,title:"Corner "+(i+1)+": drag to move, tap to delete"}).addTo(FA_LAYER);
    m.on("drag",e=>{const l=e.target.getLatLng();verts[i]=[l.lat,l.lng];shape.setLatLngs(verts);[i,(i-1+n)%n].forEach(k=>mids[k]&&mids[k].setLatLng(midAt(k)))});
    m.on("dragend",()=>faEditVerts(verts.map(x=>x.slice())));
    m.on("click",e=>{L.DomEvent.stopPropagation(e);FA_SEL=i;faDraw();faPanel();
      L.popup({className:"fa-pop",offset:[0,-14]}).setLatLng(v).setContent(`<div class="apop"><b>Corner ${i+1}</b><br>${v[0].toFixed(6)}, ${v[1].toFixed(6)}<br><button type="button" class="fa-del" data-fadel="${i}"${n<=3?" disabled":""}>Delete corner</button>${n<=3?"<br><small>An area needs at least 3 corners.</small>":""}</div>`).openOn(MAP)});
  });
  for(let i=0;i<n;i++){const md=L.marker(midAt(i),{icon:faIcon("fa-mid","<i>+</i>",36),title:"Add a corner here",keyboard:false}).addTo(FA_LAYER);mids[i]=md;
    md.on("click",e=>{L.DomEvent.stopPropagation(e);const nv=verts.map(x=>x.slice());nv.splice(i+1,0,midAt(i));faEditVerts(nv)})}
  // move the whole shape
  const mv=L.marker(cen,{icon:faIcon("fa-move","<i>✥</i>"),draggable:true,title:"Drag to move the area"}).addTo(FA_LAYER);
  mv.on("drag",e=>{const l=e.target.getLatLng();shape.setLatLngs(faMove(a.verts,l.lat-cen[0],l.lng-cen[1]))});
  mv.on("dragend",e=>{const l=e.target.getLatLng();faEditVerts(faMove(a.verts,l.lat-cen[0],l.lng-cen[1]),true)});
  // rotate: a handle north of the shape
  const far=Math.max(...a.verts.map(v=>faDistM(cen,v))),rp=faDest(cen[0],cen[1],far*1.15+12,0);
  const rot=L.marker(rp,{icon:faIcon("fa-rot","<i>↻</i>"),draggable:true,title:"Drag around the center to turn the area"}).addTo(FA_LAYER);
  rot.on("drag",e=>{const l=e.target.getLatLng();shape.setLatLngs(faRotate(a.verts,bearing(cen[0],cen[1],l.lat,l.lng),cen))});
  rot.on("dragend",e=>{const l=e.target.getLatLng();faEditVerts(faRotate(a.verts,bearing(cen[0],cen[1],l.lat,l.lng),cen),true)});
}
function faDelCorner(i){const a=S.area;if(!a||a.type==="circle")return;if(a.verts.length<=3){FA_MSG="An area needs at least 3 corners.";faPanel();return}
  MAP.closePopup();const nv=a.verts.map(x=>x.slice());nv.splice(i,1);faEditVerts(nv)}
// ---- panel under the map tools ----
function faPanelHTML(){
  const a=S.area,v=a?faValidate(a):null,dr=FA_DRAFT&&FA_DRAFT.tool==="polygon"?FA_DRAFT.pts.length:0;
  const tools=FA_TOOLS.map(([k,l])=>`<button type="button" data-fatool="${k}" aria-pressed="${FA_TOOL===k}">${l}</button>`).join("");
  const hint=FA_TOOL?FA_HINT[FA_TOOL]+(FA_TOOL==="polygon"?` <b>${dr} corner${dr===1?"":"s"} placed.</b>`:"")+" Two fingers still move and zoom the map.":a?"Drag a corner to move it, tap a + dot to add a corner, tap a corner to delete it. ✥ moves the area, ↻ turns it.":"Pick a shape, then draw on the map.";
  const sel=FA_SEL!=null&&a&&a.type!=="circle"&&a.verts[FA_SEL]?`<p class="fa-selrow">Corner ${FA_SEL+1} selected. <button type="button" data-fadel="${FA_SEL}"${a.verts.length<=3?" disabled":""}>Delete corner ${FA_SEL+1}</button></p>`:"";
  const c=a&&a.type==="circle"?a.center:a?{lat:(faCenter(a)||[S.loc.lat])[0],lon:(faCenter(a)||[0,S.loc.lon])[1]}:{lat:S.loc.lat,lon:S.loc.lon};
  const corners=a&&a.type!=="circle"?a.verts.map(p=>p[0].toFixed(6)+", "+p[1].toFixed(6)).join("\n"):"";
  return `<div class="fa-tools" role="group" aria-label="Flight area shapes">${tools}${FA_TOOL==="polygon"?`<button type="button" id="fafinish" class="pri"${dr<3?" disabled":""}>Finish shape</button>`:""}<button type="button" id="faundo">Undo</button><button type="button" id="faclear"${a||FA_DRAFT?"":" disabled"}>Clear</button></div>
   ${altAskHTML("fa")}<p class="fa-hint" role="status">${hint}</p>${FA_MSG?`<p class="fa-msg" role="alert">${esc(FA_MSG)}</p>`:""}${v&&!v.ok?`<p class="fa-msg" role="alert">${esc(v.errors[0])}</p>`:""}${sel}
   <details class="fa-type"><summary>Type coordinates instead</summary>
    <div class="fa-typegrid"><div><h4>Circle</h4><label>Center latitude<input id="faclat" inputmode="decimal" value="${c.lat.toFixed(6)}"></label><label>Center longitude<input id="faclon" inputmode="decimal" value="${c.lon.toFixed(6)}"></label>
     <label>Radius (ft)<input id="facr" type="number" min="10" step="10" value="${a&&a.type==="circle"?Math.round(a.radiusM/0.3048):500}"></label><button type="button" id="facapply">Use this circle</button></div>
     <div><h4>Corners</h4><label for="faverts">One corner per line: latitude, longitude</label><textarea id="faverts" rows="5" spellcheck="false" placeholder="33.942500, -118.408100">${esc(corners)}</textarea><button type="button" id="favapply">Use these corners</button></div></div></details>`;
}
function faPanel(){const el=$("#fapanel");if(!el)return;el.hidden=!FA_ON;const b=$("#fabtn");if(b){b.setAttribute("aria-pressed",FA_ON);b.textContent=FA_ON?"Done drawing":"Draw flight area"}
  if(!FA_ON)return;const keep=document.activeElement&&el.contains(document.activeElement)&&/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);if(keep)return;
  const op=el.querySelector("details.fa-type");const wasOpen=op&&op.open;
  // Keep the map still on screen when the panel above it changes height (a longer hint, a message): on a phone the next tap must land where the finger aims.
  const mp=$("#map"),shown=el.offsetHeight>0,y0=mp&&shown?mp.getBoundingClientRect().top:null;
  el.innerHTML=faPanelHTML();if(wasOpen){const d=el.querySelector("details.fa-type");if(d)d.open=true}
  if(y0!=null){const dy=mp.getBoundingClientRect().top-y0;if(Math.abs(dy)>0.5)window.scrollBy(0,dy)}}
function faToggle(on){FA_ON=on==null?!FA_ON:on;if(!FA_ON){faToolOff();FA_SEL=null;FA_MSG="";MAP&&MAP.closePopup()}faDraw();faPanel()}
function faTypedCircle(){const la=parseFloat($("#faclat").value),lo=parseFloat($("#faclon").value),r=parseFloat($("#facr").value);
  if(!(Math.abs(la)<=90&&Math.abs(lo)<=180)||!(r>0)){FA_MSG="Enter a latitude, a longitude and a radius above 0 ft.";faPanel();return}
  faToolOff();FA_MSG="";faSet(faNew("circle",{center:{lat:la,lon:lo},radiusM:r*0.3048}));faFit()}
function faTypedCorners(){const pts=String($("#faverts").value||"").split(/\n+/).map(s=>s.trim()).filter(Boolean).map(s=>s.split(/[\s,;]+/).filter(Boolean).map(Number));
  if(pts.some(p=>p.length!==2||!(Math.abs(p[0])<=90&&Math.abs(p[1])<=180))){FA_MSG="Each line needs a latitude and a longitude, for example 33.942500, -118.408100.";faPanel();return}
  if(pts.length<3){FA_MSG="Enter at least 3 corners.";faPanel();return}
  faToolOff();const a=faNew("polygon",{verts:pts}),v=faValidate(a);FA_MSG=v.ok?"":v.errors[0];faSet(a);faFit()}
function faFit(){const r=faRing(S.area);if(MAP&&r.length)MAP.fitBounds(L.latLngBounds(r),{padding:[30,30],maxZoom:16})}
// ---- Review fix 2: live FAA ceilings for every grid square the area touches ----
/* One FAA UAS Facility Map query for the area's bounding box (the same FAA service as the launch point lookup, direct, CORS allowed;
   checked 2026-12-08: the squares come back as 1/120-degree cells whose centers give the saved file's keys). The result is kept per
   area shape (FA_LIVE.sig), so it runs once per edit, not on every render. Failures fall back to the saved grid per square. */
let FA_LIVE={sig:"",state:"none",cells:{},at:null,reason:""},FA_LIVE_T=null,FA_LIVE_TOK=0,FA_MEMO={k:"",v:null};
const faSig=a=>a?JSON.stringify([a.type,a.center,a.radiusM,a.verts]):"";
function faLiveQuery(force){
  const a=S.area;if(!a||!faValidate(a).ok){if(FA_LIVE.sig){FA_LIVE={sig:"",state:"none",cells:{},at:null,reason:""};FA_LIVE_TOK++}return}
  const sig=faSig(a);if(FA_LIVE.sig===sig&&!force)return;
  clearTimeout(FA_LIVE_T);FA_LIVE={sig,state:"loading",cells:{},at:null,reason:""};const tok=++FA_LIVE_TOK;
  FA_LIVE_T=setTimeout(async()=>{
    const ring=faRing(a);let s=90,n=-90,w=180,e=-180;ring.forEach(v=>{s=Math.min(s,v[0]);n=Math.max(n,v[0]);w=Math.min(w,v[1]);e=Math.max(e,v[1])});
    const url="https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/FAA_UAS_FacilityMap_Data/FeatureServer/0/query?where=1%3D1&geometry="+[w,s,e,n].map(v=>v.toFixed(6)).join("%2C")+"&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=CEILING%2CMAP_EFF%2CAPT1_FAAID%2CAPT1_NAME&returnGeometry=true&outSR=4326&geometryPrecision=6&f=json";
    try{const j=await fetchJson(url,12000);if(tok!==FA_LIVE_TOK)return;
      if(!Array.isArray(j.features))throw new Error("bad response");if(j.exceededTransferLimit)throw new Error("area too large for one FAA query");
      const cells={};j.features.forEach(f=>{const r=f.geometry&&f.geometry.rings&&f.geometry.rings[0],ft=Number(f.attributes&&f.attributes.CEILING);if(!r||r.length<4||!Number.isFinite(ft))return;
        const pts=r.slice(0,-1),cx=pts.reduce((t,p)=>t+p[0],0)/pts.length,cy=pts.reduce((t,p)=>t+p[1],0)/pts.length,k=Math.floor(cx*120)+","+Math.floor(cy*120);
        const fac=f.attributes.APT1_FAAID?f.attributes.APT1_FAAID+" "+niceAptName(f.attributes.APT1_NAME||""):"";
        if(!cells[k]||ft<cells[k].ft)cells[k]={ft,fac,eff:f.attributes.MAP_EFF||""}});
      FA_LIVE={sig,state:"live",cells,at:new Date(),reason:""};
    }catch(err){if(tok!==FA_LIVE_TOK)return;FA_LIVE={sig,state:"error",cells:{},at:new Date(),reason:err&&err.name==="AbortError"?"timed out":String(err&&err.message||err)}}
    render();if(typeof faAltAfterEdit==="function")faAltAfterEdit();
  },350);
}
// One square: the live answer (if the area query worked) merged with the saved grid; the lower value wins.
function faCellInfo(key){
  const i=key.indexOf(","),x=+key.slice(0,i),y=+key.slice(i+1);let sv=null;
  if(SAVED&&!SAVED.err){const [w,s,e,n]=SAVED.box,lo=x/120,la=y/120;if(lo<w||lo>=e||la<s||la>=n)sv={k:"outside"};else{const v=SAVED.c[key];sv=v?{k:"ok",ceil:v[0],fac:v[1]}:{k:"nogrid"}}}
  const lv=FA_LIVE.state==="live"?(FA_LIVE.cells[key]||null):undefined;
  const r=cellCeil(lv,sv);r.key=key;r.lat=(y+.5)/120;r.lon=(x+.5)/120;
  r.fac=lv&&lv.fac||(sv&&sv.k==="ok"&&SAVED.fac[sv.fac]?SAVED.fac[sv.fac][0]+" "+niceAptName(SAVED.fac[sv.fac][1]||""):"");return r}
/* The ceiling the LAANC request is checked against: with a valid drawn area, the lowest over its squares and the launch point;
   otherwise the launch point (basis "launch"). Same {k, ft, src} shape as ceilState. */
function faReqCeil(CS){
  const a=S.area;if(!a||!faValidate(a).ok)return Object.assign({},CS,{basis:"launch"});
  const mk=faSig(a)+"|"+FA_LIVE.state+"|"+(FA_LIVE.at?+FA_LIVE.at:0)+"|"+CS.k+"|"+CS.ft+"|"+CS.src+"|"+(SAVED?1:0);
  if(FA_MEMO.k===mk)return FA_MEMO.v;
  const launchKey=Math.floor(S.loc.lon*120)+","+Math.floor(S.loc.lat*120),cells=faCells(a,120).map(faCellInfo);
  const r=areaCeil(cells,{k:CS.k,ft:CS.ft,src:CS.src});
  const v=Object.assign(r,{basis:"area",cells,launchIn:cells.some(c=>c.key===launchKey),live:FA_LIVE.state,liveReason:FA_LIVE.reason,src:r.saved?"saved":"live",sv:CS.sv,mm:CS.mm});
  FA_MEMO={k:mk,v};return v}
// Per-square list (expandable): every square's ceiling and source, the lowest marked.
function faCellsHTML(RC){
  if(!RC||RC.basis!=="area")return "";const srcTxt={live:"live FAA","saved-lower":"saved FAA (lower than live)",saved:"saved FAA"};
  const rows=RC.cells.slice().sort((a,b)=>(a.ft==null?1e9:a.ft)-(b.ft==null?1e9:b.ft)).map(c=>`<tr class="${c.ft!=null&&c.ft===RC.lowestKnown?"lowc":""}${c.k==="unk"?" unkc":""}"><td>${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}</td><td>${c.k==="ok"?c.ft+" ft":c.k==="nogrid"?"no grid":"not checked"}</td><td>${esc(c.k==="ok"?srcTxt[c.src]||"":c.k==="nogrid"?(c.src==="live"?"live FAA":"saved FAA"):"no data")}${c.fac?" · "+esc(c.fac):""}</td></tr>`).join("");
  return `<details class="cellsx"><summary>Show each cell (${RC.n})</summary><table class="tb cellstb"><thead><tr><th>Cell center</th><th>Ceiling</th><th>Source</th></tr></thead><tbody>${rows}
   <tr><td>Launch point${RC.launchIn?" (inside the area)":""}</td><td>${RC.launchFt!=null?RC.launchFt+" ft":"not confirmed"}</td><td>launch point lookup</td></tr></tbody></table>
   <p class="note">${RC.live==="live"?"Live FAA UAS Facility Map, fetched "+esc(stamp(FA_LIVE.at))+"; ":RC.live==="loading"?"Live FAA check running; ":RC.live==="error"?"Live FAA check failed ("+esc(RC.liveReason)+"); ":""}saved FAA data${SAVED&&SAVED.effTxt?" effective "+esc(SAVED.effTxt):""} fills gaps. The lower value wins.</p></details>`}
// ---- checks, using data SkyClear already has (advice only) ----
function faCheckNow(){
  const a=S.area;if(!a)return {list:[],suggestFt:null};const L0=S.loc;
  const tfrs=[];if(S.tfr&&S.tfr.matches)S.tfr.matches.forEach(t=>t.areas.forEach(ar=>{if(ar.polygon&&ar.polygon.coordinates)tfrs.push({name:tfrName(t),active:ar.activeDuringFlight!==false,ring:ar.polygon.coordinates[0].map(c=>[c[1],c[0]])})}));
  const live=S.faa.state==="live"&&!S.faa.gridErr?effGrid():null,launchKey=Math.floor(L0.lon*120)+","+Math.floor(L0.lat*120);
  // Review fix 2: live area query + saved grid per square (faCellInfo); the launch point's live value still wins if lower
  const haveData=SAVED&&!SAVED.err||FA_LIVE.state==="live";
  const cellCeil=haveData?(k=>{const c=faCellInfo(k);let r=c.k==="ok"?{k:"ok",ceil:c.ft}:c.k==="nogrid"?{k:"nogrid"}:{k:"outside"};
    if(k===launchKey&&live!=null)r={k:"ok",ceil:r.k==="ok"?Math.min(r.ceil,live):live};
    return r}):null;
  return faChecks(a,{tfrs,tfrState:S.tfr&&S.tfr.state,tfrRadiusMi:10,cellCeil,gridSource:(FA_LIVE.state==="live"?"live FAA UAS Facility Map":FA_LIVE.state==="loading"?"saved FAA grid (live check running)":"")+(SAVED&&!SAVED.err?(FA_LIVE.state==="live"?" + ":"")+savedTag():""),controlled:!!LAST.controlled,
    obstacles:S.obs&&S.obs.list||[],obsState:S.obs&&S.obs.state,obsRadiusMi:S.obs&&S.obs.r,launch:{lat:L0.lat,lon:L0.lon}});
}
function faSectionHTML(){
  const a=S.area;if(!a)return "";const v=faValidate(a),m=faMetrics(a),w=v.ok?faWarnings(a,S.loc):[],ck=v.ok?faCheckNow():{list:[],suggestFt:null};
  const ico={ok:"✓",note:"!",unk:"?"},cls={ok:"fa-ok",note:"fa-note",unk:"fa-unk"},lbl={ok:"OK",note:"Note",unk:"Not checked"};
  const stats=m&&m.center?[["Shape",faShapeName(a.type)],["Center",m.center[0].toFixed(6)+", "+m.center[1].toFixed(6)],a.type==="circle"?["Radius",Math.round(m.radiusFt).toLocaleString()+" ft"]:["Corners",String(m.corners)],
    ["Area",faFmtArea(m)+" · "+Math.round(m.sqft).toLocaleString()+" sq ft"],["Perimeter",faFmtLen(m.perimFt)]]:[];
  const rows=m&&m.ring?m.ring.map((p,i)=>`<tr><td>${i+1}</td><td>${p[0].toFixed(6)}</td><td>${p[1].toFixed(6)}</td></tr>`).join(""):"";
  const inside=v.ok&&faContains(a,S.loc.lat,S.loc.lon);
  return `<section class="grp" id="sec-area"><h2>Flight area<small>part of the GO / NO-GO call</small></h2><div class="pad">
   ${v.ok?"":`<p class="fa-msg" role="alert">${esc(v.errors[0])} It can't be used for a LAANC request until it's fixed.</p>`}
   ${altAskHTML("area")}${w.map(x=>`<p class="fa-warn">${esc(x)}</p>`).join("")}
   <dl class="fa-stats">${stats.map(([k,x])=>`<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>
   ${ck.list.length?`<ul class="fa-checks">${ck.list.map(c=>`<li class="${cls[c.k]}"><span class="fa-ck" aria-hidden="true">${ico[c.k]}</span><div><b>${esc(c.title)}</b> <span class="fa-tag">${lbl[c.k]}</span><br>${esc(c.txt)}</div></li>`).join("")}</ul>
   ${v.ok?(()=>{const RC=faReqCeil(ceilState(LAST.controlled));return `<p class="fa-lowest ${RC.k==="zero"?"bad":RC.k==="unk"||RC.k==="nogrid"?"warn":""}">${esc(areaCeilTxt(RC))}</p>`+faCellsHTML(RC)})():""}
   ${ck.suggestFt!=null?`<p class="fa-suggest">Grid limit for the whole area before TFR checks: <b>${ck.suggestFt} ft AGL</b>${ck.suggestFt===0?" (no automatic LAANC)":""}.</p>`:""}`:""}
   <p class="fa-launch">${inside?"Your launch point is inside the area.":"Your launch point is outside the area. <b>Use in LAANC request</b> moves it to the area's center."}</p>
   <div class="fa-actions"><button type="button" id="facopy"${m&&m.center?"":" disabled"}>Copy coordinates</button><button type="button" id="fageo"${v.ok?"":" disabled"}>Export GeoJSON</button><button type="button" id="falaanc" class="pri"${v.ok?"":" disabled"}>Use in LAANC request</button><button type="button" id="faedit">${FA_ON?"Editing on the map ↑":"Edit on the map"}</button></div>
   <pre class="copybox" id="facopybox"></pre>
   <details class="fa-bound"${a.type!=="circle"&&m&&m.ring.length<=12?" open":""}><summary>${a.type==="circle"?"Boundary as "+(m?m.ring.length:0)+" points (for export)":"Corners ("+(m?m.ring.length:0)+")"}</summary>
    <table class="tb fa-tb"><thead><tr><th>#</th><th>Latitude</th><th>Longitude</th></tr></thead><tbody>${rows}</tbody></table></details>
   <p class="note">The checks use FAA TFR shapes within 10 mi, the FAA ceiling grid for every square the area touches (live, with the saved copy as a cross-check) and FAA obstacles within your Around you distance. The lowest ceiling is what the LAANC request is checked against; the Flight area row in the Airspace checks feeds the GO / NO-GO call.</p></div></section>`;
}
function faCopy(){const t=faCoordsText(S.area);if(!t)return;const box=$("#facopybox"),show=()=>{box.style.display="block";box.textContent=t};
  try{navigator.clipboard.writeText(t).then(()=>{const b=$("#facopy");if(b){b.textContent="Copied";setTimeout(()=>{const x=$("#facopy");if(x)x.textContent="Copy coordinates"},1600)}}).catch(show)}catch(e){show()}}
function faExport(){const a=S.area;if(!a||!faValidate(a).ok)return;const ck=faCheckNow(),g={type:"FeatureCollection",features:[faGeoJSON(a,{suggested_max_ft_agl:ck.suggestFt,exported:new Date().toISOString()})]};
  const d=new Date(),name="skyclear-area-"+d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+".geojson";
  const url=URL.createObjectURL(new Blob([JSON.stringify(g,null,2)],{type:"application/geo+json"})),el=document.createElement("a");el.href=url;el.download=name;document.body.appendChild(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(url),4000)}
// Fills the LAANC request. Sends nothing.
function faUseInLaanc(){const a=S.area;if(!a||!faValidate(a).ok)return;const ck=faCheckNow();let note=[];
  if(!faContains(a,S.loc.lat,S.loc.lon)){const c=faCenter(a);setLoc(c[0],c[1],"manual","Flight area center",{});note.push("launch point moved to the area's center")}
  if(ck.suggestFt!=null&&ck.suggestFt>0){S.req.alt=String(ck.suggestFt);S.req.altSrc="map";S.req.altAsk=null;note.push("altitude set to "+ck.suggestFt+" ft AGL")}
  S.reqOpen=true;FA_MSG="";render();goTo("pilot","laanc");
  const g=$("#gpsmsg");if(g)g.textContent="Flight area added to the LAANC request"+(note.length?" ("+note.join(", ")+")":"")+". Nothing was sent.";
  setTimeout(()=>{const r=$("#rq-area");if(r)r.classList.add("flash")},50)}
document.addEventListener("click",e=>{const T=s=>e.target.closest(s);let b;
  if(T("#fabtn")){faToggle();return}
  if((b=T("[data-fatool]"))){faToolOn(b.dataset.fatool);return}
  if(T("#fafinish")){faFinishPolygon();return}
  if(T("#faundo")){faUndo();return}
  if(T("#faclear")){faClear();return}
  if((b=T("[data-fadel]"))){faDelCorner(+b.dataset.fadel);return}
  if(T("#facapply")){faTypedCircle();return}
  if(T("#favapply")){faTypedCorners();return}
  if(T("#facopy")){faCopy();return}
  if(T("#fageo")){faExport();return}
  if(T("#falaanc")){faUseInLaanc();return}
  if(T("#faedit")){faToggle(true);const m=$(".mapbox");if(m)m.scrollIntoView({behavior:"smooth",block:"start"});faFit();return}
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&FA_TOOL){faToolOff();faDraw();faPanel()}});
