<script setup>
import {computed,ref,watch} from 'vue'
import {teams,ranking,titleFor,signed,winRate,preferences,follow,me,isAdmin,offline,matchDate} from './state'
import FormChart from './FormChart.vue'
import Artwork from './Artwork.vue'
const props=defineProps({history:Array,stats:Object,team:Object})
const club=computed(()=>props.team)
defineEmits(['report'])
const current=computed(()=>teams.value.find(t=>t.id===club.value.id))
const opponent=ref('')
const others=computed(()=>ranking.value.filter(t=>t.game===club.value.game&&t.id!==club.value.id))
const other=computed(()=>others.value.find(t=>t.id===opponent.value))
const duels=computed(()=>props.history.filter(m=>[m.team_a,m.team_b].includes(opponent.value)))
const points=computed(()=>{
 let score=1500
 return [score,...[...props.history].reverse().map(m=>score+=Number(club.value.id===m.team_a?m.delta_a:-m.delta_a))]
})
const coords=computed(()=>{
 const v=points.value,min=Math.min(...v),max=Math.max(...v)
 return v.map((y,i)=>[4+472*i/Math.max(1,v.length-1),max===min?44:80-72*(y-min)/(max-min)])
})
watch(()=>club.value.id,()=>opponent.value='')
</script>
<template>
 <div class="line">
  <button v-if="!offline" class="accent" @click="follow('teams',club.id)">{{preferences?.teams.includes(club.id)?'已关注战队':'关注战队'}}</button>
  <span v-if="titleFor(club).length" class="champ">冠军 × {{titleFor(club).length}}　{{titleFor(club).map(e=>e.name).join(' / ')}}</span>
  <Artwork v-if="me&&(isAdmin||current?.captain_id===me.id)" kind="team" :id="club.id"/>
 </div>
 <div v-if="history.length" class="trend">
  <div class="line"><b>Elo 走势</b><small>1500 → {{stats.points}}　{{signed(stats.points-1500)}}</small></div>
  <svg viewBox="0 0 480 90" role="img" aria-label="积分变化折线图">
   <defs><linearGradient id="slope" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#befc35" stop-opacity=".25"/><stop offset="1" stop-color="#befc35" stop-opacity="0"/></linearGradient></defs>
   <path :d="'M'+coords.join(' L')+' V90 H4 Z'" fill="url(#slope)"/>
   <polyline :points="coords.join(' ')" fill="none" stroke="#befc35" stroke-width="2.5"/>
   <circle v-for="([x,y],i) in coords" :key="i" :cx="x" :cy="y" r="3.5" fill="#befc35"><title>{{i?'第 '+i+' 场':'初始'}} · {{points[i]}}</title></circle>
  </svg>
  <div class="actions"><small>近五场 · 最新在左</small><button v-for="m in history.slice(0,5)" :key="m.id" :class="club.id===m.winner_id?'win':'loss'" @click="$emit('report',m.id)">{{club.id===m.winner_id?'胜':'负'}}</button></div>
 </div>
 <div class="line"><h3>战队对比</h3><select v-model="opponent" aria-label="选择对手"><option value="">选择同项目对手</option><option v-for="t in others" :key="t.id" :value="t.id">{{t.name}}</option></select></div>
 <FormChart v-if="history.length||other" :team="club" :opponent="other"/>
 <div v-if="other" class="trend">
  <div class="versus"><b>{{club.name}}</b><small>VS</small><b>{{other.name}}</b></div>
  <div class="versus" v-for="(label,k) in {points:'Elo',rate:'胜率'}" :key="k"><b>{{k==='rate'?winRate(stats):stats[k]}}</b><small>{{label}}</small><b>{{k==='rate'?winRate(other):other[k]}}</b></div>
  <small>历史交锋 · {{duels.length}} 场</small>
  <div v-if="duels.length" class="versus"><b>{{duels.filter(m=>m.winner_id===club.id).length}} 胜</b><small>交锋</small><b>{{duels.filter(m=>m.winner_id===other.id).length}} 胜</b></div>
  <button v-for="m in duels" :key="m.id" class="line" @click="$emit('report',m.id)">{{matchDate(m)}}　{{m.a}} {{m.sa}} : {{m.sb}} {{m.b}} ↗</button>
 </div>
</template>
<style scoped>
.trend{display:grid;gap:10px;background:#101419;border-radius:12px;padding:16px;min-width:0}
.trend svg{width:100%;height:auto;max-height:110px}.win,.loss{width:28px;height:28px;font-weight:bold;font-size:13px;border-radius:6px;color:#c2ff32;background:#293c1d}
.trend .actions{gap:6px}.trend .actions small{flex:1 0 90px}
@media(max-width:460px){.trend .actions small{flex-basis:100%}}
.loss{background:#482433;color:#ff99aa}.versus{display:grid;grid-template-columns:1fr 56px 1fr;align-items:center;text-align:center;overflow-wrap:anywhere}
.versus b:first-child{color:var(--green)}.champ{color:#ffd77a}.line select{max-width:100%}
</style>
