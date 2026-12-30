import {spawnSync} from 'node:child_process'
import {appendFileSync,existsSync,readFileSync} from 'node:fs'
import bcrypt from 'bcryptjs'
import {mysqlArgs} from './connection.mjs'
import {demoPassword} from './demo-accounts.mjs'
import {initialTeams} from './rosters-2026.mjs'

// Run after both roster imports. Never reset a real password, role or admin suspension.
const db=process.env.SS_SCHEMA||'shishan_arena'
if(!/^shishan_arena(_test\d+)?$/.test(db)||!process.env.SS_DB_PASSWORD)throw Error('请检查项目库名和 MySQL 密码')
const captains=[
 [2,'t1'],[3,'blg'],[4,'geng'],[5,'wbg'],[6,'fly'],[7,'hle'],[8,'lng'],
 [9,'edg'],[10,'th'],[11,'lev'],[12,'sen'],
 [13,'ag'],[14,'wb'],[15,'hero'],[16,'wolves'],
 [17,'spirit'],[18,'faze'],[19,'g2'],[20,'mouz']
].map(([id,login])=>({...initialTeams.find(t=>t.id===id),login}))
const quote=text=>"CONVERT(0x"+Buffer.from(text).toString('hex')+" USING utf8mb4)"
const sql=['START TRANSACTION;']
for(const {id,name,game,players,login} of captains){
 const hash=bcrypt.hashSync(demoPassword,10)
 sql.push(`UPDATE t_user u JOIN t_team t ON t.captain_id=u.id
   JOIN t_team_member m ON m.team_id=t.id AND m.user_id=u.id AND m.status='JOINED'
   SET u.student_no=${quote(login)},u.password_hash='${hash}',u.enabled=1,u.session_version=u.session_version+1
   WHERE t.id=${id} AND t.team_name=${quote(name)} AND t.game_code=${quote(game)}
     AND u.nickname=${quote(players[0])} AND u.student_no=CONCAT('PLAYER-',u.id)
     AND u.role='STUDENT' AND u.enabled=0 AND u.password_hash='!';
   SELECT ROW_COUNT();`)
}
sql.push('COMMIT;')
const result=spawnSync('mysql',[...mysqlArgs,'--connect-timeout=6','-NBr',db],{
 input:sql.join('\n'),encoding:'utf8',windowsHide:true,env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD}
})
if(result.error||result.status!==0)throw result.error||Error('队长账号更新失败，请检查登录名冲突及数据库连接。')
const changes=result.stdout.trim().split(/\r?\n/)
const added=captains.filter((_,i)=>changes[i]==='1')
const file=new URL('../.local/'+db+'-accounts.txt',import.meta.url)
if(added.length&&existsSync(file)){
 const lines=readFileSync(file,'utf8')
 const known=new Set(lines.split(/\r?\n/).map(row=>row.split('\t')[1]))
 const rows=added.filter(t=>!known.has(t.login)).map(t=>[t.players[0],t.login,demoPassword].join('\t'))
 if(rows.length)appendFileSync(file,(lines.endsWith('\n')?'':'\n')+rows.join('\n')+'\n')
}
console.log('本次新增队长账号',added.length,added.map(t=>t.login).join(' '))
