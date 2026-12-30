import writeXlsxFile from 'write-excel-file'
import { systemName } from './brand.js'
import {statusLabel,round} from './state'
import {games} from './data'

function sheet(name,columns,widths,rows){
 const header=columns.map(value=>({value,fontWeight:'bold',backgroundColor:'#19212D',color:'#BFFA46',align:'center',height:26}))
 const data=rows.map((r,i)=>r.map(value=>({value:value??'',type:typeof value==='number'?Number:String,
  backgroundColor:i%2?'#F0F4F8':'#FFFFFF',align:'left',wrap:true,alignVertical:'center',height:32})))
 return {name,columns:widths.map(width=>({width})),rows:[header,...data]}
}
const date=s=>s?.slice(0,16).replace('T',' ')||'待排期'
export async function download(a,ranks){
 const events=a.events.filter(e=>e.status!=='DRAFT')
 const slots=a.matches.filter(m=>m.start_at)
 const sheets=[
  sheet('参赛名单',['赛事','战队','审核状态','报名时间','参赛选手','说明'],[30,23,15,23,62,35],
    a.entries.map(e=>[e.name,e.team_name,statusLabel[e.status],date(e.submitted_at),e.players,e.reason])),
  sheet('赛程安排',['赛事','轮次','场次','开赛时间','战队 A','战队 B','裁判','状态'],[30,14,10,23,26,26,19,14],
    [...slots].sort((a,b)=>a.start_at.localeCompare(b.start_at)).map(m=>[m.name,round(m),m.slot_no,m.stage?m.start_at.slice(0,10):date(m.start_at),m.a||'待定',m.b||'待定',m.referee,statusLabel[m.status]])),
  sheet('比赛成绩',['赛事','轮次','战队 A','比分','战队 B','胜者','完赛时间'],[30,14,26,12,26,26,23],
    slots.filter(m=>m.status==='FINISHED').map(m=>[m.name,round(m),m.a,m.sa+' : '+m.sb,m.b,m.winner_id===m.team_a?m.a:m.b,m.stage?m.finished_at.slice(0,10):date(m.finished_at)])),
  sheet('战队积分',['项目','排名','战队','场次','胜场','负场','胜率','Elo 积分'],[21,10,27,10,10,10,14,14],
    Object.keys(games).flatMap(g=>ranks.filter(t=>t.game===g).map((t,i)=>[games[g],i+1,t.name,t.played,t.wins,t.played-t.wins,t.played?(100*t.wins/t.played).toFixed(1)+'%':'—',t.points]))),
  sheet('赛事统计',['赛事','项目','状态','容量','待审','已通过','完赛场次','七日访客'],[32,22,16,12,12,12,15,15],
    events.map(e=>[e.name,games[e.game_code],statusLabel[e.status],e.capacity,...['PENDING','APPROVED'].map(s=>a.entries.filter(t=>t.event_id===e.id&&t.status===s).length),
     slots.filter(t=>t.event_id===e.id&&t.status==='FINISHED').length,a.audience?(a.audience.events.find(t=>t.id===e.id)?.visitors||0):'暂无数据']))
 ]
 await writeXlsxFile(sheets.map(s=>s.rows),{sheets:sheets.map(s=>s.name),columns:sheets.map(s=>s.columns),stickyRowsCount:1,
  fontFamily:'Microsoft YaHei',fontSize:11,fileName:`${systemName}-赛事数据.xlsx`})
}
