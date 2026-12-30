import {mysqlArgs} from './connection.mjs'
// Advance only the dedicated eight-team fixture after registration has passed.
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const schema=process.env.SS_SCHEMA
assert.match(schema||'',/^shishan_arena_test[0-9]+$/)
assert.ok(process.env.SS_DB_PASSWORD)
const result=spawnSync('mysql',[...mysqlArgs,'--batch','--skip-column-names',schema],
  {windowsHide:true,encoding:'utf8',env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD},input:`
  SET SESSION time_zone='+08:00';
  UPDATE t_event SET deadline=CURDATE()-INTERVAL 6 DAY,start_at=CURDATE()-INTERVAL 5 DAY+INTERVAL 9 HOUR
  WHERE id=1 AND status='OPEN' AND capacity=8 AND (SELECT COUNT(*) FROM t_entry WHERE event_id=1 AND status='APPROVED')=8;
  SELECT ROW_COUNT();`})
assert.equal(result.status,0,result.stderr)
assert.equal(result.stdout.trim(),'1','Missing eight-team test event')
console.log('Eight-team fixture ready')
