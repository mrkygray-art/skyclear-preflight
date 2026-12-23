// North-up area diagrams share the same local projection. No additional map tiles.
const terrainCache=new Map();
let terrainJob=null,terrainError="",terrainIndex=0,terrainSig="",terrainMarker=null,terrainGeometry=null;
function terrainFrame(area){
  const projection=faProj(...faCenter(area)),ring=faRing(area).map(p=>projection.fwd(...p));
  const bounds=axis=>[Math.min(...ring.map(p=>p[axis])),Math.max(...ring.map(p=>p[axis]))];
  const [w,e]=bounds(0),[s,n]=bounds(1);
  const scale=Math.min(366/Math.max(e-w,1),236/Math.max(n-s,1));
  const xy=([x,y])=>[210+(x-(w+e)/2)*scale,145-(y-(n+s)/2)*scale];
  return {projection,ring,w,e,s,n,scale,xy,plot:p=>xy(projection.fwd(...p))};
}
// Start near the center and spread samples across the interior, including narrow arms.
function terrainPoints(area){
  const {projection,ring,w,e,s,n,scale}=terrainFrame(area);
  const candidates=new Map();
  function consider(x,y){
    const ll=projection.inv(x,y).map(v=>+v.toFixed(5));
    const p=projection.fwd(...ll);
    if(faPtInRing(ring,...p))candidates.set(ll.join(","),{ll,p,d:Infinity});
  }
  for(let i=0;i<17;i++)for(let j=0;j<17;j++)consider(w+(e-w)*(i+.5)/17,s+(n-s)*(j+.5)/17);
  ring.forEach(([x,y],i)=>{
    const [u,v]=ring[(i+1)%ring.length],len=Math.hypot(u-x,v-y);
    if(!len)return;
    for(const t of [.08,.5,.92])for(const side of [-1,1])
      consider(x+t*(u-x)+side*(v-y)/len,y+t*(v-y)-side*(u-x)/len);
  });
  const pool=[...candidates.values()],out=[];
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  pool.sort((a,b)=>dist(a.p,[0,0])-dist(b.p,[0,0]));
  let next=pool[0];
  while(next&&out.length<25){
    out.push(next.ll);
    const last=next.p;next=null;
    for(const point of pool){
      point.d=Math.min(point.d,dist(last,point.p));
      if(point.d>=Math.max(9,40/scale)&&(!next||point.d>next.d))next=point;
    }
  }
  return out.sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
}
function terrainRows(samples,cells,ground,planned,approved=null){
  const grid=new Map(cells.map(c=>[c.key,c]));
  const level=Number.isFinite(ground)&&Number.isFinite(planned)&&planned>0?ground+planned:null;
  return samples.map(({ll,ft})=>{
    const c=grid.get(Math.floor(ll[1]*120)+","+Math.floor(ll[0]*120));
    const cap=c?.k==="ok"?c.ft:null;
    const agl=level!=null&&Number.isFinite(ft)?level-ft:null;
    const risk=agl==null?"":agl<=0?"At or below terrain":cap!=null&&agl>cap?"Above grid":approved>0&&agl>approved?"Above entered approval":"";
    return {ll,ft,cap,agl,risk};
  });
}
async function terrainScan(){
  if(!S.area||!faValidate(S.area).ok||terrainJob)return;
  const sig=faSig(S.area),points=terrainPoints(S.area);
  if(!points.length||terrainCache.has(sig))return;
  terrainJob=sig;terrainError="";terrainRender();
  try{
    const query=points.map(p=>p.join(",")).join("|");
    const data=await fetchJson("/api/elevation?points="+encodeURIComponent(query),11000);
    if(data.values?.length!==points.length||!data.values.some(Number.isFinite))throw new Error("No terrain");
    terrainCache.set(sig,points.map((ll,i)=>({ll,ft:Number.isFinite(data.values[i])?Math.round(data.values[i]):null})));
    if(terrainCache.size>12)terrainCache.delete(terrainCache.keys().next().value);
  }catch{terrainError=sig}
  finally{terrainJob=null;terrainRender()}
}
function terrainDiagram(frame,cells,rows,groundView,colors){
  const {xy,ring,plot}=frame;
  const outline=ring.map(p=>xy(p).join(",")).join(" ");
  const id=groundView?"terrainClip":"gridClip";
  const heights=rows.map(r=>r.ft).filter(Number.isFinite),low=Math.min(...heights),high=Math.max(...heights);
  const rects=cells.map(c=>{
    const [x,y]=c.key.split(",").map(Number);
    const [l,t]=plot([(y+1)/120,x/120]),[r,b]=plot([y/120,(x+1)/120]);
    const label=c.k==="ok"?c.ft+" ft AGL":"No confirmed grid";
    return `<rect x="${l}" y="${t}" width="${r-l}" height="${b-t}" fill="${groundView?"#193247":colors.get(c.ft)||"#495464"}" stroke="#aec6d6" stroke-width="1.3"><title>${label}</title></rect>`;
  }).join("");
  const marks=rows.map(({ll,ft,cap,risk},i)=>{
    const [x,y]=plot(ll),value=groundView?ft:cap;
    const fill=groundView&&ft!=null?"hsl("+(194-142*(ft-low)/Math.max(1,high-low))+" 72% 66%)":"#132330";
    return `<g data-terrain-point="${i}" transform="translate(${x} ${y})" role="button" aria-pressed="${i===terrainIndex}" tabindex="0" aria-label="Point ${i+1}, ${value??"unknown"} feet ${groundView?"MSL":"AGL"}">${i===terrainIndex?'<circle r="21" stroke="#fff" stroke-width="1.5" fill="none"/>':""}<circle r="18" fill="${fill}" stroke="${risk?"#ff6060":i===terrainIndex?"white":"#7093ad"}" stroke-width="${risk||i===terrainIndex?3:1}"/><text text-anchor="middle" y="4" fill="${groundView&&ft!=null?"#081925":"white"}">${value??"?"}</text></g>`;
  }).join("");
  return `<svg viewBox="0 0 420 290" aria-label="${groundView?"Sampled elevation":"Ceiling grid"}, north up"><defs><clipPath id="${id}"><polygon points="${outline}"/></clipPath></defs><g clip-path="url(#${id})">${rects}</g><polygon points="${outline}" fill="none" stroke="#a1dafa" stroke-width="2"/><text x="9" y="17" fill="#bcd4e6">↑ N</text>${marks}</svg>`;
}
function terrainRender(){
  const panel=$("#terrainPanel"),a=S.area;
  if(!panel)return;
  const sig=faSig(a);
  if(sig!==terrainSig){terrainIndex=0;terrainSig=sig;terrainMarker?.remove();terrainMarker=null}
  panel.hidden=!a||!faValidate(a).ok;
  if(panel.hidden){panel.innerHTML="";panel._html="";$("#terrainJump").hidden=true;return}
  const cs=ceilState(LAST.controlled),rc=faReqCeil(cs),cells=rc.cells||[];
  if(terrainGeometry?.sig!==sig)terrainGeometry={sig,frame:terrainFrame(a),points:terrainPoints(a).map(ll=>({ll,ft:null}))};
  const samples=terrainCache.get(sig),frame=terrainGeometry.frame,points=samples||terrainGeometry.points;
  const ground=groundElev().ft,plan=reqPlan(cs),planned=plan.alt;
  const rows=terrainRows(points,cells,ground,planned,S.laanc?+S.laancAlt:null);
  const caps=[...new Set(cells.filter(c=>c.k==="ok").map(c=>c.ft))].sort((a,b)=>a-b);
  const colors=new Map(caps.map((ft,i)=>[ft,ft===0?"#b62f47":`hsl(${caps.length===1?203:30+i*180/(caps.length-1)} 60% 35%)`]));
  const legend=caps.map(ft=>`<span><i style="background:${colors.get(ft)}"></i>${ft} ft</span>`).join("");
  const unknown=cells.some(c=>c.k!=="ok");
  const heights=rows.map(r=>r.ft).filter(Number.isFinite),lo=Math.min(...heights),hi=Math.max(...heights);
  const risk=rows.filter(r=>r.risk),r=rows[terrainIndex];
  const unit=n=>Number.isFinite(n)?n+" ft":"Unknown";
  const heightsAGL=rows.map(r=>r.agl).filter(Number.isFinite);
  const range=heightsAGL.length?Math.min(...heightsAGL)+"–"+Math.max(...heightsAGL)+" ft AGL":"";
  const selected=r?`<p class="terrainPoint">Point ${terrainIndex+1} · ${r.ll.map(n=>n.toFixed(5)).join(", ")} · Grid ${unit(r.cap)} AGL${samples?" · Ground "+unit(r.ft)+" MSL · Estimated "+unit(r.agl)+" AGL":""} ${r.risk?" · "+r.risk:""} <button type="button" data-terrain-show>Show on map</button></p>`:"";
  const issues=[...new Set(risk.map(r=>r.risk))].join(" · ");
  const gaps=[];
  if(unknown||cells.length>=2500)gaps.push("Incomplete grid coverage. Verify the whole area.");
  if(samples&&heights.length!==rows.length)gaps.push("Some elevations are missing.");
  if(samples&&!range)gaps.push("A launch elevation and a valid planned altitude are needed to estimate AGL.");
  const link=$("#terrainJump");
  if(link){
    link.hidden=false;
    link.className=risk.length?"atRisk":"";
    link.textContent=risk.length?"Terrain warning · "+issues+" ↓":samples?"Terrain and grid · "+(range||"View samples")+" ↓":"View grid changes and check terrain ↓";
  }
  const warning=risk.length?`<p class="terrainRisk" role="alert">${issues} at ${risk.length} sampled point${risk.length===1?"":"s"}. Select a red ring to inspect the conflict.</p>`:"";
  const controls=samples?`<b>${lo}–${hi} ft MSL · ${hi-lo} ft relief</b>`:`<button type="button" data-terrain-scan ${terrainJob||!points.length?"disabled":""}>${terrainJob?"Checking terrain…":terrainError===sig?"Retry terrain":"Check terrain"}</button>`;
  const html=`<div class="terrainTop"><h2>Terrain &amp; grid ceilings</h2>${controls}</div>
    <div class="terrainMaps"><div><strong>Grid ceiling · ft AGL</strong>
    ${terrainDiagram(frame,cells,rows,false,colors)}
    <div class="terrainKey">${legend}${unknown?"<span>Gray · no confirmed grid</span>":""}</div>
    <small>${rc.live==="live"&&!rc.saved?"Live FAA grid":"Saved or pending FAA grid"} · ${cells.length} cells touched</small></div>
    <div><strong>Ground elevation · ft MSL</strong>
    ${samples?terrainDiagram(frame,cells,rows,true,colors)+`<small>${hi===lo?"All sampled heights are equal.":"Blue is lower, yellow is higher."} ${heights.length} of ${rows.length} samples returned.</small>`:
    `<p>${terrainError===sig?"Terrain unavailable. Check again later.":!points.length?"Area too narrow to sample.": "Select Check terrain to sample "+points.length+" points in one request. Editing the shape does not request terrain."}</p>`}
    </div></div>
    ${selected}${warning}
    ${gaps.length?`<p class="fa-warn">${gaps.join(" ")}</p>`:""}
    <p>${samples&&ground!=null&&Number.isFinite(planned)?"Holding "+planned+" ft above launch ("+(ground+planned)+" ft MSL) gives an estimated "+range+" across these samples. ":""}Select a point, then choose Show on map. North is up.</p>
    <small>Open Topo Data · USGS NED 10 m. Samples can miss terrain between points. Grid values are not flight approval. Check your authorization and obstacles.</small>`;
  if(panel._html!==html){panel.innerHTML=html;panel._html=html}
}
function terrainSelect(i){
  if(!S.area)return;
  const ll=terrainCache.get(faSig(S.area))?.[i]?.ll||terrainPoints(S.area)[i];
  if(!ll)return;
  terrainIndex=i;terrainRender();
  terrainMarker?.remove();
  if(MAP)terrainMarker=L.circleMarker(ll,{pane:"areaPane",radius:10,color:"#fff",weight:3,fillColor:"#e08a21",fillOpacity:.85,interactive:false}).addTo(MAP);
}
document.addEventListener("click",e=>{
  if(e.target.closest("#terrainJump")){
    e.preventDefault();$("#terrainPanel").scrollIntoView({block:"start"});return;
  }
  if(e.target.closest("[data-terrain-show]")&&MAP&&S.area){
    terrainSelect(terrainIndex);
    if(terrainMarker){faFit();$("#map").scrollIntoView({block:"center"})}
    return;
  }
  if(e.target.closest("[data-terrain-scan]"))terrainScan();
  const point=e.target.closest("[data-terrain-point]");
  if(point)terrainSelect(+point.dataset.terrainPoint);
});
document.addEventListener("keydown",e=>{
  const point=e.target.closest("[data-terrain-point]");
  if(point&&["Enter"," "].includes(e.key)){
    e.preventDefault();
    const index=+point.dataset.terrainPoint,svg=point.closest("svg").getAttribute("aria-label");
    terrainSelect(index);
    document.querySelector(`#terrainPanel svg[aria-label="${svg}"] [data-terrain-point="${index}"]`)?.focus({preventScroll:true});
  }
});
