import {existsSync} from 'node:fs'
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {randomBytes} from 'node:crypto'
import {createRequire} from 'node:module'
import {setTimeout as delay} from 'node:timers/promises'

const installed=process.env.SS_NACOS_HOME || resolve('.local','nacos')
const jar=resolve(installed,'target','nacos-server.jar')
export const bundled=existsSync(jar)
export const localPort=18848
const secret=()=>randomBytes(36).toString('base64url')

// Keep Derby, logs and generated credentials separate from the user's Nacos installation.
export async function startRegistry(java,launch,env){
  if(!bundled)throw Error('Set SS_NACOS_HOME to the Nacos 2.3.2 folder or use --direct')
  const home=resolve('.local','registry'),conf=join(home,'conf')
  await mkdir(conf,{recursive:true})
  const key=join(home,'console-password')
  if(!existsSync(key))await writeFile(key,secret(),{flag:'wx',mode:0o600})
  const password=(await readFile(key,'utf8')).trim()
  const bcrypt=createRequire(new URL('./db/package.json',import.meta.url))('bcryptjs')
  const schema=await readFile(join(installed,'conf','derby-schema.sql'),'utf8')
  const user=/('nacos',\s*')\$2[aby]\$[^']+(')/i
  if(!user.test(schema))throw Error('Unsupported Nacos Derby schema')
  const hash=bcrypt.hashSync(password,10).replace('$2b$','$2a$')
  await writeFile(join(conf,'derby-schema.sql'),schema.replace(user,(_,a,b)=>a+hash+b))
  await copyFile(join(installed,'conf','nacos-logback.xml'),join(conf,'nacos-logback.xml'))
  const settings=[
    'server.address=127.0.0.1','server.servlet.contextPath=/nacos','server.port='+localPort,
    'nacos.inetutils.ip-address=127.0.0.1','nacos.core.auth.system.type=nacos',
    'nacos.core.auth.enabled=true','nacos.core.auth.enable.userAgentAuthWhite=false',
    'nacos.core.auth.server.identity.key=ssInternal','nacos.core.auth.server.identity.value='+secret(),
    'nacos.core.auth.plugin.nacos.token.secret.key='+randomBytes(48).toString('base64')
  ]
  await writeFile(join(conf,'application.properties'),settings.join('\n')+'\n',{mode:0o600})
  await launch('registry',java,['-Xms96m','-Xmx320m','-Dnacos.standalone=true','-Dnacos.home='+home,
    '-Dfile.encoding=UTF-8','-jar',jar,'--spring.config.additional-location=file:./conf/',
    '--logging.config=file:./conf/nacos-logback.xml'],home,env)
  env.NACOS_ADDR='127.0.0.1:'+localPort
  env.SPRING_CLOUD_NACOS_DISCOVERY_USERNAME='nacos'
  env.SPRING_CLOUD_NACOS_DISCOVERY_PASSWORD=password
  const url='http://'+env.NACOS_ADDR+'/nacos'
  for(let i=0;i<80;i++){
    try{
      const health=await fetch(url+'/v1/console/health/readiness',{signal:AbortSignal.timeout(1500)})
      if(health.ok){
        const auth=await fetch(url+'/v1/auth/login',{method:'POST',body:new URLSearchParams({username:'nacos',password})})
        if(auth.ok && (await auth.json()).accessToken){console.log('Nacos ready',url);return}
      }
    }catch{}
    await delay(750)
  }
  throw Error('Nacos startup failed, check .local/registry.log or use --direct')
}
