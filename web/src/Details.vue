<script setup>
import {subscribe} from './stream'
import Report from './Report.vue'
import EventEntry from './EventEntry.vue'
import GameRows from './GameRows.vue'
import {computed,ref,onMounted,onUnmounted} from 'vue'
import {eventMatches,mergeMatches,events,teams,matches,ranking,api,recordView,loadMine,me,saved,toggle,recommendDown,signed,cover,round,when,formats,toast,offline,winRate} from './state'
import {Star} from 'lucide-vue-next'
import {copyLink,watchMatch} from './screen'
import {games} from './data'
import Bracket from './Bracket.vue'
import Player from './Player.vue'
import TeamStats from './TeamStats.vue'
import Badge from './Badge.vue'
const props=defineProps({kind:String,id:String,backLabel:String})
const emit=defineEmits(['report','back'])
const tab=ref('对阵与战报'),info=ref(null),fault=ref('')
const team=computed(()=>teams.value.find(t=>t.id===props.id))
const event=computed(()=>events.value.find(e=>e.id===props.id))
const stats=computed(()=>ranking.value.find(t=>t.id===props.id))
const player=computed(()=>teams.value.flatMap(t=>t.players).find(p=>p.user_id===props.id)||teams.value.flatMap(t=>t.roster).find(p=>p.user_id===props.id))
const history=computed(()=>matches.value.filter(m=>m.status==='FINISHED'&&[m.team_a,m.team_b].includes(props.id)).sort((a,b)=>b.finished_at.localeCompare(a.finished_at)||b.id-a.id))
const bracket=computed(()=>[...eventMatches(props.id)].sort((a,b)=>a.round_no-b.round_no||a.slot_no-b.slot_no))
const report=id=>emit('report',{id})
const path=(kind,id)=>location.hash=kind+'/'+id
const tabs=['对阵与战报','赛事战绩','参赛阵容','规则与公告','数据报告']
const league=computed(()=>!bracket.value[0]?.stage&&['GROUP','SWISS'].includes(info.value?.format))
const standings=computed(()=>{
 const grouped=league.value&&info.value.format==='GROUP'
 const ids=bracket.value.filter(m=>m.round_no===1).flatMap(m=>[m.team_a,m.team_b])
 const limit=grouped?3:Math.min(ids.length-1,Math.log2(ids.length)+1)
 const data=bracket.value.filter(m=>m.status==='FINISHED'&&(!league.value||m.round_no<=limit))
 const rows=info.value.teams.map(t=>{
   const own=data.filter(m=>m.team_a===t.id||m.team_b===t.id)
   const wins=own.filter(m=>m.winner_id===t.id).length
   const diff=own.reduce((sum,m)=>sum+(m.team_a===t.id?1:-1)*(m.sa-m.sb),0)
   return {...t,seed:ids.indexOf(t.id),wins,played:own.length,diff}
 }).sort((a,b)=>b.wins-a.wins||b.diff-a.diff||a.seed-b.seed)
 return grouped&&ids.length?Array.from({length:ids.length/4},(_,i)=>rows.filter(t=>Math.floor(t.seed/4)===i)):[rows]
})
let unsubscribe,debounce,revision=0,disposed=false
const connected=ref(false)
function accept(frame){
 if(disposed)return
 if(frame.status==='CANCELLED'){fault.value='赛事已取消 · '+frame.reason;return}
 if(props.kind==='match'&&Number(frame.version)>=Number(info.value?.version??-1))info.value=frame
 const old=matches.value.find(m=>m.id===frame.id)
 if(!old)matches.value=[...matches.value,frame]
 else if(frame.version>=old.version)matches.value=matches.value.map(m=>m.id===frame.id?frame:m)
}
async function resync(initial=false){
 const ticket=++revision
 try{
  if(props.kind==='match')return accept(await api('arena/matches/'+props.id))
  const [catalog,rows,details]=await Promise.all([
    api('arena/events'),api('arena/matches?eventId='+props.id),
    initial?info.value:api('arena/events/'+props.id)
  ])
  if(disposed||ticket!==revision)return
  info.value=details;events.value=catalog
  mergeMatches([...matches.value.filter(m=>m.event_id!==props.id),...rows])
 }catch(e){if(!disposed&&e.status===404)fault.value='赛事已撤下'}
}
function connect(){
 if(offline||disposed||!['event','match'].includes(props.kind)||info.value?.stage||props.kind==='event'&&bracket.value[0]?.stage)return
 unsubscribe=subscribe((props.kind==='event'?'events/':'matches/')+props.id,{
  onState(online,resumed){
   connected.value=online
   if(online)resync(!resumed)
  },
  onFrame(frame){
   accept(frame)
   if(frame.status==='FINISHED'&&props.kind==='event'){
    clearTimeout(debounce)
    debounce=setTimeout(resync,350)
   }
  }
 })
}
onUnmounted(()=>{disposed=true;clearTimeout(debounce);unsubscribe?.()})
onMounted(async()=>{
 try{
  if(props.kind==='event'&&event.value){
   const [data]=await Promise.all([api('arena/events/'+props.id),me.value?.role==='STUDENT'?loadMine():null])
   if(disposed)return
   info.value=data
   const updated={...event.value,count:data.teams.length,pending:data.pending||0,startAt:data.start_at||event.value.startAt}
   if(data.accepting)updated.state='报名中'
   else if(data.status==='FINISHED')updated.state='已结束'
   else if(data.accepting===false&&updated.state==='报名中')updated.state='待排期'
   events.value=events.value.map(e=>e.id===props.id?updated:e)
   recordView(updated)
  }
  else if(props.kind==='match')info.value=await api('arena/matches/'+props.id)
  else if(props.kind==='team'? !team.value:props.kind==='player'?!player.value:true)fault.value='链接无效或内容已撤下'
  if(!fault.value)connect()
 }catch(e){fault.value=e.message}
})
</script>
<template>
 <section class="profiles">
  <div class="heading"><button class="more" @click="$emit('back')">← {{backLabel||(['team','player'].includes(kind)?'战队名录':'赛事中心')}}</button>
  <small class="lime" v-if="connected">● 实时同步</small>
  <button class="outline" v-if="!offline" @click="copyLink('#'+kind+'/'+id).then(toast)">复制链接</button></div>
  <div v-if="fault" class="empty">{{fault}}</div>
  <div v-else-if="kind==='team'&&team" class="panel pad stack">
   <h2><Badge team :name="team.name" :game="team.game"/>{{team.name}}</h2>
   <small>{{games[team.game]}}　{{stats?.points??1500}} 积分　胜率 {{stats?winRate(stats):'—'}}</small>
   <div class="actions"><button class="outline" v-for="p in team.players" :key="p.user_id" @click="path('player',p.user_id)">{{p.nickname}} ↗</button></div>
   <TeamStats v-if="stats" :team="team" :stats="stats" :history="history" @report="report"/>
   <h3>参赛记录</h3>
   <button class="line" v-for="e in events.filter(e=>team.eventIds.includes(e.id))" :key="e.id" @click="path('event',e.id)"><b>{{e.name}}</b><small>{{e.champion===id?'冠军':e.state}} ↗</small></button>
   <h3 v-if="history.length">历史战绩 · {{history.length}} 场</h3>
   <button class="line result-row" v-for="m in history" :key="m.id" @click="report(m.id)"><small>{{m.name}} · {{round(m)}}</small><span>{{m.a}}　{{m.sa}} : {{m.sb}}　{{m.b}}</span><b :class="id===m.winner_id?'lime':'red'">{{id===m.winner_id?'胜':'负'}} {{signed(m.team_a===id?m.delta_a:-m.delta_a)}}</b></button>
  </div>
  <div class="panel" v-else-if="kind==='player'&&player"><Player :player="player" @report="report"/></div>
  <template v-else-if="kind==='event'&&info&&event">
   <div class="mast stack" :style="{backgroundImage:'linear-gradient(90deg,#10141bed,#10141b55),url('+cover(event)+')'}">
    <small>{{games[event.game]}}　/　{{event.state}}</small>
    <h2>{{event.name}}</h2>
    <span v-if="bracket[0]?.stage">{{bracket[0].start_at.slice(0,10)}} 至 {{bracket.at(-1).start_at.slice(0,10)}} · {{event.count}} 支战队 · {{bracket.length}} 场</span>
    <span v-else>{{when(event.startAt)}} 开赛 · {{formats[info.format]}} · BO{{info.best_of}} · {{event.count}} 支战队</span>
    <span v-if="event.state==='报名中'">报名截止 {{when(info.deadline)}} · 5 人组队</span>
    <b v-if="event.delayReason" class="lime">赛程延期 · {{event.delayReason}}</b>
    <b v-if="info.champion" class="lime">冠军 · {{info.champion}}</b>
    <div class="actions">
     <button v-if="!offline&&bracket.length" class="accent" @click="watchMatch((bracket.find(m=>m.status==='LIVE')||bracket.find(m=>m.status==='READY')||bracket.at(-1)).id)">直播大屏</button>
     <button v-if="!offline&&!recommendDown" class="outline" @click="toggle(id)"><Star :fill="saved.includes(id)?'currentColor':'none'"/>{{saved.includes(id)?'已收藏':'收藏赛事'}}</button>
    </div>
   </div>
   <EventEntry v-if="event.state==='报名中'&&!offline" :current="event"/>
   <div class="filters"><button v-for="t in tabs" :key="t" :class="{selected:tab===t}" @click="tab=t">{{t}}</button></div>
   <div class="panel pad stack">
    <template v-if="tab===tabs[0]">
     <Bracket v-if="bracket.length" :matches="bracket" @open="report"/>
     <p v-else>对阵尚未发布，计划 {{when(event.startAt)}} 开赛。</p>
    </template>
    <template v-if="tab===tabs[1]">
     <small>{{league?'循环或瑞士阶段':'已完赛场次'}} · 按胜场、净胜局排序</small>
     <div class="ranking-scroll" v-for="(rows,i) in standings" :key="i">
      <h3 v-if="standings.length>1">{{String.fromCharCode(65+i)}} 组</h3>
      <table><thead><tr><th>战队</th><th>胜 / 负</th><th>净胜局</th><th>胜率</th></tr></thead>
      <tbody><tr v-for="t in rows" :key="t.id"><td><button class="team-link" @click="path('team',t.id)"><Badge team :game="event.game" :name="t.name"/><span :class="{lime:t.id===event.champion}">{{t.name}}</span></button></td><td>{{t.wins}} / {{t.played-t.wins}}</td><td>{{t.diff}}</td><td>{{winRate(t)}}</td></tr></tbody></table>
     </div>
    </template>
    <template v-if="tab===tabs[2]"><button v-for="t in info.teams" :key="t.id" class="line" @click="path('team',t.id)"><b>{{t.name}} ↗</b><small>{{t.players}}</small></button><small v-if="!info.teams.length">暂无已审核的参赛队伍</small></template>
    <Report v-if="tab===tabs[4]" :info="info" :rows="bracket"/>
    <template v-if="tab===tabs[3]">
     <b>{{bracket[0]?.stage?[...new Set(bracket.map(m=>m.stage))].join(' → '):formats[info.format]+' · BO'+info.best_of}}</b>
     <p>{{info.rules||'暂无补充规则'}}</p><p class="lime">{{info.bulletin||'暂无公告'}}</p><p v-if="info.prizes">{{info.prizes}}</p>
    </template>
   </div>
  </template>
  <div v-else-if="kind==='match'&&info" class="panel pad stack">
   <button class="line" @click="path('event',info.event_id)">{{info.name}} ↗<small>{{round(info)}}　{{when(info.start_at)}}</small></button>
   <div class="scoreline">
    <button v-for="side in ['a','b']" :key="side" :disabled="!info['team_'+side]" @click="path('team',info['team_'+side])"><Badge v-if="info[side]" team :game="info.game" :name="info[side]"/>{{info[side]||'待定'}}</button>
    <strong>{{info.sa}} : {{info.sb}}</strong>
   </div>
   <GameRows :match="info"/>
   <p v-if="info.forfeit_id">判负　{{info.forfeit_id===info.team_a?info.a:info.b}} · {{info.forfeit_reason}}</p>
   <button class="accent" @click="report(id)">查看最新战报</button>
  </div>
  <div v-else class="loading-shell" role="status" aria-label="正在读取详情"><div></div><div></div></div>
 </section>
</template>
<style scoped>
.scoreline{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:10px;padding:12px 0;text-align:center}
.scoreline button{display:flex;gap:12px;align-items:center;flex-direction:column;font-size:clamp(14px,2vw,21px);font-weight:700;--crest-size:clamp(42px,7vw,76px)}
.scoreline button:first-child{grid-area:1/1}.scoreline button:nth-child(2){grid-area:1/3}
.scoreline strong{grid-area:1/2;font-size:clamp(22px,4vw,42px);color:var(--green)}
.profiles{overflow-wrap:anywhere}.profiles :deep(.stack){min-width:0}.profiles .heading{justify-content:space-between}.heading .more{margin:0}.profiles .panel{min-width:0}
.mast{background-size:cover;background-position:center 45%;padding:clamp(20px,5vw,68px);border-radius:16px}
.mast .actions{flex-wrap:wrap}.mast h2{font-size:clamp(24px,4vw,46px)}.mast small{color:var(--green)}
.profiles p{white-space:pre-line}.profiles .filters{margin-top:20px}.profiles .ranking-scroll{min-width:0;overflow:auto}
.profiles table{min-width:0}.profiles td:first-child,.profiles th:first-child{text-align:left;padding-left:12px}
.profiles .team-link{white-space:normal;max-width:100%;overflow-wrap:anywhere}
@media(max-width:600px){
 .mast>span{font-size:13px;line-height:1.6;text-wrap:balance}
 .profiles .filters{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}
 .profiles .filters button{justify-content:center;padding:10px 2px}
 .profiles table{table-layout:fixed;font-size:12px;margin-top:14px}
 .profiles td,.profiles th{padding:11px 1px;font-variant-numeric:tabular-nums}
 .profiles td:first-child,.profiles th:first-child{padding-left:2px}
 .profiles th:nth-child(2){width:46px}.profiles th:nth-child(3){width:44px}.profiles th:last-child{width:49px}
 .profiles .team-link{--crest-size:21px;gap:6px;line-height:1.4}.team-link span{min-width:0}
}
</style>
