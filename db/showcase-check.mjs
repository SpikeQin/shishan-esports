import {mysqlArgs} from './connection.mjs'
// Integrity checks for the December fixtures. All queries are read only.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
const db=process.env.SS_SCHEMA||'shishan_arena'
assert.match(db,/^shishan_arena(_test\d+)?$/)
assert.ok(process.env.SS_DB_PASSWORD)
const checks={
 roster:`SELECT x.id FROM t_entry x JOIN t_event e ON x.event_id=e.id JOIN t_team t ON t.id=x.team_id
 LEFT JOIN t_entry_player p ON p.entry_id=x.id WHERE e.id BETWEEN @first AND @last
 GROUP BY x.id HAVING COUNT(p.user_id)<>5 OR SUM(p.user_id=x.captain_id)<>1
 OR MAX(e.game_code<>t.game_code OR x.submitted_at>=e.deadline OR x.submitted_at>NOW() OR x.reviewed_at>NOW() OR x.reviewed_at<x.submitted_at)=1
 OR SUM(p.active_flag IS NOT NULL)<>MAX(IF(x.status='REJECTED',0,5))`,
 registration:`SELECT e.id FROM t_event e LEFT JOIN t_entry x ON x.event_id=e.id AND x.active_flag=1 WHERE e.id BETWEEN @first AND @last GROUP BY e.id HAVING COUNT(x.id)>MAX(e.capacity) OR (MAX(e.status) IN ('PUBLISHED','FINISHED') AND COUNT(x.id)<>MAX(e.capacity))`,
 calendar:`SELECT e.id FROM t_event e LEFT JOIN t_match m ON m.event_id=e.id
 GROUP BY e.id,e.start_at,e.deadline,e.status HAVING e.deadline>=e.start_at OR MIN(m.start_at)<>e.start_at
 OR (e.status='FINISHED' AND (COUNT(m.id)=0 OR SUM(m.status<>'FINISHED')>0))`,
 conflicts:`SELECT a.id FROM t_match a JOIN t_match b ON a.id<b.id LEFT JOIN t_resource_plan pa ON a.event_id=pa.event_id LEFT JOIN t_resource_plan pb ON b.event_id=pb.event_id
 WHERE (a.referee_id=b.referee_id OR pa.venue=pb.venue) AND a.start_at<DATE_ADD(b.start_at,INTERVAL COALESCE(pb.hours,1) HOUR) AND b.start_at<DATE_ADD(a.start_at,INTERVAL COALESCE(pa.hours,1) HOUR)`,
 // Reserve all potential finalists. Season imports record dates only, not time slots.
 sharedPlayers:`WITH lineups AS (
   SELECT m.id,m.event_id,m.start_at,m.start_at+INTERVAL COALESCE(p.hours,1) HOUR ends,r.user_id
   FROM t_match m JOIN t_event e ON e.id=m.event_id LEFT JOIN t_resource_plan p ON p.event_id=m.event_id
   JOIN t_entry x ON x.event_id=m.event_id AND x.status='APPROVED' JOIN t_entry_player r ON r.entry_id=x.id
   WHERE e.status IN ('PUBLISHED','FINISHED') AND NOT EXISTS (SELECT 1 FROM t_match_detail d WHERE d.match_id=m.id)
     AND (m.team_a IS NULL OR m.team_b IS NULL OR x.team_id IN(m.team_a,m.team_b))
 ) SELECT a.id FROM lineups a JOIN lineups b ON a.id<b.id AND a.user_id=b.user_id
 WHERE a.start_at<b.ends AND b.start_at<a.ends`,
 participant:`SELECT m.id FROM t_match m WHERE m.event_id BETWEEN @first AND @last AND m.status<>'WAITING' AND
 (SELECT COUNT(*) FROM t_entry x WHERE x.event_id=m.event_id AND x.team_id IN (m.team_a,m.team_b) AND x.status='APPROVED')<>2`,
 // Reassigning a referee also increments version. Only t_game counts played games.
 scores:`SELECT m.id,m.version,m.start_at,m.finished_at,m.status,o.best_of FROM t_match m LEFT JOIN t_event_options o ON o.event_id=m.event_id LEFT JOIN t_game g ON m.id=g.match_id
 WHERE NOT EXISTS (SELECT 1 FROM t_match_detail d WHERE d.match_id=m.id)
 GROUP BY m.id,m.status,m.team_a,m.team_b,m.version,m.winner_id,m.start_at,m.finished_at,o.best_of
 HAVING COUNT(g.game_no)>m.version OR COUNT(g.game_no)>COALESCE(o.best_of,3) OR COUNT(g.game_no)<>COALESCE(MAX(g.game_no),0) OR
 MAX(g.base_version)>=m.version OR
 SUM(g.winner_id NOT IN(m.team_a,m.team_b))>0 OR MIN(g.recorded_at)<m.start_at OR
 (m.status='FINISHED' AND (COUNT(g.game_no)=0 OR SUM(g.winner_id=m.winner_id)<>FLOOR(COALESCE(o.best_of,3)/2)+1 OR MAX(g.recorded_at)<>m.finished_at OR MAX(IF(g.winner_id=m.winner_id,g.game_no,0))<>MAX(g.game_no)))
 OR (m.status IN ('READY','WAITING') AND COUNT(g.game_no)>0)`,
 bracket:`SELECT m.id FROM t_match m JOIN t_event_options o ON m.event_id=o.event_id
 LEFT JOIN t_match n ON n.event_id=m.event_id AND n.round_no=m.round_no+1 AND n.slot_no=CEIL(m.slot_no/2)
 JOIN t_event e ON e.id=m.event_id WHERE m.event_id BETWEEN @first AND @last AND o.format='SINGLE' AND m.status='FINISHED'
 AND m.round_no<LOG2(e.capacity) AND NOT (m.winner_id <=> IF(MOD(m.slot_no,2)=1,n.team_a,n.team_b))`,
 champion:`SELECT e.id FROM t_event e WHERE e.id BETWEEN @first AND @last AND e.status='FINISHED' AND
 NOT(e.champion_id<=>(SELECT winner_id FROM t_match m WHERE m.event_id=e.id ORDER BY m.round_no DESC LIMIT 1))`,
 settlement:`SELECT m.id,m.status FROM t_match m LEFT JOIN t_rating_change r ON r.match_id=m.id
 GROUP BY m.id,m.status,m.winner_id HAVING COUNT(r.team_id)<>IF(m.status='FINISHED',2,0) OR SUM(delta)<>0 OR SUM(r.delta>0 AND r.team_id=m.winner_id)<>IF(m.status='FINISHED',1,0) OR MAX(r.settled_at<>m.finished_at)=1`,
 continuity:`SELECT x.match_id FROM (SELECT r.*,1500+COALESCE(SUM(delta) OVER (PARTITION BY team_id ORDER BY settled_at,match_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior_score FROM t_rating_change r) x
 WHERE x.rating_before<>x.prior_score`,
 checkin:`SELECT c.match_id FROM t_checkin c JOIN t_match m ON c.match_id=m.id WHERE m.event_id BETWEEN @first AND @last AND (c.arrived_at>m.start_at OR c.arrived_at<m.start_at-INTERVAL 30 MINUTE OR c.team_id NOT IN (m.team_a,m.team_b))`
}
const sql=[
 "SET SESSION time_zone='+08:00';START TRANSACTION READ ONLY;",
 "SELECT id INTO @first FROM t_event WHERE name='北辰高校邀请赛';SELECT id INTO @last FROM t_event WHERE name='冰川战术邀请赛';",
 "SELECT 'events',COUNT(*) FROM t_event WHERE id BETWEEN @first AND @last;",
 ...Object.entries(checks).map(([name,query])=>"SELECT '"+name+"',COUNT(*) FROM ("+query+") failed;"),
 "SELECT 'public',COUNT(*) FROM t_event WHERE status<>'DRAFT';SELECT 'teams',COUNT(*) FROM t_team;",
 "SELECT 'fixtures',COUNT(*) FROM t_match m JOIN t_event e ON m.event_id=e.id WHERE e.status IN ('FINISHED','PUBLISHED');",
 "SELECT 'games',COUNT(*) FROM t_game;COMMIT;"
].join('\n')
const res=spawnSync('mysql',[...mysqlArgs,'--batch','--skip-column-names',db],
 {input:sql,encoding:'utf8',env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD},windowsHide:true})
if(res.status!==0)throw res.error||Error(res.stderr)
const values=Object.fromEntries(res.stdout.trim().split(/\r?\n/).map(row=>row.split('\t')))
console.log(db,JSON.stringify(values))
assert.equal(+values.events,21)
for(const name of Object.keys(checks))assert.equal(+values[name],0,name)
