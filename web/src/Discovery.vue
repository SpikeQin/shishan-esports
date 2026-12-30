<script setup>
import {computed,ref} from 'vue'
import {teams,events,saved,preferences,filters,savePrefs,react,openTeam,modal,personal} from './state'
import {games,normalize} from './data'
import Badge from './Badge.vue'
defineProps({edit:Boolean})
const draft=ref(JSON.parse(JSON.stringify(preferences.value)))
const search=ref('')
const pool=computed(()=>teams.value.filter(t=>!t.retired_at))
const players=computed(()=>[...new Map(pool.value.flatMap(t=>t.players.map(p=>[p.user_id,p]))).values()])
const hit=s=>normalize(s).includes(normalize(search.value))
const score=t=>Number(preferences.value.games.includes(t.game))*6+Number(t.players.some(p=>preferences.value.players.includes(p.user_id)))*12
 +t.eventIds.reduce((v,id)=>v+(saved.value.includes(id)?5:personal.value.some(i=>i.id===id)?2:0),0)
const clubs=computed(()=>pool.value.filter(t=>!preferences.value.teams.includes(t.id)).sort((a,b)=>score(b)-score(a)).slice(0,4))
</script>
<template>
 <div v-if="edit" class="stack pad">
  <h2>兴趣偏好</h2>
  <small>选择游戏、战队和选手，更新首页推荐。</small>
  <div class="actions"><label v-for="(label,id) in games" :key="id" class="pick"><input type="checkbox" :value="id" v-model="draft.games">{{label}}</label></div>
  <input v-model="search" type="search" placeholder="查找想关注的战队或选手">
  <b>战队 · {{draft.teams.length}}</b>
  <div class="actions pool"><label v-for="t in pool.filter(t=>hit(t.name)||hit(t.tag||''))" :key="t.id" class="pick"><input type="checkbox" :value="t.id" v-model="draft.teams"><Badge team :name="t.name" :game="t.game"/>{{t.name}}</label></div>
  <b>选手 · {{draft.players.length}}</b>
  <div class="actions pool"><label v-for="p in players.filter(p=>hit(p.nickname))" :key="p.user_id" class="pick"><input type="checkbox" :value="p.user_id" v-model="draft.players">{{p.nickname}}</label></div>
  <div v-for="(kind,id) in filters" :key="id" class="line"><small>{{events.find(e=>e.id===id)?.name}} · {{kind==='LESS'?'减少同类':'不感兴趣'}}</small><button class="lime" @click="react(id,'RESET')">恢复</button></div>
  <button class="accent" @click="savePrefs(draft,true)">保存偏好</button>
 </div>
 <div v-else class="panel pad stack">
  <div class="line"><h3>{{clubs.length?'推荐关注':'关注设置'}}</h3><button class="lime" @click="modal='prefs'">编辑偏好与关注</button></div>
  <div class="actions" v-if="clubs.length"><button v-for="t in clubs" :key="t.id" class="outline identity" @click="openTeam(t.id)"><Badge team :game="t.game" :name="t.name"/>{{t.name}}</button></div>
 </div>
</template>
<style scoped>
.pool{overflow:auto;max-height:155px;gap:7px;align-content:start}
.pick{--crest-size:22px;font-size:13px}
</style>
