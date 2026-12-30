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
const student=await client()
const form={studentNo:String(Date.now()),nickname:'初始昵称',password:randomUUID()}
const u=await student('account/register',form)
await guest('account/register',form,409)
await guest('account/me',{nickname:'修改昵称'},401,'PUT')
await student('account/me',{nickname:'  '},400,'PUT')
await student('account/me',{nickname:'新昵称'},200,'PUT')
await student('account/logout',{})
await student('arena/mine',undefined,401)
const again=await student('account/login',form)
assert.equal(again.nickname,'新昵称')
assert.deepEqual(Object.keys(again).sort(),['id','nickname','role'])
await a('account/users/'+u.id,{role:'REF',enabled:true},200,'PUT')
await student('account/me',undefined,401)
assert.equal((await student('account/login',form)).role,'REF')
await a('account/users/'+u.id,{role:'STUDENT',enabled:false},200,'PUT')
await student('account/login',form,401)
await a('account/users/'+u.id,{role:'STUDENT',enabled:true},200,'PUT')
await student('account/login',form)
console.log('account: registration, duplicate, profile, session invalidation, disable, enable passed')
const t={game:'LOL',name:'高校联队'+u.id}
const team=(await student('arena/teams',t)).id
await student('arena/teams',t,409)
const path='arena/teams/'+team
const members=[]
for(const key of ['ss01','ss02','ss03','ss04']){
 const member=await client(key)
 const id=(await member('account/me')).id
 members.push(id)
 await member(path+'/join',{})
 await member(path+'/members/'+id,{approve:true},403)
 await student(path+'/members/'+id,{approve:true})
}
const time=days=>new Date(Date.now()+days*86400000).toISOString().slice(0,10)+'T16:00:00'
const event={name:'校际联赛'+u.id,game:'LOL',capacity:4,deadline:time(3),start:time(4)}
await a('arena/events',{...event,start:event.deadline},409)
const eventId=(await a('arena/events',event)).id
const url='arena/events/'+eventId
await guest(url,undefined,404)
await a(url+'/open',{})
await a(url+'/extend',{deadline:time(5),start:time(6)})
assert.equal(Date.parse((await guest(url)).deadline),Date.parse(time(5)+'+08:00'))
const apply={teamId:team,eventId,players:[u.id,...members]}
await student('arena/entries',{...apply,players:members},409)
const created=await student('arena/entries',apply)
await s('arena/entries',{eventId,teamId:'1',players:[3,4,5,6,7]},409)
await a('arena/entries/'+created.id+'/review',{approve:true})
await student('account/me',{nickname:'更新后昵称'},200,'PUT')
await student(path+'/members/'+members[0],{},200,'DELETE')
assert.ok((await guest(url)).teams[0].players.includes('新昵称'))
assert.equal((await guest(url)).teams[0].players.split(' · ').length,5)
console.log('team, 4 joins, draft hiding, open, extend, roster collision, immutable snapshot passed')
const views=async()=> (await a('recommend/audience')).events.find(e=>e.id===eventId)?.visitors||0
assert.equal(await views(),0)
await student('recommend/views/'+eventId,{})
await student('recommend/views/'+eventId,{})
assert.equal(await views(),1)
for(const enabled of [true,true,false]){
 await student('recommend/favorites/'+eventId,{enabled},200,'PUT')
 assert.equal((await student('recommend/favorites')).includes(eventId),enabled)
}
assert.equal((await a('recommend/visits')).length,7)
assert.equal((await a('arena/admin')).trend.length,7)
console.log('audience deduplication, favorites and 7-day trends passed')
