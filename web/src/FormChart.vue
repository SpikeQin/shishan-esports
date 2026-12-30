<script setup>
import {computed} from 'vue'
import {matches} from './state'
const props=defineProps({team:Object,opponent:Object})
const axes=['胜率','近五场胜率','局胜率','近五场局胜率','零封率']
function point(i,r){
 const angle=2*Math.PI*i/5
 return [180+Math.sin(angle)*r,130-Math.cos(angle)*r]
}
const ring=scale=>axes.map((_,i)=>point(i,scale*82)).join(' ')
const series=computed(()=>[props.team,props.opponent].filter(Boolean).map(t=>{
 const all=matches.value.filter(m=>m.status==='FINISHED'&&[m.team_a,m.team_b].includes(t.id)).sort((a,b)=>a.finished_at.localeCompare(b.finished_at)||a.id-b.id)
 const wins=rows=>rows.filter(m=>m.winner_id===t.id).length/(rows.length||1)
 const gameWins=rows=>rows.reduce((n,m)=>n+Number(m.team_a===t.id?m.sa:m.sb),0)/(rows.reduce((n,m)=>n+Number(m.sa)+Number(m.sb),0)||1)
 const recent=all.slice(-5)
 const values=[wins(all),wins(recent),gameWins(all),gameWins(recent),all.filter(m=>m.winner_id===t.id&&Math.min(m.sa,m.sb)===0).length/(all.length||1)]
 return {team:t,length:all.length,values,radar:values.map((v,i)=>point(i,v*82)).join(' ')}
}))
const colors=['#bcfa39','#7bb9ff']
</script>
<template>
 <div class="formchart">
  <div class="actions"><b v-for="(s,i) in series" :key="s.team.id" :style="{color:colors[i]}">{{s.team.name}} · {{s.length}} 场</b></div>
  <div class="graphs">
   <svg role="img" aria-label="战队实力雷达图" viewBox="0 0 360 254">
    <polygon v-for="r in 4" :key="r" :points="ring(r/4)" stroke="#455160" fill="none"/>
    <g v-for="(name,i) in axes" :key="name">
     <line x1="180" y1="130" :x2="point(i,82)[0]" :y2="point(i,82)[1]" stroke="#455160"/>
     <text :x="point(i,117)[0]" :y="point(i,110)[1]" text-anchor="middle" fill="#e3e8f0" font-size="14">{{name}}</text>
    </g>
    <polygon v-for="(s,i) in series" :key="s.team.id" :points="s.radar" :stroke="colors[i]" :fill="colors[i]" fill-opacity=".13" stroke-width="2.5"/>
   </svg>
   <div><div v-for="(label,k) in axes" :key="label" class="line"><small>{{label}}</small>
    <b v-for="(s,i) in series" :key="s.team.id" :style="{color:colors[i]}">{{s.length?(100*s.values[k]).toFixed(1)+'%':'—'}}</b></div></div>
  </div>
  <small>按已完赛比分计算，含判负补记的局数。零封率为未丢一局的胜场占全部场次的比例。</small>
 </div>
</template>
<style scoped>
.formchart{padding:16px;background:#101419;border-radius:12px;min-width:0}.graphs{display:grid;grid-template-columns:1.35fr 1fr;gap:14px;align-items:center}.graphs .line{gap:5px;padding:6px 0}.graphs small{flex:1}.graphs b{font-size:13px}
.formchart svg{display:block;width:100%;height:auto;min-width:0;max-height:280px}
@media(max-width:650px){.graphs{grid-template-columns:1fr}}
</style>
