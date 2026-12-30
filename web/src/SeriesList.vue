<script setup>
import {computed,ref,watch} from 'vue'
import {ChevronRight,ChevronLeft} from 'lucide-vue-next'
import {teams} from './state'
import {normalize} from './data'
import Badge from './Badge.vue'
const props=defineProps({matches:Array})
defineEmits(['open'])
const stage=ref(''),query=ref(''),page=ref(0),limit=8
const tags=computed(()=>new Map(teams.value.map(t=>[t.id,t.tag||''])))
const ordered=computed(()=>[...props.matches].sort((a,b)=>b.start_at.localeCompare(a.start_at)||b.id-a.id))
const stages=computed(()=>[...new Set(ordered.value.map(m=>m.stage))].reverse())
const rows=computed(()=>ordered.value.filter(m=>
 (!stage.value||stage.value===m.stage)&&[m.a,m.b,m.round_label,tags.value.get(m.team_a),tags.value.get(m.team_b)]
 .some(n=>n&&normalize(n).includes(normalize(query.value)))))
const pages=computed(()=>Math.ceil(rows.value.length/limit))
watch([stage,query],()=>page.value=0)
</script>
<template>
 <div class="series">
  <div class="choose">
   <select aria-label="赛事阶段" v-model="stage">
    <option value="">全部阶段</option>
    <option v-for="s in stages" :key="s">{{s}}</option>
   </select>
   <input type="search" v-model="query" placeholder="搜索战队、简称或轮次" aria-label="筛选对局">
   <small>{{rows.length}} 场对局</small>
  </div>
  <p v-if="!rows.length">未找到匹配的对局</p>
  <button v-for="m in rows.slice(page*limit,(page+1)*limit)" :key="m.id" class="series-row" @click="$emit('open',m.id)">
   <small>{{m.start_at.slice(5,10).replace('-','.')}}　{{m.stage}} · {{m.round_label}}　BO{{m.best_of}}</small>
   <strong :class="{won:m.winner_id===m.team_a}">{{m.a}}<Badge team :game="m.game" :name="m.a"/></strong>
   <b>{{m.sa}} : {{m.sb}}</b>
   <strong :class="{won:m.winner_id===m.team_b}"><Badge team :game="m.game" :name="m.b"/>{{m.b}}</strong>
   <ChevronRight :size="16"/>
  </button>
  <div v-if="pages>1" class="turn">
   <button class="outline" aria-label="上一页对局" :disabled="!page" @click="page--"><ChevronLeft :size="17"/></button>
   <span>{{page+1}} / {{pages}}</span>
   <button class="outline" aria-label="下一页对局" :disabled="page+1>=pages" @click="page++"><ChevronRight :size="17"/></button>
  </div>
 </div>
</template>
<style scoped>
.series{min-width:0;font-size:14px;color:#e6ebf4;text-align:left}
.choose,.turn{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 14px}
.choose input,.choose select{box-sizing:border-box;min-width:0;max-width:100%;padding:10px;border:1px solid #343a45;border-radius:8px;background:#101319;color:#eef0f5;font:inherit}
.choose input{flex:1 1 180px}
.choose small{white-space:nowrap;color:#aab1bf}
.series-row{display:grid;grid-template-columns:210px minmax(0,1fr) 56px minmax(0,1fr) 16px;gap:9px;width:100%;align-items:center;padding:15px 10px;border-top:1px solid #30353e;text-align:left}
.series-row:hover{background:#ffffff08}
.series-row small,.series-row svg{color:#aab1bf;font-size:12px}
.series-row strong{line-height:1.45;overflow-wrap:anywhere;display:flex;align-items:center;gap:9px;--crest-size:25px}
.series-row strong:first-of-type{text-align:right;justify-content:flex-end}
.series-row b{font-size:18px;white-space:nowrap;text-align:center;font-variant-numeric:tabular-nums}
.won{color:var(--green)}
.turn{justify-content:center;margin:14px 0 0}
.turn button{display:flex;align-items:center;justify-content:center;padding:0 12px}
@media(max-width:820px){
 .series-row strong{--crest-size:19px;gap:6px}
 .series-row{grid-template-columns:minmax(0,1fr) 52px minmax(0,1fr) 14px;padding:12px 0;gap:6px}
 .series-row small{grid-column:1/-1}
 .series-row strong,.series-row b{font-size:14px}
}
</style>
