import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
const base='http://127.0.0.1:5173/api/'
const schema=process.env.SS_SCHEMA||''
assert.match(schema,/^shishan_arena_test[0-9]*$/)
const users=readFileSync('.local/'+schema+'-accounts.txt','utf8').trim().split('\n').slice(1).map(l=>l.split('\t'))
async function client(name){
 let cookie=''
 const call=async (path,body,status=200,method)=>{
  const r=await fetch(base+path,{headers:{Cookie:cookie,'Content-Type':'application/json'},method:method||(body?'POST':'GET'),body:JSON.stringify(body)})
  if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
  const res=await r.json().catch(()=>null)
  assert.equal(r.status,status,path+' '+JSON.stringify(res)?.slice(0,160)+' '+r.status)
  return res
 }
 if(name){
  const [,studentNo,password]=users.find(r=>r[1]===name)
  await call('account/login',{studentNo,password})
 }
 return call
}
const a=await client('admin'),r=await client('referee'),s=await client('ss01'),guest=await client()
await guest('arena/admin',undefined,401)
await s('arena/admin',undefined,403)
await s('arena/registry',undefined,403)
await s('recommend/audience',undefined,403)
const registry=await a('arena/registry')
if(registry.enabled)assert.ok(Object.keys(registry.instances).length===4&&Object.values(registry.instances).every(n=>n>0))
console.log('discovery',registry)
const admin=await a('arena/admin')
const evaluation=await a('recommend/evaluation')
assert.ok(evaluation.pure<=evaluation.cf && evaluation.cf<=evaluation.samples)
assert.ok(evaluation.cf-evaluation.pure<=evaluation.filled)
console.log('evaluation',evaluation)
console.log('admin, roles',admin.events.length,admin.refs.length,admin.trend.length)
console.log('teams',(await s('arena/teams')).length,(await s('arena/mine')).entries.length)
await s('recommend/views/4',{})
await s('recommend/favorites/1',{enabled:true},200,'PUT')
assert.ok((await s('recommend/favorites')).includes('1'))
console.log('model',await a('recommend/train',{}),await s('recommend/for-me'))
const picks=await s('recommend/for-me')
for(const item of picks){
 assert.ok(['ITEM_CF','POPULAR'].includes(item.method))
 assert.ok(Math.abs(item.evidence.reduce((v,e)=>v+e.weight*e.similarity,0)-item.score)<1e-6)
}
assert.ok(picks.length>0&&picks.length<=3&&picks.every(p=>!['1','4','5','8','10'].includes(p.id)))
const other=await client('ss03')
const different=await other('recommend/for-me')
assert.notDeepEqual(picks.map(p=>p.id),different.map(p=>p.id))
console.log('personalization',picks.map(p=>p.id),different.map(p=>p.id))
const apply={eventId:1,teamId:1,players:[3,4,5,6,8]}
const entry=await s('arena/entries',apply)
assert.equal((await guest('arena/events/1')).pending,1)
const full=(await guest('arena/events')).find(e=>e.id==='1')
assert.equal(full.count+full.pending,full.capacity)
await s('arena/entries',apply,409)
await s('arena/entries/'+entry.id+'/review',{approve:true},403)
await a('arena/entries/'+entry.id+'/review',{approve:false},409)
assert.ok((await s('arena/mine')).entries.some(e=>e.event_id==='1'&&e.submitted_at&&e.status==='PENDING'))
await a('arena/entries/'+entry.id+'/review',{approve:false,reason:'请补全信息'})
assert.equal((await guest('arena/events/1')).pending,0)
const next=await s('arena/entries',apply)
await a('arena/entries/'+next.id+'/review',{approve:true})
assert.equal((await s('arena/events/1')).teams.length,8)
console.log('registration, rejection, resubmission, approval passed')
await a('arena/events/1/draw',{},409)
await a('arena/events/9/draw',{})
const matches=(await a('arena/admin')).matches.filter(m=>m.event_id==='9')
assert.equal(matches.length,3)
const planner='arena/events/9/schedule'
await guest(planner+'/preview',{},401)
await s(planner+'/preview',{},403)
const initial=await a(planner+'/preview',{})
assert.equal(initial.length,3)
assert.ok(initial.every(p=>!p.fixed))
assert.ok((await a('arena/admin')).matches.filter(m=>m.event_id==='9').every(m=>!m.start_at))
for(const [i,m] of matches.entries()){
 if(i===1){
  await a(planner,initial,409)
  const updated=await a(planner+'/preview',{})
  assert.equal(updated[0].fixed,true)
  assert.ok((await a('arena/admin')).matches.filter(m=>m.event_id==='9'&&!m.start_at).length===2)
  const refusal=await a('arena/matches/'+m.id+'/slot',{start:matches[0].start_at,referee:2},409)
  assert.match(refusal.message,/主裁判.*蚀山杯四强赛.*第 1 轮第 1 场/)
 }
 m.start_at=(await a('arena/admin')).events.find(e=>e.id==='9').start_at.slice(0,11)+(10+i)+':00:00'
 await a('arena/matches/'+m.id+'/slot',{start:m.start_at,referee:2})
}
await a('arena/events/9/publish',{})
await a(planner+'/preview',{},409)
const games=async (m,sequence)=>{
 const url='arena/matches/'+m.id
 const snap=await r(url)
 for(const [i,side] of [...sequence].entries()){
   const cmd={winnerId:snap['team_'+side],version:i,requestId:randomUUID()}
   if(i===0){await s(url+'/games',cmd,403);await r(url+'/games',{...cmd,winnerId:9999},422)}
   const score=await r(url+'/games',cmd,201)
   assert.equal(score.version,i+1)
   assert.equal((await r(url+'/games',cmd)).version,i+1)
   await r(url+'/games',{...cmd,winnerId:cmd.winnerId===snap.team_a?snap.team_b:snap.team_a},409)
   await r(url+'/games',{...cmd,requestId:randomUUID()},409)
 }
 const done=await s(url)
 assert.equal(done.rating.length,2)
 assert.equal(done.games.length,sequence.length)
 assert.equal(done.rating.reduce((x,t)=>x+t.delta,0),0)
 return done
}
const viewers=Array.from({length:20},()=>new WebSocket('ws://127.0.0.1:5173/ws/matches/'+matches[0].id))
const waiting=new WebSocket('ws://127.0.0.1:5173/ws/matches/'+matches[2].id)
const advancing=[]
waiting.onmessage=e=>advancing.push(JSON.parse(e.data))
await Promise.all([...viewers,waiting].map(v=>once(v,'open',{signal:AbortSignal.timeout(5000)})))
const times=[]
for(const ws of viewers)ws.onmessage=e=>{if(JSON.parse(e.data).version===1)times.push(Date.now()-started)}
const started=Date.now()
const first=await games(matches[0],'aba')
viewers.forEach(v=>v.close())
console.log('WebSocket deliveries',times.length,'max ms',Math.max(...times))
assert.ok(times.filter(ms=>ms<2000).length>=19)
const second=await games(matches[1],'aa')
waiting.close()
assert.deepEqual(advancing.map(m=>[m.team_a,m.team_b,m.status]),[
 [first.winner_id,null,'WAITING'],[first.winner_id,second.winner_id,'READY']])
console.log('Waiting final received both qualifier updates before the first game')
const final=await games(matches[2],'bb')
assert.equal(first.winner_id,final.team_a)
assert.equal(second.winner_id,final.winner_id)
assert.equal(final.games.length+first.games.length+second.games.length,7)
assert.equal((await s('arena/events/9')).champion,final.b)
console.log('3 matches 7 games, champion, Elo, retries passed')
