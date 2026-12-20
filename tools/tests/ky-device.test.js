const test=require('node:test'),assert=require('node:assert/strict');
test('device approval requires owner, is single-use, revocable and expires',async()=>{
 const key='a'.repeat(64),mem=new Map(),clock=[];
 const handler=require('../../api/kydog').create({KYDOG_FLIGHT_BRIDGE_KEY:key,UPSTASH_REDIS_REST_URL:'store',UPSTASH_REDIS_REST_TOKEN:'test'},async(url,opts)=>{
  if(url!=='store'){assert.equal(opts.headers['x-ky-bridge'],key);return Response.json({flights:[],cancelled:[]})}
  const [op,k,v,flag,ttl]=JSON.parse(opts.body);let result=mem.get(k)||null;
  if(op==='SET'){if(flag!=='NX'||!mem.has(k))mem.set(k,v);if(ttl)clock.push(ttl);result='OK'}
  if(op==='GETDEL'||op==='DEL')mem.delete(k);
  if(op==='MGET')result=[mem.get(k),mem.get(v)];
  return Response.json({result})
 });
 const owner={'x-ky-bridge':key},client={origin:'https://skyclear-preflight.vercel.app'};
 async function api(action,headers,code){
  const res={setHeader(k,v){this[k]=v},status(s){this.s=s;return this},json(j){this.j=j}};
  await handler({method:'POST',headers,body:{action,code}},res);return res;
 }
 assert.equal((await api('issue',client)).s,403);
 assert.equal((await api('sync',client)).s,401);
 const code=(await api('issue',owner)).j.code;
 const first=await api('pair',client,code);
 assert.match(first['Set-Cookie'],/Secure; HttpOnly; SameSite=Strict; Max-Age=2592000/);
 assert.equal((await api('pair',client,code)).s,403);
 client.cookie=first['Set-Cookie'].split(';')[0];
 assert.equal((await api('sync',client)).s,200);
 assert.equal((await api('revoke',client)).s,403);
 assert.deepEqual(clock,[90,2592000]);
 assert.equal((await api('plans',client)).s,403);
 assert.equal((await api('pilotCode',client)).s,403);
 const pin=(await api('pilotCode',owner)).j.code;
 const linked=await api('linkPilot',client,pin);
 assert.equal(linked.s,200);
 assert.equal((await api('linkPilot',client,pin)).s,403);
 client.cookie=linked['Set-Cookie'].split(';')[0];
 assert.equal((await api('sync',client)).j.pilot,true);
 await api('revoke',owner);
 assert.equal((await api('sync',client)).s,401);
});
