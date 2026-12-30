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

const settings=await a('recommend/weights')
await s('recommend/weights',undefined,403)
await a('recommend/weights',{...settings,cf:-5},400,'PUT')
await a('recommend/weights',{...settings,cf:17},200,'PUT')
assert.equal((await a('recommend/weights')).cf,17)
await a('recommend/weights',settings,200,'PUT')
const {metrics}=await a('recommend/evaluation')
assert.ok(Math.abs(metrics.recall-3*metrics.precision)<1e-6&&metrics.ndcg<=metrics.recall&&metrics.coverage<=1)
const account=await client()
const person=await account('account/register',{studentNo:'86'+Date.now().toString().slice(-10),password:randomUUID(),nickname:'联调新生'})
const card={game:'LOL',role:'打野',time:'周末',level:2,bio:'测试邀请',visible:true}
const {id}=await s('arena/teams',{game:'LOL',name:'联调邀请队'})
const team='arena/teams/'+id
await account(team+'/recruit',card,403,'PUT')
await s(team+'/recruit',card,200,'PUT')
await account('arena/player-card',{...card,visible:false},200,'PUT')
assert.ok(!(await s('arena/recruiting')).cards.some(c=>c.id===person.id))
await s(team+'/invite',{userId:person.id},409)
await account('arena/player-card',card,200,'PUT')
assert.ok((await s('arena/recruiting')).cards.some(c=>c.id===person.id))
await s(team+'/invite',{userId:person.id})
assert.ok((await account('arena/recruiting')).invites.some(i=>i.team_id===id))
const browser=await chromium.launch({channel:'chrome',headless:true})
const errors=[]
try{
 const all=await guest('arena/teams')
 const club=all.find(t=>t.players.some(p=>p.nickname==='Faker'))
 const player=club.players.find(p=>p.nickname==='Faker')
 const match=(await guest('arena/matches')).find(m=>m.stage&&[m.team_a,m.team_b].includes(club.id))
 assert.ok(match)
 for(const width of [1440,390,360]){
   const p=await browser.newPage({viewport:{width,height:910},locale:'zh-CN'})
   p.setDefaultTimeout(6500)
   p.on('pageerror',err=>errors.push(err.message))
   async function fit(label){
    await p.waitForTimeout(150)
    await p.screenshot({path:'.local/details-'+label+width+'.png'})
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' overflow '+width)
   }
   const host='http://127.0.0.1:5173/'
   const visit=async(path,sel)=>{await p.goto(host+'#'+path);await p.locator(sel).first().waitFor()}
   await visit('team/'+club.id,'.profiles .trend')
   await p.getByLabel('战队实力雷达图').waitFor()
   assert.ok(await p.locator('.result-row').count()>0)
   assert.equal(await p.getByText(/平均单局时长/).count(),0)
   await fit('team')
   await visit('player/'+player.user_id,'.profiles h2')
   await p.getByText(/选手档案/).waitFor()
   await fit('player')
   await visit('event/'+match.event_id,'.mast')
   await p.getByRole('button',{name:'赛事战绩'}).click()
   await p.waitForSelector('.profiles tbody tr')
   await fit('standings')
   assert.equal(await p.getByText('下载冠军纪念卡').count(),0)
   await visit('match/'+match.id,'.profiles .game-row')
   assert.equal(await p.locator('.game-row').count(),Number(match.sa)+Number(match.sb))
   assert.equal(await p.locator('.replay,.forecast').count(),0)
   await fit('scores')
   await p.getByText('查看最新战报').click()
   await p.waitForSelector('dialog .board')
   await p.locator('dialog .close').click()
   const [,studentNo,password]=users.find(row=>row[1]==='ss01')
   assert.ok((await p.request.post(base+'account/login',{data:{studentNo,password}})).ok())
   await p.goto(host+'#teams');await p.reload()
   await p.locator('.recruit > summary').click()
   const extra=p.locator('.recruit details').first()
   assert.equal(await extra.evaluate(el=>el.open),false)
   await extra.locator('summary').click()
   await p.getByLabel('个人水平').waitFor()
   await extra.locator('summary').click()
   assert.equal(await p.getByText('匹配规则',{exact:true}).count(),0)
   await p.getByLabel('招募战队').selectOption(id)
   await p.getByText('已邀请',{exact:true}).waitFor()
   await fit('recruit')
   await p.close()
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
await account(team+'/answer',{accept:false})
await account(team+'/answer',{accept:true},409)
await s(team+'/invite',{userId:person.id})
await account(team+'/answer',{accept:true})
assert.ok((await guest('arena/teams')).find(t=>t.id===id).players.some(p=>p.user_id===person.id))
await s(team+'/invite',{userId:person.id},409)
console.log('Recruiting privacy, invitation lifecycle, configuration, metrics, detail routes, game scores and responsive views passed')
