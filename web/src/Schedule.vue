<script setup>
import {computed,ref,reactive,watch} from 'vue'
import {CalendarClock,Check,Clock3} from 'lucide-vue-next'
import {admin,api,busy,mutate,round,run,when} from './state'
import Bracket from './Bracket.vue'

const selected=defineModel()
const drafts=computed(()=>admin.value.events.filter(e=>e.status==='DRAWN'))
const event=computed(()=>drafts.value.find(e=>e.id===selected.value)||drafts.value[0])
const matches=computed(()=>admin.value.matches.filter(m=>m.event_id===event.value?.id))
const remaining=computed(()=>matches.value.filter(m=>!m.start_at).length)
const edits=reactive({}),plan=ref(null)
const url=computed(()=>'arena/events/'+event.value?.id)
const signature=computed(()=>JSON.stringify([event.value?.id,admin.value.refs,matches.value.map(m=>[m.id,m.start_at,m.referee_id])]))
watch(signature,(_,previous)=>{
 plan.value=null
 const old=previous?JSON.parse(previous)[2]:[]
 for(const m of matches.value){
   if(old.some(([id,start,ref])=>id===m.id&&start===m.start_at&&ref===m.referee_id)&&
       admin.value.refs.some(r=>r.id===edits[m.id]?.referee))continue
   edits[m.id]={referee:m.referee_id||admin.value.refs[0]?.id,start:m.start_at?.slice(0,16)||''}
 }
},{immediate:true})
const dirty=computed(()=>matches.value.some(m=>{
 const draft=edits[m.id]
 return draft.start!==(m.start_at?.slice(0,16)||'') || draft.referee!==(m.referee_id||admin.value.refs[0]?.id)
}))
function preview(){
 run(async()=>{
  const key=signature.value
  const data=await api(url.value+'/schedule/preview',{})
  if(key===signature.value)plan.value=data
 })
}
function apply(){
 run(async()=>{
  try{await mutate(url.value+'/schedule',plan.value,'排期已保存，请确认后发布赛程')}
  finally{plan.value=null}
 })
}
function publish(){
 run(async()=>{
   await mutate(url.value+'/publish',{},'赛程已发布')
   selected.value=''
 })
}
function save(m){run(()=>mutate('arena/matches/'+m.id+'/slot',edits[m.id],'排期已保存'))}
const summary=computed(()=>plan.value?.map(s=>{
 const match=matches.value.find(m=>m.id===s.id)
 return {...s,label:round(match)+' #'+match.slot_no,name:admin.value.refs.find(r=>r.id===s.referee)?.nickname}
}).sort((a,b)=>a.start.localeCompare(b.start)))
</script>

<template>
 <div class="stack">
  <p v-if="!event">请在赛事管理中完成抽签，再为每场比赛安排裁判和时间。</p>
  <template v-else>
   <div class="line">
    <select :value="event.id" aria-label="选择排期赛事" :disabled="busy" @change="selected=$event.target.value"><option v-for="e in drafts" :key="e.id" :value="e.id">{{e.name}}</option></select>
    <button class="accent" :disabled="busy||remaining>0||dirty||!!plan" @click="publish">发布赛程</button>
   </div>
   <div class="panel pad planner">
    <div class="line">
     <h3><CalendarClock/> 自动排期</h3><small>已排 {{matches.length-remaining}} / {{matches.length}} 场　·　{{admin.refs.length}} 位裁判</small>
    </div>
    <p>从 {{when(event.start_at)}} 起每场预留 {{event.hours}} 小时，轮间休息 {{event.rest}} 小时。保留已有排期，避开裁判及参赛战队冲突。{{event.venue?'场地 '+event.venue:''}}　{{event.equipment?'设备 '+event.equipment:''}}</p>
    <p v-if="plan?.some(s=>!s.fixed&&Date.parse(s.start+'+08:00')<Date.now())" class="warning">部分建议时间已经过去。若尚未开赛，请取消预览，先手动调整对应场次。</p>
    <p v-if="!admin.refs.length" class="red">请先在用户管理中启用裁判。</p>
    <p v-else-if="dirty">有尚未保存的手动修改，请先保存或还原。</p>
    <template v-else-if="plan">
     <div class="timeline">
      <div v-for="m in summary" :key="m.id">
       <time><Clock3/>{{when(m.start)}}</time><b>{{m.label}}</b><span>{{m.name}}</span>
       <small :class="{lime:!m.fixed}">{{m.fixed?'保留':'新增'}}</small>
      </div>
     </div>
     <div class="actions">
      <button class="accent" :disabled="busy" @click="apply"><Check/>确认保存排期</button>
      <button class="outline" :disabled="busy" @click="plan=null">取消预览</button>
     </div>
    </template>
    <button v-else-if="remaining" class="outline" :disabled="busy" @click="preview">预览自动排期</button>
    <b v-else class="lime">全部场次已安排，可发布赛程</b>
   </div>
   <Bracket v-if="matches.length" :matches="matches" readonly/>
   <div v-for="m in matches" :key="m.id" class="panel pad line">
    <div><b>{{round(m)}} #{{m.slot_no}}　{{m.a||'待晋级'}} VS {{m.b||'待晋级'}}</b><p>{{when(m.start_at)}}　{{m.referee}}</p></div>
    <div class="actions"><select v-model="edits[m.id].referee" aria-label="指定裁判" :disabled="!!plan||busy"><option v-for="u in admin.refs" :key="u.id" :value="u.id">{{u.nickname}}</option></select>
     <input aria-label="场次开赛时间" type="datetime-local" step="3600" v-model="edits[m.id].start" :disabled="!!plan||busy">
     <button class="outline" :disabled="busy||!!plan||!edits[m.id].start||!edits[m.id].referee" @click="save(m)">保存排期</button>
    </div>
   </div>
  </template>
 </div>
</template>

<style scoped>
.planner h3,.timeline time{display:flex;gap:8px;align-items:center}
.planner h3 svg,.timeline time{color:var(--green)}
.planner p{margin:10px 0 16px}
.planner .warning{color:#ffbc54}
.timeline{margin:14px 0 22px;border-block:1px solid var(--line)}
.timeline>div{display:grid;grid-template-columns:1fr 1fr 1fr 54px;align-items:center;padding:14px 0;gap:6px}
.timeline>div+div{border-top:1px solid var(--line)}
.timeline time{font-variant-numeric:tabular-nums}
.line select,.actions{max-width:100%;min-width:0}
@media(max-width:640px){.timeline>div{grid-template-columns:1fr auto;font-size:13px}.timeline b,.timeline small{text-align:right}}
</style>
