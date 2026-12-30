import {mysqlArgs} from './connection.mjs'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import bcrypt from 'bcryptjs'
import { initialTeams } from './rosters-2026.mjs'
import { demoPassword,secondReferee,studentLogins } from './demo-accounts.mjs'
import { importSeason } from './season.mjs'

const db=process.env.SS_SCHEMA || 'shishan_arena'
if(!/^shishan_arena(_test[0-9]*)?$/.test(db) || !process.env.SS_DB_PASSWORD) throw Error('Check SS_SCHEMA / SS_DB_PASSWORD')
const folder=new URL('../.local/',import.meta.url)
mkdirSync(folder,{recursive:true})
const credentials=new URL(db+'-accounts.txt',folder)
if(existsSync(credentials))throw Error('Existing credentials found. Initialization cancelled.')
const sql=[readFileSync(new URL('schema.sql',import.meta.url),'utf8').replaceAll('shishan_esports',db),"SET SESSION time_zone='+08:00'; START TRANSACTION;"]
const accounts=[]
const course=db==='shishan_arena'||process.argv.includes('--demo')||process.argv.includes('--course')
const students=studentLogins(course)
function user(id,account,name,role='STUDENT',active=true){
 const pass=active?(course?demoPassword:randomBytes(10).toString('base64url')):''
 if(active) accounts.push([name,account,pass].join('\t'))
 sql.push("INSERT INTO t_user(id,student_no,nickname,role,password_hash,enabled) VALUES ("+
   [id,"'"+account+"'","'"+name+"'","'"+role+"'","'"+(active?bcrypt.hashSync(pass,10):'!')+"'",Number(active)].join(',')+");")
}
user(1,'admin','赛事管理员','ADMIN')
user(2,'referee','主裁判','REF')
let uid=3
for(const t of initialTeams){
 t.members=t.players.map((name,i)=>{
  const id=uid++
  user(id,t.id===1?students[i]:'PLAYER-'+id,name,'STUDENT',t.id===1)
  return id
 })
 sql.push(`INSERT INTO t_team(id,team_name,game_code,captain_id) VALUES (${t.id},'${t.name}','${t.game}',${t.members[0]});`)
 for(const u of t.members)sql.push(`INSERT INTO t_team_member VALUES (${t.id},${u},'JOINED',NOW()-INTERVAL 12 DAY,NOW()-INTERVAL 12 DAY);`)
}
// Append after the original players so IDs and player activity stay unchanged.
if(course)user(uid,secondReferee.login,secondReferee.name,'REF')
const events=[
 ['冬季校园冠军杯',8,7,18,[2,3,4,5,6,7,8],'OPEN'],
 ['无畏契约院系对抗赛',4,0,10,[9,10,11,12],'PUBLISHED'],
 ['王者荣耀新生挑战赛',4,8,14,[13,14,15],'OPEN'],
 ['CS2 校园突围赛',4,9,16,[17,18,19],'OPEN'],
 ['峡谷巅峰邀请赛',4,2,18,[1,2,3,4],'PUBLISHED'],
 ['无畏契约冬季杯',4,8,18,[9,12],'OPEN'],
 ['王者荣耀社团联赛',4,1,15,[13,14,15,16],'PUBLISHED'],
 ['CS2 新生友谊赛',4,-3,14,[17,18,19,20],'FINISHED'],
 ['蚀山杯四强赛',4,1,9,[1,3,4,5],'OPEN'],
 ['峡谷迎新杯',4,-2,14,[1,2,4,5],'FINISHED']
]
if(!course){
  events[8][2]=-1
  events[8][3]=10
}
let entry=0,mid=0
const ratings=new Map()
for(const [i,[name,cap,day,hour,ids,status]] of events.entries()){
 const eid=i+1,game=initialTeams[ids[0]-1].game
 const base=course?"DATE '2026-12-21'":'CURDATE()'
 const time=h=>'TIMESTAMP(DATE_ADD('+base+',INTERVAL '+day+" DAY),'"+h+":00:00')"
 const deadline=time(hour)+'-INTERVAL 1 DAY'
 sql.push(`INSERT INTO t_event(id,name,game_code,capacity,deadline,start_at,status,creator_id,created_at) VALUES
 (${eid},'${name}','${game}',${cap},${deadline},${time(hour)},'${status}',1,${base}-INTERVAL 12 DAY);`)
 for(const tid of ids){
  const t=initialTeams[tid-1], ts=base+'-INTERVAL '+(day<0?7:2+tid%5)+' DAY'
  sql.push(`INSERT INTO t_entry(id,event_id,team_id,captain_id,status,reviewer_id,submitted_at,reviewed_at) VALUES(${++entry},${eid},${tid},${t.members[0]},'APPROVED',1,${ts},${ts});`)
  t.members.slice(0,5).forEach((u,k)=>sql.push(`INSERT INTO t_entry_player VALUES (${entry},${u},${eid},'${t.players[k]}',1);`))
 }
 if(status!=='OPEN'){
  const done=status==='FINISHED'
  for(let j=0;j<3;j++){
   const [a,b]=j===2?(done?[ids[0],ids[2]]:[null,null]):ids.slice(2*j,2*j+2)
   const live=eid===2 && j===0 && course
   const wins=done?(j===0?[a,b,a]:j===1?[a,a]:[b,b]):live?[a,b]:[]
   const start=time(hour+j),end=start+'+INTERVAL 50 MINUTE',winner=done?wins.at(-1):null
   sql.push(`INSERT INTO t_match VALUES (${++mid},${eid},${j===2?2:1},${j===1?2:1},${a},${b},2,${start},'${done?'FINISHED':live?'LIVE':a?'READY':'WAITING'}',${winner},${wins.length},${done?end:null});`)
   wins.forEach((w,k)=>sql.push(`INSERT INTO t_game VALUES(${mid},${k+1},${w},2,'${randomUUID()}',${k},${start}+INTERVAL ${15*(k+1)} MINUTE);`))
   if(done){
    const x=ratings.get(a)??1500,y=ratings.get(b)??1500
    const d=Math.round(32*(Number(winner===a)-1/(1+10**((y-x)/400))))
    sql.push(`INSERT INTO t_rating_change VALUES (${mid},${a},${x},${d},${end}),(${mid},${b},${y},${-d},${end});`)
    ratings.set(a,x+d);ratings.set(b,y-d)
    if(j===2)sql.push(`UPDATE t_event SET champion_id=${winner} WHERE id=${eid};`)
   }
  }
 }
 for(let u=9;u<uid;u++){
   if((u*13+eid*7)%97<80-i*7){
    sql.push(`INSERT INTO t_view_daily VALUES(${u},${eid},CURDATE()-INTERVAL ${(u+eid)%7} DAY);`)
    if((u+eid)%4===0)sql.push(`INSERT INTO t_favorite(user_id,event_id,changed_at) VALUES(${u},${eid},NOW()-INTERVAL ${eid} HOUR);`)
   }
 }
}
sql.push("INSERT INTO t_favorite(user_id,event_id) VALUES(3,5),(4,1),(5,3),(6,4),(7,2),(8,7); COMMIT;")
const result=spawnSync('mysql',mysqlArgs,{input:sql.join('\n'),encoding:'utf8',env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD},windowsHide:true})
if(result.error||result.status!==0)throw result.error||Error(result.stderr)
writeFileSync(credentials,'姓名\t登录名\t初始密码\n'+accounts.join('\n')+'\n',{flag:'wx',mode:0o600})
console.log(db,'teams',initialTeams.length,'players',uid-3,'entries',entry,'matches',mid)
importSeason()
if(course){
 // Match the normal and isolated demo installations. Regression suites keep their small rolling fixtures.
 const setup=spawnSync('mysql',[...mysqlArgs,db],{
  input:readFileSync(new URL('../server/recommend/src/main/resources/schema.sql',import.meta.url)),
  env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD},windowsHide:true
 })
 if(setup.error||setup.status!==0)throw setup.error||Error(setup.stderr.toString())
 const load=spawnSync(process.execPath,['showcase.mjs','--apply'],{cwd:new URL('./',import.meta.url),windowsHide:true,stdio:'inherit'})
 if(load.error||load.status!==0)throw load.error||Error('2026 course dataset failed')
 await import('./captains.mjs')
}
