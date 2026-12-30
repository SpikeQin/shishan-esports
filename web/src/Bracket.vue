<script setup>
import {computed,ref} from 'vue'
import {when,round,statusLabel,isMulti,matchStatus} from './state'
import {Trophy} from 'lucide-vue-next'
import SeriesList from './SeriesList.vue'
import Badge from './Badge.vue'
const props=defineProps({matches:Array,readonly:Boolean})
defineEmits(['open'])
const rounds=computed(()=>{
 const groups=[]
 for(const m of props.matches) (groups[m.round_no-1]??=[]).push(m)
 return groups.map(group=>group.sort((a,b)=>a.slot_no-b.slot_no))
})
const zoom=ref(100)
let drag=null
function start(e){
 if(e.button||e.pointerType!=='mouse')return
 const box=e.currentTarget
 drag={x:e.clientX,y:e.clientY,left:box.scrollLeft,top:box.scrollTop}
}
function move(e){
 if(!drag||!e.buttons)return
 const box=e.currentTarget,dx=drag.x-e.clientX,dy=drag.y-e.clientY
 if(Math.abs(dx)+Math.abs(dy)<5)return
 box.setPointerCapture(e.pointerId)
 box.scrollTo(drag.left+dx,drag.top+dy)
}
function origin(m,side){
 if(isMulti(m))return "等待上轮结算"
 const prev=rounds.value[m.round_no-2]?.[0]
 return prev?round(prev)+' #'+(2*m.slot_no-(side==='a'?1:0))+' 胜者':'待定'
}
</script>
<template>
<SeriesList v-if="matches[0]?.stage" :key="matches[0].event_id" :matches="matches" @open="$emit('open',$event)"/>
<template v-else>
<div class="actions" v-if="!readonly"><small>拖动对阵图</small><button class="outline" aria-label="缩小" :disabled="zoom<=60" @click="zoom-=20">−</button><button @click="zoom=100">{{zoom}}%</button><button class="outline" aria-label="放大" :disabled="zoom>=160" @click="zoom+=20">＋</button></div>
<div class="tree-window" @pointerdown="start" @pointermove="move" @pointerup="drag=null" @pointercancel="drag=null" tabindex="0" aria-label="淘汰赛对阵树">
 <div class="playoffs" :style="{zoom:zoom/100}" :class="{multi:isMulti(matches[0])}">
  <div v-for="(group,i) in rounds" :key="i" class="stage">
   <h4><Trophy v-if="group.length===1" :size="15"/>{{round(group[0])}}</h4>
   <div v-for="m in group" :key="m.id" class="branch">
    <button class="duel" :disabled="readonly" @click="$emit('open',m.id)">
     <small>#{{m.slot_no}} · {{when(m.start_at)}} <span :class="{red:m.status==='LIVE'}">{{!m.start_at?'未排期':matchStatus(m)}}</span></small>
     <strong v-for="side in ['a','b']" :key="side" :class="{lime:m.winner_id&&m.winner_id===m['team_'+side],unknown:!m[side]}">
      <Badge v-if="m[side]" team :game="m.game" :name="m[side]"/>
      <span :title="m[side]">{{m[side]||origin(m,side)}}</span><b>{{m.sa+m.sb?m['s'+side]:'–'}}</b>
     </strong>
     <small>{{m.referee||'待指派裁判'}} <span v-if="!readonly">战报 ↗</span></small>
    </button>
   </div>
  </div>
 </div>
</div>
</template>
</template>
<style scoped>
.tree-window{cursor:grab;user-select:none}.tree-window:active{cursor:grabbing}
.tree-window{overflow-x:auto;max-width:100%;scrollbar-color:#67735a transparent}
.playoffs{display:flex;gap:36px;min-width:max-content;padding:3px 2px 8px}
.stage{display:flex;flex-direction:column;flex:1;min-width:220px}
.stage h4{margin:0;display:flex;align-items:center;gap:7px;color:var(--green);font-size:14px;height:26px}
.branch{position:relative;display:flex;align-items:center;flex:1;padding:8px 0}
.stage:not(:last-child) .branch:after,.stage:not(:first-child) .branch:before{content:"";position:absolute;width:18px;height:50%;border-color:#62725a;border-style:solid;border-width:0;pointer-events:none}
.stage:not(:last-child) .branch:after{left:100%;top:50%;border-top-width:1px;border-right-width:1px;border-radius:0 8px 0 0}
.stage:not(:last-child) .branch:nth-child(odd):after{top:0;border-width:0 1px 1px 0;border-radius:0 0 8px 0}
.stage:not(:first-child) .branch:before{right:100%;top:50%;border-top-width:1px}
.duel{width:100%;min-width:220px;text-align:left;border:1px solid #3d4451;border-radius:11px;background:#1b2029;padding:11px 13px;display:grid;grid-template-columns:minmax(0,1fr);justify-content:stretch;gap:6px}
.duel:disabled{opacity:1;cursor:default}
.duel:enabled:hover{border-color:var(--green);background:#242d30}
.duel strong,.duel small{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px}
.duel strong{--crest-size:20px}
.duel strong>span[title]{margin-right:auto;min-width:0}
.duel small{font-size:12px}
.duel strong span{max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.duel .unknown{color:var(--gray);font-size:13px;font-weight:400}
.multi .branch::before,.multi .branch::after{display:none}.multi .stage{justify-content:flex-start}.multi .branch{flex:0}.tree-window{max-height:65vh;overflow:auto}.stage h4{position:sticky;top:0;background:#171b21;z-index:1}
</style>
