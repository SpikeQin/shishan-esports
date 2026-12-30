import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {chromium} from '../web/node_modules/playwright-core/index.mjs'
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
const a=await client('admin'),s=await client('ss01'),guest=await client()

import {setTimeout as wait} from 'node:timers/promises'
import {writeFileSync} from 'node:fs'
await guest('monitor/traffic',undefined,401)
await s('monitor/traffic',undefined,403)
await s('arena/telemetry',undefined,403)
await s('recommend/telemetry',undefined,403)
const admin=await a('arena/admin')
const telemetry=await a('monitor/traffic')
assert.ok(telemetry.total.requests>0)
assert.ok(telemetry.recent.some(r=>r.route==='GET /arena/admin'&&r.authMs!=null))
const page1=await a('arena/operations/page?page=1&size=6')
const page2=await a('arena/operations/page?page=2&size=6')
assert.ok(page1.total>12)
assert.equal(new Set([...page1.rows,...page2.rows].map(r=>r.id)).size,12)
await a('arena/operations/page?size=9999',undefined,409)
const subset=await a('arena/operations/page?role=ADMIN&q='+encodeURIComponent('比分纠错'))
assert.ok(subset.rows.length&&subset.rows.every(r=>r.action==='比分纠错'&&r.role==='ADMIN'))
const metrics=await a('recommend/evaluation')
assert.ok(metrics.history.pool>0&&metrics.history.min>=1)
assert.equal(metrics.cohorts['新用户'].samples+metrics.cohorts['活跃用户'].samples,metrics.samples)
assert.equal(metrics.experiments.length,4)
assert.equal(metrics.experiments[0].score.hits,metrics.hybrid)
for(const row of metrics.experiments)assert.ok(row.score.ndcg>=0&&row.score.ndcg<=1)
writeFileSync('.local/experiment-'+schema+'.json',JSON.stringify(metrics,null,2))
console.log('Time-aware recommendation and cohorts',metrics.samples,metrics.hybrid,metrics.history)
const who=await s('account/me')
const png=(await (await import('../web/node_modules/sharp/lib/index.js')).default({create:{width:26,height:26,channels:4,background:'#a6f'}}).png().toBuffer()).toString('base64')
const portrait='arena/art/avatar/'+who.id
await a(portrait,{png},403,'PUT')
await s(portrait,{png},200,'PUT')
await guest(portrait,undefined,401)
await a(portrait,undefined,403)
assert.ok((await s('arena/mine')).avatar>0)
await s(portrait,undefined,200)
await s(portrait,{},200,'PUT')
assert.equal((await s('arena/mine')).avatar,0)
const publisher=await a('arena/telemetry')
for(let i=0;i<5;i++)await guest('recommend/hot')
const cache=await a('recommend/telemetry')
console.log('Broker verification',JSON.stringify({publisher,...cache}))
if(process.env.SS_USE_LOCAL_BROKERS==='1'){
 assert.ok(publisher.connected&&publisher.sent>0&&publisher.failed===0)
 assert.ok(cache.consumer.connected&&cache.consumer.consumed>=publisher.sent)
 assert.ok(cache.redis.connected&&cache.redis.hits>0&&cache.redis.invalidations>=cache.consumer.consumed)
}
const browser=await chromium.launch({channel:'chrome',headless:true})
const errors=[]
try{
 for(const width of [1440,390,360]){
  const p=await browser.newPage({viewport:{width,height:950},locale:'zh-CN'})
  p.setDefaultTimeout(10000)
  p.on('pageerror',e=>errors.push(e.message))
  const site='http://127.0.0.1:5173/'
  const login=async name=>{
   const [,studentNo,password]=users.find(t=>t[1]===name)
   assert.ok((await p.request.post(base+'account/login',{data:{studentNo,password}})).ok())
  }
  const click=name=>p.getByText(name,{exact:true}).first().click()
  const fit=async name=>{
    await p.waitForTimeout(230)
    await p.screenshot({path:'.local/accept-'+name+width+'.png'})
    const overflow=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open]')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.tagName,el.scrollWidth,el.clientWidth]))
    assert.deepEqual(overflow,[],name+' overflow width '+width+' '+JSON.stringify(overflow))
  }
  await login('ss01')
  await p.goto(site+'#me');await p.waitForSelector('.space .grid')
  await click('赛程日历');await p.getByLabel('下月').click();await p.getByLabel('上月').click()
  assert.equal(await p.getByText('导出待赛日历',{exact:true}).count(),0)
  await p.getByRole('button',{name:'我的收藏',exact:true}).click()
  await p.waitForSelector('.space .cards .card')
  await click('赛程日历')
  await p.waitForSelector('.space .grid')
  await fit('personal')
  await click('参赛与荣誉');await p.getByText(/冠军荣誉/).waitFor()
  assert.equal(await p.getByText('战队邀请',{exact:true}).count(),0)
  await p.getByText(/查看战队报名记录/).click()
  await p.waitForSelector('#entries')
  await p.goto(site+'#saved')
  await p.waitForSelector('.space .cards .card')
  await click('兴趣管理')
  await p.waitForSelector('.radar canvas')
  await p.getByText('推荐关注',{exact:true}).waitFor()
  await fit('interest')
  await p.goto(site+'#event/11')
  await click('数据报告');await p.waitForSelector('.report progress')
  assert.equal(await p.getByText('下载报告',{exact:true}).count(),0)
  assert.equal(await p.locator('dialog[open]').count(),0)
  await fit('report')
  await p.goto(site+'#team/2')
  await p.waitForSelector('.formchart')
  await p.getByLabel('选择对手').selectOption('3')
  await p.locator('.formchart polygon').nth(5).waitFor()
  assert.ok(await p.locator('.formchart .graphs svg').evaluate(el=>el.getBoundingClientRect().height>=140))
  assert.equal(await p.locator('.formchart .rolling').count(),0)
  await fit('form')
  await login('admin');await p.goto(site+'#admin');await p.reload()
  await p.waitForSelector('.admin-nav')
  await click('系统管理');await p.waitForSelector('.monitor .branches')
  assert.equal(await p.locator('.monitor details[open]').count(),0)
  assert.ok(await p.locator('.monitor .branches .node').count()===3)
  await fit('monitor-default')
  await p.locator('.monitor .middleware summary').click()
  await p.getByText('Redis 热榜缓存',{exact:true}).waitFor()
  await p.locator('.monitor .middleware summary').click()
  await p.locator('.monitor .requests summary').click()
  await p.locator('.monitor button.line').first().click()
  await p.getByText(/请求编号/).first().waitFor()
  await fit('monitor')
  await click('推荐分析');await click('评估推荐');await p.getByText('权重对照实验',{exact:true}).waitFor()
  await fit('experiment')
  await click('赛事管理')
  await click('赛事实况')
  await p.getByText(/异常赛事处理/).first().click()
  await fit('control')
  await click('系统管理')
  await click('操作记录')
  await p.getByPlaceholder('搜索操作、对象或姓名').fill('比分纠错')
  await p.getByText(/比分纠错 · 场次/).first().waitFor()
  await fit('logs')
  await p.close()
  console.log('Personal center, calendar, report, analytics, monitoring, experiments and paginated audit UI passed',width)
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
