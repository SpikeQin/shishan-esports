import {mysqlArgs} from '../db/connection.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
const base='http://127.0.0.1:5173/api/'
const schema=process.env.SS_SCHEMA||''
assert.match(schema,/^shishan_arena_test[0-9]+$/)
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

import {spawnSync} from 'node:child_process'
import {performance} from 'node:perf_hooks'
const sql=input=>{
 const res=spawnSync('mysql',[...mysqlArgs,'-Ns',schema],
  {env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD},encoding:'utf8',windowsHide:true,input})
 assert.equal(res.status,0,res.stderr);return res.stdout.trim()
}
assert.ok(process.env.SS_DB_PASSWORD)
const pref={games:['LOL'],teams:['1'],players:['3']}
await s('recommend/preferences',pref,200,'PUT')
const picks=await s('recommend/feed')
assert.deepEqual(picks.prefs,pref)
for(const p of picks.items)assert.ok(Math.abs(p.score-Object.values(p.parts).reduce((a,b)=>a+b,0))<1e-6)
const hidden=picks.items[0].id
for(const kind of ['HIDE','LESS','RESET']){
 await s('recommend/feedback/'+hidden,{kind},200,'PUT')
 const changed=await s('recommend/feed')
 assert.equal(changed.feedback[hidden],kind==='RESET'?undefined:kind)
 if(kind!=='RESET')assert.ok(changed.items.every(p=>p.id!==hidden))
}
await s('arena/read',['notice-test'])
assert.ok((await (await client('ss01'))('arena/read')).includes('notice-test'))
const png=(await (await import('../web/node_modules/sharp/lib/index.js')).default({create:{width:8,height:8,channels:4,background:'#af0'}}).png().toBuffer()).toString('base64')
for(const [user,path] of [[s,'team/1'],[a,'event/5']]){
 await user('arena/art/'+path,{png},200,'PUT')
 assert.equal((await fetch(base+'arena/art/'+path)).status,200)
 await user('arena/art/'+path,{},200,'PUT')
}
await s('arena/art/event/5',{png},403,'PUT')
for(const port of [18081,18082,18083]){
 const origin='http://127.0.0.1:'+port
 const spec=await (await fetch(origin+'/v3/api-docs')).json()
 assert.ok(Object.keys(spec.paths).length>4,port+' missing OpenAPI paths')
 assert.ok((await fetch(origin+'/swagger-ui/index.html')).ok)
 console.log('OpenAPI',port,Object.keys(spec.paths).length,'paths')
}
const status=await a('arena/registry')
assert.ok(Object.values(status.health).length===4&&Object.values(status.health).every(x=>x==='UP'),JSON.stringify(status))
console.log('Health, hybrid breakdown, feedback, cross-session read sync, image upload and authorization passed')
const date=offset=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10)+'T11:00'
for(const [index,[format,bestOf,capacity,expected]] of [['GROUP',1,4,7],['SWISS',3,8,19],['DOUBLE',5,4,7],['SINGLE',1,16,15],['SINGLE',1,32,31]].entries()){
 const game=capacity>8?'CS2':'LOL'
 const {id}=await a('arena/events',{name:'回归 '+format+' '+capacity,game,capacity,format,bestOf,...(format==='GROUP'?{venue:'A101',equipment:'机器01,机器02',hours:2,rest:1}:{}),deadline:date(2),start:date(3)})
 const path='arena/events/'+id
 await a(path+'/info',{rules:'净胜局',prizes:'奖杯',bulletin:'已发布'},200,'PUT')
 await a(path+'/open',{})
 assert.equal((await guest(path)).bulletin,'已发布')
 // Populate test-only teams and advance the clock. All reviews, draws, progress and settlements use real endpoints.
 assert.match(id,/^\d+$/)
 const ids=sql(`INSERT INTO t_entry(event_id,team_id,captain_id)
 SELECT ${id},id,captain_id FROM t_team WHERE game_code='${game}' AND id NOT IN (SELECT team_id FROM t_retired_team) ORDER BY id LIMIT ${capacity};
 INSERT INTO t_entry_player(entry_id,event_id,user_id,nickname)
 SELECT x.id,x.event_id,p.user_id,u.nickname FROM t_entry x JOIN t_team_member p ON p.team_id=x.team_id JOIN t_user u ON u.id=p.user_id
 WHERE x.event_id=${id} AND p.status='JOINED';
 UPDATE t_event SET deadline=CURDATE()-INTERVAL ${45+index*5} DAY,start_at=CURDATE()-INTERVAL ${44+index*5} DAY WHERE id=${id};
 SELECT id FROM t_entry WHERE event_id=${id};`).split(/\s+/)
 assert.equal(ids.length,capacity)
 await a('arena/entries/batch',{ids,approve:true})
 await a(path+'/draw',{})
 const plan=await a(path+'/schedule/preview',{})
 assert.equal(plan.length,expected-(format==='DOUBLE'?1:0))
 if(format==='GROUP'){
  const starts=plan.map(p=>Date.parse(p.start))
  assert.ok(starts.slice(1).every((t,i)=>t-starts[i]>=7200000))
  assert.ok(starts[2]-starts[1]>=10800000)
 }
 await a(path+'/schedule',plan)
 await a(path+'/publish',{})
 const list=async()=> (await guest('arena/matches')).filter(m=>m.event_id===id)
 let finished=0
 while(finished<expected){
  const ready=(await list()).filter(m=>m.status==='READY')
  assert.ok(ready.length,'No pairings in '+format+' after '+finished)
  for(let m of ready){
   assert.equal(m.best_of,bestOf)
   const route='arena/matches/'+m.id
   if(format==='GROUP'&&!finished){
    assert.ok(!Object.hasOwn(await guest(route),'hasProof'))
    await r('arena/art/proof/'+m.id,{png},409,'PUT')
    await a('arena/art/proof/'+m.id,undefined,409)
   }
   const participant=[m.team_a,m.team_b].includes('1')
   if(participant&&format==='GROUP'&&m.round_no===1){
     await s(route+'/checkin',{},409)
     assert.match(m.id,/^[0-9]+$/)
     const original=sql(`SELECT start_at FROM t_match WHERE id=${m.id}`)
     sql(`UPDATE t_match SET start_at=NOW() WHERE id=${m.id}`)
     const {chromium}=await import('../web/node_modules/playwright-core/index.mjs')
     const browser=await chromium.launch({channel:'chrome',headless:true})
     try{
       const page=await browser.newPage()
       page.setDefaultTimeout(8000)
       const [,studentNo,password]=users.find(row=>row[1]==='ss01')
       assert.ok((await page.request.post(base+'account/login',{data:{studentNo,password}})).ok())
       await page.goto('http://127.0.0.1:5173/#match/'+m.id)
       await page.getByText('查看最新战报').click()
       assert.equal(await page.locator('dialog input[type=file]').count(),0)
       const verified=page.waitForResponse(res=>res.url().endsWith('/checkin'))
       await page.getByRole('button',{name:'代表战队签到'}).click()
       assert.equal((await verified).status(),200)
       await page.getByText(/· 已签到/).waitFor()
     }finally{await browser.close()}
     assert.ok((await guest(route)).arrivals.some(team=>team.team_id==='1'))
     console.log('One-click team check-in and time window passed')
     await s(route+'/checkin',{})
     assert.equal((await guest(route)).arrivals.filter(team=>team.team_id==='1').length,1)
     sql(`UPDATE t_match SET start_at='${original}' WHERE id=${m.id}`)
   }else if(participant)await s(route+'/checkin',{},409)
   if(format==='GROUP'&&participant&&!finished){
     await s(route+'/forfeit',{version:m.version,teamId:m.team_b,reason:'缺席'},403)
   }
   if(format==='GROUP'&&participant&&m.round_no===1){
    assert.equal((await guest(route)).arrivals[0].team_id,'1')
    m=await r(route+'/forfeit',{version:m.version,teamId:m.team_b,reason:'缺席'},201)
    await s(route+'/appeal',{reason:'核实缺席'})
    const item=(await s('arena/mine')).appeals.find(x=>x.match_id===m.id)
    await a('arena/appeals/'+item.id,{reason:'复核原判'})
    assert.ok((await s('arena/mine')).appeals.find(x=>x.id===item.id).ruling)
   }else{
    const winnerId=format==='DOUBLE'&&m.round_no===5?m.team_b:m.team_a
    for(let j=0;j<Math.ceil(bestOf/2);j++)m=await r(route+'/games',{version:m.version,winnerId,requestId:randomUUID()},201)
   }
   assert.equal(m.status,'FINISHED')
   assert.equal(m.rating[0].delta+m.rating[1].delta,0)
   if(format==='GROUP'&&m.round_no===3&&finished===5){
     const flip=async match=>{
      const data={version:match.version,winners:[match.team_b],reason:'复核循环赛晋级'}
      const preview=await a(route+'/correct/preview',data)
      assert.equal(preview.winner,match.team_b)
      assert.equal((await guest(route)).version,match.version)
      await a(route+'/correct',data)
      const updated=await guest(route)
      assert.equal(updated.winner_id,match.team_b)
      return updated
     }
     const changed=await flip(m)
     const versions=await a(route+'/revisions')
     assert.deepEqual(JSON.parse(versions[0].winners),[m.team_a])
     await a(route+'/correct',{version:changed.version,winners:[m.team_a],reason:'载入修正前比分'})
     assert.equal((await guest(route)).winner_id,m.team_a)
     assert.equal((await list()).filter(item=>item.status==='READY').length,1)
   }
   finished++
  }
 }
 assert.equal((await list()).length,expected)
 const info=await guest(path)
 assert.equal(info.status,'FINISHED')
 assert.ok(info.champion)
 console.log(format,capacity,'BO'+bestOf,finished,'matches, champion',info.champion)
}
const before=(await guest('arena/matches')).filter(m=>m.event_id==='5')
assert.ok(before.length===3&&before.every(m=>!m.winner_id))
const newTime=date(17)
await s('arena/events/5/postpone',{start:newTime,reason:'延期申请'},403)
await a('arena/events/5/postpone',{start:newTime,reason:'场馆检修'})
const adjusted=(await guest('arena/events')).find(e=>e.id==='5')
assert.equal(adjusted.delayReason,'场馆检修')
assert.equal(adjusted.startAt.slice(0,16),newTime)
const after=(await guest('arena/matches')).filter(m=>m.event_id==='5')
for(const m of before){
 const updated=after.find(t=>t.id===m.id)
 assert.equal(updated.referee_id,m.referee_id)
 assert.equal(updated.version,m.version+1)
 assert.equal(updated.team_a,m.team_a)
}
await a('arena/events/1/postpone',{start:newTime,reason:'完赛禁止延期'},409)
console.log('Postponement, notifications, role and recorded score protection passed')
const times=[]
await Promise.all(Array.from({length:10},async()=>{
 for(let i=0;i<10;i++){
  const start=performance.now()
  await guest('arena/'+['events','matches','ranking','teams'][i%4])
  times.push(Math.round(performance.now()-start))
 }
}))
times.sort((a,b)=>a-b)
console.log('Public API, concurrency 10, requests',times.length,'median',times[49],'ms, p95',times[94],'ms, max',times.at(-1),'ms')
