import {initialTeams,studentNumbers} from './rosters-2026.mjs'

// Course roster for database initialization only. Never import it from the web app.
export const demoPassword='123456'
export const secondReferee={login:'referee2',name:'副裁判',events:['王者午间擂台赛','CS2 八强排位战']}

export function studentLogins(course){
 const names=initialTeams[0].players
 if(!course)return names.map((_,i)=>'ss0'+(i+1))
 const logins=names.map(name=>studentNumbers[name])
 if(logins.some(s=>typeof s!=='string'||!/^\d{6,20}$/.test(s))||new Set(logins).size!==names.length)
  throw Error('请在 db/student-numbers.json 中为每名成员填写唯一的 6 至 20 位学号字符串')
 return logins
}
