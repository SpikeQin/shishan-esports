import {mysqlArgs} from './connection.mjs'
import {finishDecember} from './december.mjs'
// December practice week, additive import for an initialized 2026 season database.
import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {initialTeams} from './rosters-2026.mjs'
import {secondReferee} from './demo-accounts.mjs'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'

const db=process.env.SS_SCHEMA||'shishan_arena'
assert.match(db,/^shishan_arena(_test\d+)?$/)
assert.ok(process.env.SS_DB_PASSWORD,'SS_DB_PASSWORD required')
const write=process.argv.includes('--apply')
const run=(sql)=>{
 const result=spawnSync('mysql',[...mysqlArgs,'--batch','--skip-column-names','--raw',db],
  {input:"SET SESSION time_zone='+08:00';\n"+sql,env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD},windowsHide:true,encoding:'utf8',maxBuffer:16777216})
 if(result.error||result.status!==0)throw result.error||Error(result.stderr.slice(-500))
 return result.stdout.trim().split(/\r?\n/).filter(Boolean).map(row=>row.split('\t'))
}
const quote=x=>x==null?'NULL':typeof x==='number'?String(x):"CONVERT(0x"+Buffer.from(String(x)).toString('hex')+" USING utf8mb4)"
const stamp=(day,hour=0,minute=0,second=0)=>new Date(Date.UTC(2026,11,day,hour,minute,second)).toISOString().slice(0,19).replace('T',' ')
const plus=(s,minutes)=>new Date(Date.parse(s.replace(' ','T')+'Z')+minutes*60000).toISOString().slice(0,19).replace('T',' ')
const hours=(d,h,n,step=1)=>Array.from({length:n},(_,i)=>stamp(d,h+i*step))
const sql=[],counts={}
function add(table,fields,...row){
 assert.equal(fields.split(',').length,row.length,table)
 assert.ok(row.every(x=>x!==undefined&&!(typeof x==='number'&&!Number.isFinite(x))),table)
 sql.push('INSERT INTO t_'+table+' ('+fields+') VALUES ('+row.map(quote).join(',')+');')
 counts[table]=(counts[table]||0)+1
}

const divisions=[
 ['VAL','蚀山制造·无畏',4,[4,3,5,6,8]],
 ['HOK','蚀山制造·王者',5,[5,4,6,7,8]],
 ['CS2','蚀山制造·CS2',3,[3,4,5,6,7]]
]
// Local dates are intentional. Repeating the import never shifts a match or resets scores.
const competitions=[
 {name:'北辰高校邀请赛',game:'LOL',teams:[1,5,3,8,4,6,2,7],bo:3,times:hours(20,8,7,2),results:'ABABBAB',archive:true,note:'四分之一决赛起保留每局时长，赛后在报告页核对胜场。'},
 {name:'稷下争锋赛',game:'HOK',teams:[13,14,15,16],bo:1,format:'GROUP',times:hours(21,14,7),results:'AABABBA',note:'四队单循环，胜场相同时比较净胜局，前两名争夺冠军。'},
 {name:'荒漠突围赛',game:'CS2',teams:[17,18,19,20],bo:3,times:[8,11,19].map(h=>stamp(22,h)),results:'BAB',note:'地图选择采用轮流禁选，决胜图开局前双方重新选边。'},
 {name:'霓虹高校杯',game:'VAL',teams:[9,12,10,11],bo:1,format:'DOUBLE',times:[9,10,11,12,14,16].map(h=>stamp(23,h)),results:'ABABAA',note:'首轮告负仍有一次机会，败者组冠军进入总决赛。'},
 {name:'雪域精英挑战赛',game:'CS2',teams:[36,61,37,18,39,41,17,62,20,42,19,43,38,40,45,60],bo:1,times:hours(24,8,15),results:'ABAAABBABABABBA',archive:true,note:'十六强单图淘汰。每场战报保留地图和双方回合数。'},
 {name:'源能先锋对抗赛',game:'VAL',teams:['VAL',9,10,12],bo:3,times:[9,12,15].map(h=>stamp(25,h)),results:'ABA',note:'地图池由双方队长赛前确认，局间有五分钟调整时间。'},
 {name:'长安巅峰杯',game:'HOK',teams:[16,14,'HOK',13],bo:5,times:[9,13,17].map(h=>stamp(26,h)),results:'AAB',note:'五局三胜，全局禁选。每局结束后由双方队长核对战果。'},
 {name:'蚀山冬季邀请赛',game:'LOL',teams:[1,2,4,5,3,7,6,8],bo:3,times:hours(27,8,7,2),results:'ABAAABA',note:'八队争夺冬季冠军。决赛开赛前安排两队队长完成选边。'},
 {name:'星火高校联赛',game:'LOL',teams:[1,4,3,2],bo:3,times:[stamp(25,19),stamp(25,21),stamp(30,21,30)],results:'AA',note:'两场半决赛已结束，决赛于 12 月 30 日 21:30 在主舞台进行。'},
 {name:'极光对抗赛',game:'VAL',teams:[9,10,'VAL',11],bo:1,times:[stamp(26,12),stamp(26,16),stamp(30,20,30)],results:'AA',note:'决赛采用单图决胜，请两队于开赛前十五分钟到场调试。'},
 {name:'王者午间擂台赛',game:'HOK',teams:['HOK',16,13,14],bo:3,times:[10,12,16].map(h=>stamp(28,h)),note:'首场由蚀山制造·王者迎战重庆狼队，观众可从观赛区入场。'},
 {name:'无畏契约夜场赛',game:'VAL',teams:[12,10,9,11],bo:1,times:hours(31,19,3),deadline:stamp(28,2),created:stamp(21,20),note:'单图速决，比赛结束后开放本轮战报。'},
 {name:'CS2 八强排位战',game:'CS2',teams:['CS2',17,39,18,36,37,19,20],bo:1,times:hours(31,10,7),deadline:stamp(28,14),created:stamp(22,8),note:'八强对阵已发布，首场为蚀山制造·CS2 对阵 Team Spirit。'},
 {name:'峡谷四强争霸赛',game:'LOL',teams:[1,2,3,4],bo:3,times:[15,17,20].map(h=>stamp(29,h)),note:'四强对阵锁定，决赛预计在 20 点开始。'},
 {name:'王者收官邀请赛',game:'HOK',teams:[13,16,14,'HOK'],bo:3,times:[9,13,17].map(h=>stamp(30,h)),note:'四队按公布的赛程签到，冠军队将在闭幕式领取奖牌。'},
 {name:'峡谷年终挑战赛',game:'LOL',size:8,teams:[2,4,5,21],pending:[1,35],bo:3,format:'SWISS',start:stamp(31,10),deadline:stamp(30,22),note:'八队瑞士轮，按胜场与净胜局排位，前四队进入淘汰赛。'},
 {name:'冬日开黑杯',game:'HOK',size:4,teams:[13,15],pending:['HOK'],bo:3,start:stamp(31,14),deadline:stamp(30,22),note:'面向五人固定队开放，报名截止前可撤回重报。'},
 {name:'无畏校园公开赛',game:'VAL',size:4,teams:[9,12],rejected:['VAL'],bo:3,format:'DOUBLE',start:stamp(30,9),deadline:stamp(29,18),note:'赛前请检查五人名单，首次审核未通过的队伍可在截止前重新提交。'},
 {name:'新锐狙击联赛',game:'CS2',size:8,teams:[17,19,36,'CS2'],pending:[20],bo:1,format:'GROUP',start:stamp(30,10),deadline:stamp(29,20),note:'每组四队进行单循环，每组前两名晋级，淘汰赛交叉对阵。'},
 {name:'峡谷收官巅峰杯',game:'LOL',size:8,teams:[3,6,7,8,24],bo:3,start:stamp(30,14),deadline:stamp(29,19),note:'请队长提交本人及四名队员的名单，审核通过后查看抽签通知。'},
 {name:'冰川战术邀请赛',game:'CS2',size:8,teams:[],bo:3,start:stamp(31,10),deadline:stamp(30,16),draft:true,note:'拟采用八强单败制。发布前核对场地、机位和裁判安排。'}
]
// Use the same final calendar on a fresh course import and on upgrades.
// Match original dates and untouched fixtures so rerunning setup preserves user edits.
function scheduleChanges(){
 const statements=[
  'CREATE TEMPORARY TABLE moves(mid BIGINT PRIMARY KEY,eid BIGINT,new_time DATETIME,ref BIGINT);',
  "SELECT id INTO @deputy FROM t_user WHERE student_no="+quote(secondReferee.login)+" AND enabled=1 AND role='REF';",
  'SET @changed=0;'
 ]
 const original=(id,name)=>`e.id=${id} AND e.name=${quote(name)} AND e.creator_id=1
   AND NOT EXISTS(SELECT 1 FROM t_cancelled_event c WHERE c.event_id=e.id)
   AND NOT EXISTS(SELECT 1 FROM t_operation_log l WHERE l.target=CONCAT('赛事 #',e.id))`
 // Keep one full draw and one registration with pending reviews past the cutoff.
 const registrations=[
  // event, name, original start, original deadline, new start, new deadline
  [1,'冬季校园冠军杯',stamp(28,18),stamp(27,18),stamp(31,8),stamp(30,22)],
  [3,'王者荣耀新生挑战赛',stamp(29,14),stamp(28,14),stamp(31,11),stamp(30,22)],
  [4,'CS2 校园突围赛',stamp(30,16),stamp(29,16),stamp(31,18),stamp(30,23)],
  [6,'无畏契约冬季杯',stamp(29,18),stamp(28,18),stamp(31,14),stamp(30,23)],
  [9,'蚀山杯四强赛',stamp(22,9),stamp(21,9),stamp(30,21),stamp(29,21)],
  [28,'峡谷年终挑战赛',stamp(31,10),stamp(30,19),stamp(31,10),stamp(30,22)],
  [29,'冬日开黑杯',stamp(31,14),stamp(30,18),stamp(31,14),stamp(30,22)],
  [30,'无畏校园公开赛',stamp(30,9),stamp(29,18),stamp(31,9),stamp(30,21)],
  [31,'新锐狙击联赛',stamp(30,10),stamp(29,20),stamp(31,8),stamp(29,20)],
  [32,'峡谷收官巅峰杯',stamp(30,14),stamp(29,19),stamp(31,15),stamp(30,23)]
 ]
 for(const [id,name,start,deadline,newStart,newDeadline] of registrations){
  statements.push(`UPDATE t_event e SET e.start_at='${newStart}',e.deadline='${newDeadline}'
   WHERE ${original(id,name)} AND e.status='OPEN' AND e.start_at='${start}' AND e.deadline='${deadline}'
   AND NOT EXISTS(SELECT 1 FROM t_match m WHERE m.event_id=e.id);
   SET @changed=@changed+ROW_COUNT();`)
 }
 const times=(day,...hours)=>hours.map(h=>stamp(day,h))
 const fixtures=[
  // Original kickoffs, new kickoffs, then the zero-based slots handled by the second referee.
  [21,'星火高校联赛',[stamp(28,18)],[stamp(30,21,30)],[]],
  [22,'极光对抗赛',[stamp(28,14)],[stamp(30,20,30)],[]],
  [24,'无畏契约夜场赛',hours(28,20,3),hours(31,19,3),[]],
  [25,'CS2 八强排位战',hours(29,8,7),hours(31,10,7),[0,1,2,3,4,5,6]],
  [7,'王者荣耀社团联赛',hours(22,15,3),hours(31,7,3),[0,1,2]],
  [5,'峡谷巅峰邀请赛',hours(23,18,3),hours(31,9,3),[]],
  [26,'峡谷四强争霸赛',times(29,15,17,20),times(31,12,14,17),[2]],
  [27,'王者收官邀请赛',times(30,9,13,17),times(31,17,19,21),[1,2]],
  [23,'王者午间擂台赛',times(28,10,12,16),times(30,12,15,18),[0,1,2]],
  [2,'无畏契约院系对抗赛',times(21,10,11,12),[stamp(30,9),stamp(31,8),stamp(31,16)],[]]
 ]
 for(const [id,name,old,targets,assistant] of fixtures){
  const finalOnly=old.length===1
  const start=finalOnly?competitions.find(c=>c.name===name).times[0]:old[0]
  const cases=values=>old.map((at,i)=>`WHEN '${at}' THEN ${values[i]}`).join(' ')
  const refs=targets.map((_,i)=>assistant.includes(i)?'@deputy':'2')
  // Only the original two seed games may move. A third game, a correction or
  // any change to another bracket slot prevents the entire event from moving.
  const untouched=id===2?`e.deadline='${stamp(20,10)}' AND e.game_code='VAL' AND e.capacity=4
   AND NOT EXISTS(SELECT 1 FROM t_event_options WHERE event_id=2)
   AND NOT EXISTS(SELECT 1 FROM t_revision WHERE match_id IN (1,2,3))
   AND (SELECT COUNT(*) FROM t_match WHERE event_id=2)=3
   AND (SELECT COUNT(*) FROM t_game WHERE match_id IN (1,2,3))=2
   AND (SELECT COUNT(*) FROM t_game WHERE match_id=1 AND referee_id=2 AND
     ((game_no=1 AND base_version=0 AND winner_id=9 AND recorded_at='${stamp(21,10,15)}') OR
      (game_no=2 AND base_version=1 AND winner_id=10 AND recorded_at='${stamp(21,10,30)}')))=2
   AND ((m.id=1 AND m.start_at='${old[0]}' AND m.status='LIVE' AND m.version=2 AND m.team_a=9 AND m.team_b=10)
     OR (m.id=2 AND m.start_at='${old[1]}' AND m.status='READY' AND m.version=0 AND m.team_a=11 AND m.team_b=12)
     OR (m.id=3 AND m.start_at='${old[2]}' AND m.status='WAITING' AND m.version=0 AND m.team_a IS NULL AND m.team_b IS NULL))`
   :`m.version=0 AND m.status IN ('READY','WAITING')
   AND NOT EXISTS(SELECT 1 FROM t_game g WHERE g.match_id=m.id)`
  statements.push(`INSERT INTO moves
   SELECT m.id,e.id,CASE m.start_at ${cases(targets.map(t=>"'"+t+"'"))} END,
     CASE m.start_at ${cases(refs)} END
   FROM t_event e JOIN t_match m ON m.event_id=e.id
   WHERE ${original(id,name)} AND e.status='PUBLISHED' AND e.start_at='${start}'
   AND m.start_at IN (${old.map(at=>"'"+at+"'").join(',')}) AND ${untouched}
   AND m.referee_id=${[23,25].includes(id)?'@deputy':'2'}
   AND m.winner_id IS NULL AND m.finished_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM t_checkin c WHERE c.match_id=m.id);`,
   `SELECT COUNT(*) INTO @n FROM moves WHERE eid=${id} AND ref IS NOT NULL;
    SELECT COUNT(*) INTO @busy FROM moves x JOIN t_match a ON a.id=x.mid
    LEFT JOIN t_resource_plan pa ON pa.event_id=a.event_id
    JOIN t_match b ON b.event_id<>a.event_id LEFT JOIN t_resource_plan pb ON pb.event_id=b.event_id
    WHERE x.eid=${id} AND b.start_at<x.new_time+INTERVAL COALESCE(pa.hours,1) HOUR
     AND x.new_time<b.start_at+INTERVAL COALESCE(pb.hours,1) HOUR
     AND (x.ref=b.referee_id OR pa.venue=pb.venue OR EXISTS(
      SELECT 1 FROM t_entry ea JOIN t_entry_player ra ON ra.entry_id=ea.id
      JOIN t_entry_player rb ON rb.user_id=ra.user_id JOIN t_entry eb ON eb.id=rb.entry_id
      WHERE ea.event_id=a.event_id AND eb.event_id=b.event_id AND ea.status='APPROVED' AND eb.status='APPROVED'
      AND (a.team_a IS NULL OR a.team_b IS NULL OR ea.team_id IN (a.team_a,a.team_b))
      AND (b.team_a IS NULL OR b.team_b IS NULL OR eb.team_id IN (b.team_a,b.team_b))));
    DELETE FROM moves WHERE eid=${id} AND (@n<>${old.length} OR @busy>0);
    UPDATE t_match m JOIN moves x ON x.mid=m.id SET m.start_at=x.new_time,m.referee_id=x.ref WHERE x.eid=${id};`)
  const moved=`EXISTS(SELECT 1 FROM moves WHERE eid=${id})`
  if(!finalOnly)statements.push(`UPDATE t_event SET start_at='${targets[0]}' WHERE id=${id} AND ${moved};`)
  if(id===2)statements.push(`
   UPDATE t_event SET deadline='${stamp(29,18)}' WHERE id=2 AND ${moved};
   UPDATE t_game SET recorded_at=IF(game_no=1,'${stamp(30,9,28)}','${stamp(30,10,2)}')
    WHERE match_id=1 AND ${moved};
   INSERT INTO t_event_options(event_id,format,best_of,rules,bulletin)
    SELECT 2,'SINGLE',3,'四队单败淘汰，每场三局两胜。',
      '12 月 30 日首场半决赛上午进行前两局，若双方战平，决胜局安排在下午场。12 月 31 日 08:00 进行第二场半决赛，16:00 进行决赛。'
    WHERE ${moved};`)
  if(id===21||id===26){
   const [prior,revised]=id===21?['12 月 28 日 18 点','12 月 30 日 21:30']:['决赛预计在 20 点开始','决赛预计在 17 点开始']
   statements.push(`UPDATE t_event_options SET bulletin=REPLACE(bulletin,${quote(prior)},${quote(revised)})
    WHERE event_id=${id} AND ${moved};`)
  }
 }
 return statements
}
if(process.argv.includes('--update-schedule')){
 const [[events,matches]]=run(['SET TRANSACTION ISOLATION LEVEL SERIALIZABLE; START TRANSACTION;',
  ...scheduleChanges(),'SELECT @changed,COUNT(*) FROM moves; COMMIT;'].join('\n'))
 console.log('更新预置报名时间',events,'项，调整对局',matches,'场')
 finishDecember(run,stamp,plus,quote,randomUUID,assert)
 process.exit(0)
}
const names=competitions.map(e=>quote(e.name)).join(',')
const existing=run('SELECT id,name FROM t_event WHERE name IN ('+names+')')
if(existing.length){
 assert.equal(existing.length,competitions.length,'Partial or conflicting import. No rows written.')
 console.log('Winter schedule already present, nothing written.')
 process.exit(0)
}
const [limits]=run(`SELECT (SELECT MAX(id) FROM t_team),(SELECT MAX(id) FROM t_event),(SELECT MAX(id) FROM t_entry),(SELECT MAX(id) FROM t_match),
 (SELECT COUNT(*) FROM t_rating_change),(SELECT MAX(settled_at) FROM t_rating_change),(SELECT COUNT(*) FROM t_event WHERE id IN (11,12) AND status='FINISHED')`)
let [tid,eid,xid,mid,baseRatings]=limits.map(Number)
assert.ok(limits[5]<stamp(20)&&+limits[6]===2,'Requires the original season before any later results')
const first=[tid,eid,xid,mid]
const members=new Map(),captains=new Map(),games=new Map(),players=new Map(),points=new Map()
for(const [team,game,captain,id,name] of run(`SELECT t.id,t.game_code,t.captain_id,u.id,u.nickname
 FROM t_team t JOIN t_team_member m ON t.id=m.team_id AND m.status='JOINED' JOIN t_user u ON u.id=m.user_id ORDER BY t.id,u.id`)){
 if(!members.has(+team))members.set(+team,[])
 members.get(+team).push(+id)
 captains.set(+team,+captain);games.set(+team,game);players.set(+id,name)
}
assert.equal(run("SELECT COUNT(*) FROM t_user WHERE id BETWEEN 3 AND 8 AND (student_no REGEXP '^[0-9]{6,20}$' OR student_no=CONCAT('ss0',id-2)) AND enabled=1 AND role='STUDENT'")[0][0],'6')
for(const [team,total] of run('SELECT team_id,1500+SUM(delta) FROM t_rating_change GROUP BY team_id'))points.set(+team,+total)
// Only standard, disabled roster accounts are eligible for an alignment. Preserve club and match IDs.
const seeded=new Set(run("SELECT id FROM t_user WHERE enabled=0 AND role='STUDENT' AND (student_no LIKE 'PLAYER-%' OR student_no LIKE 'S26-%')").flat().map(Number))
const baseNames=new Map(run('SELECT id,team_name FROM t_team WHERE id<=20').map(([id,n])=>[+id,n]))
const snapshots=run('SELECT x.id,x.team_id,p.user_id,p.nickname FROM t_entry x JOIN t_entry_player p ON p.entry_id=x.id WHERE x.event_id<=10 AND x.team_id BETWEEN 2 AND 20 ORDER BY x.id,p.user_id')
for(const t of initialTeams.slice(1)){
 const ids=members.get(t.id)
 assert.equal(games.get(t.id),t.game)
 assert.ok(baseNames.get(t.id)===t.name||(t.id===15&&baseNames.get(t.id).endsWith('Hero久竞')),t.name)
 assert.ok(ids?.length===5&&ids.every(u=>seeded.has(u)),t.name+' custom players')
 const same=(u,name)=>players.get(u).toLowerCase()===name.toLowerCase()
 const sorted=t.players.map(name=>ids.find(u=>same(u,name)))
 const unused=ids.filter(u=>!sorted.includes(u))
 for(const [i,name] of t.players.entries()){
  const uid=sorted[i]??unused.shift()
  sorted[i]=uid
  if(players.get(uid)!==name){
   if(!same(uid,name)){
    assert.equal(run('SELECT COUNT(*) FROM t_entry_player WHERE event_id>10 AND user_id='+uid)[0][0],'0','Unexpected custom appearance')
   }
   sql.push('UPDATE t_user SET nickname='+quote(name)+' WHERE id='+uid+' AND enabled=0;')
   players.set(uid,name)
  }
 }
 members.set(t.id,sorted)
 if(baseNames.get(t.id)!==t.name)sql.push('UPDATE t_team SET team_name='+quote(t.name)+' WHERE id='+t.id+';')
 const rows=snapshots.filter(r=>+r[1]===t.id)
 for(const entry of new Set(rows.map(r=>+r[0]))){
  const lineup=rows.filter(r=>+r[0]===entry)
  assert.ok(lineup.length===5&&lineup.every(r=>seeded.has(+r[2])))
  const replace=sorted.filter(uid=>!lineup.some(r=>+r[2]===uid))
  for(const [,,prior,nick] of lineup){
   const uid=sorted.includes(+prior)?+prior:replace.shift()
   assert.ok(uid)
   if(uid!==+prior||nick!==players.get(uid))sql.push('UPDATE t_entry_player SET user_id='+uid+',nickname='+quote(players.get(uid))+' WHERE entry_id='+entry+' AND user_id='+prior+';')
  }
  sql.push('UPDATE t_entry SET captain_id='+captains.get(t.id)+' WHERE id='+entry+' AND captain_id<>'+captains.get(t.id)+';')
 }
}
const branches={}
for(const [game,name,captain,roster] of divisions){
 branches[game]=++tid
 games.set(tid,game);captains.set(tid,captain);members.set(tid,roster)
 add('team','id,game_code,team_name,captain_id,created_at',tid,game,name,captain,stamp(21,21))
 for(const id of roster)add('team_member','team_id,user_id,status,applied_at,decided_at',tid,id,'JOINED',stamp(21,21,5),stamp(21,21,15))
}
add('team_member','team_id,user_id,status,applied_at,decided_at',branches.CS2,8,'PENDING',stamp(28,8,10),null)
add('invite','team_id,user_id,sender_id,sent_at',branches.HOK,3,5,stamp(28,8,15))
const posts=[
 [1,'打野',4,'工作日晚','周三晚进行两场训练，补一名擅长前期控图的轮换打野。'],
 [branches.HOK,'游走',3,'周末','招募能开麦报点的游走，周末一起练习野辅联动。'],
 [branches.VAL,'控场',4,'工作日晚','需要熟悉封烟点位的控场选手，赛后有录像复盘。'],
 [branches.CS2,'突破手',3,'周末','招募擅长首轮突破的轮换队员，重点磨合进攻方配合。']
]
const cards=[
 ['HOK','游走',3,'周末','偏好先手开团，熟悉视野布置和转线支援。'],
 ['VAL','先锋',4,'工作日晚','擅长信息收集和二次进点。'],
 ['HOK','中路',4,'周末','偏好支援型中路，愿意参与队内复盘。'],
 ['LOL','打野',4,'工作日晚','注重控龙和入侵节奏，可承担前期指挥。'],
 ['VAL','控场',4,'工作日晚','熟悉单向烟和回防道具，能配合队友进点。'],
 ['CS2','突破手',3,'周末','擅长快速抢位，愿意和第二身位一起练习补枪。']
]
const knownCards=new Set(run('SELECT user_id FROM t_player_card').flat().map(Number))
const knownPosts=new Set(run('SELECT team_id FROM t_recruit').flat().map(Number))
for(const [id,...p] of posts)if(!knownPosts.has(id))add('recruit','team_id,need,level,available,description,updated',id,...p,stamp(27,18,id%60))
for(const [i,c] of cards.entries())if(!knownCards.has(i+3))add('player_card','user_id,game_code,specialty,level,available,bio,visible',i+3,...c,1)

const results=[],reserved=new Set(),booked=new Set(),report=[]
for(const [ref,time] of run("SELECT referee_id,start_at FROM t_match WHERE start_at IS NOT NULL AND referee_id IS NOT NULL"))reserved.add(ref+'/'+time)
const profiles={LOL:['电竞中心主舞台','十台比赛电脑、两组耳麦和裁判观战席'],CS2:['信息楼 502','十台高刷电脑、专用对战服务器和裁判终端'],VAL:['电竞训练室 B','十台比赛电脑、全队语音和投影观战屏'],HOK:['大学生活动中心','比赛专用无线网络、充电设备和投屏终端']}
const labels={SINGLE:'单败淘汰',GROUP:'小组循环后淘汰',DOUBLE:'双败淘汰',SWISS:'瑞士轮后四强淘汰'}
const teamId=id=>branches[id]||id
const deputy=Number(run("SELECT id FROM t_user WHERE enabled=1 AND role='REF' AND student_no="+quote(secondReferee.login))[0]?.[0]||2)
for(const [index,e] of competitions.entries()){
 const referee=secondReferee.events.includes(e.name)?deputy:2
 const id=++eid,teams=e.teams.map(teamId),n=e.size||teams.length
 const [venue,gear]=profiles[e.game],format=e.format||'SINGLE'
 const start=e.start||e.times[0],deadline=e.deadline||plus(start,-18*60)
 assert.match(start,/^2026-/)
 const created=e.created||(e.draft?stamp(28,8):e.start?stamp(23+index%3,9):plus(start,-7*1440))
 const settled=e.results?.length===e.times?.length&&!!e.times
 const status=e.draft?'DRAFT':e.start?'OPEN':settled?'FINISHED':'PUBLISHED'
 const entries=[...teams.map(t=>[t,'APPROVED']),...(e.pending||[]).map(t=>[teamId(t),'PENDING']),...(e.rejected||[]).map(t=>[teamId(t),'REJECTED'])]
 assert.ok(entries.length<=n)
 const roster=new Map(),used=new Set()
 for(const [j,[team,state]] of entries.entries()){
  assert.equal(games.get(team),e.game,e.name+' roster '+team)
  const captain=captains.get(team)
  const others=members.get(team).filter(uid=>uid!==captain)
  if(team===1)others.splice(index%others.length,1)
  const ids=[captain,...others.slice(0,4)]
  assert.equal(ids.length,5)
  for(const uid of ids){assert.ok(!used.has(uid),e.name+' duplicate '+uid);used.add(uid)}
  roster.set(team,ids)
 }
 const length=e.bo===1?1:e.bo===5?3:e.game==='VAL'||e.game==='CS2'?3:2
 const bracket=[]
 function match(round,slot,a,b){
  const k=bracket.length,at=e.times[k],pick=e.results?.[k]
  assert.ok(at,e.name+' missing time')
  for(let h=0;h<length;h++){
   const hour=plus(at,h*60)
   assert.ok(!reserved.has(referee+'/'+hour),e.name+' referee conflict '+hour)
   reserved.add(referee+'/'+hour)
   for(const t of [a,b])for(const player of roster.get(t)||[]){
    assert.ok(!booked.has(player+'/'+hour),e.name+' player conflict '+hour)
    booked.add(player+'/'+hour)
   }
  }
  const w=pick==='A'?a:pick==='B'?b:null,l=w?(w===a?b:a):null
  const m={id:++mid,a,b,w,l,at,round,slot,games:[],end:null}
  if(pick){
   assert.ok(a&&b&&w&&l)
   const needed=(e.bo+1)/2,losses=round===Math.log2(n)||e.bo===5?needed-1:(index+k)%needed
   for(let i=0;i<needed;i++){
    if(i<losses)m.games.push(l)
    m.games.push(w)
   }
   let seconds=0
   m.details=m.games.map((winner,i)=>{
    const minute=(e.bo===5?17:e.game==='HOK'?20:e.game==='CS2'||e.game==='VAL'?35:26)+(m.id*7+i*5)%8
    const sec=(m.id*19+i*11)%60
    seconds+=minute*60+sec+(i?240:0)
    const score=5+((k+3*i)%7)
    return {time:plus(at,seconds/60),details:e.game==='CS2'?
      {map:['Mirage','Inferno','Nuke','Ancient','Dust II','Overpass','Anubis'][k%7],sa:winner===a?13:score,sb:winner===a?score:13}:
      {duration:minute+':'+String(sec).padStart(2,'0')}}
   })
   m.end=m.details.at(-1).time
   assert.ok(m.end<plus(at,length*60),e.name+' match too long')
   results.push(m)
  }
  bracket.push(m)
  return m
 }
 if(e.times){
  if(format==='GROUP'){
   const wins=new Map(teams.map(t=>[t,0]))
   for(const [r,order] of [[0,1,2,3],[0,2,1,3],[0,3,1,2]].entries()){
    for(let j=0;j<2;j++){
     const m=match(r+1,j+1,teams[order[j*2]],teams[order[j*2+1]])
     wins.set(m.w,wins.get(m.w)+1)
    }
   }
   const top=[...teams].sort((a,b)=>wins.get(b)-wins.get(a))
   match(4,1,top[0],top[1])
  }else if(format==='DOUBLE'){
   const x=match(1,1,teams[0],teams[1]),y=match(1,2,teams[2],teams[3])
   const z=match(2,1,x.l,y.l),upper=match(3,1,x.w,y.w),lower=match(4,1,z.w,upper.l)
   assert.equal(match(5,1,upper.w,lower.w).w,upper.w)
  }else{
   let order=teams
   for(let r=1;order.length>1;r++){
    const next=[]
    for(let j=0;j<order.length;j+=2)next.push(match(r,1+j/2,order[j],order[j+1]).w)
    order=next
   }
  }
  assert.equal(bracket.length,e.times.length)
 }
 const final=bracket.at(-1),winner=settled?final.w:null
 if(e.name==='蚀山冬季邀请赛')assert.equal(winner,1)
 add('event','id,name,game_code,capacity,deadline,start_at,status,creator_id,champion_id,created_at',id,e.name,e.game,n,deadline,start,status,1,winner,created)
 const rules='每队提交五人名单，队长须在阵容内。采用'+labels[format]+'，每场 BO'+e.bo+'。开赛前 15 分钟签到，赛后由双方核对比分。'
 add('event_options','event_id,format,best_of,rules,prizes,bulletin,seeds',id,format,e.bo,rules,
  ['冠军奖杯及队员证书，亚军获纪念奖牌。','前三名获社团积分及赛事纪念徽章。','冠军获流动奖杯，四强获荣誉证书。'][index%3],
  e.note+' 比赛地点为'+venue+'。',bracket.length?JSON.stringify(teams):null)
 add('resource_plan','event_id,venue,equipment,hours,rest',id,venue,gear,length,0)
 if(!e.draft)add('visibility','event_id,visible,changed_at,estimated',id,1,created,0)
 if(settled)add('visibility','event_id,visible,changed_at,estimated',id,0,final.end,0)
 for(const [j,[team,state]] of entries.entries()){
  const pending=state==='PENDING',rejected=state==='REJECTED',entry=++xid
  // All applications predate the 28 December morning presentation and the registration cutoff.
  const cutoff=deadline<stamp(28,8)?deadline:stamp(28,8)
  const at=pending?stamp(28,7,5+index%5*7+j):e.start?plus(created,120+(j*355+index*41)%2200):plus(cutoff,-60-((index*231+j*379)%3700))
  const reviewed=pending?null:plus(at,15+j%6)
  assert.ok(at>created&&at<cutoff&&(!reviewed||reviewed<cutoff))
  const active=rejected?null:1
  add('entry','id,event_id,team_id,captain_id,status,active_flag,submitted_at,reviewer_id,reviewed_at,reason',entry,id,team,captains.get(team),state,active,at,pending?null:1,reviewed,rejected?'请核对首发名单和到场时间后重新提交。':null)
  for(const uid of roster.get(team))add('entry_player','entry_id,user_id,event_id,nickname,active_flag',entry,uid,id,players.get(uid),active)
 }
 for(const m of bracket){
  const state=m.w?'FINISHED':m.a&&m.b?'READY':'WAITING'
  add('match','id,event_id,round_no,slot_no,team_a,team_b,referee_id,start_at,status,winner_id,version,finished_at',
   m.id,id,m.round,m.slot,m.a,m.b,referee,m.at,state,m.w,m.games.length,m.end)
  if(!m.w)continue
  for(const t of [m.a,m.b])add('checkin','match_id,team_id,actor_id,arrived_at',m.id,t,captains.get(t),plus(m.at,-12-t%9))
  for(const [i,win] of m.games.entries())add('game','match_id,game_no,winner_id,referee_id,request_id,base_version,recorded_at',
   m.id,i+1,win,referee,randomUUID(),i,m.details[i].time)
  if(e.archive){
   const stage=n/(2**(m.round-1))
   add('match_detail','match_id,stage,round_label,best_of,games',m.id,'淘汰赛',({2:'决赛',4:'半决赛',8:'八强赛',16:'十六强赛'})[stage],e.bo,JSON.stringify(m.details.map(d=>d.details)))
  }
 }
 if(index===7)add('appeal','match_id,user_id,reason,created_at,ruling,judge_id,resolved_at',final.id,3,'申请复核决胜局重连后的比赛计时。',plus(final.end,6),'核对裁判记录后确认暂停时间已扣除，维持原比分。',1,plus(final.end,22))
 if(index===8)add('appeal','match_id,user_id,reason,created_at',bracket[0].id,3,'请核对半决赛第二局的选边记录与赛后登记是否一致。',plus(bracket[0].end,9))
 report.push([id,e.name,status,bracket.length,winner])
 if(e.draft)continue
 const lastDay=Math.min(28,+(final?.end?.slice(8,10)||28))
 const firstDay=+created.slice(8,10)
 // Reuse only the seeded player pool. Never generate activity for unrelated accounts.
 for(let uid=3;uid<=103;uid++){
  if(!players.has(uid))continue
  const group=uid<9?['LOL','VAL','HOK','LOL','VAL','CS2'][uid-3]:games.get(Math.floor((uid-9)/5)+2)
  const roll=(uid*67+index*37+uid*index*13)%101
  const own=used.has(uid)
  if(!own&&roll>=(group===e.game?63:10)+index%5*3)continue
  const day=firstDay+1+(uid*19+index*7)%(lastDay-firstDay)
  const when=stamp(day,day===28?7:9+uid%10,index%5*8)
  if(when<created||settled&&when>final.end)continue
  add('view_daily','user_id,event_id,view_date',uid,id,when.slice(0,10))
  if(uid<9?(!settled&&group===e.game&&index>=14):roll<(group===e.game?24:4)){
   const at=plus(when,3)
   add('favorite','user_id,event_id,enabled,changed_at',uid,id,1,at)
   add('mark_journal','user_id,event_id,enabled,changed_at',uid,id,1,at)
  }
 }
}
// Beijing has its own entry snapshots. A later substitution must not rewrite the Cologne Major.
const finals=JSON.parse(readFileSync(new URL('./beijing-2026.json',import.meta.url),'utf8'))
const [lastUser]=run('SELECT MAX(id) FROM t_user')[0]
let uid=Number(lastUser)
const tagIds=new Map(run('SELECT tag,team_id FROM t_team_tag').map(([tag,id])=>[tag,+id]))
const cup=++eid
const lookup=tag=>{const t=tagIds.get(tag);assert.equal(games.get(t),'CS2',tag);return t}
const place='2026-11-07 00:00:00'
add('event','id,name,game_code,capacity,deadline,start_at,status,creator_id,champion_id,created_at',cup,finals.name,'CS2',4,'2026-11-06 00:00:00',place,'FINISHED',1,lookup('MOUZ'),'2026-11-02 00:00:00')
add('event_options','event_id,format,best_of,rules,prizes,bulletin',cup,'SINGLE',3,'半决赛、季军赛采用 BO3，决赛采用 BO5。','冠军 MOUZ，亚军 The MongolZ，季军 Natus Vincere。','收录 11 月 7 日至 8 日的两场半决赛、季军赛和决赛。')
add('visibility','event_id,visible,changed_at,estimated',cup,1,'2026-11-02 00:00:00',1)
add('visibility','event_id,visible,changed_at,estimated',cup,0,'2026-11-08 00:00:00',1)
for(const [tag,lineup] of Object.entries(finals.players)){
 const team=lookup(tag),entry=++xid
 const roster=lineup.map(name=>{
  const existing=members.get(team).find(id=>players.get(id).toLowerCase()===name.toLowerCase())
  if(existing)return existing
  const id=++uid
  add('user','id,student_no,nickname,password_hash,enabled',id,'S26-'+id,name,'!',0)
  return id
 })
 add('entry','id,event_id,team_id,captain_id,status,submitted_at,reviewed_at',entry,cup,team,roster[0],'APPROVED','2026-11-03 00:00:00','2026-11-04 00:00:00')
 roster.forEach((u,i)=>add('entry_player','entry_id,user_id,event_id,nickname,active_flag',entry,u,cup,lineup[i],1))
}
for(const [i,series] of finals.matches.entries()){
 const a=lookup(series.a),b=lookup(series.b),id=++mid,at=series.date+' 00:00:00'
 const maps=series.maps.map(([map,sa,sb])=>({map,sa,sb}))
 const winner=maps.filter(g=>g.sa>g.sb).length>maps.length/2?a:b
 add('match','id,event_id,round_no,slot_no,team_a,team_b,start_at,status,winner_id,version,finished_at',
  id,cup,i<2?1:2,i%2+1,a,b,at,'FINISHED',winner,maps.length,at)
 for(const [n,g] of maps.entries()){
  assert.ok(g.sa!==g.sb)
  add('game','match_id,game_no,winner_id,request_id,base_version,recorded_at',id,n+1,g.sa>g.sb?a:b,randomUUID(),n,at)
 }
 add('match_detail','match_id,stage,round_label,best_of,games',id,'淘汰赛',series.round,i===3?5:3,JSON.stringify(maps))
 results.push({id,a,b,w:winner,end:at})
}
report.push([cup,finals.name,'FINISHED',4,lookup('MOUZ')])
const insertedResults=results.length
// Recalculate only affected downstream Elo rows, not the previous season's games.
const downstream=run(`SELECT m.id,m.team_a,m.team_b,m.winner_id,m.finished_at,r.team_id,r.rating_before,r.delta
 FROM t_match m JOIN t_event e ON e.id=m.event_id JOIN t_rating_change r ON r.match_id=m.id
 WHERE e.game_code='CS2' AND m.finished_at>='2026-11-07' ORDER BY m.finished_at,m.id`)
const replay=new Map()
for(const [id,a,b,w,end,team,before,delta] of downstream){
 if(!replay.has(id))replay.set(id,{id:+id,a:+a,b:+b,w:+w,end,prior:new Map()})
 replay.get(id).prior.set(+team,[+before,+delta])
 points.set(+team,points.get(+team)-Number(delta))
}
results.push(...replay.values())

for(const m of results.sort((a,b)=>a.end.localeCompare(b.end)||a.id-b.id)){
 const x=points.get(m.a)??1500,y=points.get(m.b)??1500
 const delta=Math.round(32*(Number(m.w===m.a)-1/(1+10**((y-x)/400))))
 for(const [id,before,d] of [[m.a,x,delta],[m.b,y,-delta]]){
  if(m.prior){
   const [old,change]=m.prior.get(id)
   if(old!==before||change!==d)sql.push('UPDATE t_rating_change SET rating_before='+before+',delta='+d+' WHERE match_id='+m.id+' AND team_id='+id+';')
  }else add('rating_change','match_id,team_id,rating_before,delta,settled_at',m.id,id,before,d,m.end)
  points.set(id,before+d)
 }
}
const conditions=[
 '(SELECT MAX(id) FROM t_user)='+Number(lastUser),
 '(SELECT MAX(id) FROM t_team)='+first[0],
 '(SELECT MAX(id) FROM t_event)='+first[1],
 '(SELECT MAX(id) FROM t_entry)='+first[2],
 '(SELECT MAX(id) FROM t_match)='+first[3],
 '(SELECT COUNT(*) FROM t_rating_change)='+baseRatings
]
const verify=[
 '(SELECT COUNT(*) FROM t_entry_player WHERE entry_id>'+first[2]+')='+5*counts.entry,
 '(SELECT COUNT(*) FROM t_rating_change WHERE match_id>'+first[3]+')='+insertedResults*2,
 '(SELECT SUM(delta) FROM t_rating_change WHERE match_id>'+first[3]+')=0',
 '(SELECT COUNT(*) FROM t_match WHERE id>'+first[3]+')='+counts.match
]
if(write&&db==='shishan_arena'){
 const backup=spawnSync(process.execPath,[fileURLToPath(new URL('./backup.mjs',import.meta.url)),'save'],{stdio:'inherit',windowsHide:true})
 assert.equal(backup.status,0,'Backup required before import')
}
run([
 'CREATE TEMPORARY TABLE import_guard(ok TINYINT NOT NULL CHECK (ok=1));',
 'SET TRANSACTION ISOLATION LEVEL SERIALIZABLE; START TRANSACTION;',
 'INSERT INTO import_guard SELECT '+conditions.join(' AND ')+';',
 ...sql,
 ...scheduleChanges(),
 'INSERT INTO import_guard SELECT '+verify.join(' AND ')+';',
 write?'COMMIT;':'ROLLBACK;'
].join('\n'))
console.log(write?'Imported':'Validated and rolled back',db,JSON.stringify(counts),insertedResults,'settled matches')
if(write){
 finishDecember(run,stamp,plus,quote,randomUUID,assert)
 for(const row of run(`SELECT e.id,e.name,e.status,COUNT(m.id),e.champion_id
  FROM t_event e LEFT JOIN t_match m ON m.event_id=e.id
  GROUP BY e.id ORDER BY e.id`))console.log(row.join('  '))
}else for(const row of report)console.log(row.join('  '))
