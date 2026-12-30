import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright-core'
const schema=process.env.SS_SCHEMA
assert.match(schema||'',/^shishan_arena_test\d+$/)
const users=readFileSync('../.local/'+schema+'-accounts.txt','utf8').trim().split('\n').slice(1).map(l=>l.split('\t'))
const site='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome',headless:true})
const errors=[]
async function account(name,width=1440){
 const page=await browser.newPage({viewport:{width,height:960},locale:'zh-CN'})
 page.setDefaultTimeout(6500)
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 async function api(path,body,status=200,method){
  const r=await page.request.fetch(site+'/api/'+path,{method:method||(body?'POST':'GET'),data:body})
  const result=await r.json().catch(()=>null)
  assert.equal(r.status(),status,path+' '+r.status()+' '+JSON.stringify(result)?.slice(0,150))
  return result
 }
 const [,studentNo,password]=users.find(u=>u[1]===name)
 const user=await api('account/login',{studentNo,password})
 return {page,api,user}
}
async function snap(page,file){
 await page.waitForTimeout(500)
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),page.viewportSize().width)
 await page.screenshot({path:'../.local/'+file+'.png'})
}
try{
 const {api:a,page}=await account('admin')
 const {api:s,page:phone}=await account('ss01',390)
 const {api:b}=await account('ss02')
 const {api:r}=await account('referee')
 const run=String(Date.now())
 const time=d=>new Date(Date.now()+d*86400000).toISOString().slice(0,10)+'T10:00:00'
 if(!process.argv.includes('--ui')){
  const form={name:'生命周期'+run,game:'LOL',capacity:4,deadline:time(3),start:time(4)}
  const draft=(await a('arena/events',form)).id
  await a('arena/events/'+draft,{},200,'DELETE')
  assert.ok(!(await a('arena/admin')).events.some(e=>e.id===draft))
  const eventId=(await a('arena/events',form)).id
  const path='arena/events/'+eventId
  await a(path+'/open',{})
  const enroll=()=>s('arena/entries',{teamId:1,eventId,players:[3,4,5,6,7]})
  const entry=await enroll()
  await b('arena/entries/'+entry.id+'/withdraw',{},403)
  await a('arena/entries/'+entry.id+'/review',{approve:true})
  await s('arena/entries/'+entry.id+'/withdraw',{})
  assert.equal((await b('arena/mine')).entries.find(e=>e.id===entry.id).status,'WITHDRAWN')
  assert.equal((await s(path)).teams.length,0)
  assert.equal((await a('arena/entries')).find(e=>e.id===entry.id).players.split(' · ').length,5)
  const second=await enroll()
  await a(path+'/cancel',{reason:'场馆临时关闭'})
  await s(path,undefined,404)
  await a('arena/entries/'+second.id+'/review',{approve:true},409)
  assert.equal((await b('arena/mine')).entries.find(e=>e.id===second.id).status,'CANCELLED')
  const team='arena/teams/'+(await s('arena/teams',{name:'交接'+run,game:'CS2'})).id
  await b(team+'/join',{});await s(team+'/members/4',{approve:true})
  await s(team+'/captain',{userId:'4'})
  await s(team+'/retire',{},403)
  await b(team+'/retire',{})
  await s(team+'/join',{},409)
  await s('arena/teams/1/retire',{},409)
  console.log('Draft deletion, approved entry archive, resubmission, cancellation, captain transfer and retirement passed')
  const event=(await a('arena/admin')).matches.filter(m=>m.event_id==='9')
  const final=event.at(-1)
  const get=m=>a('arena/matches/'+m.id)
  const change=(m,winners,status=200)=>a('arena/matches/'+m.id+'/correct',{version:m.version,winners,reason:'复核原始对局记录'},status)
  const semifinal=event[0]
  await change(semifinal,[semifinal.team_b,semifinal.team_a,semifinal.team_b],409)
  const before=await get(final)
  const url='arena/matches/'+final.id
  await s(url+'/correct',{version:before.version,winners:[before.team_a,before.team_a],reason:'测试'},403)
  const watcher=await browser.newPage({viewport:{width:1440,height:940}})
  await watcher.goto(site+'/#watch/'+final.id)
  await watcher.getByText('实时连接',{exact:true}).waitFor()
  await watcher.waitForSelector('.champ')
  const old=before.games.map(g=>g.winner_id)
  const newId=before.team_a===old[0]?before.team_b:before.team_a
  await change(before,[newId,newId])
  const corrected=await get(final)
  assert.equal(corrected.winner_id,newId)
  assert.equal(corrected.rating.length,2)
  assert.equal(corrected.rating.reduce((n,t)=>n+t.delta,0),0)
  assert.equal(corrected.rating.find(t=>t.team_id===newId).delta>0,true)
  const expected=corrected.team_a===newId?corrected.a:corrected.b
  assert.equal((await a('arena/events/9')).champion,expected)
  await watcher.locator('.champ').filter({hasText:expected}).waitFor()
  await snap(watcher,'screen-final')
  await change(before,old,409)
  await change(corrected,[corrected.team_a,corrected.team_b])
  const reopened=await get(final)
  assert.equal(reopened.status,'LIVE')
  assert.equal(reopened.rating.length,0)
  assert.equal((await a('arena/events/9')).champion,null)
  const done=await r(url+'/games',{version:reopened.version,requestId:randomUUID(),winnerId:reopened.team_a},201)
  assert.equal(done.games.length,3)
  assert.equal(done.games[2].game_no,3)
  assert.equal(done.rating.length,2)
  await watcher.close()
  const next=(await a('arena/admin')).matches.find(m=>m.event_id==='2'&&m.status==='READY')
  const other=await account('ss06')
  const role='account/users/'+other.user.id
  await a(role,{enabled:true,role:'REF'},200,'PUT')
  const swap=(referee,version)=>a('arena/matches/'+next.id+'/referee',{referee,version,reason:'临时调整'})
  await swap(other.user.id,next.version)
  assert.equal((await get(next)).referee_id,other.user.id)
  await swap(next.referee_id,next.version+1)
  await a(role,{enabled:true,role:'STUDENT'},200,'PUT')
  const log=await a('arena/operations')
  assert.ok(['更换裁判','比分纠错','撤回报名','解散战队','取消赛事','调整账号'].every(action=>log.some(l=>l.action===action)))
  await s('arena/operations',undefined,403)
  console.log('Protected downstream bracket, correction broadcast, Elo, champion reversal, reopened BO3, reassignment and audit passed')
 }
 await page.goto(site+'/#admin')
 const click=(label)=>page.getByText(label,{exact:true}).first().click()
 await page.waitForSelector('.admin-nav')
 await click('推荐分析')
 await page.waitForSelector('.heat canvas')
 await page.getByText(/仅 ItemCF 的前三项覆盖/).waitFor()
 await snap(page,'heatmap')
 await click('系统管理')
 await click('操作记录')
 await page.getByPlaceholder('搜索操作、对象或姓名').fill('比分纠错')
 const download=page.waitForEvent('download')
 await click('导出 Excel')
 const file=await download
 await file.saveAs('../.local/tournament.xlsx')
 await click('赛事管理')
 await click('赛事实况')
 await page.getByLabel('选择实况赛事').waitFor()
 assert.equal(await page.getByLabel('观赛网络').count(),0)
 assert.equal(await page.getByText('开启局域网观赛',{exact:true}).count(),0)
 await page.locator('select[aria-label="选择实况赛事"]').selectOption('9')
 const tools=page.locator('details.match-tools').filter({hasText:'比分纠错'}).first()
 assert.equal(await tools.evaluate(el=>el.open),false)
 await tools.locator('summary').click()
 await tools.getByText('比分纠错',{exact:true}).click()
 await page.waitForSelector('.adjust')
 await snap(page,'control')
 await phone.goto(site)
 await phone.locator('.account').click()
 await phone.getByText('个人中心',{exact:true}).click()
 await phone.getByText('兴趣管理',{exact:true}).click()
 await phone.waitForSelector('.radar canvas')
 await snap(phone,'radar')
 const last=(await a('arena/admin')).matches.find(m=>m.event_id==='9'&&m.round_no===2)
 await phone.goto(site+'/#watch/'+last.id)
 await phone.waitForSelector('.champ')
 await snap(phone,'screen-mobile')
 await phone.getByText('查看对阵树',{exact:true}).click()
 await phone.waitForSelector('.duel')
 await phone.locator('.duel').first().click()
 await phone.waitForSelector('.screen-result')
 assert.deepEqual(errors,[])
 console.log('Desktop and mobile live screen, chart, admin controls and Excel download passed')
}finally{await browser.close()}
