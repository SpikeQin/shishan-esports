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
import {createRequire} from 'node:module'
import {setTimeout as wait} from 'node:timers/promises'
const {chromium}=createRequire(new URL('../web/package.json',import.meta.url))('playwright-core')
const state=async()=> (await a('arena/admin')).events.find(e=>e.id==='1')
const schedule=async()=> (await a('arena/admin')).matches.filter(m=>m.event_id==='1')
if((await state()).status==='OPEN')await a('arena/events/1/draw',{})
const list=await schedule()
assert.equal(list.length,7)
assert.equal(new Set(list.slice(0,4).flatMap(m=>[m.team_a,m.team_b])).size,8)
if((await state()).status==='DRAWN'){
 if(list.some(m=>!m.start_at))await a('arena/events/1/publish',{},409)
 const path='arena/events/1/schedule'
 const proposal=await a(path+'/preview',{})
 assert.equal(proposal.length,7)
 assert.equal(new Set(proposal.map(p=>p.start+'-'+p.referee)).size,7)
 assert.equal((await schedule()).filter(m=>m.start_at).length,proposal.filter(p=>p.fixed).length)
 await s(path,proposal,403)
 await a(path,proposal)
 assert.ok((await schedule()).every(m=>m.start_at&&m.referee_id))
 console.log('Schedule preview and transactional save passed')
 await a('arena/events/1/publish',{})
}
const snapshot=m=>guest('arena/matches/'+m.id)
async function score(m){
 const old=await snapshot(m)
 assert.ok(old.team_a&&old.team_b)
 const command={winnerId:old.team_a,requestId:randomUUID(),version:old.version}
 const path='arena/matches/'+m.id+'/games'
 const start=Date.now()
 const res=await r(path,command,201)
 assert.equal(res.version,old.version+1)
 return start
}
const first=list[0]
if(!first.version){
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const context=await browser.newContext({viewport:{width:1100,height:870}})
  const pages=[]
  async function viewer(i){
   const page=await context.newPage()
   page.setDefaultTimeout(18000)
   await page.addInitScript(()=>{
    const Original=window.WebSocket
    window.WebSocket=class extends Original{
     constructor(...args){super(...args);window.liveSocket=this}
    }
   })
   await page.goto('http://127.0.0.1:5173/#event/1')
   await page.waitForSelector('.duel')
   assert.equal(await page.locator('.duel').count(),7)
   if(i===0)await page.locator('.tree-window').screenshot({path:'.local/eight.png'})
   await page.locator('.duel').first().click()
   await page.waitForFunction(()=>window.liveSocket?.readyState===1&&document.querySelector('.board b')?.innerText==='0 : 0')
   await page.evaluate(()=>{
    window.delivered=0
    new MutationObserver(()=>{
     if(!window.delivered&&document.querySelector('.board b')?.innerText==='1 : 0')window.delivered=Date.now()
    }).observe(document.querySelector('.board'),{childList:true,subtree:true,characterData:true})
   })
   return page
  }
  for(let i=0;i<20;i+=4)pages.push(...await Promise.all([0,1,2,3].map(j=>viewer(i+j))))
  const standalone=await context.newPage()
  standalone.setDefaultTimeout(10000)
  await standalone.goto('http://127.0.0.1:5173/#match/'+first.id)
  await standalone.getByText('● 实时同步').waitFor()
  const start=await score(first)
  await wait(2200)
  const times=(await Promise.all(pages.map(p=>p.evaluate(()=>window.delivered)))).filter(Boolean).map(t=>t-start)
  console.log('Browser deliveries',times.length,'within 2s',times.filter(t=>t<=2000).length,'max ms',Math.max(...times))
  assert.ok(times.filter(t=>t<=2000).length>=19)
  const p=pages[0]
  await p.evaluate(()=>{window.previous=window.liveSocket;window.liveSocket.close()})
  await score(first)
  await p.waitForFunction(()=>window.liveSocket!==window.previous&&window.liveSocket.readyState===1&&document.querySelector('.board b')?.innerText==='2 : 0')
  assert.equal((await snapshot(first)).sa,2)
  await standalone.waitForFunction(()=>document.querySelector('.scoreline strong')?.innerText==='2 : 0')
  await p.locator('dialog .close').click()
  await p.waitForFunction(()=>document.querySelector('.duel strong b')?.innerText==='2')
  console.log('Standalone match and event streams updated')
  console.log('Disconnected browser fetched final snapshot on reconnect')
 }finally{await browser.close()}
}
for(const m of list){
 let snap=await snapshot(m)
 while(snap.status!=='FINISHED'){
  assert.ok(snap.version<3)
  await score(m)
  snap=await snapshot(m)
 }
 assert.equal(snap.rating.length,2)
 assert.equal(snap.rating.reduce((n,r)=>n+r.delta,0),0)
 assert.equal(snap.games.length,2)
}
const final=await snapshot(list.at(-1))
assert.equal((await guest('arena/events/1')).champion,final.a)
const result=await schedule()
assert.equal(result.filter(m=>m.status==='FINISHED').length,7)
for(const m of result.slice(0,6)){
 const next=result.find(n=>n.round_no===m.round_no+1&&n.slot_no===Math.ceil(m.slot_no/2))
 assert.equal(next[m.slot_no%2?'team_a':'team_b'],m.winner_id)
}
const champion=(await guest('arena/ranking')).find(t=>t.id===final.winner_id)
assert.equal(champion.last_delta,final.delta_a)
assert.ok(!(await guest('recommend/hot')).includes('1'))
assert.ok(!(await s('recommend/for-me')).some(e=>e.id==='1'))
console.log('8 teams, 7 matches, 14 games, 14 Elo entries, champion, ranking and recommendation removal passed')
