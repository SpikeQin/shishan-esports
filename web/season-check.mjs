import {chromium} from 'playwright-core'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {initialTeams} from '../db/rosters-2026.mjs'
const site='http://127.0.0.1:5173/'
const season=JSON.parse(readFileSync(new URL('../db/season-2026.json',import.meta.url)))
async function read(path){
 const response=await fetch(site+'api/arena/'+path)
 assert.ok(response.ok,path+' '+response.status)
 return response.json()
}
const [events,teams,ranking,matches]=await Promise.all(['events','teams','ranking','matches'].map(read))
const beijing=JSON.parse(readFileSync(new URL('../db/beijing-2026.json',import.meta.url)))
assert.ok(events.every(e=>e.startAt.startsWith('2026-')))
assert.ok(matches.every(m=>m.start_at.startsWith('2026-')&&(!m.finished_at||m.finished_at.startsWith('2026-'))))
for(const template of initialTeams){
 const t=teams.find(t=>t.id===String(template.id))
 assert.equal(t.name,template.name)
 if(template.id===1)continue
 assert.deepEqual(t.players.map(p=>p.nickname).sort(),[...template.players].sort(),t.name)
 for(const event of t.eventIds.filter(id=>Number(id)<=10)){
  assert.deepEqual(t.roster.filter(p=>p.event_id===event).map(p=>p.nickname).sort(),[...template.players].sort(),t.name+' #'+event)
 }
}
const cup=events.find(e=>e.name===beijing.name)
assert.ok(cup,'Missing Beijing finals')
const eventInfo=await read('events/'+cup.id)
for(const [tag,players] of Object.entries(beijing.players)){
 const t=teams.find(t=>t.tag===tag&&t.game==='CS2')
 assert.deepEqual(eventInfo.teams.find(r=>r.id===t.id).players.split(' · ').sort(),[...players].sort())
}
const series=matches.filter(m=>m.event_id===cup.id).sort((a,b)=>a.id-b.id)
assert.equal(series.length,beijing.matches.length)
for(const [i,m] of series.entries()){
 const expected=beijing.matches[i],info=await read('matches/'+m.id)
 assert.equal(info.start_at.slice(0,10),expected.date)
 assert.equal(info.round_label,expected.round)
 assert.equal(teams.find(t=>t.id===m.team_a).tag,expected.a)
 assert.equal(teams.find(t=>t.id===m.team_b).tag,expected.b)
 assert.deepEqual(info.games.map(g=>[g.map_name,+g.rounds_a,+g.rounds_b]),expected.maps)
 assert.deepEqual(info.games.map(g=>g.winner_id),expected.maps.map(([,a,b])=>a>b?m.team_a:m.team_b))
}
assert.equal(eventInfo.champion,'MOUZ')
console.log('2026 only. Verified all opening rosters, entry snapshots and Beijing finals',events.length,teams.length,matches.length)
assert.equal(teams.length,ranking.length)
assert.equal(ranking.reduce((s,x)=>s+Number(x.points)-1500,0),0)
for(const t of ranking){
 const history=matches.filter(m=>m.status==='FINISHED'&&[m.team_a,m.team_b].includes(t.id))
 assert.equal(history.length,t.played,t.name)
 assert.equal(history.filter(m=>m.winner_id===t.id).length,t.wins,t.name)
}
for(const e of season){
 const event=events.find(t=>t.name===e.name)
 assert.equal(event.state,'已结束')
 const info=await read('events/'+event.id)
 const rows=matches.filter(m=>m.event_id===event.id).sort((a,b)=>Number(a.id)-Number(b.id))
 assert.equal(rows.length,e.matches.length)
 assert.equal(info.teams.length,e.teams.length)
 const clubs=new Map()
 for(const t of e.teams){
  const group=teams.filter(team=>team.name===t.name&&team.game===e.game)
  assert.equal(group.length,1,t.name)
  const [club]=group
  assert.ok(club.eventIds.includes(event.id))
  assert.equal(club.tag,t.tag)
  assert.deepEqual(info.teams.find(q=>q.id===club.id).players.split(' · ').sort(),[...t.players].sort())
  assert.deepEqual(club.players.map(p=>p.nickname.toLowerCase()).sort(),t.players.map(p=>p.toLowerCase()).sort())
  clubs.set(t.tag,club)
 }
 const details=[]
 for(let i=0;i<rows.length;i+=5)details.push(...await Promise.all(rows.slice(i,i+5).map(m=>read('matches/'+m.id))))
 for(const [i,m] of details.entries()){
  const original=e.matches[i]
  assert.equal(m.start_at.slice(0,10),original.date)
  assert.equal(m.stage,original.stage)
  assert.equal(m.round_label,original.round)
  assert.equal(m.a,clubs.get(original.a).name)
  assert.equal(m.b,clubs.get(original.b).name)
  assert.equal(m.sa,original.sa)
  assert.equal(m.sb,original.sb)
  assert.equal(m.best_of,2*Math.max(m.sa,m.sb)-1)
  assert.equal(m.games.length,original.games.length)
  assert.equal(m.rating.length,2)
  assert.equal(m.rating[0].delta+m.rating[1].delta,0)
  assert.equal(m.winner_id,m.games.at(-1).winner_id)
  for(const [j,g] of m.games.entries()){
   const prev=original.games[j]
   assert.equal(g.winner_id,clubs.get(prev.winner).id)
   if(prev.map)assert.deepEqual([g.map_name,+g.rounds_a,+g.rounds_b],[prev.map,prev.sa,prev.sb])
   else assert.equal(g.duration,prev.duration)
  }
 }
 const final=details.at(-1)
 assert.equal(info.champion,final.sa>final.sb?final.a:final.b)
 console.log(e.name,'#event/'+event.id,info.champion,rows.length,'matches',details.flatMap(m=>m.games).length,'games')
}
const b=await chromium.launch({channel:'chrome',headless:true})
try{
 for(const width of [1262,390,360]){
  const p=await b.newPage({viewport:{width,height:967},locale:'zh-CN'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(6500)
  const fit=async()=>assert.deepEqual(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open]')].map(n=>n.scrollWidth-n.clientWidth).filter(n=>n>1)),[])
  const capture=async name=>{if(width!==360)await p.screenshot({path:'../.local/'+name+'-'+width+'.png'});await fit()}
  await p.goto(site+'#teams')
  await p.locator('.club').first().waitFor()
  for(const e of season){
   const event=events.find(t=>t.name===e.name)
   const isCS=e.game==='CS2'
   await p.getByLabel('参赛赛事').selectOption(event.id)
   assert.equal(await p.locator('.club').count(),e.teams.length)
   await p.getByPlaceholder('搜索战队或选手').fill(isCS?'m0NESY':'Faker')
   assert.equal(await p.locator('.club').count(),1)
   await p.locator('.club-detail').click()
   await p.locator('.result-row').first().waitFor()
   await fit()
   await p.getByText('我的战队',{exact:true}).first().click()
   await p.getByPlaceholder('搜索战队或选手').fill('')
  }
  await p.getByText('赛事中心',{exact:true}).first().click()
  await p.getByLabel('赛事状态').selectOption('已结束')
  await capture('season-cards')
  for(const e of season){
   const isCS=e.game==='CS2'
   const search=p.getByLabel('搜索赛事或游戏')
   await search.fill(isCS?'2026IEM科隆Major':'S16')
   const card=p.locator('article').filter({has:p.locator('h3[title="'+e.name+'"]')})
   assert.ok(await card.locator('h3').evaluate(n=>n.scrollWidth<=n.clientWidth),e.name+' card truncated at '+width)
   await card.locator('.card').click()
   await p.locator('.series-row').first().waitFor()
   await p.getByLabel('下一页对局').click()
   await p.getByLabel('上一页对局').click()
   await p.getByLabel('赛事阶段').selectOption('淘汰赛')
   assert.equal(await p.locator('.series-row').count(),7)
   await p.getByLabel('筛选对局').fill(isCS?'Falcons':'BLG')
   assert.equal(await p.locator('.series-row').count(),3)
   await p.locator('.series-row').first().scrollIntoViewIfNeeded()
   await capture(isCS?'major-list':'worlds-list')
   await p.locator('.series-row').first().click()
   await p.waitForSelector('.board')
   assert.equal(await p.locator('.game-row').count(),isCS?3:4)
   await capture(isCS?'major-final':'worlds-final')
   await p.getByText('返回赛事',{exact:true}).click()
   await p.waitForSelector('.series-row')
   assert.equal(await p.locator('.series-row').count(),3)
   await p.getByText('赛事中心',{exact:true}).first().click()
  }
  const final=matches.find(m=>m.event_id===events.find(e=>e.name.includes('S16')).id&&m.round_label==='决赛')
  await p.goto(site+'#watch/'+final.id)
  await p.waitForSelector('.players span')
  assert.equal(await p.locator('.players span').count(),10)
  assert.deepEqual(await p.locator('.crest').evaluateAll(async imgs=>{
   await Promise.all(imgs.map(img=>img.decode()))
   return imgs.map(img=>img.dataset.crest)
  }),['lol-gen','lol-blg'])
  assert.equal(await p.locator('.rounds i').count(),5)
  await capture('worlds-screen')
  assert.deepEqual(errors,[])
  await p.close()
  console.log('Teams, stages, scores and screen passed',width)
 }
}finally{await b.close()}
