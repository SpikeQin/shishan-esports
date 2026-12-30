<script setup>
import Discovery from './Discovery.vue'
import {computed,ref,defineAsyncComponent,nextTick} from 'vue'
import {CalendarDays,ChevronLeft,ChevronRight,Trophy,Shield} from 'lucide-vue-next'
import {avatar,me,mine,preferences,modal,go,teams,events,matches,myTeams,round,when,openEvent,page,saved,matchStatus} from './state'
import Artwork from './Artwork.vue'
const Insights=defineAsyncComponent(()=>import('./Insights.vue'))
defineEmits(['report'])
const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
const yearMonth=ref(today.slice(0,7)),selected=ref(''),section=ref('赛程日历')
const tab=computed({
 get:()=>page.value===4?'我的收藏':section.value,
 set(value){
  if(value!=='我的收藏')section.value=value
  const target=value==='我的收藏'?4:8
  if(page.value!==target)go(target,{reuseMine:true})
 }
})
const entries=computed(()=>mine.value.entries.filter(e=>e.status==='APPROVED'))
const roster=computed(()=>teams.value.flatMap(t=>t.roster.filter(p=>p.user_id===me.value.id).map(p=>({team:t,event:p.event_id}))))
const honours=computed(()=>events.value.filter(e=>roster.value.some(p=>p.event===e.id&&p.team.id===e.champion)))
const relevant=computed(()=>matches.value.filter(m=>m.start_at&&(
 m.referee_id===me.value.id||saved.value.includes(m.event_id)||
 roster.value.some(p=>p.event===m.event_id&&[m.team_a,m.team_b].includes(p.team.id))||
 preferences.value?.teams.some(id=>[m.team_a,m.team_b].includes(id))
 )).sort((a,b)=>a.start_at.localeCompare(b.start_at)))
const monthRows=computed(()=>relevant.value.filter(m=>m.start_at.startsWith(yearMonth.value)))
const shown=computed(()=>monthRows.value.filter(m=>!selected.value||m.start_at.startsWith(selected.value)))
const days=computed(()=>{
 const first=new Date(yearMonth.value+'-01T00:00:00Z')
 const cells=Array((first.getUTCDay()+6)%7).fill(null)
 for(let n=1;first.toISOString().startsWith(yearMonth.value);n++,first.setUTCDate(n)){
   const date=first.toISOString().slice(0,10)
   cells.push({n,date,count:monthRows.value.filter(m=>m.start_at.startsWith(date)).length})
 }
 return cells
})
function shift(delta){
 const start=new Date(yearMonth.value+'-01T00:00:00Z')
 start.setUTCMonth(start.getUTCMonth()+delta)
 yearMonth.value=start.toISOString().slice(0,7);selected.value=''
}
function records(){
 go(2)
 nextTick(()=>document.getElementById('entries')?.scrollIntoView({block:'center'}))
}
</script>
<template>
 <section class="space">
  <div class="heading"><h2><Shield/>个人中心</h2><button class="more" @click="modal='password'">修改密码</button></div>
  <div class="panel pad identity-card">
   <img :src="avatar" alt="我的头像">
   <div class="stack">
    <div class="actions"><h2>{{me.nickname}}</h2><small>{{({ADMIN:'管理员',REF:'裁判',STUDENT:'学生'})[me.role]}}</small><button class="lime" @click="modal='profile'">编辑资料</button></div>
    <Artwork kind="avatar" :id="me.id"/>
   </div>
   <div class="figures">
    <button @click="go(2)"><b>{{myTeams.length}}</b>我的战队</button>
    <span><b>{{entries.length}}</b>通过报名</span>
    <span><b>{{honours.length}}</b>冠军</span>
   </div>
  </div>
  <div class="filters">
   <button v-for="name in ['赛程日历','参赛与荣誉','我的收藏','兴趣管理']" :key="name" :aria-label="name" :class="{selected:tab===name}" @click="tab=name">
    {{name}}<small v-if="name==='我的收藏'" aria-hidden="true"> {{saved.length}}</small>
   </button>
  </div>
  <slot v-if="tab==='我的收藏'"/>
  <div v-if="tab==='赛程日历'" class="layout">
   <div class="panel pad stack">
    <div class="line"><button aria-label="上月" @click="shift(-1)"><ChevronLeft/></button>
     <button class="lime" @click="yearMonth=today.slice(0,7);selected=''">{{yearMonth.replace('-',' 年 ')}} 月</button>
     <button aria-label="下月" @click="shift(1)"><ChevronRight/></button></div>
    <div class="grid">
     <small v-for="d in '一二三四五六日'" :key="d">{{d}}</small>
     <button v-for="(d,i) in days" :key="i" :disabled="!d" :class="{chosen:d&&d.date===selected,today:d&&d.date===today}" :aria-label="d?.date" @click="selected=selected===d.date?'':d.date">
      {{d?.n}}<i v-if="d?.count"></i>
     </button>
    </div>
    <small>标点日期有比赛，点击月份返回本月。</small>
   </div>
   <div class="panel pad stack">
    <h3><CalendarDays :size="18"/> {{selected||'本月赛程'}} · {{shown.length}}</h3>
    <button v-for="m in shown" :key="m.id" class="line" @click="$emit('report',m)">
     <small>{{when(m.start_at)}}　{{round(m)}}</small>
     <b>{{m.a||'待定'}}　{{m.status==='FINISHED'?m.sa+' : '+m.sb:'VS'}}　{{m.b||'待定'}}</b>
     <small>{{matchStatus(m)}}</small>
    </button>
    <p v-if="!shown.length">这段时间没有关联对局。<button class="lime" @click="go(1)">浏览赛事 →</button></p>
   </div>
  </div>
  <div v-if="tab==='参赛与荣誉'" class="panel pad stack">
   <h3><Trophy :size="19"/> 冠军荣誉 · {{honours.length}}</h3>
   <div class="actions"><button class="prize" v-for="e in honours" :key="e.id" @click="openEvent(e)">★ {{e.name}}</button></div>
   <small v-if="!honours.length">暂无冠军记录</small>
   <button v-if="mine.entries.length" class="line lime" @click="records">查看战队报名记录 · {{mine.entries.length}} ↗</button>
  </div>
  <div v-if="tab==='兴趣管理'" class="stack">
   <Discovery v-if="preferences"/>
   <Insights personal/>
  </div>
 </section>
</template>
<style scoped>
.space{overflow-wrap:anywhere}.identity-card,.figures{display:flex;align-items:center;gap:22px;flex-wrap:wrap}.identity-card{background:linear-gradient(115deg,#212932,#14191e 68%,#223024)}.identity-card img{width:82px;aspect-ratio:1;border:2px solid var(--green);border-radius:50%;object-fit:cover}.identity-card h2{padding:0}
.figures{margin-left:auto;gap:clamp(14px,3vw,42px)}.figures :is(button,span){display:flex;flex-direction:column;align-items:center;gap:0;white-space:nowrap;font-size:13px;color:var(--gray)}.figures b{display:block;color:#fff;font-size:25px;margin-bottom:6px}
.layout{display:grid;grid-template-columns:minmax(315px,38%) minmax(0,1fr);gap:16px;align-items:start}.layout>.panel{min-width:0}
.grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));text-align:center;gap:6px}
.grid button{height:42px;position:relative;border:1px solid transparent;border-radius:8px;background:#20252e}.grid button:disabled{background:none}.grid button.today{border-color:var(--green)}.grid i{position:absolute;bottom:3px;left:46%;background:var(--green);width:5px;height:5px;border-radius:50%}
.grid button.chosen{background:var(--green);color:#111}.chosen i{background:#111}.prize{border:1px solid #b69346;color:#ffdb8c;border-radius:12px;padding:16px}
@media(max-width:760px){.layout{grid-template-columns:1fr}.figures{margin:0;width:100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.figures button{font-size:12px}.figures b{font-size:22px}.identity-card{gap:15px}.identity-card img{width:62px}.grid button{height:36px}.space .filters{gap:6px}.space .filters button{padding:8px}}
@media(max-width:355px){.figures{gap:4px}}
</style>
