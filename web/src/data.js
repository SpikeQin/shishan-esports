export const games={LOL:'英雄联盟',VAL:'无畏契约',HOK:'王者荣耀',CS2:'反恐精英 2'}
export function formatStart(event){
  return event.startAt.slice(5,event.capacity>8?10:16).replace('-', '.').replace('T',' ')
}
export const normalize=s=>s.toLowerCase().replace(/[\s.·'’()（）-]+/gu,'')
export const cardTitle=(name,showGame=false)=>name.replace(/^(\d{4}) (.+)全球总决赛（(S\d+)）$/,showGame?'$2 $3 全球总决赛':'$1 $3 全球总决赛')

export const hasHan=text=>/\p{Script=Han}/u.test(text)
export function teamMark(name){
  const label=name?.trim()||'?'
  const words=label.split(/[\s.-]+/).filter(Boolean)
  const short=words.length>1?words.map(word=>Array.from(word)[0]).join(''):label
  return Array.from(short.toUpperCase()).slice(0,hasHan(short)?2:3).join('')
}
