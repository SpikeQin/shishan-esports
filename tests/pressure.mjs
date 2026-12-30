// Bounded loopback-only test. Never run against a shared project database.
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {writeFile,readFile} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
const schema=process.env.SS_SCHEMA||''
assert.match(schema,/^shishan_arena_test[0-9]+$/)
const origin='http://127.0.0.1:5173/api/'
const credentials=await readFile('.local/'+schema+'-accounts.txt','utf8')
const [,studentNo,password]=credentials.trim().split('\n').map(x=>x.trim().split('\t')).find(c=>c[1]==='admin')
const login=await fetch(origin+'account/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({studentNo,password})})
assert.equal(login.status,200)
const Cookie=login.headers.get('set-cookie').split(';')[0]
await login.arrayBuffer()
const admin=async path=>{
 const r=await fetch(origin+path,{headers:{Cookie},signal:AbortSignal.timeout(12000)})
 assert.ok(r.ok,path+' '+r.status);return r.json()
}
const events=await admin('arena/events')
assert.ok(events.some(e=>e.name.startsWith('回归 ')),'Expected isolated end-to-end database')
const endpoints=['arena/events','arena/ranking','arena/matches?eventId=11','arena/teams','arena/matches','arena/events/12']
const number=n=>Number(n.toFixed(1))
function stats(ms){
 const v=[...ms].sort((a,b)=>a-b)
 const p=value=>number(v[Math.max(0,Math.ceil(v.length*value)-1)]||0)
 return {p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)}
}
async function tier(concurrency,duration,paths,maxRequests){
 const counts={},delays=[],issues={},started=performance.now()
 let next=0,bytes=0,success=0
 const endpoint=Object.fromEntries(paths.map(p=>[p,[]]))
 async function worker(){
  while(performance.now()-started<duration&&next<maxRequests){
   const i=next++,path=paths[i%paths.length],begin=performance.now()
   try{
    const r=await fetch(origin+path,{signal:AbortSignal.timeout(12000),redirect:'error'})
    counts[r.status]=(counts[r.status]||0)+1
    const body=await r.text()
    if(!r.ok)throw Error('HTTP '+r.status)
    const data=JSON.parse(body)
    if(path==='arena/events/12'?data.id!=='12':!Array.isArray(data)||!data.length)throw Error('empty or malformed data')
    const took=performance.now()-begin
    success++;bytes+=body.length;delays.push(took);endpoint[path].push(took)
   }catch(e){const msg=e.cause?.code||e.message;issues[msg]=(issues[msg]||0)+1}
  }
 }
 await Promise.all(Array.from({length:concurrency},worker))
 const seconds=(performance.now()-started)/1000
 const summary={concurrency,seconds:number(seconds),requests:next,success,failed:next-success,rps:number(success/seconds),...stats(delays),counts,issues}
 console.log('Pressure',JSON.stringify(summary))
 return {...summary,characters:bytes,paths:Object.fromEntries(Object.entries(endpoint).map(([path,v])=>[path,{ok:v.length,...stats(v)}]))}
}
const results=[]
for(const path of endpoints)await admin(path)
await tier(3,1200,endpoints,180)
for(const c of [10,30,60,100]){
 const row=await tier(c,8500,endpoints,7000)
 results.push(row)
 if(row.failed>row.requests*.05||row.p95>6000)break
 await wait(1000)
}
const traffic=await admin('monitor/traffic')
const cache=await admin('recommend/telemetry')
const publication=await admin('arena/telemetry')
const output={schema,when:new Date(),origin,results,traffic:traffic.total,cache,publication}
await writeFile('.local/pressure-'+schema+'.json',JSON.stringify(output,null,2))
assert.equal(results.length,4)
assert.ok(results.every(x=>x.failed===0&&x.success>0))
console.log('Pressure passed, valid responses',results.reduce((n,r)=>n+r.success,0))
