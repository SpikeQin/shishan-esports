export function finishDecember(run,stamp,plus,quote,randomUUID,assert){
 // Only upgrade the original teaching dataset. Do not replay a user's results.
 const [sizes]=run(`SELECT (SELECT COUNT(*) FROM t_match),(SELECT COUNT(*) FROM t_game),
  (SELECT COUNT(*) FROM t_event WHERE id IN(3,4,6,7,23,25,31) AND status='FINISHED'),
  (SELECT COUNT(*) FROM t_operation_log WHERE target REGEXP '^(赛事|场次|报名) #'),
  (SELECT COUNT(*) FROM t_entry),(SELECT COUNT(*) FROM t_event),(SELECT COUNT(*) FROM t_checkin)`)
 if(+sizes[2]===7)return
 const skip=()=>console.log('检测到自定义赛程或操作记录，保留原库，未应用年末赛果。')
 if(+sizes[0]!==247||+sizes[1]!==427||+sizes[2]||+sizes[3]||+sizes[4]!==200||+sizes[5]!==34)return skip()
 const deputy=+run("SELECT id FROM t_user WHERE student_no='referee2' AND role='REF' AND enabled=1")[0]?.[0]
 if(!deputy)return skip()
 const rows=run('SELECT id,name,status,start_at,deadline FROM t_event ORDER BY id')
 const matches=run(`SELECT id,event_id,round_no,slot_no,team_a,team_b,winner_id,start_at,finished_at,status,version,referee_id FROM t_match ORDER BY id`)
 const marks=run(`SELECT match_id,team_id,rating_before,delta,settled_at FROM t_rating_change ORDER BY settled_at,match_id`)
 const roster=run(`SELECT event_id,team_id,status FROM t_entry WHERE active_flag=1 ORDER BY event_id,team_id`)
 const expected={3:[13,14,15],4:[17,18,19],6:[9,12],7:[13,14,15,16],23:[13,14,16,66],25:[17,18,19,20,36,37,39,67],31:[17,19,20,36,67]}
 for(const [event,teams] of Object.entries(expected)){
  const actual=roster.filter(r=>r[0]===event)
  if(actual.map(r=>r[1]).join()!=teams.join()||actual.some(([,t,s])=>s!==(event==='31'&&t==='20'?'PENDING':'APPROVED')))return skip()
 }
 const sql=['CREATE TEMPORARY TABLE calendar_guard(ok TINYINT NOT NULL CHECK(ok=1));',
  'SET TRANSACTION ISOLATION LEVEL SERIALIZABLE; START TRANSACTION;']
 const guard=cond=>sql.push(`INSERT INTO calendar_guard SELECT (${cond});`)
 guard(`(SELECT COUNT(*) FROM t_event)=34 AND (SELECT COUNT(*) FROM t_match)=247 AND
  (SELECT COUNT(*) FROM t_entry)=200 AND (SELECT COUNT(*) FROM t_game)=427 AND
  (SELECT COUNT(*) FROM t_checkin)=${+sizes[6]} AND (SELECT COUNT(*) FROM t_appeal)=2
  AND NOT EXISTS(SELECT 1 FROM t_cancelled_event) AND NOT EXISTS(SELECT 1 FROM t_revision)
  AND NOT EXISTS(SELECT 1 FROM t_operation_log WHERE target REGEXP '^(赛事|场次|报名) #')`)
 const setEvent=(id,start,deadline)=>{
  const [,name,state,prior,cutoff]=rows.find(r=>+r[0]===id)
  guard(`EXISTS(SELECT 1 FROM t_event WHERE id=${id} AND name=${quote(name)} AND status='${state}' AND start_at='${prior}' AND deadline='${cutoff}')`)
  sql.push(`UPDATE t_event SET start_at='${start}',deadline='${deadline}' WHERE id=${id};`)
 }
 const byEvent=id=>matches.filter(r=>+r[1]===id)
 const times=(day,...hours)=>hours.map(h=>stamp(day,h))
 const hourRange=(day,hour,n)=>Array.from({length:n},(_,i)=>stamp(day,hour+i))
 const scheduled=new Map()
 // Preserve every played game's result, request ID, check-in offset and appeal history.
 function movePlayed(id,targets,deadline){
  const games=byEvent(id).filter(m=>m[9]==='FINISHED')
  assert.equal(games.length,targets.length)
  setEvent(id,targets[0],deadline)
  games.forEach(([mid,,,,,,,prior,end],i)=>{
   const shift=(Date.parse(targets[i]+'Z')-Date.parse(prior+'Z'))/60000
   scheduled.set(+mid,plus(end,shift))
   for(const [table,columns] of [['t_match',['start_at','finished_at']],['t_checkin',['arrived_at']],['t_game',['recorded_at']],['t_appeal',['created_at','resolved_at']]]){
    sql.push(`UPDATE ${table} SET ${columns.map(col=>`${col}=DATE_ADD(${col},INTERVAL ${shift} MINUTE)`).join(',')} WHERE ${table==='t_match'?'id':'match_id'}=${mid};`)
   }
  })
  if(id===20)sql.push(`UPDATE t_visibility SET changed_at='${scheduled.get(+games.at(-1)[0])}' WHERE event_id=20 AND visible=0;`)
 }
 movePlayed(20,times(28,8,10,12,14,16,18,20),stamp(27,14))
 movePlayed(21,times(27,19,21),stamp(26,18))
 movePlayed(22,times(29,17,19),stamp(28,18))
 // The original two introductory cups use a separate 50-minute placeholder for every result.
 sql.push(`UPDATE t_match m JOIN (SELECT match_id,MAX(recorded_at) last_game FROM t_game GROUP BY match_id) g ON m.id=g.match_id
   SET m.finished_at=g.last_game WHERE m.event_id IN(8,10) AND m.status='FINISHED';
   UPDATE t_rating_change r JOIN t_match m ON m.id=r.match_id SET r.settled_at=m.finished_at WHERE m.event_id IN(8,10);
   UPDATE t_visibility v JOIN t_match m ON m.event_id=v.event_id AND m.round_no=2 SET v.changed_at=m.finished_at WHERE v.visible=0 AND v.event_id IN(8,10);`)
 // Vacate the original slots before assigning the new draw to avoid transient unique-key collisions.
 guard(`(SELECT COUNT(*) FROM t_match WHERE event_id IN (5,7,23,24,25,26,27) AND status IN ('READY','WAITING') AND version=0)=25
  AND NOT EXISTS(SELECT 1 FROM t_checkin c JOIN t_match m ON c.match_id=m.id WHERE m.event_id IN (5,7,23,24,25,26,27))`)
 sql.push('UPDATE t_match SET start_at=NULL WHERE event_id IN (5,7,23,24,25,26,27);')
 const later=[
  [5,[11,12,13],2,stamp(30,8)],[24,[19,20,21],2,stamp(29,20)],
  [26,[17,19,21],deputy,stamp(29,21)],[27,[10,14,17],deputy,stamp(29,18)]
 ]
 for(const [id,hours,ref,deadline] of later){
  setEvent(id,stamp(31,hours[0]),deadline)
  byEvent(id).forEach(([mid],i)=>sql.push(`UPDATE t_match SET start_at='${stamp(31,hours[i])}',referee_id=${id===26&&i===0?2:ref} WHERE id=${mid};`))
 }
 // The two divisions of 蚀山制造 share players. BLG and Gen.G play the early semifinal.
 sql.push(`UPDATE t_match SET team_a=3,team_b=4 WHERE event_id=26 AND round_no=1 AND slot_no=1;
   UPDATE t_match SET team_a=1,team_b=2 WHERE event_id=26 AND round_no=1 AND slot_no=2;
   INSERT INTO t_event_options(event_id,format,best_of,rules,bulletin,seeds)
   VALUES(5,'SINGLE',1,'四队单败，每场一局定胜负。','12 月 31 日 11 点开赛，决赛定于 13 点。','[1,2,3,4]');
   UPDATE t_event_options SET seeds='[3,4,1,2]',bulletin='四强对阵已确定，12 月 31 日 17 点开赛，决赛定于 21 点。比赛地点为电竞中心主舞台。' WHERE event_id=26;`)
 for(const [id,h,day,cutoff] of [[1,8,30,22],[9,9,29,21],[28,14,30,22],[29,12,30,22],[30,13,30,21],[32,15,30,23],[33,18,30,22]]){
  setEvent(id,stamp(31,h),stamp(day,cutoff))
 }
 const results=[]
 let last=247
 function finish(id,teams,starts,deadline,bo,ref,outcomes){
  const prior=byEvent(id),group=id===31
  const order=JSON.stringify(teams)
  setEvent(id,starts[0],deadline)
  const missing=teams.filter(team=>!roster.some(r=>+r[0]===id&&+r[1]===team))
  for(const [i,t] of missing.entries()){
   const submission=plus(deadline,-(i+1)*70)
   sql.push(`INSERT INTO t_entry(event_id,team_id,captain_id,status,reviewer_id,submitted_at,reviewed_at)
     SELECT ${id},id,captain_id,'APPROVED',1,'${submission}','${plus(submission,15)}' FROM t_team WHERE id=${t};
    SET @entry=LAST_INSERT_ID();
    INSERT INTO t_entry_player(entry_id,user_id,event_id,nickname,active_flag)
     SELECT @entry,u.id,${id},u.nickname,1 FROM t_team_member m JOIN t_user u ON u.id=m.user_id WHERE m.team_id=${t} AND m.status='JOINED';`)
   guard(`(SELECT COUNT(*) FROM t_entry_player WHERE entry_id=@entry)=5`)
  }
  if(group)sql.push("UPDATE t_entry SET status='APPROVED',reviewer_id=1,reviewed_at='2026-12-28 07:50:00' WHERE event_id=31 AND team_id=20 AND status='PENDING';")
  if(id<10)sql.push(`INSERT INTO t_event_options(event_id,format,best_of,rules,seeds) VALUES(${id},'SINGLE',${bo},'四队单败，每场三局两胜。','${order}');
    INSERT INTO t_resource_plan(event_id,venue,equipment,hours,rest) VALUES(${id},'${({3:'学生活动室',4:'信息楼 502',6:'电竞训练室 B',7:'大学生活动中心'})[id]}','',${[4,6].includes(id)?3:2},0);`)
  else sql.push(`UPDATE t_event_options SET seeds='${order}' WHERE event_id=${id};`)
  const played=[]
  function play(round,slot,a,b){
   const i=played.length,at=starts[i],winner=outcomes[i]==='A'?a:b
   const mid=prior.length?+prior[i][0]:++last
   const wins=bo===1?[winner]:(i===2||(id+i)%2===0?[a,b,winner]:[winner,winner])
   let minutes=0
   const records=wins.map((t,j)=>{
    minutes+=(id===3||id===7||id===23?19:32)+(i*3+j*7+id)%6+(j?4:0)
    return plus(at,minutes)
   })
   const end=records.at(-1)
   if(prior.length){
    assert.equal(+prior[i][2],round);assert.equal(+prior[i][3],slot)
    if(round===1){assert.equal(+prior[i][4],a);assert.equal(+prior[i][5],b)}
    sql.push(`UPDATE t_match SET team_a=${a},team_b=${b},referee_id=${ref},start_at='${at}',status='FINISHED',
     winner_id=${winner},version=${wins.length},finished_at='${end}' WHERE id=${mid};`)
   }else sql.push(`INSERT INTO t_match(id,event_id,round_no,slot_no,team_a,team_b,referee_id,start_at,status,winner_id,version,finished_at)
    VALUES(${mid},${id},${round},${slot},${a},${b},${ref},'${at}','FINISHED',${winner},${wins.length},'${end}');`)
   sql.push(`INSERT INTO t_checkin(match_id,team_id,actor_id,arrived_at)
    SELECT ${mid},team_id,captain_id,DATE_SUB('${at}',INTERVAL (12+MOD(team_id,7)) MINUTE) FROM t_entry
     WHERE event_id=${id} AND team_id IN(${a},${b}) AND status='APPROVED';`)
   wins.forEach((t,j)=>sql.push(`INSERT INTO t_game(match_id,game_no,winner_id,referee_id,request_id,base_version,recorded_at)
    VALUES(${mid},${j+1},${t},${ref},'${randomUUID()}',${j},'${records[j]}');`))
   played.push({mid,a,b,winner,end})
   return winner
  }
  let pool=teams,round=1
  if(group){
   for(const ix of [[0,1,2,3],[0,2,1,3],[0,3,1,2]]){
    for(let j=0;j<4;j++){
     const base=j<2?0:4,k=j%2*2
     play(round,j+1,teams[base+ix[k]],teams[base+ix[k+1]])
    }
    round++
   }
   // BO1: win differential and series wins give identical rankings in a four-team pool.
   const wins=t=>played.filter(m=>m.winner===t).length
   const top=i=>teams.slice(i,i+4).sort((a,b)=>wins(b)-wins(a))
   const a=top(0),b=top(4)
   pool=[a[0],b[1],b[0],a[1]]
  }
  while(pool.length>1){
   const advancing=[]
   for(let i=0;i<pool.length;i+=2)advancing.push(play(round,1+i/2,pool[i],pool[i+1]))
   pool=advancing;round++
  }
  assert.equal(played.length,starts.length)
  assert.equal(played.length,outcomes.length)
  results.push(...played)
  sql.push(`UPDATE t_event SET status='FINISHED',champion_id=${pool[0]} WHERE id=${id};
   INSERT INTO t_visibility(event_id,visible,changed_at,estimated) VALUES(${id},0,'${played.at(-1).end}',0);`)
 }
 finish(4,[17,18,19,20],times(25,9,12,15),stamp(24,18),3,deputy,'ABA')
 finish(6,[9,12,10,11],times(26,9,12,15),stamp(25,19),3,deputy,'BAA')
 finish(3,[13,15,14,16],times(27,8,10,12),stamp(26,19),3,deputy,'AAB')
 finish(7,[13,14,15,16],times(27,14,16,18),stamp(26,20),3,deputy,'ABB')
 finish(31,[17,20,19,36,67,18,39,37],[...hourRange(28,9,8),...hourRange(29,8,7)],stamp(28,8),1,deputy,'ABBAAABAABBBABA')
 finish(23,[66,16,13,14],times(29,11,13,15),stamp(28,18),3,2,'BAA')
 finish(25,[67,17,39,18,36,37,19,20],hourRange(29,15,7),stamp(28,20),1,deputy,'BABABAA')
 // Recompute only the affected tail in settlement order, leaving historic results intact.
 const points=new Map()
 for(const [,team,before,delta,at] of marks)if(at<stamp(25))points.set(+team,+before + +delta)
 for(const [mid,,,,a,b,winner,,end,status] of matches){
  if(status==='FINISHED'&&end>=stamp(25))results.push({mid:+mid,a:+a,b:+b,winner:+winner,end:scheduled.get(+mid)||end,existing:true})
 }
 for(const m of results.sort((a,b)=>a.end.localeCompare(b.end)||a.mid-b.mid)){
  const x=points.get(m.a)??1500,y=points.get(m.b)??1500
  const change=Math.round(32*(Number(m.a===m.winner)-1/(1+10**((y-x)/400))))
  for(const [t,r,d] of [[m.a,x,change],[m.b,y,-change]]){
   if(m.existing)sql.push(`UPDATE t_rating_change SET rating_before=${r},delta=${d},settled_at='${m.end}' WHERE match_id=${m.mid} AND team_id=${t};`)
   else sql.push(`INSERT INTO t_rating_change(match_id,team_id,rating_before,delta,settled_at) VALUES(${m.mid},${t},${r},${d},'${m.end}');`)
   points.set(t,r+d)
  }
 }
 guard(`(SELECT COUNT(*) FROM t_match)=${last} AND (SELECT COUNT(*) FROM t_event WHERE status='FINISHED')=20
  AND NOT EXISTS(SELECT 1 FROM t_match a JOIN t_match b ON a.id<b.id
   LEFT JOIN t_resource_plan pa ON a.event_id=pa.event_id LEFT JOIN t_resource_plan pb ON b.event_id=pb.event_id
   WHERE (a.referee_id=b.referee_id OR pa.venue=pb.venue) AND a.start_at<b.start_at+INTERVAL COALESCE(pb.hours,1) HOUR
   AND b.start_at<a.start_at+INTERVAL COALESCE(pa.hours,1) HOUR)
  AND NOT EXISTS(SELECT 1 FROM t_event e JOIN t_entry x ON e.id=x.event_id WHERE x.submitted_at>=e.deadline OR x.submitted_at<e.created_at)`)
 guard(`NOT EXISTS(WITH slots AS (
  SELECT m.id,m.start_at,m.start_at+INTERVAL COALESCE(p.hours,1) HOUR end_at,r.user_id
  FROM t_match m LEFT JOIN t_resource_plan p ON m.event_id=p.event_id
  JOIN t_entry x ON m.event_id=x.event_id AND x.status='APPROVED' JOIN t_entry_player r ON x.id=r.entry_id
  WHERE m.start_at>='2026-12-25' AND (m.team_a IS NULL OR m.team_b IS NULL OR x.team_id IN(m.team_a,m.team_b)))
  SELECT 1 FROM slots a JOIN slots b ON a.id<b.id AND a.user_id=b.user_id
  WHERE a.start_at<b.end_at AND b.start_at<a.end_at)`)
 run([...sql,'COMMIT;'].join('\n'))
 console.log('年末赛程已同步，完成 7 项赛事，共',last,'场对局。')
}
