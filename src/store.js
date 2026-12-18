/* ---- Storage module (Ky's brief, 2026-12-04): every save and load goes through Store. Nothing else touches localStorage,
   so export/import or a database later means changing this one place. Keys and formats are unchanged:
     skyclear.profile.v1   pilot details (+ open drone, flight type)      skyclear.aircraft.v1  aircraft added by hand
     skyclear.drones.v1    registration + Remote ID per drone {version}   skyclear.flights.v1   flights {version, activeId}
     skyclear.import-backup.v1  copy kept for Undo after an import
     skyclear.uasfm.v1     saved FAA ceiling grid refreshed on this device (same shape as data/uasfm_ca_lv.json + refreshedAt)
   Ordinary storage errors return null/false; linked or unreadable flight storage is quarantined by MissionGate. */
const Store={
  KEYS:{profile:"skyclear.profile.v1",aircraft:"skyclear.aircraft.v1",drones:"skyclear.drones.v1",flights:"skyclear.flights.v1",backup:"skyclear.import-backup.v1",uasfm:"skyclear.uasfm.v1"},
  raw(k){MissionGate.assertOperational();let v;try{v=localStorage.getItem(k)}catch(e){v=null}if(k===Store.KEYS.flights){MissionGate.observe(k,v);MissionGate.assertOperational()}return v},
  put(k,v){MissionGate.assertWrite(k,v);try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v);return true}catch(e){return false}},
  remove(k){return Store.put(k,null)},
  json(k,fallback){const r=Store.raw(k);if(r==null)return fallback;try{return JSON.parse(r)}catch(e){return fallback}},
  putJSON(k,o){return Store.put(k,JSON.stringify(o))}
};
