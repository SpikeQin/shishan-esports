<script setup>
import { systemName } from './brand.js'
import {subscribe} from './stream'
import {ref,watch,computed,onUnmounted,nextTick} from 'vue'
import GameRows from './GameRows.vue'
import {
  api, ask, busy, events, explanation, isAdmin, isRef, live, logout, matchDate, matchStatus,
  matches, me, mine, modal, notice, offline, openEvent, preferences, profile, react,
  refresh, round, run, signed, toast, when
} from './state'
import Discovery from './Discovery.vue'
import Player from './Player.vue'
import Badge from './Badge.vue'
import {watchMatch,fragment} from './screen'
import {X,Radio} from 'lucide-vue-next'
const dialog=ref(null),signup=ref(false),account=ref(''),password=ref(''),nickname=ref(''),nextPassword=ref('')
const win=ref(''),back=ref(false),connected=ref(false)
const eventName=id=>events.value.find(e=>e.id===id)?.name||'历史赛事'
const full=computed(()=>({player:'player/'+profile.value?.user_id,live:'match/'+live.value?.id}[modal.value]))
const why=computed(()=>{
 const item=explanation.value
 if(!item)return ''
 const related=item.evidence?.[0]?.id
 if(item.reason==='关注的战队或选手参赛')return '你关注的战队或选手将参加这场比赛。'
 if(item.reason==='你偏好的游戏')return '这场比赛属于你在兴趣偏好中选择的游戏。'
 if(item.reason==='近期常看此项目')return '你最近看过或收藏过同一游戏的赛事。'
 if(item.method==='ITEM_CF'||item.reason==='相似用户也在关注')
  return related?'关注过「'+eventName(related)+'」的用户也关注了这场比赛。':'与你兴趣相近的用户也在关注这场比赛。'
 return '这场比赛最近受到较多关注，推荐你看看。'
})
function expand(){
 const path=full.value
 modal.value=''
 location.hash=path
}
function rename(){
 run(async()=>{
  me.value=await api('account/me',{nickname:nickname.value.trim()},'PUT')
  await refresh();modal.value='';await nextTick();toast('个人资料已更新')
 })
}
let unsubscribe,session=0
function stop(){
 session++
 unsubscribe?.()
 unsubscribe=null
 connected.value=false
}
function accept(m){
 const prev=live.value
 if(m.status==='CANCELLED'&&prev?.id===m.id){
  modal.value='';nextTick(()=>toast('赛事已取消 · '+m.reason));refresh().catch(()=>{});return
 }
 if(modal.value!=='live'||prev?.id!==m.id||prev.version>m.version)return
 if(prev.version===m.version&&((prev.team_a&&!m.team_a)||(prev.team_b&&!m.team_b)))return
 live.value=m
 matches.value=matches.value.map(item=>item.id===m.id?m:item)
}
function connect(){
 if(offline||modal.value!=='live'||live.value?.stage)return
 const id=live.value.id
 const ticket=session
 unsubscribe=subscribe('matches/'+id,{
  onState(online){
   connected.value=online
   if(online)api('arena/matches/'+id).then(m=>{if(ticket===session)accept(m)})
    .catch(()=>{if(ticket===session)toast('战报刷新失败')})
  },
  onFrame(m){
   accept(m)
   if(m.status==='FINISHED'&&!busy.value)refresh().catch(()=>{})
  }
 })
}
onUnmounted(stop)
watch(modal,async (value,old)=>{
 stop();notice.value='';password.value='';nextPassword.value='';win.value=''
 if(!value){dialog.value.close();return}
 if(value==='live'){back.value=old==='player';connect()}
 if(value==='profile')nickname.value=me.value.nickname
 if(value==='login'){nickname.value='';signup.value=false}
 await nextTick()
 if(modal.value&&!dialog.value.open)dialog.value.showModal()
 dialog.value.scrollTop=0
})
function auth(){
 run(async()=>{
   if(modal.value==='password'){
     await api('account/password',{previous:password.value,next:nextPassword.value})
     await logout();modal.value='login';return
   }
   me.value=await api('account/'+(signup.value?'register':'login'),{studentNo:account.value.trim(),nickname:nickname.value,password:password.value})
   await refresh()
   modal.value=signup.value&&preferences.value?'prefs':''
   await nextTick();toast('欢迎，'+me.value.nickname)
 })
}
function report(id){run(async()=>{live.value=await api('arena/matches/'+id);modal.value='live'})}
const idempotency=ref(null)
function score(){
 run(async()=>{
   const m=live.value
   const path='arena/matches/'+m.id
   const key=[m.id,m.version,win.value].join('-')
   if(idempotency.value?.key!==key)idempotency.value={key,id:crypto.randomUUID()}
   try{
     accept(await api(path+'/games',{requestId:idempotency.value.id,version:m.version,winnerId:win.value}))
     toast('本局已确认');await refresh()
   }catch(e){accept(await api(path));throw e}
   finally{win.value=''}
 })
}
watch(()=>live.value?.version,()=>{win.value=''})
const playing=computed(()=>mine.value.entries.find(x=>x.event_id===live.value?.event_id&&x.status==='APPROVED'&&[live.value.team_a,live.value.team_b].includes(x.team_id)))
const claim=computed(()=>mine.value.appeals?.find(a=>a.match_id===live.value?.id))
async function action(type,side){
 const match=live.value
 let reason=''
 if(type!=='checkin'){
  reason=await (type==='appeal'
    ?ask('提交申诉','请说明需要复核的比分或判罚。',{reason:'申诉理由',limit:300})
    :ask('判负','判定 '+match[side]+' 负后将直接结算并晋级。',{reason:'判罚依据'}))
  if(!reason||modal.value!=='live'||live.value?.id!==match.id)return
 }
 run(async()=>{
  const url='arena/matches/'+match.id
  await api(url+'/'+type,{reason,teamId:match['team_'+side],version:match.version})
  accept(await api(url));await refresh();toast('处理成功')
 })
}
</script>
<template>
<dialog ref="dialog" @click.self="modal=''" @cancel.prevent="modal=''" :class="{wide:['live','player','prefs'].includes(modal)}">
 <div class="dialog-inner">
 <button class="close" aria-label="关闭" @click="modal=''"><X/></button>
 <div v-if="full&&fragment!=='#'+full" class="actions" style="padding:16px 56px 10px 24px"><button class="lime" @click="expand">打开完整页面 ↗</button></div>
 <Player v-if="modal==='player'" @report="report"/>
 <Discovery edit v-if="modal==='prefs'&&preferences"/>
 <form v-if="modal==='login'||modal==='password'" class="pad stack" @submit.prevent="auth">
   <h2>{{modal==='password'?'修改密码':signup?'注册校园账号':'登录' + systemName}}</h2>
   <label v-if="modal==='login'">学号或账号<input required v-model="account" autocomplete="username" :placeholder="signup?'6 至 20 位数字学号':'请输入账号'"></label>
   <label v-if="signup&&modal==='login'">昵称<input required maxlength="24" v-model="nickname"></label>
   <label>{{modal==='password'?'原密码':'密码'}}<input required v-model="password" type="password" :autocomplete="signup?'new-password':'current-password'" :placeholder="signup?'至少 8 位密码':''"></label>
   <label v-if="modal==='password'">新密码<input required minlength="8" v-model="nextPassword" type="password" autocomplete="new-password"></label>
   <button class="accent" :disabled="busy">{{modal==='password'?'确认修改':signup?'注册并登录':'登录'}}</button>
   <button type="button" v-if="modal==='login'" @click="signup=!signup">{{signup?'已有账号，返回登录':'新同学？使用学号注册'}}</button>
 </form>
 <form v-if="modal==='profile'&&me" class="pad stack" @submit.prevent="rename">
  <h2>个人资料</h2>
  <label>公开昵称<input required v-model="nickname" maxlength="24" placeholder="输入新昵称"></label>
  <small>已提交的报名名单保留原昵称。</small>
  <button class="accent" :disabled="busy||!nickname.trim()">保存资料</button>
 </form>
 <div v-if="modal==='why'&&explanation" class="pad stack explain">
  <h2>为什么推荐这场赛事</h2>
  <h3 class="lime">{{eventName(explanation.id)}}</h3>
  <p class="reason-text">{{why}}</p>
  <div v-if="explanation.parts" class="actions">
   <button class="outline" @click="react(explanation.id,'HIDE')">不感兴趣</button>
   <button class="outline" @click="react(explanation.id,'LESS')">减少此类推荐</button>
  </div>
  <button class="accent" @click="run(()=>openEvent(events.find(e=>e.id===explanation.id)))">查看赛事</button>
 </div>
 <div v-if="modal==='live'&&live" class="pad stack">
  <h2>单场战报</h2>
  <small>{{live.name}} · {{round(live)}} · {{live.stage?matchDate(live):when(live.start_at)}}</small>
  <div class="fixture board"><small><Radio v-if="connected"/> {{matchStatus(live)}} · BO{{live.best_of||3}}<template v-if="live.referee"> · 裁判 {{live.referee}}</template></small>
    <strong><Badge v-if="live.a" team :game="live.game" :name="live.a"/>{{live.a||'待定'}}</strong><b>{{live.sa}} : {{live.sb}}</b><strong><Badge v-if="live.b" team :game="live.game" :name="live.b"/>{{live.b||'待定'}}</strong>
  </div>
  <small v-if="live.venue">场地　{{live.venue}}　·　预留 {{live.hours}} 小时</small>
  <div class="rules" v-if="live.forfeit_id">判负　{{live.forfeit_id===live.team_a?live.a:live.b}} · {{live.forfeit_reason}}（按赛制补齐胜局）</div>
  <div class="actions" v-if="!live.stage&&live.status==='READY'">
   <small v-for="s in ['a','b']" :key="s">{{live[s]}} · {{live.arrivals?.some(a=>a.team_id===live['team_'+s])?'已签到':'未签到'}}</small>
   <small>计划开赛前后 30 分钟内可签到，首局录分后截止。</small>
   <button class="accent" v-if="playing&&!live.arrivals?.some(a=>a.team_id===playing.team_id)" @click="action('checkin')">代表战队签到</button>
  </div>
  <div v-if="playing&&['LIVE','FINISHED'].includes(live.status)" class="actions">
   <small v-if="claim">申诉 · {{claim.ruling||'等待裁决'}}</small><button v-else class="outline" @click="action('appeal')">提交申诉</button>
  </div>
  <details v-if="(isAdmin||(isRef&&live.referee_id===me.id))&&['READY','LIVE'].includes(live.status)">
   <summary>弃权与缺席处理</summary>
   <div class="actions"><button class="outline red" v-for="s in ['a','b']" :key="s" @click="action('forfeit',s)">判 {{live[s]}} 负</button></div>
  </details>
  <button v-if="!offline" class="outline" @click="modal='';watchMatch(live.id)"><Radio/>直播大屏</button>
  <GameRows :match="live"/>
  <div v-for="r in live.rating" :key="r.team_id" class="line"><b>{{r.team_id===live.team_a?live.a:live.b}}</b><span>{{r.rating_before}} → {{r.rating_before+r.delta}} 分</span><strong :class="r.delta>0?'lime':'red'">{{signed(r.delta)}}</strong></div>
  <template v-if="isRef && live.referee_id===me.id && ['LIVE','READY'].includes(live.status)">
    <h3>选择第 {{live.games.length+1}} 局胜方</h3>
    <div class="actions"><button class="outline" :class="{chosen:win===live.team_a}" @click="win=live.team_a">{{live.a}}</button><button class="outline" :class="{chosen:win===live.team_b}" @click="win=live.team_b">{{live.b}}</button></div>
    <button v-if="win" :disabled="busy" class="accent" @click="score">确认 {{win===live.team_a?live.a:live.b}} 获胜，提交后仅管理员可纠错</button>
  </template>
  <button v-if="back" class="outline" @click="modal='player'">返回选手</button>
  <button v-else-if="fragment.startsWith('#event/')||fragment.startsWith('#team/')" class="outline" @click="modal=''">{{fragment.startsWith('#event/')?'返回赛事':'返回战队'}}</button>
 </div>
 <div role="status" v-if="notice" class="feedback">{{notice}}</div>
 </div>
</dialog>
</template>
<style scoped>
.board strong{display:flex;flex-direction:column;align-items:center;align-self:start;gap:10px;--crest-size:clamp(42px,10vw,62px)}
.explain{line-height:1.6;overflow-wrap:anywhere}
</style>
