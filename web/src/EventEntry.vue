<script setup>
import {ref,computed,watch,nextTick} from 'vue'
import {me,myTeams,mine,run,api,refresh,go,toast,login,busy,occupied,statusLabel} from './state'
const props=defineProps({current:Object})
const team=ref(''),players=ref([])
const eligible=computed(()=>myTeams.value.filter(t=>t.captain_id===me.value?.id && t.game===props.current?.game))
const selected=computed(()=>eligible.value.find(t=>t.id===team.value))
const remaining=computed(()=>Math.max(0,props.current.capacity-occupied(props.current)))
const entry=computed(()=>mine.value.entries.find(x=>x.event_id===props.current?.id))
function defaults(){
 players.value=selected.value?[me.value.id,...selected.value.players.map(p=>p.user_id).filter(id=>id!==me.value.id).slice(0,4)]:[]
}
watch(eligible,list=>{
 if(!list.some(t=>t.id===team.value))team.value=list[0]?.id||''
},{immediate:true})
watch(selected,defaults,{immediate:true})
function enter(){
 const eventId=props.current.id
 run(async()=>{
  try{await api('arena/entries',{teamId:team.value,players:players.value,eventId})}
  catch(e){
   if(e.status===409)await refresh()
   throw e
  }
  await refresh()
  go(2,{reuseMine:true})
  await nextTick()
  document.getElementById('entries')?.scrollIntoView({block:'center'})
  toast('报名已提交，请等待审核')
 })
}
</script>
<template>
 <div class="panel stack pad registration">
   <div class="capacity">
    <div class="line"><b :class="{lime:remaining>0}">{{remaining?'剩余 '+remaining+' 个名额':'名额已满'}}</b><small>已通过 {{current.count}} 队　待审核 {{current.pending||0}} 队</small></div>
    <div class="seats"><i v-for="n in current.capacity" :key="n" :class="{approved:n<=current.count,held:n>current.count&&n<=occupied(current)}"></i></div>
    <small v-if="current.pending">待审核战队暂占名额。</small>
   </div>
    <div v-if="entry" class="rules entry-status">
     <b>{{entry.team_name}} · 报名{{statusLabel[entry.status]}}</b>
     <p v-if="entry.reason">驳回原因　{{entry.reason}}</p>
    </div>
    <button class="accent" v-if="!me&&remaining" @click="login">登录后报名</button>
    <template v-else-if="me?.role==='STUDENT'&&remaining&&(!entry||['REJECTED','WITHDRAWN'].includes(entry.status))">
     <button v-if="!eligible.length" class="accent" @click="go(2)">去组建战队</button>
     <template v-else>
      <h3>选择参赛名单 · {{players.length}} / 5</h3>
      <select v-model="team" aria-label="参赛战队"><option v-for="t in eligible" :key="t.id" :value="t.id">{{t.name}}</option></select>
      <div class="actions"><label v-for="p in selected?.players" :key="p.user_id" class="pick"><input type="checkbox" :disabled="p.user_id===me.id" v-model="players" :value="p.user_id">{{p.nickname}}</label></div>
      <small v-if="players.length!==5">{{players.length<5?'还需选择 '+(5-players.length)+' 人':'请减少 '+(players.length-5)+' 人'}}</small>
      <button class="accent" @click="enter" :disabled="busy||players.length!==5">{{entry?'重新提交报名':'提交报名'}}</button>
     </template>
    </template>
 </div>
</template>
<style scoped>
.registration{margin-top:16px}
.seats{display:flex;gap:4px;margin:10px 0 4px}
.seats i{height:6px;flex:1;background:#343b48;border-radius:5px}
.seats .approved{background:var(--green)}.seats .held{background:#ffa954}
</style>
