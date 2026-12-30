<script setup>
import {computed,ref} from 'vue'
import {hasHan,teamMark} from './data'
import {teams} from './state'
import names from './crests.json'
const files=import.meta.glob('./crests/*.webp',{eager:true,query:'?url&no-inline',import:'default'})
const props=defineProps({name:String,game:String,team:Boolean})
const failed=ref('')
const key=computed(()=>props.team&&names[props.game]?.[props.name])
const src=computed(()=>{
 const custom=props.team&&teams.value.find(t=>t.name===props.name&&t.game===props.game&&t.crest)
 if(custom)return window.SS_ASSETS?.['team:'+custom.id]||'/api/arena/art/team/'+custom.id+'?v='+custom.crest
 const url=key.value&&files['./crests/crest-'+key.value+'.webp']
 return url&&(window.SS_ASSETS?.[url.split('/').at(-1)]||url)
})
const mark=computed(()=>{
 const name=props.name?.trim()||'?'
 return props.team?teamMark(name):Array.from(name)[0].toUpperCase()
})
const tone=computed(()=>[86,169,231,270,32,193][Array.from(props.name||'').reduce((s,c)=>(s*31+c.codePointAt(0))%997,0)%6])
</script>
<template>
 <img v-if="src&&src!==failed" :key="key" :src="src" class="team-logo" :data-crest="key"
  alt="" aria-hidden="true" draggable="false" @error="failed=src">
 <span v-else class="id-badge" aria-hidden="true" :class="{shield:team,han:team&&hasHan(mark)}" :style="{'--hue':tone}">{{mark}}</span>
</template>
<style scoped>
.team-logo{display:block;flex:none;object-fit:contain;object-position:center;width:var(--crest-size,42px);height:var(--crest-size,42px)}
.team-logo[data-crest="cs2-tdu"]{filter:drop-shadow(0 0 1px #d4bbff)}
.id-badge{display:inline-grid;place-items:center;width:25px;height:25px;border-radius:50%;background:linear-gradient(145deg,hsl(var(--hue) 75% 72%),hsl(var(--hue) 65% 43%));color:#0a0d11;font-size:13px;font-weight:900;flex-shrink:0;text-transform:uppercase}
.shield{display:inline-flex;align-items:center;justify-content:center;text-align:center;white-space:nowrap;overflow-wrap:normal;width:40px;height:42px;border-radius:0;clip-path:polygon(50% 0,98% 16%,89% 76%,50% 100%,11% 76%,2% 16%);font:italic 900 15px/1 Arial,sans-serif;letter-spacing:-.07em;background:linear-gradient(135deg,hsl(var(--hue) 86% 68%) 46%,hsl(var(--hue) 78% 58%) 47%,hsl(var(--hue) 65% 81%))}
.shield{width:var(--crest-size,42px);height:var(--crest-size,42px);font-size:calc(var(--crest-size,42px) * .35)}
.shield.han{font:normal 800 calc(var(--crest-size,42px) * .31)/1 "Microsoft YaHei","PingFang SC",sans-serif;letter-spacing:0}
</style>
