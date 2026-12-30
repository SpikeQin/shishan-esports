import {mysqlArgs} from './connection.mjs'
// A restore always targets an unused test schema. Never pipe a dump back into the running database.
import {spawnSync} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const source=process.env.SS_SCHEMA||'shishan_arena'
const [, ,action='save',key,target]=process.argv
assert.match(source,/^shishan_arena(_test\d+)?$/)
const folder=fileURLToPath(new URL('../.local/backups/',import.meta.url))
mkdirSync(folder,{recursive:true})
const config=mysqlArgs
function run(bin,args,input){
 assert.ok(process.env.SS_DB_PASSWORD,'SS_DB_PASSWORD required')
 const result=spawnSync(bin,[...config,...args],{windowsHide:true,input,env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD},maxBuffer:256*1024*1024})
 if(result.status!==0)throw result.error||Error(result.stderr.toString().slice(0,350))
 return result.stdout
}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
if(action==='save'){
 const name=source+'-'+Date.now()+'.sql'
 const bytes=run('mysqldump',['--single-transaction','--no-tablespaces','--set-gtid-purged=OFF','--hex-blob','--skip-add-drop-table','--skip-triggers',source])
 assert.ok(bytes.includes('CREATE TABLE \x60t_event\x60'))
 writeFileSync(join(folder,name),bytes,{flag:'wx',mode:0o600})
 writeFileSync(join(folder,name+'.sha256'),hash(bytes),{flag:'wx',mode:0o600})
 console.log(name,bytes.length,'bytes')
}else if(action==='restore'){
 assert.match(key,/^shishan_arena(_test\d+)?-\d+\.sql$/)
 assert.match(target,/^shishan_arena_test\d+$/)
 const bytes=readFileSync(join(folder,key))
 assert.equal(hash(bytes),readFileSync(join(folder,key+'.sha256'),'utf8'))
 run('mysql',['-e','CREATE DATABASE '+target+' CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci'])
 run('mysql',['--binary-mode',target],bytes)
 console.log('Restored',target,run('mysql',['-Ns',target,'-e','SELECT COUNT(*) FROM t_match']).toString().trim(),'matches')
}else throw Error('Use save or restore <name> <new test schema>')
