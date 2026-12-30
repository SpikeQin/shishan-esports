<script setup>
import {computed} from 'vue'
import {round} from './state'
const props=defineProps({info:Object,rows:Array})
const finished=computed(()=>props.rows.filter(m=>m.status==='FINISHED'))
const games=rows=>rows.reduce((n,m)=>n+Number(m.sa)+Number(m.sb),0)
const stages=computed(()=>[...new Set(props.rows.map(m=>m.stage||round(m)))].map(label=>{
 const rows=props.rows.filter(m=>(m.stage||round(m))===label)
 const completed=rows.filter(m=>m.status==='FINISHED')
 return {label,total:rows.length,done:completed.length,games:games(completed)}
}))
const metrics=computed(()=>[
 ['已完赛',finished.value.length+' / '+props.rows.length],
 ['累计局数',games(finished.value)],
 ['打满全场',finished.value.filter(m=>!m.forfeit_id&&m.best_of>1&&Number(m.sa)+Number(m.sb)===m.best_of).length],
 ['判负场次',finished.value.filter(m=>m.forfeit_id).length]
])
const leaders=computed(()=>props.info.teams.map(t=>{
 const rows=finished.value.filter(m=>[m.team_a,m.team_b].includes(t.id))
 return {name:t.name,wins:rows.filter(m=>m.winner_id===t.id).length,total:rows.length}
}).filter(t=>t.total).sort((a,b)=>b.wins-a.wins||a.total-b.total))
</script>
<template>
 <div class="stack report">
  <h3>赛事数据报告</h3>
  <div class="measures"><div v-for="[k,v] in metrics" :key="k"><small>{{k}}</small><b>{{v}}</b></div></div>
  <small>局数含判负补记，打满全场仅计正常完赛。</small>
  <div v-for="s in stages" :key="s.label">
   <div class="line"><b>{{s.label}}</b><small>{{s.done}} / {{s.total}} 场 · {{s.games}} 局</small></div>
   <progress :value="s.done" :max="s.total"></progress>
  </div>
  <h3 v-if="leaders.length">胜场领先战队</h3>
  <div v-for="t in leaders.slice(0,5)" :key="t.name" class="line"><b>{{t.name}}</b><small>{{t.wins}} 胜 {{t.total-t.wins}} 负</small></div>
 </div>
</template>
<style scoped>
.measures{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px}.measures div{padding:16px;background:#101419;border-radius:12px}.measures b{font-size:24px;display:block;margin-top:6px;color:var(--green)}progress{width:100%;height:10px;accent-color:var(--green)}
</style>
