<script setup>
import {ref,computed,watch,onMounted} from 'vue'
import {myTeams,mine,me,teams,api,mutate,run,openTeam,busy,when} from './state'
import {games,normalize} from './data'
const levels=['入门','熟练','进阶','高手','竞技']
const times=['不限','工作日晚','周末','白天']
const directory=ref({cards:[],posts:[],invites:[]}),error=ref('')
const captain=computed(()=>myTeams.value.filter(t=>t.captain_id===me.value?.id))
const selected=ref(''),club=computed(()=>captain.value.find(t=>t.id===selected.value))
const team=id=>teams.value.find(t=>t.id===id)
const inviting=computed(()=>directory.value.invites.filter(i=>i.user_id===me.value?.id))
const card=computed(()=>directory.value.cards.find(c=>c.id===me.value?.id))
const post=computed(()=>directory.value.posts.find(p=>p.team_id===selected.value))
function draft(item){
 return {game:item?.game||'LOL',role:item?.specialty||item?.need||'不限',level:item?.level||3,time:item?.available||'不限',bio:item?.bio||item?.description||'',visible:item?.team_id?true:!!item?.visible}
}
const talent=ref(draft()),offer=ref(draft())
watch([selected,post],()=>offer.value=draft(post.value))
async function reload(){
 try{
  directory.value=await api('arena/recruiting')
  if(!club.value)selected.value=captain.value[0]?.id||''
  talent.value=draft(card.value);offer.value=draft(post.value);error.value=''
 }catch(e){error.value=e.message}
}
onMounted(reload)
watch(()=>captain.value.map(t=>t.id).join(','),()=>{if(!club.value)selected.value=captain.value[0]?.id||''})
function send(url,body,success,method='POST'){
 run(async()=>{await mutate('arena/'+url,body,success,method);await reload()})
}
// Rank by the two constraints players can act on, keeping ties in the server's order.
function fit(c,p){
 const role=p.need==='不限'||c.specialty==='不限'||normalize(c.specialty)===normalize(p.need)
 const time=c.available==='不限'||p.available==='不限'||p.available===c.available
 return Number(role)+Number(time)
}
const recommended=computed(()=>directory.value.posts.filter(p=>team(p.team_id)?.game===card.value?.game&&!myTeams.value.some(t=>t.id===p.team_id))
 .sort((a,b)=>fit(card.value,b)-fit(card.value,a)))
const candidates=computed(()=>{
 const rows=directory.value.cards.filter(c=>c.visible&&c.game===club.value?.game&&!club.value.players.some(p=>p.user_id===c.id))
 if(post.value)rows.sort((a,b)=>fit(b,post.value)-fit(a,post.value))
 return rows.map(c=>({...c,invited:directory.value.invites.some(i=>i.team_id===selected.value&&i.user_id===c.id)}))
})
</script>
<template>
 <details class="panel pad recruit" :open="!!inviting.length">
  <summary>组队招募　<small>{{inviting.length?inviting.length+' 个邀请':'名片与邀请'}}</small></summary>
  <div class="stack">
   <button class="lime" @click="reload">{{error||'刷新招募信息'}} ↻</button>
   <div v-for="i in inviting" :key="i.team_id" class="line"><b>{{team(i.team_id)?.name}} 邀请你加入</b><small>{{when(i.sent_at)}}</small>
    <div class="actions"><button v-for="accept in [true,false]" :key="String(accept)" :disabled="busy" class="outline" @click="send('teams/'+i.team_id+'/answer',{accept},accept?'已加入战队':'已婉拒')">{{accept?'接受邀请':'婉拒'}}</button></div></div>
   <div class="columns">
    <form v-for="(f,i) in (club?[talent,offer]:[talent])" :key="i" class="stack" @submit.prevent="i?send('teams/'+selected+'/recruit',offer,offer.visible?'招募已发布':'已停止招募','PUT'):send('player-card',talent,'名片已保存','PUT')">
     <h3>{{i?'队长招募':'我的选手名片'}}</h3>
     <select v-if="i" aria-label="招募战队" v-model="selected"><option v-for="t in captain" :key="t.id" :value="t.id">{{t.name}}</option></select>
     <select v-else aria-label="名片游戏" v-model="f.game"><option v-for="(name,g) in games" :key="g" :value="g">{{name}}</option></select>
     <label>{{i?'空缺位置':'擅长位置'}}<input v-model.trim="f.role" maxlength="40" required></label>
     <label>可用时间<select v-model="f.time"><option v-for="t in times" :key="t">{{t}}</option></select></label>
     <details class="extra">
      <summary>{{i?'水平与招募说明':'水平与个人简介'}} · 选填</summary>
      <div class="stack">
       <select :aria-label="i?'招募水平':'个人水平'" v-model="f.level"><option v-for="(name,k) in levels" :key="k" :value="k+1">{{name}}</option></select>
       <input :placeholder="i?'招募说明':'个人简介'" maxlength="180" v-model="f.bio">
      </div>
     </details>
     <label class="actions"><input type="checkbox" v-model="f.visible">{{i?'发布招募需求':'公开给登录学生并接受邀请'}}</label>
     <button class="accent" :disabled="busy">{{i?'保存招募':'保存名片'}}</button>
    </form>
   </div>
   <small>同一游戏内，优先展示位置和时间合适的战队或选手。</small>
   <h3>适合我的战队 · {{recommended.length}}</h3>
   <p v-if="!recommended.length">{{card?'当前项目暂无匹配的招募。':'保存名片即可匹配，未公开也能查看结果。'}}</p>
   <div v-for="p in recommended" :key="p.team_id" class="line">
    <button @click="openTeam(p.team_id)">{{team(p.team_id).name}} ↗　{{p.need}} · {{p.available}} · {{levels[p.level-1]}}</button>
    <span v-if="p.description">{{p.description}}</span>
    <small v-if="mine.applied.some(m=>m.team_id===p.team_id&&m.status==='PENDING')">已申请</small>
    <button v-else class="outline" :disabled="busy" @click="send('teams/'+p.team_id+'/join',{},'申请已发送')">申请入队</button>
   </div>
   <h3 v-if="club">可邀请选手 · {{candidates.length}}</h3>
   <div v-for="c in candidates" :key="c.id" class="line">
    <b>{{c.nickname}} · {{c.specialty}} · {{c.available}} · {{levels[c.level-1]}}</b>
    <span v-if="c.bio">{{c.bio}}</span>
    <button class="outline" :disabled="busy||c.invited" @click="send('teams/'+selected+'/invite',{userId:c.id},'已发出邀请')">{{c.invited?'已邀请':'邀请入队'}}</button>
   </div>
  </div>
 </details>
</template>
<style scoped>
.extra summary{font-size:14px;color:var(--gray)}.extra .stack{margin-top:10px}.recruit form label:not(.actions){display:grid;gap:6px}
.recruit{margin:16px 0;overflow-wrap:anywhere}.recruit summary{cursor:pointer;font-weight:bold}.recruit>.stack{margin-top:15px}.recruit .columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:18px}
.recruit form{background:#101419;padding:16px;border-radius:12px;min-width:0}.recruit input,.recruit select{min-width:0;max-width:100%}.recruit form label.actions{display:flex;gap:6px}.recruit input[type=checkbox]{width:17px;accent-color:var(--green)}
</style>
