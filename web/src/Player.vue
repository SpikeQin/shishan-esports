<script setup>
import {computed} from 'vue'
import {profile as focus,events,teams,matches,preferences,follow,openTeam,matchDate,round,offline} from './state'
import Badge from './Badge.vue'
const props=defineProps({player:Object})
const profile=computed(()=>props.player||focus.value)
const uid=computed(()=>profile.value.user_id)
const clubs=computed(()=>teams.value.filter(t=>t.players.some(p=>p.user_id===uid.value)))
const entries=computed(()=>teams.value.flatMap(t=>t.roster.filter(p=>p.user_id===uid.value).map(p=>({t,p,e:events.value.find(e=>e.id===p.event_id)}))).filter(r=>r.e))
const records=computed(()=>matches.value.filter(m=>m.status==='FINISHED'&&entries.value.some(r=>r.e.id===m.event_id&&[m.team_a,m.team_b].includes(r.t.id))))
defineEmits(['report'])
</script>
<template>
 <div class="pad stack">
  <small>选手档案　/　PLAYER</small>
  <h2><Badge :name="profile.nickname"/>{{profile.nickname}}</h2>
  <div class="actions"><button class="outline" v-for="t in clubs" :key="t.id" @click="openTeam(t.id)">{{t.name}} ↗</button>
   <button v-if="!offline" class="accent" @click="follow('players',uid)">{{preferences?.players.includes(uid)?'已关注选手':'关注选手'}}</button></div>
  <h3>参赛经历 · {{entries.length}}</h3>
  <small>按报名快照展示战队战绩。名单包含替补时，不代表个人实际出场。</small>
  <div v-for="{t,p,e} in entries" :key="e.id" class="line"><b>{{e.name}}</b><small>{{t.name}} · {{p.nickname}} <strong v-if="e.champion===t.id" class="lime">冠军</strong></small></div>
  <h3>所在战队的完赛记录 · {{records.length}}</h3>
  <button v-for="m in records" :key="m.id" class="line" @click="$emit('report',m.id)"><small>{{matchDate(m)}} · {{round(m)}}</small><b>{{m.a}}　{{m.sa}} : {{m.sb}}　{{m.b}} ↗</b></button>
 </div>
</template>
<style scoped>h2 .id-badge{width:54px;height:54px;font-size:26px}</style>
