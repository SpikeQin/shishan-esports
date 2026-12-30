<script setup>
import {reactive} from 'vue'
import Artwork from './Artwork.vue'
import {mutate,run} from './state'
const props=defineProps({event:Object})
const e=props.event
const data=reactive({rules:e.rules||'',prizes:e.prizes||'',bulletin:e.bulletin||''})
</script>
<template>
 <div class="actions">
  <details><summary class="lime">赛事资料与封面</summary>
   <form class="stack" @submit.prevent="run(()=>mutate('arena/events/'+e.id+'/info',data,'已保存赛事资料','PUT'))">
    <Artwork kind="event" :id="e.id"/>
    <label>规则说明<textarea maxlength="800" v-model="data.rules"/></label>
    <label>奖金与奖品<input maxlength="240" v-model="data.prizes"></label>
    <label>赛事公告<textarea maxlength="600" v-model="data.bulletin"/></label>
    <button class="accent">保存资料</button>
   </form>
  </details>
 </div>
</template>
<style scoped>details{flex:auto;min-width:0;max-width:100%}form{margin-block:12px}</style>
