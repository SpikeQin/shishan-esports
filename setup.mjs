import {spawnSync} from 'node:child_process'
import {existsSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {mysqlArgs} from './db/connection.mjs'

// Windows ships npm and Maven as batch files. Only fixed build commands go through cmd.
function run(bin,args,options){
 if(process.platform==='win32'&&bin.endsWith('.cmd')){
  if(![bin,...args].every(s=>/^[a-zA-Z0-9.=\-]+$/.test(s)))throw Error('不支持的构建参数')
  return spawnSync('cmd.exe',['/d','/c',bin,...args],{...options,windowsHide:true})
 }
 return spawnSync(bin,args,{...options,windowsHide:true})
}
function checkTool(bin,args,env){
 const result=run(bin,args,{env,encoding:'utf8'})
 if(result.error||result.status!==0){
  const hint=bin==='mvn'||bin==='mvn.cmd'
    ? '请安装 Maven 二进制发行包，将解压目录下的 bin 加入 PATH，重新打开终端并用 mvn -v 确认 Java 为 21。'
    : '请检查安装目录与 PATH，重新打开终端后执行 '+bin+' '+args.join(' ')+'。'
  throw Error('无法运行 '+bin+'。'+hint)
 }
 return (result.stdout||'')+(result.stderr||'')
}

function build(bin,args,cwd,env){
 const result=run(bin,args,{cwd,env,stdio:'inherit'})
 if(result.error||result.status!==0)throw Error(cwd+' 构建失败，请检查上面的输出。')
}
function query(sql){
 const result=spawnSync('mysql',[...mysqlArgs,'--connect-timeout=6','-NBr'],{
  input:sql,encoding:'utf8',windowsHide:true,env:{...process.env,MYSQL_PWD:process.env.SS_DB_PASSWORD}
 })
 if(result.error||result.status!==0)throw Error('无法连接 MySQL 或读取项目表。请检查服务、账号、密码及端口。'+(result.stderr||'').slice(0,220))
 return result.stdout.trim()
}

export function prepare(){
 const db=process.env.SS_SCHEMA||'shishan_arena'
 if(!/^shishan_arena(_test\d+)?$/.test(db))throw Error('不支持的项目库名')
 const [major,minor]=process.versions.node.split('.').map(Number)
 if(major<22||major===22&&minor<12)throw Error('请使用 Node.js 22.12 以上版本，建议使用 24。')
 const npm=process.platform==='win32'?'npm.cmd':'npm'
 const mvn=process.platform==='win32'?'mvn.cmd':'mvn'
 const temp=resolve('.local','build-temp')
 mkdirSync(temp,{recursive:true})
 const env={...process.env,TMP:temp,TEMP:temp,TMPDIR:temp}
 for(const key of ['SS_DB_PASSWORD','MYSQL_PWD','SS_AMQP_URI','SS_MQ_PASSWORD','SS_REDIS_URI','SPRING_CLOUD_NACOS_DISCOVERY_PASSWORD'])delete env[key]
 console.log('1/4  检查运行环境和数据库')
 checkTool(npm,['--version'],env)
 const version=checkTool(mvn,['-v'],env)
 if(!/Java version: 21\b/.test(version))throw Error('请将 JAVA_HOME 和 Maven 的 Java 版本设为 JDK 21。')
 checkTool('mysql',['--version'],env)
 const sqlVersion=query('SELECT VERSION();')
 const [majorDB,minorDB,patchDB]=sqlVersion.split('.').map(v=>parseInt(v,10))
 if(majorDB!==8||minorDB===0&&patchDB<16||/mariadb/i.test(sqlVersion))throw Error('请使用 MySQL 8.0.16 以上的 8.x 版本。')
 const exists=query("SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='"+db+"';")==='1'
 if(exists){
  const count=query("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='"+db+"' AND TABLE_NAME IN ('t_user','t_team','t_event','t_match','t_game','t_entry','t_event_options','t_player_card');")
  if(count!=='8'||query("SELECT COUNT(*) FROM "+db+".t_event WHERE id IN (11,12,34);")!=='3')
   throw Error('发现同名数据库，无法确认已完整初始化。已停止，不会覆盖或删除原有数据。')
 }else{
  if(existsSync('.local/'+db+'-accounts.txt'))throw Error('发现旧账号文件，请核对原数据库和 .local 备份。')
  if(db==='shishan_arena')checkTool('mysqldump',['--version'],env)
 }
 console.log('2/4  按锁文件安装依赖并构建前端')
 for(const folder of ['db','web'])build(npm,['ci','--include=dev','--no-audit','--no-fund'],folder,env)
 build(npm,['run','build'],'web',env)
 console.log('3/4  测试并打包 Java 微服务')
 build(mvn,['-B','-ntp','package'],'server',env)
 console.log('4/4  '+(exists?'复用已有数据库，同步未改动的预置赛程':'创建数据库并导入 2026 年赛程'))
 if(!exists){
  const result=spawnSync(process.execPath,['db/init.mjs','--course'],{stdio:'inherit',windowsHide:true})
  if(result.error||result.status!==0)throw Error('数据库未完整初始化，请检查上面的输出。')
 }else{
  build(process.execPath,['db/captains.mjs'],'.',process.env)
  build(process.execPath,['db/showcase.mjs','--update-schedule'],'.',process.env)
 }
 console.log('准备完成，后续可用 node start.mjs 启动。')
}
