<script setup>
import { systemName } from './brand.js'
import {subscribe} from './stream'
import {ref,computed,watch,onUnmounted} from 'vue'
import {Maximize,Minimize,Trophy,ArrowLeft,Radio,Link} from 'lucide-vue-next'
import {api,asset,round,when,matchStatus,teams} from './state'
import {games,cardTitle} from './data'
import Badge from './Badge.vue'
import {screenId,watchMatch,leaveScreen,copyLink} from './screen'
import Bracket from './Bracket.vue'
const match=ref(null),event=ref(null),all=ref([]),network=ref('正在连接'),failure=ref(''),copied=ref('')
const clock=ref(Date.now())
const tick=setInterval(()=>clock.value=Date.now(),1000)
onUnmounted(()=>clearInterval(tick))
const label=computed(()=>{
 const m=match.value
 const left=Math.ceil((Date.parse(m.start_at)-clock.value)/1000)
 if(m.status!=='READY'||left<=0)return matchStatus(m)
 return '距开赛 '+[Math.floor(left/3600),Math.floor(left%3600/60),left%60].map(x=>String(x).padStart(2,'0')).join(':')
})
const tree=ref(false),full=ref(!!document.fullscreenElement)
const stages=computed(()=>all.value.filter(m=>m.event_id===match.value?.event_id))
const winner=computed(()=>match.value?.winner_id&&(match.value.team_a===match.value.winner_id?match.value.a:match.value.b))
const roster=id=>event.value?.teams.find(t=>t.id===id)?.players?.split(' · ')||[]
let unsubscribe,pulse,sequence=0
function dispose(){
 clearInterval(pulse)
 unsubscribe?.()
 unsubscribe=null
}
function changeFull(){full.value=!!document.fullscreenElement}
document.addEventListener('fullscreenchange',changeFull)
async function fullscreen(){
 try{if(full.value)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{copied.value='此浏览器不支持全屏，可横屏观赛'}
}
function reset(){dispose();sequence++;document.removeEventListener('fullscreenchange',changeFull)}
onUnmounted(reset)
watch(screenId,async id=>{
 dispose()
 const token=++sequence
 failure.value='';network.value='正在连接';match.value=null;event.value=null;tree.value=false;copied.value=''
 const active=()=>sequence===token&&!failure.value
 let contextTicket=0
 async function context(){
   const ticket=++contextTicket
  const [list,info]=await Promise.all([api('arena/matches'),api('arena/events/'+match.value.event_id)])
  if(active()&&ticket===contextTicket){
   all.value=list;event.value=info
   const extra=info.teams.filter(t=>t.crest&&!teams.value.some(x=>x.id===t.id))
   if(extra.length)teams.value=[...teams.value,...extra.map(t=>({...t,game:match.value.game,players:[],roster:[]}))]
  }
 }
 function receive(m){
  if(!active()||m.id!==id)return
  if(m.status==='CANCELLED'){failure.value='赛事已取消 · '+m.reason;dispose();return}
  if(match.value&&(m.version<match.value.version||(m.version===match.value.version&&((match.value.team_a&&!m.team_a)||(match.value.team_b&&!m.team_b)))))return
  const changed=match.value?.version!==m.version||match.value?.team_a!==m.team_a||match.value?.team_b!==m.team_b
  match.value=m
  if(changed)context().catch(()=>{})
 }
 async function resync(){
  if(!active())return
  try{receive(await api('arena/matches/'+id))}
  catch(e){if(active()&&e.status===404){failure.value='场次已取消或不可用';dispose()}}
 }
 function connect(){
  unsubscribe=subscribe('matches/'+id,{
   onFrame:receive,
   onState(online){
    network.value=online?'实时连接':'重新连接中'
    if(online)resync()
   }
  })
 }
 try{
  if(!id)return
  receive(await api('arena/matches/'+id))
  if(!active())return
  connect()
  pulse=setInterval(()=>{if(!document.hidden){resync();context().catch(()=>{})}},15000)
 }catch{if(active())failure.value='场次暂不可用，请检查观赛地址或网络。'}
},{immediate:true})
</script>
<template>
<div class="broadcast" :style="{'--poster':'url('+asset((match?.game||'LOL')+'.webp')+')'}">
 <div class="top">
  <button @click="leaveScreen"><ArrowLeft/>返回站点</button>
  <span><Radio/>{{network}}</span>
  <div class="actions">
   <button aria-label="复制观赛链接" @click="copyLink('#watch/'+screenId).then(msg=>copied=msg)"><Link/></button>
   <button @click="fullscreen" aria-label="切换全屏"><Minimize v-if="full"/><Maximize v-else/></button>
  </div>
 </div>
 <small v-if="copied" class="confirm">{{copied}}</small>
 <div v-if="failure" class="center">{{failure}}</div>
 <div v-else-if="match" class="arena-screen">
  <div class="eyebrow">{{games[match.game]}}　 /　 {{round(match)}}　 /　 BO{{match.best_of||3}}</div>
  <h1>{{cardTitle(match.name,true)}}</h1>
  <div class="showdown">
   <template v-for="side in ['a','b']"  :key="match.id+side">
    <div v-if="side==='b'" class="screen-result">
     <span :class="{lime:match.status==='LIVE'}">{{label}}</span>
     <div class="digits"><b :key="'a'+match.sa">{{match.sa}}</b><i>:</i><b :key="'b'+match.sb">{{match.sb}}</b></div>
     <div class="rounds"><i v-for="n in match.best_of||3" :key="n" :class="match.games[n-1]?(match.games[n-1].winner_id===match.team_a?'a':'b'):''"></i></div>
     <small>{{match.stage?match.start_at.slice(0,10):when(match.start_at)}}　{{match.referee}}</small>
    </div>
    <div class="side" :class="side">
     <Badge class="crest" team :game="match.game" :name="match[side]"/>
     <h2>{{match[side]||'待晋级'}}</h2>
     <div class="players"><span v-for="(p,i) in roster(match['team_'+side])" :key="i">{{p}}</span></div>
    </div>
   </template>
  </div>
  <div v-if="match.forfeit_id" class="red">{{match.forfeit_id===match.team_a?match.a:match.b}} 被判负 · {{match.forfeit_reason}}</div>
  <div v-if="winner" class="champ"><Trophy/>{{event?.champion===winner&&['总决赛','重置决赛','决赛'].includes(round(match))?'冠军':'本场胜方'}}　{{winner}}</div>
  <div class="bottom">
   <button class="outline" @click="tree=!tree">{{tree?'收起':'查看'}}{{match.stage?'对局':'对阵树'}}</button>
   <span>{{systemName}}　 /　 SHISHAN ESPORTS</span>
  </div>
  <div v-if="tree" class="draw"><Bracket :matches="stages" @open="watchMatch"/></div>
 </div>
</div>
</template>
<style scoped>
.broadcast{min-height:100dvh;background:radial-gradient(ellipse 50% 60% at 0 45%,#679f1b33,transparent),radial-gradient(ellipse 50% 60% at 100% 45%,#4352d04d,transparent),linear-gradient(#090d14e8,#090d14f7),var(--poster) center/cover;color:#f4f6fb;padding:0 5vw 30px;overflow-wrap:anywhere}
.top,.bottom,.top span,.champ{display:flex;align-items:center;justify-content:space-between;gap:12px}
.top{height:72px;border-bottom:1px solid #ffffff20;font-size:14px}
.top span{color:var(--green)}
.arena-screen,.center{text-align:center;max-width:1520px;margin:auto;padding-top:5vh}
.eyebrow,.bottom span,.screen-result>span{letter-spacing:3px;color:#c0c7d5;font-size:14px;font-weight:bold}
.arena-screen h1,.center h1{font-size:clamp(24px,3.1vw,55px);line-height:1.18;margin:12px 0 4vh}
.showdown{display:grid;grid-template-columns:minmax(0,1fr) 30% minmax(0,1fr);align-items:center;gap:1vw}
.showdown .side{align-self:start}
.a{--tone:var(--green)}.b{--tone:#9faaff}
.crest{--crest-size:clamp(74px,13vw,235px);margin:auto;filter:drop-shadow(0 6px 14px #0006)}
.side h2{font-size:clamp(16px,2.55vw,40px);margin:16px auto;justify-content:center;color:var(--tone);display:block}
.players{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
.players span{padding:7px 10px;background:#ffffff0d;border-radius:6px;font-size:clamp(12px,1.05vw,19px)}
.digits,.rounds,.champ{display:flex;align-items:center;justify-content:center}
.digits{font:italic 1000 clamp(50px,11vw,190px)/1.15 Arial;gap:1.5vw;font-variant-numeric:tabular-nums}
.digits i{font-size:.56em;color:#878e9f}
.rounds{gap:8px;margin:9px auto 20px}
.rounds:has(i:nth-child(5)){gap:4px}
.rounds:has(i:nth-child(5)) i{width:clamp(11px,3vw,46px)}
.rounds i{background:var(--tone,#444b59);height:9px;width:clamp(19px,3.8vw,74px);transform:skew(-23deg)}

.champ{margin:3vh auto 0;padding:14px;color:#ffdc8a;background:linear-gradient(90deg,transparent,#e2b75222,transparent);font-size:clamp(18px,2vw,38px);font-weight:bold}
.bottom{margin-top:3vh;padding-top:20px;border-top:1px solid #ffffff20}
.draw{margin:18px 0;text-align:left}
.confirm{position:fixed;top:70px;right:5vw}
@media(min-width:900px) and (max-height:850px){
 .broadcast{padding-bottom:8px}.top{height:52px}.arena-screen{padding-top:2.2vh}
 .arena-screen h1{font-size:min(3.1vw,5.3vh);margin:7px 0 2vh}
 .crest{--crest-size:min(12vw,18vh)}
 .side h2{margin:9px auto;font-size:min(2.6vw,4vh)}
 .digits{font-size:min(11vw,18vh)}.rounds{margin:7px auto 10px}
 .champ{margin-top:1.5vh;padding:7px}
 .bottom{margin-top:1.5vh;padding-top:10px}
}
@media(max-width:680px){.top{height:56px;font-size:12px}.bottom span{display:none}.screen-result small{font-size:11px}.players{flex-direction:column}.players span{padding:4px}.top span{gap:4px}.rounds{gap:4px}.screen-result>span{letter-spacing:0}.eyebrow{letter-spacing:1px;font-size:12px}.arena-screen h1{-webkit-text-stroke:0}}
@media(prefers-reduced-motion:no-preference){
.side{animation:enter .55s ease-out both}.side.a{--from:-25%}.side.b{--from:25%}
.digits b{animation:score .45s ease-out both}.champ{animation:glow .9s ease-out both}
@keyframes enter{from{opacity:0;transform:translateX(var(--from))}}
@keyframes score{from{transform:scale(1.28);color:var(--green);opacity:.3}}
@keyframes glow{from{transform:translateY(12px);opacity:0}60%{filter:drop-shadow(0 0 20px gold)}}
}
.broadcast{overflow-x:clip}.draw{max-height:75vh;overflow:auto}
</style>
