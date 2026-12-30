<script setup>
import {computed,ref,watch,onMounted,onUnmounted} from 'vue'
import {Bell,ChevronRight} from 'lucide-vue-next'
import {me,mine,teams,matches,events,saved,statusLabel,when,round,go,loadMine,mergeMatches,offline,api,modal,busy} from './state'

const props=defineProps({open:Boolean})
const emit=defineEmits(['toggle','match','event','close'])
const read=ref(new Set()),fault=ref(false),loading=ref(false)
const storageKey=computed(()=>'ss:news:'+(me.value?.id||'guest'))
watch(storageKey,key=>{
 try{read.value=new Set(JSON.parse(localStorage.getItem(key)||'[]'))}
 catch{read.value=new Set()}
 fault.value=false
 if(me.value)fetchRead()
},{immediate:true})

async function fetchRead(){
 const key=storageKey.value
 try{
   const keys=await api('arena/read')
   if(key===storageKey.value)read.value=new Set([...read.value,...keys])
 }catch{fault.value=true}
}
const clock=ref(Date.now())
const items=computed(()=>{
 const messages=[]
 const account=me.value
 if(account?.role==='STUDENT'){
  for(const i of mine.value.invites||[])messages.push({key:'invite-'+i.team_id+'-'+i.sent_at,title:i.team_name+' · 入队邀请',text:when(i.sent_at)+' · 点击查看并答复',team:true})
  for(const r of mine.value.requests)messages.push({
   key:['request',r.team_id,r.user_id,r.applied_at].join('-'),title:r.team_name+' · 入队申请',
   text:r.nickname+' 申请加入战队，点击处理',team:true})
  for(const e of mine.value.entries.slice(0,6))messages.push({
   key:'entry-'+e.id+'-'+e.status,title:e.name+' · '+statusLabel[e.status],
   text:e.team_name+' · '+(e.reason||when(e.reviewed_at||e.submitted_at)),event:e.event_id,team:e.status==='CANCELLED'})
  for(const a of mine.value.applied){
   if(!['REJECTED','JOINED'].includes(a.status))continue
   const team=teams.value.find(t=>t.id===a.team_id)
   if(!team||team.captain_id===account.id)continue
   messages.push({key:'apply-'+a.team_id+'-'+a.status+'-'+a.decided_at,title:team.name+' · 入队申请',
    text:statusLabel[a.status]+' · '+when(a.decided_at),team:true})
  }
 }
 if(account){
   for(const e of events.value){
    if(e.delayReason&&e.state!=='已结束'&&(saved.value.includes(e.id)||mine.value.entries.some(x=>x.event_id===e.id&&x.status==='APPROVED')))
      messages.push({key:'postpone-'+e.id+'-'+e.startAt,title:e.name+' · 已延期',text:when(e.startAt)+' 开赛 · '+e.delayReason,event:e.id})
    const hours=(Date.parse(e.deadline)-clock.value)/3600000
    if(hours>0&&hours<=48&&e.state==='报名中'&&saved.value.includes(e.id))
      messages.push({key:'deadline-'+e.id+'-'+e.deadline,title:e.name+' · 报名即将截止',text:when(e.deadline)+' 前提交报名',event:e.id})
    if(account.role==='ADMIN'&&['待排期','开赛超时'].includes(e.state))
      messages.push({key:'delay-'+e.id+'-'+e.startAt,title:e.name+' · '+e.state,text:'请核对赛程并安排裁判',event:e.id})
   }
   for(const a of mine.value.appeals||[])if(a.ruling)messages.push({key:'ruling-'+a.id,title:'申诉已裁决',text:a.ruling,match:matches.value.find(m=>m.id===a.match_id)})
 }
 const active=matches.value.filter(m=>m.status!=='WAITING')
 const related=m=>account&&(m.referee_id===account.id||saved.value.includes(m.event_id)
   ||mine.value.entries.some(e=>e.event_id===m.event_id&&e.status==='APPROVED'&&[m.team_a,m.team_b].includes(e.team_id)))
 for(const m of active.filter(related)){
   const hours=(Date.parse(m.start_at)-clock.value)/3600000
   if(m.status==='READY'&&hours>0&&hours<=24)
     messages.push({key:'begin-'+m.id+'-'+m.start_at,title:m.name+' · 即将开赛',text:m.a+' VS '+m.b+' · '+when(m.start_at),match:m})
   if(m.status==='FINISHED'&&mine.value.entries.some(e=>e.event_id===m.event_id&&e.status==='APPROVED'&&e.team_id===m.winner_id))
     messages.push({key:'advance-'+m.id+'-'+m.version,title:m.name+' · '+(['决赛','总决赛','重置决赛'].includes(round(m))&&events.value.some(e=>e.id===m.event_id&&e.champion===m.winner_id)?'夺冠':m.format==='SINGLE'&&!m.stage?'晋级':'获胜'),text:round(m)+' · '+m.a+' VS '+m.b,match:m})
 }
 const priority=m=>(m.status==='LIVE'?0:m.status==='READY'?2:4)+(related(m)?0:1)
 active.sort((a,b)=>priority(a)-priority(b)||(a.status==='FINISHED'?b.finished_at.localeCompare(a.finished_at):a.start_at.localeCompare(b.start_at)))
 for(const m of active.slice(0,5))messages.push({
  key:'match-'+m.id+'-'+m.version+'-'+m.status,title:m.name+' · '+round(m),
  text:(m.referee_id===account?.id?'你负责执裁 · ':'')+m.a+(m.sa+m.sb?' '+m.sa+' : '+m.sb+' ':' VS ')+m.b+' · '+(m.status==='READY'?when(m.start_at):statusLabel[m.status]),match:m})
 return messages
})
const unread=computed(()=>items.value.filter(n=>!read.value.has(n.key)))
function mark(list){
 read.value=new Set([...read.value,...list.map(n=>n.key)].slice(-250))
 if(me.value&&!offline)api('arena/read',list.map(n=>n.key).slice(0,100)).catch(()=>fault.value=true)
 try{localStorage.setItem(storageKey.value,JSON.stringify([...read.value]))}catch{}
}
function visit(n){
 mark([n])
 emit('close')
 if(n.team)go(2)
 else if(n.match)emit('match',n.match)
 else emit('event',events.value.find(e=>e.id===n.event))
}
async function sync(){
 if(offline||loading.value||busy.value||modal.value||document.hidden)return
 loading.value=true
 const account=me.value?.id
 const prior=matches.value
 try{
  clock.value=Date.now()
  const [list,catalog]=await Promise.all([api('arena/matches'),api('arena/events'),account?loadMine():null,account?fetchRead():null])
  if(me.value?.id===account)events.value=catalog
  if(matches.value===prior)mergeMatches(list)
  fault.value=false
 }catch{fault.value=true}
 finally{loading.value=false}
}
watch(()=>props.open,v=>{if(v)sync()})
let timer
onMounted(()=>{if(!offline)timer=setInterval(sync,60000)})
onUnmounted(()=>clearInterval(timer))
</script>

<template>
 <button aria-label="通知" :aria-expanded="open" :class="{unread:unread.length}" @click="emit('toggle')"><Bell/></button>
 <aside v-if="open" class="inbox" aria-label="赛事通知">
  <div class="line"><strong>赛事通知 {{unread.length?'· '+unread.length:''}}</strong>
   <button class="all" v-if="unread.length" @click="mark(items)">全部已读</button></div>
  <small v-if="fault">更新失败，请稍后重新打开。</small>
  <button class="news-item" v-for="n in items" :key="n.key" @click="visit(n)">
   <i :class="{fresh:!read.has(n.key)}"></i><span>{{n.title}}<small>{{n.text}}</small></span><ChevronRight/>
  </button>
  <p v-if="!items.length">{{loading?'正在更新…':'暂无消息'}}</p>
 </aside>
</template>

<style scoped>
.inbox{width:min(348px,91vw);max-height:68dvh;overflow-y:auto;overscroll-behavior:contain}
.inbox .line{padding:2px 8px 10px;border-bottom:1px solid var(--line)}
.inbox strong,.inbox .all{width:auto;padding:6px}
.all{font-size:12px;color:var(--green)}
.inbox .news-item{white-space:normal;text-align:left;align-items:center;line-height:1.5;gap:11px}
.news-item span{flex:1;overflow-wrap:anywhere}
.news-item small{display:block;color:var(--gray);margin-top:4px;font-size:12px}
.news-item i{border-radius:50%;width:6px;height:6px;flex:none}
.fresh{background:var(--green)}
.news-item svg{color:var(--gray)}
</style>
