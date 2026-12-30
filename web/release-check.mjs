// Read-only release checks for the project database and its portable snapshot.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import { previewFile } from './src/brand.js'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const url='http://127.0.0.1:5173/'
const get=async name=>{
 const response=await fetch(url+'api/arena/'+name)
 assert.ok(response.ok);return response.json()
}
const [events,teams,matches]=await Promise.all(['events','teams','matches'].map(get))
assert.ok(teams.length>=64&&matches.length>=167&&events.length>=12)
assert.ok(events.every(e=>e.state!=='待开赛'||Date.parse(e.startAt)>=Date.now()))
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 for(const offline of [false,true]){
  const p=await browser.newPage({viewport:{width:1262,height:967},locale:'zh-CN'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(7500)
  if(offline)await p.context().setOffline(true)
  await p.goto(offline?pathToFileURL(resolve('../preview',previewFile)).href:url)
  await p.waitForSelector('.honours button')
  const champions=await p.locator('.honours button').evaluateAll(nodes=>nodes.map(n=>[n.querySelector('b').innerText,n.querySelector('em').innerText]))
  assert.ok(champions.length>=4)
  for(const [name,score] of champions){
   const [a,b]=score.split(':').map(Number)
   assert.ok(a>b,name+' '+score)
  }
  await p.getByRole('button',{name:'赛事中心',exact:true}).click()
  await p.locator('.art img').first().waitFor()
  const covers=await p.locator('.art img').evaluateAll(async imgs=>{
    await Promise.all(imgs.map(i=>{i.loading='eager';return i.decode()}));return new Set(imgs.map(i=>i.src)).size
  })
  assert.ok(covers>=12)
  if(!offline)await p.screenshot({path:'../preview/赛事中心.png',fullPage:true})
  await p.getByLabel('搜索赛事或游戏').fill('Faker')
  await p.locator('.search-hits button').first().click()
  await p.getByText(/选手档案/).first().waitFor()
  await p.locator('dialog .close').click()
  await p.getByRole('button',{name:'我的战队',exact:true}).click()
  await p.getByPlaceholder('搜索战队或选手').fill('Faker')
  await p.locator('.club-detail').click()
  await p.getByLabel('积分变化折线图').waitFor()
  await p.getByLabel('战队实力雷达图').waitFor()
  assert.equal(await p.getByText(/平均单局时长/).count(),0)
  await p.getByLabel('选择对手').selectOption('3')
  await p.getByText(/历史交锋/).waitFor()
  if(!offline)await p.screenshot({path:'../preview/战队详情.png'})
  assert.equal(await p.locator('dialog[open]').count(),0)
  await p.locator('.profiles .trend').first().waitFor()
  assert.match(p.url(),/#team\/\d+$/)
  await p.getByLabel('选择对手').selectOption('3')
  await p.locator('.formchart polygon').nth(5).waitFor()
  for(const width of [1440,390,360]){
   await p.setViewportSize({width,height:950})
   await p.waitForTimeout(150)
   const chart=p.locator('.formchart')
   assert.ok(await chart.locator('.graphs svg').evaluate(el=>el.getBoundingClientRect().height>=140))
   assert.equal(await chart.locator('.rolling').count(),0)
   assert.ok(await p.locator('.profiles .result-row').count()>0)
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
   if(!offline&&width===360)await chart.screenshot({path:'../preview/手机战队对比.png'})
  }
  await p.setViewportSize({width:1262,height:967})
  const faker=teams.flatMap(t=>t.players).find(m=>m.nickname==='Faker')
  await p.locator('.profiles').getByText('Faker ↗',{exact:true}).click()
  await p.locator('.profiles').getByText(/选手档案/).waitFor()
  assert.ok(p.url().endsWith('#player/'+faker.user_id))
  const m=matches.find(t=>t.event_id===events.find(e=>e.name.includes('S16')).id&&t.round_label==='决赛')
  await p.evaluate(id=>location.hash='event/'+id,m.event_id)
  await p.waitForSelector('.profiles .series-row')
  await p.getByText('赛事战绩',{exact:true}).click()
  await p.waitForSelector('.profiles tbody tr')
  if(!offline)await p.screenshot({path:'../preview/赛事主页.png'})
  await p.setViewportSize({width:360,height:825})
  await p.waitForTimeout(150)
  assert.ok(await p.locator('.profiles .ranking-scroll').first().evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  if(!offline)await p.screenshot({path:'../preview/手机战绩.png'})
  await p.setViewportSize({width:1262,height:967})
  await p.evaluate(id=>location.hash='match/'+id,m.id)
  await p.waitForSelector('.profiles .game-row')
  await p.setViewportSize({width:360,height:825})
  assert.equal(await p.locator('.scoreline strong').innerText(),m.sa+' : '+m.sb)
  assert.ok(await p.locator('.scoreline').evaluate(box=>{
    const [a,b]=box.querySelectorAll('button'),score=box.querySelector('strong').getBoundingClientRect()
    return a.getBoundingClientRect().right<=score.left&&score.right<=b.getBoundingClientRect().left
  }))
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360)
  if(!offline)await p.screenshot({path:'../preview/逐局比分.png'})
  await p.setViewportSize({width:1262,height:967})
  assert.equal(await p.locator('.profiles .game-row').count(),Number(m.sa)+Number(m.sb))
  assert.equal(await p.locator('.replay,.forecast').count(),0)
  await p.getByText('首页',{exact:true}).first().click()
  await p.locator('.filters').getByRole('button',{name:/待确认/}).click()
  assert.ok((await p.locator('button.match').allInnerTexts()).every(t=>t.includes('待确认')))
  assert.deepEqual(errors,[])
  console.log(offline?'Offline':'Online',teams.length,'teams',events.length,'events',matches.length,'matches',covers,'covers, honors, search, player and comparison OK')
  await p.close()
 }
}finally{await browser.close()}
