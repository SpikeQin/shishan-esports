import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

// The CLI importers, migration tools and Spring services share the same connection.
const path=fileURLToPath(new URL('../.env',import.meta.url))
if(existsSync(path)){
 if(!process.loadEnvFile)throw Error('请使用 Node.js 22.12 或 24')
 process.loadEnvFile(path)
}
const host=process.env.SS_DB_HOST||'127.0.0.1'
const port=Number(process.env.SS_DB_PORT||3306)
const user=process.env.SS_DB_USER||'root'
if(!/^[a-zA-Z0-9._-]+$/.test(host)||!Number.isInteger(port)||port<1||port>65535)
 throw Error('请检查 SS_DB_HOST 和 SS_DB_PORT')
Object.assign(process.env,{SS_DB_HOST:host,SS_DB_PORT:String(port),SS_DB_USER:user})
export const mysqlArgs=['--protocol=TCP','--host='+host,'--port='+port,'--user='+user,'--default-character-set=utf8mb4']
