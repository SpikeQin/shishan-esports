<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import {fragment,screenId} from './screen'
import { systemName } from './brand.js'
const Screen=defineAsyncComponent(()=>import('./Screen.vue'))
import { Search, ChevronDown, ChevronRight, ChevronLeft, ArrowRight, Gamepad2, Users, CalendarDays, Trophy, ChartNoAxesCombined, Swords, Sparkles, Clock3, Bookmark, Flame, Medal } from 'lucide-vue-next'
import Badge from './Badge.vue'
import { games, formatStart, normalize, cardTitle } from './data'
import {
  api, confirmation, asset, avatar, busy, cover, error, events, go, hotIds,
  init, syncSession, isAdmin, isRef, live, login, logout, matchStatus, matches, me, modal,
  myTeams, notice, occupied, offline, openEvent, openPlayer, openTeam, page, personal, preferences,
  ranking, recommendDown, refreshRecommendations, eventMatches, round, run, saved, signed, teams, toast, when,
  winRate
} from './state'
import Details from './Details.vue'
const MySpace=defineAsyncComponent(()=>import('./MySpace.vue'))
import EventCards from './EventCards.vue'
import Notifications from './Notifications.vue'
const Admin=defineAsyncComponent(()=>import('./Admin.vue'))
import Clubs from './Clubs.vue'
import ConfirmBox from './ConfirmBox.vue'
import Dialogs from './Dialogs.vue'
import './portal.css'
const pages = ['首页','赛事中心','我的战队','积分榜','我的收藏','赛事管理','执裁工作台','详情','个人中心']
watch([page, screenId], ([index, matchId]) => {
  const title = !offline && matchId ? '赛事大屏' : pages[index]
  document.title = title ? `${title} · ${systemName}` : systemName
}, { immediate: true })
const menu=ref(''), slide=ref(0), forMe=ref(false),rankGame=ref('LOL')
const date=ref('')
const term=ref(''),game=ref('全部'),status=ref('全部'),searchBox=ref(null)
const now=ref(Date.now())
const dateKey=time=>new Date(time+8*3600000).toISOString().slice(0,10)
// A scored series can resume later on the same match day. Older scores need confirmation.
const recentLive=m=>m.status==='LIVE'&&Date.parse(m.last_activity||m.start_at)>now.value-6*3600000
const active=m=>m.status==='LIVE'&&!m.winner_id&&(recentLive(m)||
 (m.sa>0||m.sb>0)&&m.last_activity?.slice(0,10)===dateKey(now.value))
const next=m=>m.status==='READY'&&Date.parse(m.start_at)>=now.value
const pending=m=>m.status==='READY'&&!next(m)||m.status==='LIVE'&&!active(m)
const staleEvent=e=>{
 if(e.state==='开赛超时')return true
 if(e.state==='待开赛')return Date.parse(e.startAt)<now.value
 if(e.state!=='进行中')return false
 const fixtures=eventMatches(e.id)
 return fixtures.some(pending)&&!fixtures.some(m=>active(m)||next(m))
}
const catalogState=e=>staleEvent(e)?'赛程待确认':e.state
const catalogOrder=e=>e.state==='已结束'?2:e.state==='待排期'||staleEvent(e)?1:0
const available=computed(()=>events.value.filter(e=>{
 if(e.state==='报名中')return Date.parse(e.deadline)>now.value&&occupied(e)<e.capacity
 if(e.state==='待开赛')return Date.parse(e.startAt)>=now.value
 return e.state==='进行中'&&!staleEvent(e)
}))
const popular=computed(()=>{
 // Check cached IDs against the current schedule. Fill gaps in catalog order.
 const rank=new Map(hotIds.value.map((id,i)=>[id,i]))
 const position=e=>rank.get(e.id)??rank.size
 const ranked=[...available.value].sort((a,b)=>position(a)-position(b))
 // Keep the hottest event from each available state in the first four cards.
 const picks=new Set()
 for(const state of ['进行中','报名中','待开赛']){
   const best=ranked.find(e=>e.state===state)
   if(best)picks.add(best)
 }
 for(const event of ranked){
   if(picks.size===4)break
   picks.add(event)
 }
 return ranked.filter(e=>picks.has(e))
})
const banners=computed(()=>{
 const order=e=>eventMatches(e.id).some(recentLive)?0:e.state==='报名中'?1:2
 const upcoming=available.value.filter(e=>e.state!=='进行中'||eventMatches(e.id).some(m=>recentLive(m)||next(m)))
   .sort((a,b)=>order(a)-order(b)||a.startAt.localeCompare(b.startAt))
 return upcoming.concat(events.value.filter(e=>e.state==='已结束')).slice(0,3)
})
const countdown=computed(()=>{
 if(!hero.value)return ''
 const mins=Math.ceil((Date.parse(hero.value.startAt)-now.value)/60000)
 if(mins<=0)return hero.value.state
 return '距开赛 '+(mins>=1440?Math.floor(mins/1440)+' 天 ':'')+Math.floor(mins%1440/60)+' 时 '+mins%60+' 分'
})
const champions=computed(()=>matches.value.filter(m=>m.status==='FINISHED'&&['决赛','总决赛','重置决赛'].includes(round(m))&&events.value.some(e=>e.id===m.event_id&&e.champion===m.winner_id)).sort((a,b)=>b.finished_at.localeCompare(a.finished_at)))
const ready=ref(false)
const hero=computed(()=>banners.value[slide.value]||banners.value[0])
const schedule=ref('精选'),limit=ref(20)
watch(schedule,()=>limit.value=20)
const timeline=computed(()=>{
 const all=matches.value.filter(m=>m.a&&m.b)
 const day=i=>all.filter(m=>m.start_at?.startsWith(dateKey(now.value+i*86400000)))
 const finished=all.filter(m=>m.status==='FINISHED').sort((a,b)=>b.finished_at.localeCompare(a.finished_at))
 const upcoming=all.filter(m=>active(m)||next(m))
 const mine=new Set([...myTeams.value.map(t=>t.id),...(preferences.value?.teams||[])])
 const groups={'精选':upcoming.length?upcoming:finished,'今天':day(0),'明天':day(1),'近期完赛':finished,'待确认':all.filter(pending)}
 if(me.value)groups['我的赛程']=all.filter(m=>mine.has(m.team_a)||mine.has(m.team_b)||m.referee_id===me.value.id)
 return groups
})
const fixtures=computed(()=>page.value===6?matches.value.filter(m=>m.referee_id===me.value?.id).sort((a,b)=>a.start_at.localeCompare(b.start_at)):(timeline.value[schedule.value]||timeline.value.精选).slice(0,schedule.value==='精选'?5:limit.value))
const feature=computed(()=>fragment.value.match(/^#(event|team|player|match)\/(\d+)$/))
const list=computed(()=>{
  if(page.value===4)return events.value.filter(e=>saved.value.includes(e.id))
  if(page.value===0){
    if(!forMe.value)return popular.value
    if(!me.value||recommendDown.value)return popular.value.slice(0,3)
    return personal.value.map(p=>events.value.find(e=>e.id===p.id)).filter(Boolean).slice(0,3)
  }
  const key=normalize(term.value)
  return events.value.filter(e=>(game.value==='全部'||game.value===e.game)&&(status.value==='全部'||status.value===catalogState(e))
    && (!date.value || e.startAt.slice(0,10)===date.value || eventMatches(e.id).some(m=>m.start_at?.slice(0,10)===date.value))
    && ([e.name,e.game,games[e.game],cardTitle(e.name),cardTitle(e.name,true)].some(name=>normalize(name).includes(key))
      ||teams.value.some(t=>t.eventIds?.includes(e.id)&&[t.name,t.tag,...t.roster.filter(p=>p.event_id===e.id).map(p=>p.nickname)].some(n=>n&&normalize(n).includes(key)))))
    .sort((a,b)=>catalogOrder(a)-catalogOrder(b))
})
const ranks=computed(()=>ranking.value.filter(t=>t.game===rankGame.value))
const results=computed(()=>{
 const key=normalize(term.value)
 if(!key)return []
 const hits=[]
 for(const t of teams.value){
  if(game.value!=='全部'&&t.game!==game.value)continue
  if([t.name,t.tag].some(s=>s&&normalize(s).includes(key)))hits.push({t})
  for(const p of t.players)if(normalize(p.nickname).includes(key))hits.push({t,p})
 }
 return hits.slice(0,8)
})
function open(e){menu.value='';openEvent(e)}
let reportRequest=0
async function report(m){
 menu.value=''
 const ticket=++reportRequest
 try{
   const data=await api('arena/matches/'+m.id)
   if(ticket!==reportRequest||modal.value)return
   live.value=data
   modal.value='live'
 }catch(e){if(ticket===reportRequest)toast(e.message)}
}
function search(){go(1);nextTick(()=>searchBox.value?.focus())}
function turn(step){slide.value=(slide.value+step+banners.value.length)%banners.value.length}
function flip(key){menu.value=menu.value===key?'':key}
const hashes=['#home','#events','#teams','#rank','#saved','#admin','#referee','#details','#me']
const teamGame=ref(''),edition=ref(''),teamTerm=ref('')
const origin=ref(null)
const canOpen=i=>i>=0&&(i<4||[4,8].includes(i)&&me.value||i===5&&isAdmin.value||i===6&&isRef.value)
function back(){
 const id=origin.value?.page
 go(canOpen(id)?id:['team','player'].includes(feature.value?.[1])?2:1)
}
watch(page,(to,from)=>{
 reportRequest++
 menu.value=''
 if(to===7)return
 const restore=from===7&&to===origin.value?.page?origin.value:null
 origin.value=null
 if(restore){
   nextTick(()=>requestAnimationFrame(()=>{
     if(page.value===to)window.scrollTo({top:restore.scroll,behavior:'instant'})
   }))
   return
 }
 forMe.value=false
 game.value=status.value='全部'
 term.value=date.value=teamGame.value=teamTerm.value=edition.value=''
},{flush:'sync'})
let tick,recovery,loading
function retryRecommendation(){
 if(offline||!ready.value||!recommendDown.value||document.hidden||busy.value||screenId.value)return
 refreshRecommendations().catch(()=>{})
}
async function route(){
 if(screenId.value){modal.value='';return}
 const initial=!ready.value
 if(initial){
   loading??=init()
   await loading
   ready.value=true
 }
 const target=fragment.value
 const index=hashes.indexOf(target||'#home')
 if(!initial&&!offline&&[4,5,6,8].includes(index)&&!canOpen(index)){
   try{await syncSession()}catch(e){if(e.status!==401)toast(e.message)}
   if(fragment.value!==target)return
 }
 if(feature.value){
   if(!initial&&page.value!==7)origin.value={page:page.value,scroll:window.scrollY}
   modal.value='';menu.value='';page.value=7;window.scrollTo(0,0)
 }else if(canOpen(index)){
   if(index!==page.value)go(index)
 }else if(page.value===7||index>=0){
   go(0)
   if([4,5,6,8].includes(index)){
    if(me.value)toast('当前账号没有此页面的访问权限')
    else if(!offline)login()
   }
 }
}
watch(page,i=>{
 if(!screenId.value&&i!==7){
  const hash=hashes[i]
  if(location.hash!==hash)history.replaceState(null,'',hash)
  if(fragment.value!==hash)fragment.value=hash
 }
})
watch(()=>me.value?.id,()=>{schedule.value='精选';origin.value=null;reportRequest++})
watch(fragment,route)
onMounted(()=>{if('scrollRestoration' in history)history.scrollRestoration='manual';route();tick=setInterval(()=>now.value=Date.now(),30000);recovery=setInterval(retryRecommendation,15000)})
onUnmounted(()=>{clearInterval(tick);clearInterval(recovery)})
</script>

<template>
<Screen v-if="!offline&&screenId"/>
<div v-else @click="menu=''" @keydown.esc="menu=''">
<header>
  <div class="wrap bar">
    <button class="brand" @click="go(0)"><img :src="asset('mark.svg')" alt="">{{systemName}}</button>
    <nav><button v-for="(p,i) in pages.slice(0,4)" :key="p" @click="go(i)" :class="{active:page===i}">{{p}}</button></nav>
    <div class="tools" @click.stop>
      <button aria-label="搜索赛事" @click="search"><Search/></button>
      <Notifications :open="menu==='news'" @toggle="flip('news')" @match="report" @event="open" @close="menu=''"/>
      <span class="divider"></span>
      <button v-if="!me" class="accent" @click="login">{{offline?'进入站点':'登录'}}</button>
      <button v-else class="account" @click="flip('account')"><img :src="avatar" style="object-fit:cover;border-radius:50%" alt=""><b>{{me.nickname}}</b><ChevronDown :size="15"/></button>
      <aside v-if="menu==='account'">
        <button @click="go(8)"><Users/>个人中心</button>
        <button v-if="isAdmin" @click="go(5)"><ChartNoAxesCombined/>赛事管理与看板</button>
        <button v-if="isRef" @click="go(6)"><Swords/>执裁工作台</button>
        <button :disabled="busy" @click="menu='';run(logout)">退出登录</button>
      </aside>
    </div>
  </div>
</header>
<main class="wrap">
  <div class="loading-shell" role="status" aria-label="正在加载赛事" v-if="!ready"><div></div><div></div></div>
  <template v-if="ready">
  <p v-if="error" class="outage" role="alert">{{error}} <button class="lime" @click="run(recommendDown?refreshRecommendations:init)" :disabled="busy">重试</button></p>
  <Details v-if="page===7&&feature" :key="feature[0]" :kind="feature[1]" :id="feature[2]" :back-label="pages[origin?.page]" @back="back" @report="report"/>
  <section v-if="page===0 && hero" class="hero alt spotlight" :style="{'--cover':'url('+cover(hero)+')'}">
    <div class="hero-copy">
      <div class="flag"><i></i> 焦点赛事 <span>{{countdown}}</span></div>
      <h1 :class="{long:hero.name.length>8}">{{hero.name}}</h1>
      <div class="meta"><span><Gamepad2/>{{games[hero.game]}}</span><span><Users/>5V5</span><span><CalendarDays/>{{formatStart(hero)}} 开赛</span></div>
      <button class="cta" @click="open(hero)">查看赛事 <ArrowRight :size="19"/></button>
    </div>
    <div class="dots"><button v-for="(e,i) in banners" :key="e.id" @click="slide=i" :class="{on:slide===i}" :aria-label="'切换到'+e.name"></button></div>
    <div class="switch" v-if="banners.length>1"><button aria-label="上一场" @click="turn(-1)"><ChevronLeft/></button><button aria-label="下一场" @click="turn(1)"><ChevronRight/></button></div>
  </section>
  <section v-if="[0,1].includes(page)">
    <div class="heading" v-if="page===0">
      <h2><button :class="{muted:forMe}" @click="forMe=false"><Flame class="fire" fill="currentColor"/>热门推荐</button></h2>
      <span class="divider"></span><button class="personal" :class="{chosen:forMe}" @click="forMe=true"><Sparkles/>为你推荐</button>
      <button class="more" @click="go(1)">全部赛事 <ChevronRight/></button>
    </div>
    <div v-else class="heading"><h2>{{pages[page]}}</h2>
      <label v-if="page===1" class="search"><Search/><input ref="searchBox" type="search" v-model="term" placeholder="搜赛事、队名或选手" aria-label="搜索赛事或游戏"></label>
    </div>
    <div v-if="page===1" class="filters">
      <button v-for="g in ['全部',...Object.keys(games)]" :key="g" :class="{selected:g===game}" :aria-pressed="g===game" @click="game=g">{{games[g]||'全部游戏'}}</button>
      <select v-model="status" aria-label="赛事状态"><option value="全部">全部状态</option><option v-for="s in ['报名中','待开赛','进行中','待排期','赛程待确认','已结束']" :key="s">{{s}}</option></select>
      <label class="date-pick">比赛日期 <input type="date" aria-label="比赛日期" v-model="date"></label>
      <button v-if="date" @click="date=''">清除日期</button>
    </div>
    <div v-if="page===1&&results.length" class="actions search-hits">
      <small>战队与选手</small>
      <button class="outline identity" v-for="h in results" :key="h.t.id+'-'+h.p?.user_id" @click="h.p?openPlayer(h.p):openTeam(h.t.id)"><Badge team :game="h.t.game" :name="h.t.name"/>{{h.p?h.p.nickname+' · ':''}}{{h.t.name}}</button>
    </div>
    <EventCards :list="list" :for-me="forMe" :stale-event="staleEvent"/>
    <div v-if="forMe&&me&&!list.length&&!recommendDown" class="empty">没有新的赛事可推荐。<button @click="go(1)">浏览全部赛事</button></div>
    <div v-else-if="!list.length" class="empty"><Bookmark/>暂无符合条件的赛事。<button v-if="page===0" @click="go(1);status='已结束'">查看往期战报</button><button v-else @click="go(1);game=status='全部';date=term=''">浏览全部赛事</button></div>
    <p v-if="forMe&&!me&&!offline" class="hint"><button @click="login">登录后可根据你的浏览和收藏记录推荐赛事 →</button></p>
  </section>

  <section v-if="page===0||page===6">
    <div class="heading"><h2><Swords/>{{page===6?'执裁工作台':'近期赛程'}}</h2><button class="more" @click="go(1)">查看赛事 <ChevronRight/></button></div>
    <div class="filters" v-if="page===0">
      <button v-for="(rows,label) in timeline" :key="label" :class="{selected:schedule===label}" @click="schedule=label">{{label}} <small v-if="label!=='精选'">{{rows.length}}</small></button>
      <small v-if="schedule==='待确认'">开赛时间或比分待裁判确认</small>
    </div>
    <div class="panel">
      <button v-for="m in fixtures" :key="m.id" class="match" @click="report(m)">
        <span><Clock3/>{{when(m.start_at)}}</span><span>{{m.name}} · {{round(m)}}</span>
        <b>{{m.a||'待定'}} <Badge v-if="m.a" team :game="m.game" :name="m.a"/></b><em>{{m.sa+m.sb?m.sa+' : '+m.sb:'VS'}}</em><b><Badge v-if="m.b" team :game="m.game" :name="m.b"/> {{m.b||'待定'}}</b>
        <span :class="{red:m.status==='LIVE'}">{{page===0&&pending(m)?'待确认':matchStatus(m)}}</span><ChevronRight/>
      </button>
      <p class="pad" v-if="!fixtures.length">暂无场次</p>
      <button v-if="page===0&&schedule!=='精选'&&timeline[schedule]?.length>limit" class="pad lime" @click="limit+=20">再显示 20 场 ↓</button>
    </div>
  </section>
  <section v-if="page===0&&champions.length">
   <div class="heading"><h2><Trophy/>冠军荣誉墙</h2><button class="more" @click="go(1);status='已结束'">历届赛事 <ChevronRight/></button></div>
   <div class="honours"><button v-for="m in champions.slice(0,6)" :key="m.id" @click="report(m)">
    <Badge team :game="m.game" :name="m.winner_id===m.team_a?m.a:m.b"/><span><small>{{m.name}}</small><b>{{m.winner_id===m.team_a?m.a:m.b}}</b></span>
    <em>{{Math.max(m.sa,m.sb)}} : {{Math.min(m.sa,m.sb)}}</em><ChevronRight/>
   </button></div>
  </section>
  <Clubs v-if="page===2" v-model:group="teamGame" v-model:edition="edition" v-model:term="teamTerm"/>
  <section v-if="page===3">
    <div class="heading"><h2><Medal/>战队积分榜</h2></div>
    <div class="filters"><button v-for="(name,g) in games" :key="g" :class="{selected:g===rankGame}" @click="rankGame=g">{{name}}</button></div>
    <div class="panel pad ranking-scroll">
    <table><thead><tr><th v-for="i in ['排名','战队','场次','胜场','负场','胜率','积分','最近变动']" :key="i">{{i}}</th></tr></thead>
    <tbody><tr v-for="(t,i) in ranks" :key="t.id"><td>{{i+1}}</td><td><button class="team-link" @click="openTeam(t.id)"><Badge team :name="t.name" :game="t.game"/>{{t.name}}</button></td><td>{{t.played}}</td><td>{{t.wins}}</td><td>{{t.played-t.wins}}</td><td>{{winRate(t)}}</td><td><b>{{t.points}}</b></td><td :class="{lime:t.last_delta>0,red:t.last_delta<0}">{{signed(t.last_delta)}}</td></tr></tbody></table></div>
  </section>
  <Suspense v-if="[4,8].includes(page)&&me">
   <MySpace @report="report">
    <div v-if="recommendDown" class="empty">收藏服务暂不可用，请稍后重试。</div>
    <EventCards v-else-if="list.length" :list="list" :stale-event="staleEvent"/>
    <div v-else class="empty">还没有收藏赛事。<button @click="go(1)">浏览赛事 →</button></div>
   </MySpace>
   <template #fallback><div class="loading-shell" role="status" aria-label="正在加载个人中心"><div></div><div></div></div></template>
  </Suspense>
  <Suspense v-if="page===5&&isAdmin">
   <Admin/>
   <template #fallback><div class="loading-shell" role="status" aria-label="正在加载后台"><div></div><div></div></div></template>
  </Suspense>
  </template>
</main>
<footer class="wrap">{{systemName}} <span>个人全栈项目 · SpikeQin</span></footer>
<Dialogs/>
<ConfirmBox v-if="confirmation"/>
<div class="snack" role="status" v-if="notice&&!modal">{{notice}}</div>
</div>
</template>
<style>
.hero.alt.spotlight{background-position:right 43%;background-size:78% auto}
.hero.alt.spotlight:before{background:linear-gradient(90deg,#0d1116 23%,#0e1116ae 46%,#080b0e0d 80%)}
@media(max-width:780px){.hero.alt.spotlight{background-size:cover}.hero.alt.spotlight:before{background:linear-gradient(90deg,#0c1016ed,#0c101675 67%,transparent)}}
</style>
