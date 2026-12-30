import {mysqlArgs} from './connection.mjs'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import {initialTeams,season2026 as seasons} from './rosters-2026.mjs'

const quote=s=>"'"+String(s).replaceAll("'","''")+"'"
const values=args=>args.map(v=>typeof v==='number'?v:quote(v)).join(',')
const winner=m=>m.sa>m.sb?m.a:m.b

export function validate(){
 for(const event of seasons){
  const {teams,matches,game}=event
  const tags=new Set(teams.map(t=>t.tag))
  assert.equal(tags.size,game==='LOL'?19:32)
  assert.equal(matches.length,game==='LOL'?46:106)
  assert.equal(matches.flatMap(m=>m.games).length,game==='LOL'?98:202)
  for(const t of teams){
   assert.ok(new Set(t.players).size>=5&&matches.some(m=>[m.a,m.b].includes(t.tag)))
  }
  for(const [i,m] of matches.entries()){
   assert.ok(m.date.startsWith('2026-') && m.seq===i+1 && (!i || m.date>=matches[i-1].date))
   assert.ok(m.a!==m.b && tags.has(m.a) && tags.has(m.b))
   assert.ok(m.sa!==m.sb && m.games.length===m.sa+m.sb && m.games.at(-1).winner===winner(m))
   for(const side of ['a','b'])assert.equal(m.games.filter(g=>g.winner===m[side]).length,m['s'+side])
   for(const g of m.games){
    if(game==='CS2')assert.ok(g.map && g.sa!==g.sb && g.winner===(g.sa>g.sb?m.a:m.b))
    else assert.match(g.duration,/^\d+:[0-5]\d$/)
   }
  }
  assert.equal(matches.at(-1).round,'决赛')
  assert.equal(winner(matches.at(-1)),game==='LOL'?'BLG':'FAL')
 }
}

export function importSeason(){
 validate()
 const db=process.env.SS_SCHEMA||'shishan_arena'
 if(!/^shishan_arena(_test[0-9]*)?$/.test(db)||!process.env.SS_DB_PASSWORD)throw Error('Check SS_SCHEMA / SS_DB_PASSWORD')
 function query(sql){
  const result=spawnSync('mysql',[...mysqlArgs,'-NBr',db],
   {input:"SET SESSION time_zone='+08:00';\n"+sql,encoding:'utf8',windowsHide:true,env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD}})
  if(result.error||result.status!==0)throw result.error||Error(result.stderr)
  return result.stdout.trim().split(/\r?\n/).filter(Boolean).map(r=>r.split('\t'))
 }
 const count=+query('SELECT COUNT(*) FROM t_event WHERE name IN ('+values(seasons.map(e=>e.name))+');')[0][0]
 if(count===seasons.length){console.log('2026 season already loaded');return}
 assert.equal(count,0,'Found a partial import or duplicate event name')
 const checks=new Map(query("SELECT c.CONSTRAINT_NAME,x.CHECK_CLAUSE FROM information_schema.TABLE_CONSTRAINTS c JOIN information_schema.CHECK_CONSTRAINTS x USING(CONSTRAINT_SCHEMA,CONSTRAINT_NAME) WHERE c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME IN ('t_event','t_game') AND c.CONSTRAINT_TYPE='CHECK';"))
 const ddl=[]
 if(!checks.has('event_size')){
  assert.match(checks.get('t_event_chk_1'),/capacity.*in\s*\(4,\s*8\)/i)
  ddl.push("ALTER TABLE t_event DROP CHECK t_event_chk_1, ADD CONSTRAINT event_size CHECK (capacity IN (4,8) OR (status='FINISHED' AND capacity IN (19,32)));")
 }
 if(!checks.has('game_number')){
  assert.match(checks.get('t_game_chk_1'),/game_no.*between 1 and 3/i)
  ddl.push("ALTER TABLE t_game DROP CHECK t_game_chk_1, MODIFY referee_id BIGINT NULL, ADD CONSTRAINT game_number CHECK(game_no BETWEEN 1 AND 5);")
 }
 const schema=readFileSync(new URL('../server/arena/src/main/resources/schema.sql',import.meta.url),'utf8')
 // Replay the idempotent arena migration in dependency order, including cancellations.
 assert.ok(schema.includes('CREATE TABLE IF NOT EXISTS t_match_detail'))
 query([...ddl,schema].join('\n'))
 const old=query("SELECT m.id,m.team_a,m.team_b,m.winner_id,m.finished_at,r.team_id,r.rating_before,r.delta FROM t_match m JOIN t_rating_change r ON r.match_id=m.id ORDER BY m.finished_at,m.id,r.team_id;")
 const base=query("SELECT t.id,t.game_code,t.team_name,t.captain_id,u.id,u.nickname,u.student_no,u.enabled FROM t_team t JOIN t_team_member x ON x.team_id=t.id JOIN t_user u ON u.id=x.user_id WHERE x.status='JOINED' ORDER BY t.id,u.id;")
 const ids=Object.fromEntries(['team','user','event','entry','match'].map(name=>[name,+query('SELECT MAX(id) FROM t_'+name+';')[0][0]]))
 const folder=new URL('../.local/',import.meta.url)
 mkdirSync(folder,{recursive:true})
 writeFileSync(new URL(db+'-before-season-'+Date.now()+'.json',folder),JSON.stringify({ids,old,base:base.filter(r=>r[6].startsWith('PLAYER-'))}),{flag:'wx'})
 const sql=['START TRANSACTION;']
 const results=[]
 for(const e of seasons){
  const eid=++ids.event,lookup=new Map()
  const start=e.matches[0].date
  sql.push(`INSERT INTO t_event(id,name,game_code,capacity,deadline,start_at,status,creator_id,created_at)
    VALUES (${values([eid,e.name,e.game,e.teams.length])},DATE_SUB('${start}',INTERVAL 1 DAY),'${start}','FINISHED',1,DATE_SUB('${start}',INTERVAL 14 DAY));`)
  for(const t of e.teams){
   const previous=base.filter(r=>r[1]===e.game&&r[2]===t.name)
   const tid=previous.length?+previous[0][0]:++ids.team
   if(previous.length){
    const seed=initialTeams.find(s=>s.id===tid&&s.game===e.game&&s.name===t.name)
    assert.ok(seed&&previous.every(r=>r[7]==='0'&&r[6].startsWith('PLAYER-')&&seed.players.includes(r[5])),'Refusing to overwrite a custom roster: '+t.name)
   }
   lookup.set(t.tag,tid)
   const players=t.players.map(n=>{
    const p=previous.find(r=>r[5].toLowerCase()===n.toLowerCase())
    if(p)return +p[4]
    const uid=++ids.user
    sql.push(`INSERT INTO t_user(id,student_no,nickname,password_hash,enabled) VALUES (${values([uid,'S26-'+uid,n,'!',0])});`)
    return uid
   })
   const captain=players.includes(+previous[0]?.[3])?+previous[0][3]:players[0]
   if(!previous.length)sql.push('INSERT INTO t_team(id,game_code,team_name,captain_id) VALUES ('+values([tid,e.game,t.name,captain])+');')
   else{
    sql.push(`UPDATE t_team SET captain_id=${captain} WHERE id=${tid};`)
    sql.push(`UPDATE t_team_member SET status='LEFT',decided_at=NOW() WHERE team_id=${tid} AND status='JOINED' AND user_id NOT IN (${players});`)
   }
   sql.push(`INSERT INTO t_team_tag VALUES (${tid},${quote(t.tag)});`)
   const entry=++ids.entry
   sql.push(`INSERT INTO t_entry(id,event_id,team_id,captain_id,status,submitted_at,reviewed_at) VALUES
     (${entry},${eid},${tid},${captain},'APPROVED',DATE_SUB('${start}',INTERVAL 2 DAY),DATE_SUB('${start}',INTERVAL 2 DAY));`)
   players.forEach((u,k)=>{
    if(!previous.some(r=>+r[4]===u))sql.push(`INSERT INTO t_team_member VALUES (${tid},${u},'JOINED',NOW(),NOW());`)
    sql.push('INSERT INTO t_entry_player VALUES ('+values([entry,u,eid,t.players[k],1])+');')
   })
  }
  const rounds=new Map()
  for(const m of e.matches){
   const mid=++ids.match,key=m.stage+m.round
   if(!rounds.has(key))rounds.set(key,{number:rounds.size+1,slot:0})
   const round=rounds.get(key)
   const a=lookup.get(m.a),b=lookup.get(m.b),w=lookup.get(winner(m))
   const bestOf=Math.max(m.sa,m.sb)*2-1
   sql.push(`INSERT INTO t_match(id,event_id,round_no,slot_no,team_a,team_b,start_at,status,winner_id,version,finished_at)
     VALUES (${values([mid,eid,round.number,++round.slot,a,b,m.date,'FINISHED',w,m.games.length,m.date])});`)
   const details=m.games.map(({winner,...info},i)=>{
    sql.push('INSERT INTO t_game(match_id,game_no,winner_id,request_id,base_version,recorded_at) VALUES ('+values([mid,i+1,lookup.get(winner),randomUUID(),i,m.date])+');')
    return info
   })
   sql.push('INSERT INTO t_match_detail VALUES ('+values([mid,m.stage,m.round,bestOf,JSON.stringify(details)])+');')
   results.push({mid,a,b,w,at:m.date+' 00:00:00'})
  }
  sql.push(`UPDATE t_event SET champion_id=${lookup.get(winner(e.matches.at(-1)))} WHERE id=${eid};`)
 }
 // Backfill in chronological order, retaining all existing match IDs and scores.
 const existing=new Map()
 for(const [id,a,b,w,at,tid,before,delta] of old){
  if(!existing.has(id))existing.set(id,{mid:+id,a:+a,b:+b,w:+w,at,prior:new Map()})
  existing.get(id).prior.set(+tid,[+before,+delta])
 }
 const points=new Map()
 for(const m of [...results,...existing.values()].sort((x,y)=>x.at.localeCompare(y.at)||x.mid-y.mid)){
  const x=points.get(m.a)??1500,y=points.get(m.b)??1500
  const d=Math.round(32*(Number(m.w===m.a)-1/(1+10**((y-x)/400))))
  for(const [id,before,delta] of [[m.a,x,d],[m.b,y,-d]]){
   if(!m.prior)sql.push('INSERT INTO t_rating_change VALUES ('+values([m.mid,id,before,delta,m.at])+');')
   else{
    const [was,change]=m.prior.get(id)
    if(was!==before||change!==delta)sql.push(`UPDATE t_rating_change SET rating_before=${before},delta=${delta} WHERE match_id=${m.mid} AND team_id=${id};`)
   }
   points.set(id,before+delta)
  }
 }
 query([...sql,'COMMIT;'].join('\n'))
 console.log('Season loaded:',results.length,'matches,',seasons.flatMap(e=>e.teams).length,'entries')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.includes('--validate')){validate();console.log('2026 dataset validated')}
 else importSeason()
}
