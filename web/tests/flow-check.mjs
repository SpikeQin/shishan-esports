// Run only against a fresh test schema. Use --schedule after advancing the eight-team fixture.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {chromium,request} from 'playwright-core'

const schema=process.env.SS_SCHEMA
assert.match(schema||'',/^shishan_arena_test\d+$/)
const users=readFileSync('../.local/'+schema+'-accounts.txt','utf8').trim().split('\n').slice(1).map(l=>l.split('\t'))
const site='http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome',headless:true})
const errors=[]
const contexts=[]
async function call(ctx,path,data,expected=200){
 const response=await ctx.fetch(site+'/api/'+path,{method:data===undefined?'GET':'POST',data})
 const result=await response.json().catch(()=>null)
 if(expected!==null)assert.equal(response.status(),expected,path+' HTTP '+response.status())
 return expected===null?{status:response.status(),result}:result
}
async function signIn(ctx,name){
 const [,studentNo,password]=users.find(u=>u[1]===name)
 return call(ctx,'account/login',{studentNo,password})
}
async function pageFor(name,width){
 const p=await browser.newPage({viewport:{width,height:940},locale:'zh-CN'})
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(8500)
 await signIn(p.request,name)
 await p.goto(site)
 await p.locator('.account').waitFor()
 await p.locator('article').first().waitFor()
 return p
}
async function snap(p,key){
 await p.waitForTimeout(150)
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await p.screenshot({path:'../.local/flow-'+key+'.png'})
}
const click=(p,text)=>p.getByText(text,{exact:true}).first().click()
async function adminPage(p){
 await p.locator('.account').click()
 await click(p,'赛事管理与看板')
 await p.waitForSelector('canvas')
}
async function rival(){
 const team=[]
 for(let i=0;i<5;i++){
  const ctx=await request.newContext()
  contexts.push(ctx)
  const data={studentNo:String(Date.now())+i,password:randomUUID(),nickname:'联调队员'+i}
  const {id}=await call(ctx,'account/register',data)
  team.push({ctx,id})
 }
 const captain=team[0].ctx
 const picks=await call(captain,'recommend/for-me')
 assert.equal(picks.length,3)
 assert.ok(picks.every(p=>p.method==='POPULAR'&&p.evidence.length===0))
 const {id}=await call(captain,'arena/teams',{name:'并发检查'+team[0].id,game:'LOL'})
 for(const member of team.slice(1)){
  await call(member.ctx,'arena/teams/'+id+'/join',{})
  await call(captain,'arena/teams/'+id+'/members/'+member.id,{approve:true})
 }
 return {ctx:captain,body:{eventId:'1',teamId:id,players:team.map(t=>t.id)}}
}
async function firstPhase(){
 const student=await pageFor('ss01',390)
 const manager=await pageFor('admin',1440)
 const other=await rival()
 const cup=await call(student.request,'arena/events/1')
 assert.equal(cup.teams.length,7)
 assert.equal(cup.pending,0)
 const own={eventId:'1',teamId:'1',players:['3','4','5','6','7']}
 const contenders=[{ctx:student.request,body:own},other]
 const attempts=await Promise.all(contenders.map(t=>call(t.ctx,'arena/entries',t.body,null)))
 assert.deepEqual(attempts.map(a=>a.status).sort(),[200,409])
 const winner=attempts.findIndex(t=>t.status===200),id=attempts[winner].result.id
 assert.equal((await call(manager.request,'arena/entries')).filter(t=>t.status==='PENDING'&&t.event_id==='1').length,1)
 await student.locator('.hero .cta').click()
 await student.getByText('名额已满',{exact:true}).last().waitFor()
 assert.equal(await student.locator('.pick').count(),0)
 assert.equal(await student.locator('.capacity i.held').count(),1)
 await snap(student,'capacity')
 await click(student,'首页')
 await call(manager.request,'arena/entries/'+id+'/review',{approve:false,reason:'复核参赛名单'})
 // Submit the five-player roster from the standalone event page, including the re-entry path.
 await student.goto(site+'/#event/1')
 const roster=student.locator('.registration')
 await roster.getByLabel('参赛战队').selectOption('1')
 assert.equal(await roster.locator('.pick input:checked').count(),5)
 const [sent]=await Promise.all([
  student.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/arena/entries')),
  roster.getByRole('button',{name:/^(重新)?提交报名$/}).click()
 ])
 assert.equal(sent.status(),200)
 const another=await sent.json()
 await student.waitForSelector('#entries')
 await click(student,'首页')
 await call(manager.request,'arena/entries/'+another.id+'/review',{approve:false,reason:'复核参赛名单'})
 await student.getByLabel('通知',{exact:true}).click()
 await student.locator('.news-item').filter({hasText:'复核参赛名单'}).first().waitFor()
 await click(student,'全部已读')
 await student.reload()
 await student.locator('article').first().waitFor()
 await student.getByLabel('通知',{exact:true}).click()
 await student.locator('.news-item').filter({hasText:'复核参赛名单'}).first().waitFor()
 assert.equal(await student.locator('.news-item i.fresh').count(),0)
 await snap(student,'inbox')
 await student.locator('.news-item').filter({hasText:'复核参赛名单'}).first().click()
 await student.getByText('重新提交报名',{exact:true}).waitFor()
 assert.equal(await student.locator('.pick input:checked').count(),5)
 await click(student,'首页')
 await click(student,'为你推荐')
 await student.locator('.reason').first().click()
 await student.getByText('为什么推荐这场赛事',{exact:true}).waitFor()
 await student.waitForSelector('.reason-text')
 assert.doesNotMatch(await student.locator('dialog .explain').innerText(),/得分|权重|相似度|ItemCF/)
 await snap(student,'why')
 await student.locator('dialog .close').click()
 console.log('Cold start, final slot race, full state, rejection, return, notification persistence and explanation passed')
 await manager.route('**/api/recommend/**',r=>r.fulfill({status:503,json:{message:'offline'}}))
 await manager.reload()
 await manager.waitForSelector('.outage')
 await adminPage(manager)
 await manager.getByText(/访客统计暂不可用/).waitFor()
 assert.equal(await manager.locator('.metrics h2').last().innerText(),'—')
 await click(manager,'赛事管理')
 await click(manager,'报名审核')
 await click(manager,'查看全部记录')
 await manager.getByText(/复核参赛名单/).first().waitFor()
 await manager.unroute('**/api/recommend/**')
 await click(manager,'刷新数据')
 await manager.locator('.outage').waitFor({state:'hidden'})
 await click(manager,'运营概览')
 await click(manager,'赛事访客')
 await manager.waitForSelector('.visits button')
 console.log('Recommendation service interruption and dashboard recovery passed')
}
async function schedule(){
 for(const width of [390,1440]){
  const p=await pageFor('admin',width)
  const data=await call(p.request,'arena/admin')
  if(data.events.find(t=>t.id==='1').status==='OPEN')await call(p.request,'arena/events/1/draw',{})
  await adminPage(p)
  await click(p,'赛事管理')
  await click(p,'赛程编排')
  await click(p,'预览自动排期')
  await p.waitForSelector('.timeline')
  assert.equal(await p.locator('.timeline>div').count(),7)
  assert.ok((await call(p.request,'arena/admin')).matches.filter(m=>m.event_id==='1').every(m=>m.start_at===null))
  await snap(p,'schedule'+width)
  if(width===390)await click(p,'取消预览')
  else{
   await click(p,'确认保存排期')
   await p.getByText('全部场次已安排，可发布赛程').waitFor()
   const saved=(await call(p.request,'arena/admin')).matches.filter(m=>m.event_id==='1')
   assert.equal(new Set(saved.map(m=>m.referee_id+' '+m.start_at)).size,7)
   assert.ok(saved.every(m=>m.referee_id&&m.start_at))
  }
  await p.close()
 }
 console.log('Mobile cancellation, desktop preview and 7 match schedule saved without publishing')
}
try{
 if(process.argv.includes('--schedule'))await schedule()
 else await firstPhase()
 assert.deepEqual(errors,[])
}finally{
 await Promise.all(contexts.map(ctx=>ctx.dispose()))
 await browser.close()
}
