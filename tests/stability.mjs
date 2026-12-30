// Run only on the disposable regression instance, after the pressure measurements.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {chromium} from '../web/node_modules/playwright-core/index.mjs'

const schema=process.env.SS_SCHEMA||''
assert.match(schema,/^shishan_arena_test\d+$/)
const site='http://127.0.0.1:5173/'
const people=(await readFile('.local/'+schema+'-accounts.txt','utf8')).trim().split('\n').map(row=>row.trim().split('\t'))
const errors=[],latency=[],samples=[]
const seconds=180
async function probe(name){
 const start=performance.now()
 const response=await fetch(site+'api/arena/'+name,{signal:AbortSignal.timeout(10000)})
 assert.ok(response.ok,name+' '+response.status)
 const rows=await response.json()
 assert.ok(Array.isArray(rows)&&rows.length>0,name+' empty')
 latency.push(performance.now()-start)
 return rows
}
assert.ok((await probe('events')).some(e=>e.name.startsWith('回归 ')),'Expected isolated regression data')
latency.length=0
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 async function open(id,width=1200){
  const page=await browser.newPage({viewport:{width,height:760},locale:'zh-CN'})
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(10000)
  if(id){
   const [,studentNo,password]=people.find(p=>p[1]===id)
   const login=await page.request.post(site+'api/account/login',{data:{studentNo,password}})
   assert.ok(login.ok(),id+' login failed')
  }
  return page
 }
 const student=await open('ss01',390)
 let retired=0
 student.on('request',r=>{if(r.url().endsWith('/retire'))retired++})
 await student.goto(site+'#teams')
 await student.getByText('解散战队',{exact:true}).first().click()
 await student.locator('.confirm-box[open]').first().waitFor({state:'visible'})
 assert.ok(await student.locator('.confirm-box').evaluate(el=>el.scrollWidth<=el.clientWidth))
 await student.keyboard.press('Escape')
 await student.locator('.confirm-box').waitFor({state:'detached'})
 assert.equal(retired,0)
 await student.close()

 const admin=await open('admin')
 await admin.goto(site+'#admin')
 await admin.locator('.admin-nav').getByText('系统管理').click()
 await admin.locator('.admin-sub').getByText('操作记录').click()
 const log=admin.getByPlaceholder('搜索操作、对象或姓名')
 await log.waitFor()
 await admin.reload()
 await log.waitFor()
 await admin.context().clearCookies()
 await admin.getByText('刷新数据',{exact:true}).click()
 await admin.getByPlaceholder('请输入账号').waitFor()
 assert.equal(await admin.locator('.admin-nav').count(),0)
 await admin.close()

 const p=await open()
 await p.goto(site+'#events')
 const search=p.getByLabel('搜索赛事或游戏')
 await search.fill('S16')
 await p.locator('.cards .card').first().click()
 await p.locator('.profiles .mast').first().waitFor({state:'visible'})
 await p.goBack()
 await search.waitFor()
 assert.equal(await search.inputValue(),'S16')
 await p.locator('nav').getByText('我的战队').click()
 const game=p.getByLabel('战队游戏')
 await game.selectOption('CS2')
 await p.getByLabel('参赛赛事').selectOption('12')
 const last=p.locator('.club-detail').last()
 await last.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
 const y=await p.evaluate(()=>scrollY)
 assert.ok(y>200,'Expected a scrolled list')
 await last.click()
 await p.locator('.profiles h2').first().waitFor({state:'visible'})
 await p.locator('.profiles .heading .more').click()
 await game.waitFor()
 assert.equal(await game.inputValue(),'CS2')
 assert.equal(await p.getByLabel('参赛赛事').inputValue(),'12')
 await p.waitForFunction(offset=>Math.abs(scrollY-offset)<6,y)
 console.log('Cancel, session expiry, admin tab, filters and scroll restoration passed')

 const cdp=await p.context().newCDPSession(p)
 const route=async(hash,selector)=>{
  await p.evaluate(target=>{location.hash=target},hash)
  // waitForSelector returns a remote ElementHandle that can pin the old DOM in Chrome.
  await p.locator(selector).first().waitFor({state:'visible'})
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,hash+' overflow')
 }
 const sample=async()=>{
  await cdp.send('HeapProfiler.collectGarbage')
  const heap=await cdp.send('Runtime.getHeapUsage')
  const dom=await cdp.send('Memory.getDOMCounters')
  samples.push({heapMiB:+(heap.usedSize/1048576).toFixed(2),nodes:dom.nodes,listeners:dom.jsEventListeners})
 }
 await route('home','.hero')
 const start=performance.now(),end=start+seconds*1000
 let cycles=0,requests=0
 const views=[['team/2','.profiles h2'],['event/11','.profiles .mast'],['rank','.ranking-scroll tbody tr'],['teams','.club-detail'],['event/1','.profiles .mast'],['home','.hero']]
 console.log('Starting '+seconds+'s local browser and read soak')
 await Promise.all([
  (async()=>{
   while(performance.now()<end){
    await Promise.all(['events','matches','teams','ranking'].map(probe))
    requests+=4
    await wait(1000)
   }
  })(),
  (async()=>{
   while(performance.now()<end){
    for(const [hash,selector] of views){
     await route(hash,selector)
     await wait(750)
    }
    cycles++
    if(cycles===1||cycles%10===0)await sample()
   }
   await sample()
  })()
 ])
 assert.deepEqual(errors,[])
 latency.sort((a,b)=>a-b)
 const result={schema,elapsedSeconds:+((performance.now()-start)/1000).toFixed(1),
  cycles,views:cycles*views.length,requests,errors:errors.length,p95Ms:+latency[Math.ceil(latency.length*.95)-1].toFixed(1),samples}
 await writeFile('.local/stability-'+schema+'.json',JSON.stringify(result,null,2)+'\n')
 // Compare equivalent home views after warm-up, allowing dynamic text/notification counts.
 const warm=samples[1],lastSample=samples.at(-1)
 assert.ok(lastSample.nodes<warm.nodes*2&&lastSample.listeners<warm.listeners*2,
  'Retained DOM nodes or event listeners doubled at the same route')
 console.log('Stability passed',JSON.stringify(result))
}finally{await browser.close()}
