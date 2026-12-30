<script setup>
import {ChevronRight,Gamepad,Users,Star,CalendarDays,Sparkles,Crosshair,Crown,Target,Trophy} from 'lucide-vue-next'
import {games,formatStart,cardTitle} from './data'
import {offline,recommendDown,personal,me,modal,explanation,cover,entryLabel,occupied,eventMatches,saved,toggle,openEvent} from './state'
defineProps({list:Array,forMe:Boolean,staleEvent:Function})
const icon = {LOL:Trophy, VAL:Crosshair, HOK:Crown, CS2:Target}
function explain(id){
  explanation.value=personal.value.find(p=>p.id===id)
  if(explanation.value)modal.value='why'
}
</script>
<template>
    <div class="cards" :class="{three:forMe}">
      <article v-for="e in list" :key="e.id">
        <button class="card" @click="openEvent(e)">
          <div class="art"><img :src="cover(e)" loading="lazy" decoding="async" alt="">
            <span class="tag" :class="{live:e.state==='进行中'&&!staleEvent(e),pending:e.state==='报名中'}"><i></i>{{staleEvent(e)?'赛程待确认':entryLabel(e)}}</span>
            <strong><component :is="icon[e.game] || Gamepad"/>{{games[e.game]||e.game}}</strong>
          </div>
          <div class="details">
           <h3 :title="e.name">{{cardTitle(e.name)}}</h3>
           <div class="stats">
            <span><CalendarDays/>{{formatStart(e)}}</span>
            <span v-if="e.state==='已结束'"><Users/>{{e.count}} 队 · {{eventMatches(e.id).length}} 场</span>
            <span v-else><Users/>{{occupied(e)}}/{{e.capacity}} 支战队</span>
           </div>
          </div>
        </button>
        <button v-if="!offline&&!recommendDown" class="save" :class="{saved:saved.includes(e.id)}" :aria-pressed="saved.includes(e.id)" :aria-label="(saved.includes(e.id)?'取消收藏':'收藏')+e.name" @click="toggle(e.id)"><Star :fill="saved.includes(e.id)?'currentColor':'none'"/></button>
        <button class="reason" v-if="forMe&&me&&!recommendDown" @click="explain(e.id)" :aria-label="'查看推荐依据 '+e.name"><Sparkles/><span>推荐理由</span><ChevronRight/></button>
      </article>
    </div>
</template>
