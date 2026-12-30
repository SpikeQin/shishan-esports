import './db/connection.mjs'
import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {existsSync,readFileSync,unlinkSync} from 'node:fs'
import {randomInt} from 'node:crypto'
import {appendFile,open,mkdir,writeFile,readFile,access} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import {createInterface} from 'node:readline/promises'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const check = process.argv.includes('--check')
import {startRegistry,bundled,localPort} from './registry.mjs'
const nacos = !process.argv.includes('--direct') && (process.argv.includes('--nacos') || bundled || !!process.env.NACOS_ADDR)
const local = nacos && !process.env.NACOS_ADDR
const siteUrl='http://127.0.0.1:5173'
function showSite(){
  const bin=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open'
  const child=spawn(bin,[siteUrl],{windowsHide:true,stdio:'ignore'})
  child.once('error',()=>console.log('请在浏览器打开',siteUrl))
  child.unref()
}
// Only retire this supervisor's own marker. A later launch may already own the port.
const instanceFile='.local/instance'
function currentInstance(){
  try{return readFileSync(instanceFile,'utf8').trim()}
  catch(e){if(e.code==='ENOENT')return '';throw e}
}
function releaseInstance(id){
  if(!id)return
  for(const path of ['.local/stop-'+id,instanceFile]){
    if(path===instanceFile&&currentInstance()!==id)continue
    try{unlinkSync(path)}catch(e){if(e.code!=='ENOENT')console.warn('启动标记清理失败',path,e.code)}
  }
}
function running(pid){
  try{process.kill(pid,0);return true}
  catch(e){if(e.code==='ESRCH')return false;throw e}
}
async function stopSite(){
  const id=currentInstance()
  if(!id){console.log('当前没有后台实例');return}
  const match=/^([1-9]\d{0,9})0\d{6}$/.exec(id)
  if(!match)throw Error('无法识别当前实例编号，请核对本机服务状态')
  const pid=Number(match[1])
  if(running(pid)){
    await writeFile('.local/stop-'+id,'stop')
    for(let n=0;n<100&&running(pid);n++)await delay(150)
    if(running(pid))throw Error('后台尚未退出，请检查 .local/supervisor.log')
  }
  releaseInstance(id)
  console.log('后台实例已停止')
}
async function main(){
if(process.argv.includes('--stop'))return stopSite()
if(process.argv.includes('--open')){
  const running=await fetch(siteUrl+'/api/arena/events').catch(()=>null)
  if(running?.ok){await running.arrayBuffer();showSite();return}
}
if(process.argv.includes('--status')){
 const health=async(port,path)=>{
  const start=Date.now()
  try{
   const response=await fetch('http://127.0.0.1:'+port+path,{signal:AbortSignal.timeout(2500),headers:{Connection:'close'}})
   await response.arrayBuffer()
   return response.ok?'可用 · '+(Date.now()-start)+' ms':'HTTP '+response.status
  }catch{return '未响应'}
 }
 await Promise.all([5173,18080,18081,18082,18083,...(local?[localPort]:[])].map(async(port,i)=>{
   console.log(['网站','网关','账号','赛事','推荐','Nacos'][i],port,await health(port,i===0?'/':i===5?'/nacos/v1/console/health/readiness':'/actuator/health'))
 }))
 console.log((await readFile('.local/supervisor.log','utf8').catch(()=>'')).trim().split('\n').slice(-6).join('\n'))
 return
}
const setup=process.argv.includes('--setup')||process.argv.includes('--setup-only')
if(setup&&process.argv.includes('--demo'))throw Error('首次安装和临时演示请分开运行。')
if(!setup&&!['web/dist/index.html',...['account','arena','recommend','gateway'].map(s=>'server/'+s+'/target/'+s+'-0.1.0.jar')].every(p=>existsSync(p)))
 throw Error('缺少构建产物，请先运行 node start.mjs --setup。')
if(!process.env.SS_DB_PASSWORD){
  if(!process.stdin.isTTY)throw Error('请在终端输入 MySQL 密码，或在 .env 中配置 SS_DB_PASSWORD。')
  process.stdout.write('请输入你自己的 MySQL 密码（输入时不显示） ')

  process.stdin.setRawMode(true)
  let password=''
  for await(const part of process.stdin.iterator({destroyOnReturn:false})){
    for(const c of part.toString()){
      if(c==='\x03')process.exit(1)
      if(c==='\r'||c==='\n')break
      if(c==='\b'||c==='\x7f')password=password.slice(0,-1)
      else password+=c
    }
    if(/[\r\n]/.test(part.toString()))break
  }
  process.stdin.setRawMode(false)
  process.stdin.pause()
  process.env.SS_DB_PASSWORD=password
  console.log()
}
if(!process.env.SS_DB_PASSWORD)throw Error('MySQL 密码不能为空。')
if(setup){
 if(!process.argv.includes('--setup-only'))await checkPorts()
 const {prepare}=await import('./setup.mjs')
 prepare()
 if(process.argv.includes('--setup-only'))return
}
if(process.argv.includes('--demo')){
 await checkPorts()
 process.env.SS_SCHEMA='shishan_arena_test'+Date.now()
 await import('./db/init.mjs')
 console.log('独立演示库',process.env.SS_SCHEMA,'账号保存在 .local/'+process.env.SS_SCHEMA+'-accounts.txt')
}
const base='http://127.0.0.1:18080'
const services=['account','arena','recommend','gateway']
const children=[]
const optional=new Set()
let stopping=false,ready=false,instance=''
process.once('exit',()=>releaseInstance(instance))
const retries=new Map()
function record(message){
 const line=new Date().toISOString()+' '+message
 console.log(line)
 return appendFile('.local/supervisor.log',line+'\n').catch(()=>{})
}
function fatal(){
 return children.find(p=>!optional.has(p)&&(p.exitCode!==null||p.signalCode))
}
const {SS_DB_PASSWORD,...env}=process.env
if(process.argv.includes('--local-middleware')||env.SS_USE_LOCAL_BROKERS==='1'){
  env.SS_REDIS_URI='redis://127.0.0.1:16379'
  env.SS_AMQP_URI='amqp://127.0.0.1:15673'
}
delete env.SS_DB_PASSWORD
env.NACOS_ENABLED=String(nacos)
if(nacos){
  for(const name of services.slice(0,3))env['SS_'+name.toUpperCase()+'_URI']='lb://ss-'+name
}
await mkdir('.local',{recursive:true})
async function launch(name,bin,args,cwd,settings){
  if(stopping)return
  const log=await open('.local/'+name+'.log',ready?'a':'w')
  if(stopping){await log.close();return}
  const child=spawn(bin,args,{cwd,windowsHide:true,env:settings,stdio:['ignore',log.fd,log.fd]})
  child.label=name
  children.push(child)
  record(name+' started pid='+child.pid)
  child.once('exit',(code,signal)=>{
    if(stopping)return
    record(name+' exited pid='+child.pid+' code='+code+' signal='+signal+' log=.local/'+name+'.log')
    if(!ready){
      // A recently closed Windows socket can still prevent Tomcat from binding
      // even after the Node port preflight has passed. Retry this case only.
      if(process.platform!=='win32'||!services.includes(name)||code!==1)return
      let tail=''
      try{tail=readFileSync('.local/'+name+'.log','utf8').slice(-2400)}catch{return}
      if(!/Port 1808[0-3] was already in use/.test(tail))return
      record(name+' startup bind conflict, retrying without stopping other processes')
    }else if(check)return
    const previous=(retries.get(name)||[]).filter(t=>Date.now()-t<120000)
    if(previous.length>=3){
      record(name+' consecutive failure limit reached, check .local/'+name+'.log')
      if(!optional.has(child)){shutdown();process.exitCode=1}
      return
    }
    previous.push(Date.now());retries.set(name,previous)
    const index=children.indexOf(child)
    if(index>=0)children.splice(index,1)
    optional.delete(child)
    const wait=1000*2**(previous.length-1)
    record(name+' restarting in '+wait+' ms')
    setTimeout(()=>launch(name,bin,args,cwd,settings).catch(e=>{record(name+' '+e.message);shutdown()}),wait)
  })
  if(name==='recommend'&&!check){
    optional.add(child)
    child.once('exit',()=>{if(!stopping)console.warn('Recommendation service stopped. Public events and tournament management remain available.')})
  }
  child.on('error',e=>{console.error(e.message);if(!optional.has(child))shutdown()})
  await log.close()
}
function shutdown(){
  if(stopping)return
  stopping=true
  for(const p of children.toReversed())if(p.exitCode===null && !p.signalCode && !p.killed) p.kill()
}
process.once('SIGINT',()=>{shutdown();process.exit(0)})
process.once('SIGTERM',()=>{shutdown();process.exit(0)})
async function get(url,status=200){
  let last=''
  for(let retry=0;retry<65;retry++){
    const exited=fatal()
    if(exited)throw Error(exited.label+' stopped during startup. See .local/'+exited.label+'.log')
    if(url.endsWith('/recommend/hot')&&[...optional].some(p=>p.exitCode!==null))return []
    try{
      const res=await fetch(url,{signal:AbortSignal.timeout(4500)})
      if(res.status===status)return status===200?await res.json():null
      last=res.status
    }catch(e){last=e.message}
    await delay(800)
  }
  throw Error('Could not reach '+url+' '+last)
}
async function checkPorts(){
  const {createServer}=await import('node:net')
  for(const port of [18080,18081,18082,18083,5173,...(local?[localPort,localPort+1000,localPort+1001,localPort-1000]:[])]){
    const socket=createServer()
    await new Promise((resolve,reject)=>socket.once('error',reject).listen(port,'127.0.0.1',()=>socket.close(resolve)))
  }
}
try{
  await checkPorts()
  const java = env.JAVA_HOME ? join(env.JAVA_HOME,'bin',process.platform==='win32'?'java.exe':'java') : 'java'
  const webEnv={...env}
  delete webEnv.SS_AMQP_URI;delete webEnv.SS_REDIS_URI
  const {SS_REDIS_URI,SS_AMQP_URI,...baseEnv}=env
  if(local)await startRegistry(java,launch,baseEnv)
  console.log('Routing:',nacos?'Nacos':'direct')
  for(const name of services){
    await launch(name,java,['-Xmx240m','-Dfile.encoding=UTF-8','-jar','target/'+name+'-0.1.0.jar'],'server/'+name,name==='gateway'?baseEnv:{...baseEnv,SS_DB_PASSWORD,
       ...(name==='recommend'?{SS_REDIS_URI}:{}),...(['recommend','arena'].includes(name)?{SS_AMQP_URI}:{})})
  }
  const events=await get(base+'/arena/events')
  const hot=check?await get(base+'/recommend/hot'):await get(base+'/recommend/hot').catch(()=>[])
  console.log('Events',events.length,'Hot IDs',hot)
  await get(base+'/account/me',401)
  const webArgs=process.argv.includes('--dev')?[]:['preview','--host','127.0.0.1','--port','5173','--strictPort']
  await launch('web',process.execPath,['node_modules/vite/bin/vite.js',...webArgs],'web',webEnv)
  const site='http://127.0.0.1:5173'
  const viaWeb=await get(site+'/api/arena/events')
  console.log(site)
  if(fatal())throw Error(fatal().label+' stopped during startup')
  ready=true
  if(process.argv.includes('--test-recovery')){
    assert.match(env.SS_SCHEMA||'',/^shishan_arena_test[0-9]+$/)
    const own=children.find(p=>p.label==='recommend'&&p.exitCode===null)
    assert.ok(own)
    const exit=new Promise(resolve=>own.once('exit',resolve))
    own.kill();await exit
    assert.ok((await get(site+'/api/arena/events')).length)
    await delay(1300)
    // Wait for the new instance before sending traffic through the gateway circuit breaker.
    assert.equal((await get('http://127.0.0.1:18083/actuator/health')).status,'UP')
    const restored=await get(site+'/api/recommend/hot')
    await delay(1000)
    assert.ok((await get(site+'/api/recommend/hot')).length)
    assert.ok(restored.length&&children.some(p=>p!==own&&p.label==='recommend'&&p.exitCode===null))
    await record('recovery verified: public events remained available and recommendations recovered')
  }
  await record('ready '+site)
  if(process.argv.includes("--serve")){
    instance=process.pid+'0'+randomInt(100000,999999)
    await writeFile(instanceFile,instance)
    for(;;){
      await delay(800)
      try{await access(".local/stop-"+instance);break}catch{}
      if(stopping||fatal())throw Error((fatal()?.label||'Supervisor')+' stopped, see .local/supervisor.log')
    }
  }else if(check){
    assert.ok(events.length>=10)
    assert.deepEqual(events,viaWeb)
    assert.ok(hot.length>0 && hot.every(id=>events.some(e=>e.id===id)))
    const cup=events.find(e=>e.id==='1')
    console.log(cup)
    assert.ok(cup.count<=8)
    assert.equal(cup.capacity,8)
    assert.ok(cup.startAt.endsWith('+08:00'))
    const tester=spawn(process.execPath,['verify.mjs',site],{cwd:'web',windowsHide:true,stdio:'inherit',env})
    assert.equal(await new Promise(resolve=>tester.once('exit',resolve)),0)
    console.log('All checks passed')
  }else{
    if(process.argv.includes('--open'))showSite()
    const rl=createInterface({input:process.stdin,output:process.stdout})
    await rl.question('保持窗口打开，按回车停止全部服务。')
    rl.close()
  }
}finally{shutdown()}
}
main().catch(error=>{
 console.error('启动器退出：'+(error.code==='EADDRINUSE'?'端口 '+error.port+' 已被占用，请先检查是否已有实例运行。':error.message))
 process.exitCode=1
})
