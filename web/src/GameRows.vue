<script setup>
import {when} from './state'
defineProps({match:Object})
</script>
<template>
  <div v-for="g in match.games" :key="g.game_no" class="line game-row">
   <span>第 {{g.game_no}} 局 {{g.map_name}}</span>
   <b>{{g.winner_id===match.team_a?match.a:match.b}} 胜</b>
   <small v-if="g.map_name">{{g.rounds_a}} : {{g.rounds_b}}</small>
   <small v-else-if="g.duration">时长 {{g.duration}}</small>
   <small v-else>{{when(g.recorded_at)}}</small>
  </div>
</template>
