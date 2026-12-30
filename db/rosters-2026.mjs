import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

// The numeric team IDs are also used by the opening fixtures and the integration tests.
export const season2026=JSON.parse(readFileSync(new URL('season-2026.json',import.meta.url),'utf8'))
// The first three members captain the LoL/CS2, VAL and HOK divisions, respectively.
export const studentNumbers=JSON.parse(readFileSync(new URL('./student-numbers.json',import.meta.url),'utf8').replace(/^\uFEFF/,''))
const members=Object.keys(studentNumbers)
assert.ok(members.length===6 && members.every(name=>/^[\p{L}\p{N}_·-]{1,20}$/u.test(name)),
 'db/student-numbers.json 需要六个不同的成员姓名')
const teams=[
 ['LOL','蚀山制造',members.join(' ')],
 ['LOL','T1'],['LOL','Bilibili Gaming'],['LOL','Gen.G'],
 ['LOL','Weibo Gaming','Zika Xiaohao xiaohu Elk Moham'],
 ['LOL','FlyQuest','Gakgos Gryffinn Quad Massu Cryogen'],
 ['LOL','Hanwha Life Esports'],
 ['LOL','LNG Esports','sheer WeiWei Nia 1xn Missing'],
 ['VAL','EDward Gaming','CHICHOO nobody ZmjjKK Smoggy Jieni7'],
 ['VAL','Team Heretics','Boo benjyfishy RieNs Wo0t koshmaras'],
 ['VAL','Leviatán','kiNgg Sato spike Neon blowz'],
 ['VAL','Sentinels','cortezia JonahP Reduxx johnqt Jerrwin'],
 ['HOK','成都AG超玩会','轩染 钟意 长生 一诺 大帅'],
 ['HOK','北京WB','樱花 安凉 听悦 昭珏 一笙'],
 ['HOK','南通Hero久竞','坦然 落尘 玖熙 Silver 白清'],
 ['HOK','重庆狼队','清清 皖皖 紫幻 道崽 信'],
 ['CS2','Team Spirit'],
 ['CS2','FaZe Clan','JBOEN Twistzz jcobbb frozen Neityu'],
 ['CS2','G2 Esports'],['CS2','MOUZ']
]
export const initialTeams=teams.map(([game,name,extra],index)=>{
 const archived=season2026.find(e=>e.game===game)?.teams.find(t=>t.name===name)
 const players=archived?.players??extra?.split(' ')
 assert.equal(new Set(players).size,index===0?6:5,name)
 return {id:index+1,game,name,players:[...players]}
})
