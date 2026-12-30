import './db/connection.mjs'
// Run after packaging the four services and building web. Always use a new test database.
import {spawn} from 'node:child_process'
import {randomInt} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const schema=process.env.SS_SCHEMA||'shishan_arena_test'+randomInt(10000000,99999999)
assert.match(schema,/^shishan_arena_test[0-9]+$/)
const {SS_DB_PASSWORD,...common}=process.env
assert.ok(SS_DB_PASSWORD,'Set SS_DB_PASSWORD in the current session first')
common.SS_SCHEMA=schema
const dbEnv={...common,SS_DB_PASSWORD}
const run=async (file,args=[],cwd='.',env=common)=>{
 const child=spawn(process.execPath,[file,...args],{cwd,env,stdio:'inherit',windowsHide:true})
 const [code]=await once(child,'exit')
 assert.equal(code,0,file+' failed')
}

for(const port of [5173,18080,18081,18082,18083]){
 const check=createServer()
 await new Promise((ok,fail)=>check.once('error',fail).listen(port,'127.0.0.1',()=>check.close(ok)))
}
await run('db/init.mjs',[],'.',dbEnv)
const server=spawn(process.execPath,['start.mjs','--serve','--nacos','--test-recovery'],{env:dbEnv,stdio:'inherit',windowsHide:true})
const done=once(server,'exit')
const instance=async()=>readFile('.local/instance','utf8').then(x=>x.trim()).catch(()=>'')
const owned=id=>new RegExp('^'+server.pid+'0[0-9]{6}$').test(id)
try{
 for(let n=0;n<240&&!owned(await instance());n++){
  if(server.exitCode!==null)throw Error('Test services exited during startup')
  await wait(500)
 }
 const id=await instance()
 assert.ok(owned(id),'Test instance did not start')
 // Readiness retries can hide a 500 on the first discovery request.
 const gateway=await readFile('.local/gateway.log','utf8')
 assert.ok(!gateway.includes('500 Server Error for HTTP GET "/arena/events"')&&
  !gateway.includes('blocking, which is not supported in thread reactor-http'),
  'Gateway cold start failed. Inspect .local/gateway.log')
 async function step(...args){
  assert.equal(await instance(),id,'Unexpected running instance')
  assert.equal(server.exitCode,null)
  await run(...args)
 }
 await step('tests/features.mjs',[],'web')
 await step('verify.mjs',['http://127.0.0.1:5173'],'web')
 await step('tests/flow-check.mjs',[],'web')
 await step('tests/integration.mjs')
 await step('tests/extra-checks.mjs')
 await step('tests/operations-check.mjs',[],'web')
 await step('db/advance-test.mjs',[],'.',dbEnv)
 await step('tests/flow-check.mjs',['--schedule'],'web')
 await step('tests/eight-check.mjs')
 await step('tests/advanced-check.mjs',[],'.',dbEnv)
 await step('tests/upgrade-ui.mjs',[],'web')
 await step('tests/winter-check.mjs')
 await step('tests/final-check.mjs')
 if(process.argv.includes('--stress'))await step('tests/pressure.mjs')
 if(process.argv.includes('--soak'))await step('tests/stability.mjs')
 console.log('Regression passed:',schema)
}finally{
 if(server.exitCode===null){
  const id=await instance()
  if(owned(id))await run('start.mjs',['--stop'])
  else if(server.pid) {
   // Incomplete startup still belongs to this child. Let its own startup checks shut it down.
   console.warn('Waiting for startup to finish')
   while(server.exitCode===null&&!owned(await instance()))await wait(500)
   if(server.exitCode===null)await run('start.mjs',['--stop'])
  }
  await done
 }
}
