<script setup>
import {computed,ref} from 'vue'
import {Shield} from 'lucide-vue-next'
import Recruit from './Recruit.vue'
import Badge from './Badge.vue'
import {ask,openPlayer,openTeam,when,teams,myTeams,mine,me,login,mutate,run,statusLabel,offline,busy,openEvent,events} from './state'
import {games,normalize} from './data'
const group=defineModel('group'),edition=defineModel('edition'),key=defineModel('term')
const name=ref(''),game=ref('LOL')
const choices=computed(()=>events.value.filter(e=>e.count&&(!group.value||e.game===group.value)))
const clubs=computed(()=>teams.value.filter(t=>!t.retired_at&&(!group.value||t.game===group.value)
 &&(!edition.value||t.eventIds?.includes(edition.value))
 &&[t.name,t.tag,...t.players.map(p=>p.nickname)].some(v=>v&&normalize(v).includes(normalize(key.value)))))
async function promote(t,p){
 if(await ask('转让队长','将队长转让给 '+p.nickname+'？已提交的名单和报名负责人保持不变。'))request(t.id+'/captain',{userId:p.user_id})
}
async function retire(t){
 if(await ask('解散战队','解散「'+t.name+'」后所有队员将离队，历史战绩保留。'))request(t.id+'/retire')
}
async function withdraw(e){
 if(await ask('撤回报名','撤回《'+e.name+'》的报名将释放名额，重新提交需再次审核。'))
  run(()=>mutate('arena/entries/'+e.id+'/withdraw',{},'已撤回报名'))
}
function request(path,body={},method){run(()=>mutate('arena/teams/'+path,body,'操作成功',method))}
function create(){run(async()=>{await mutate('arena/teams',{name:name.value,game:game.value},'已创建战队');name.value=''})}
async function remove(team,p){
 if(await ask('移除队员','将 '+p.nickname+' 移出「'+team.name+'」？已报名的名单将保留。'))request(team.id+'/members/'+p.user_id,{},'DELETE')
}
</script>
<template>
 <div class="heading"><h2><Shield/>我的战队</h2></div>
 <div v-if="!me&&!offline" class="panel pad line"><span>登录后可组建战队、处理申请并查看报名进度。</span><button class="accent" @click="login">账号登录</button></div>
 <template v-if="me?.role==='STUDENT'">
  <form class="panel pad actions" @submit.prevent="create">
   <strong>新建战队</strong><select v-model="game"><option v-for="(n,g) in games" :key="g" :value="g">{{n}}</option></select>
   <input required v-model="name" placeholder="输入战队名" maxlength="40"><button class="accent" :disabled="busy">创建战队</button>
  </form>
  <Recruit/>
  <div class="clubgrid">
   <div class="panel pad stack" v-for="t in myTeams" :key="t.id">
    <div class="line"><h3><button class="team-link" @click="openTeam(t.id)"><Badge :game="t.game" :name="t.name" team/>{{t.name}} ↗</button></h3><small>{{games[t.game]}} · {{t.players.length}} 人</small></div>
    <div v-for="p in t.players" :key="p.user_id" class="line"><span>{{p.nickname}}</span><b v-if="p.user_id===t.captain_id" class="lime">队长</b>
     <div class="actions" v-else-if="me.id===t.captain_id||me.id===p.user_id">
      <button v-if="me.id===t.captain_id" @click="promote(t,p)">转让队长</button>
      <button @click="remove(t,p)">{{me.id===p.user_id?'离队':'移出'}}</button>
     </div>
    </div>
    <button v-if="me.id===t.captain_id" class="red" @click="retire(t)">解散战队</button>
   </div>
   <div class="panel pad stack" id="entries" v-if="mine.entries.length"><h3>报名记录</h3><div class="line" v-for="e in mine.entries" :key="e.id"><button class="team-link" :disabled="e.status==='CANCELLED'" @click="openEvent({id:e.event_id})">{{e.name}} · {{e.team_name}} {{e.status==='CANCELLED'?'':'↗'}}</button><small>{{when(e.submitted_at)}} 提交 · {{statusLabel[e.status]}} {{e.reason}}</small>
    <button v-if="e.withdrawable" class="outline" @click="withdraw(e)">撤回报名</button>
   </div></div>
  </div>
  <div v-if="mine.requests.length" class="panel pad stack"><h3>入队申请</h3>
   <div class="line" v-for="r in mine.requests" :key="r.team_id+r.user_id"><span>{{r.nickname}} 申请加入 {{r.team_name}}</span>
    <div class="actions"><button class="accent" @click="request(r.team_id+'/members/'+r.user_id,{approve:true})">同意</button>
     <button class="outline" @click="request(r.team_id+'/members/'+r.user_id,{approve:false})">拒绝</button></div>
   </div>
  </div>
 </template>
 <div class="heading"><h2>战队名录</h2><small>{{clubs.length}} 支战队</small></div>
 <div class="actions">
  <select aria-label="战队游戏" v-model="group" @change="edition=''"><option value="">全部游戏</option><option v-for="(n,g) in games" :key="g" :value="g">{{n}}</option></select>
  <select aria-label="参赛赛事" v-model="edition"><option value="">全部赛事</option><option v-for="e in choices" :key="e.id" :value="e.id">{{e.name}}</option></select>
  <input v-model="key" aria-label="搜索战队或选手" placeholder="搜索战队或选手" type="search">
 </div>
 <div class="clubgrid">
  <div class="club panel" v-for="t in clubs" :key="t.id">
   <div class="line"><h3><button class="team-link club-detail" @click="openTeam(t.id)"><Badge :game="t.game" :name="t.name" team/><span>{{t.name}} ↗</span></button></h3><small>{{games[t.game]}}</small></div>
   <div class="actions"><button v-for="p in t.players" :key="p.user_id" class="player identity" @click="openPlayer(p)"><Badge :name="p.nickname"/><span>{{p.nickname}}</span></button></div>
   <button v-if="!me&&!offline&&t.recruiting" class="outline" @click="login">登录后申请入队</button>
   <template v-if="me?.role==='STUDENT'">
    <small v-if="myTeams.some(x=>x.id===t.id)" class="lime">已加入</small>
    <small v-else-if="mine.applied.some(x=>x.team_id===t.id&&x.status==='PENDING')">申请待审核</small>
    <button v-else-if="t.recruiting" class="outline" @click="request(t.id+'/join')">申请加入</button>
   </template>
  </div>
 </div>
 <p v-if="!clubs.length" class="empty" role="status">未找到匹配的战队或选手</p>
</template>
