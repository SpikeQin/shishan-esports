<script setup>
import {computed,ref,watch,onUnmounted} from 'vue'
import {Monitor} from 'lucide-vue-next'
import {ask,teams,live,modal,refresh,admin,busy,api,run,mutate,toast,statusLabel,when,round} from './state'
import {watchMatch} from './screen'
const props=defineProps({tab:String})
const select=ref(''),edit=ref(null),records=ref([]),reason=ref(''),referee=ref(''),wins=ref([])
const query=ref('')
const events=computed(()=>admin.value.events.filter(e=>['PUBLISHED','FINISHED'].includes(e.status)))
const list=computed(()=>admin.value.matches.filter(m=>m.event_id===(select.value||events.value[0]?.id)))
const clock=ref(Date.now()),impact=ref(null)
const timer=setInterval(()=>clock.value=Date.now(),30000)
onUnmounted(()=>clearInterval(timer))
const teamName=id=>teams.value.find(t=>t.id===id)?.name||'待定'
const alerts=computed(()=>admin.value.matches.filter(m=>!m.stage&&events.value.some(e=>e.id===m.event_id)&&(
 m.status==='READY'&&Date.parse(m.start_at)<clock.value||
 m.status==='LIVE'&&Date.parse(m.last_activity||m.start_at)<clock.value-6*3600000)))
const timeIssue=m=>m.status==='LIVE'?'超过 6 小时未更新':Date.parse(m.start_at)<clock.value-1800000?'签到已截止':'已过计划开赛时间'
function handle(m){run(async()=>{live.value=await api('arena/matches/'+m.id);modal.value='live'})}
watch([wins,edit],()=>impact.value=null,{deep:true})
function preview(){
 const m=edit.value
 const body={version:m.version,reason:reason.value.trim()||'预览',winners:[...wins.value]}
 run(async()=>{
   const data=await api('arena/matches/'+m.id+'/correct/preview',body)
   if(edit.value===m&&body.winners.join()===wins.value.join())impact.value=data
 })
}
const date=ref(''),role=ref('')
const logPage=ref(1),total=ref(0),batch=ref(1)
let generation=0,delay
watch([date,role,query],()=>{
 clearTimeout(delay)
 delay=setTimeout(()=>{logPage.value=1;history().catch(e=>toast(e.message))},260)
})
watch(select,()=>batch.value=1)
onUnmounted(()=>clearTimeout(delay))
async function history(){
 const request=++generation
 const params=new URLSearchParams({page:logPage.value,role:role.value,q:query.value.trim()})
 if(date.value)params.set('date',date.value)
 const data=await api('arena/operations/page?'+params)
 if(request===generation){records.value=data.rows;total.value=data.total}
}
function turn(step){logPage.value+=step;run(history)}
watch(()=>props.tab,tab=>{
 if(tab==='操作记录')history().catch(e=>toast(e.message))
},{immediate:true})
watch(select,()=>edit.value=null)
function open(m,action){
 run(async()=>{
  const data=await api('arena/matches/'+m.id)
  const versions=action==='correct'?await api('arena/matches/'+m.id+'/revisions'):[]
  edit.value={...data,action,versions}
  referee.value=admin.value.refs.find(r=>r.id!==data.referee_id)?.id||''
  reason.value='';wins.value=data.games.map(g=>g.winner_id)
 })
}
async function submit(){
 const m=edit.value
 if(!await ask(m.action==='correct'?'更正比分':'调整裁判','修改将同步到观赛端并记入操作记录。'))return
 run(async()=>{
   const data={version:m.version,reason:reason.value.trim(),...(m.action==='correct'?{winners:wins.value}:{referee:referee.value})}
   await mutate('arena/matches/'+m.id+'/'+m.action,data,'修改已保存')
   edit.value=null
 })
}
</script>
<template>
<div v-if="tab==='操作记录'" class="stack">
 <div class="actions"><input type="date" aria-label="操作日期" v-model="date"><select aria-label="操作人角色" v-model="role"><option value="">全部角色</option><option value="ADMIN">管理员</option><option value="REF">裁判</option><option value="STUDENT">学生</option></select><input v-model="query" placeholder="搜索操作、对象或姓名"><button class="outline" @click="run(history)">刷新记录</button><small>共 {{total}} 条操作</small></div>
 <div class="panel pad" v-for="l in records" :key="l.id">
  <div class="line"><b>{{l.action}} · {{l.target}}</b><small>{{l.actor}}　{{when(l.logged_at)}}</small></div>
  <p>{{l.before_value||'—'}}　→　{{l.after_value||'—'}}</p><small v-if="l.reason">原因　{{l.reason}}</small>
 </div>
 <div class="actions" v-if="total>20"><button :disabled="logPage<=1||busy" @click="turn(-1)">上一页</button><small>{{logPage}} / {{Math.ceil(total/20)}}</small><button :disabled="busy||logPage*20>=total" @click="turn(1)">下一页</button></div>
 <p v-if="!records.length">暂无符合条件的操作记录</p>
</div>
<div v-else class="stack">
 <details class="panel pad">
  <summary>异常赛事处理 · {{alerts.length}} 场待核实</summary>
  <div class="stack" style="margin-top:16px">
   <div class="line" v-for="m in alerts" :key="m.id">
    <span>{{m.name}} · {{when(m.start_at)}}　{{m.a}} vs {{m.b}}</span>
    <small>{{timeIssue(m)}} · {{m.referee}}</small>
    <div class="actions"><button class="outline" @click="handle(m)">核对战报与缺席</button>
    <button class="outline" @click="select=m.event_id;open(m,'referee')">调整执裁</button></div>
   </div>
   <small>请与裁判核实。整项赛事尚未录分时，可在赛事管理中办理延期。</small>
   <button class="lime" @click="run(refresh)">重新检查</button>
  </div>
 </details>
 <div v-if="events.length" class="actions"><label>赛事<select aria-label="选择实况赛事" v-model="select"><option value="">选择赛事</option><option v-for="e in events" :key="e.id" :value="e.id">{{e.name}}</option></select></label></div>
 <div class="actions" v-if="list.length>16"><button :disabled="batch===1" @click="batch--">上页</button><small>{{batch}} / {{Math.ceil(list.length/16)}} · {{list.length}} 场</small><button :disabled="batch*16>=list.length" @click="batch++">下页</button></div>
 <div class="panel pad" v-for="m in list.slice((batch-1)*16,batch*16)" :key="m.id">
  <div class="line">
   <div><b>{{m.name}} · {{round(m)}} #{{m.slot_no}}</b>
    <p>{{m.a||'待晋级'}}　{{m.sa}} : {{m.sb}}　{{m.b||'待晋级'}}　{{statusLabel[m.status]}}</p>
    <small>{{m.stage?m.start_at.slice(0,10)+' · BO'+m.best_of:when(m.start_at)}}　{{m.referee}}</small></div>
   <div class="actions">
    <button class="accent" @click="watchMatch(m.id)"><Monitor/>直播大屏</button>
    <details v-if="m.status!=='FINISHED'||(!m.stage&&!m.forfeit_id&&m.sa+m.sb)" class="match-tools">
     <summary>更多操作</summary>
     <div class="actions">
    <button v-if="m.status!=='FINISHED'" class="outline" @click="open(m,'referee')">更换裁判</button>
    <button v-if="!m.stage && !m.forfeit_id && m.sa+m.sb" class="outline" @click="open(m,'correct')">比分纠错</button>
     </div>
    </details>
   </div>
  </div>
  <form v-if="edit?.id===m.id" class="stack adjust" @submit.prevent="submit">
   <template v-if="edit.action==='referee'">
    <label>新裁判<select v-model="referee" required><option value="">请选择</option><option v-for="r in admin.refs.filter(r=>r.id!==m.referee_id)" :key="r.id" :value="r.id">{{r.nickname}}</option></select></label>
    <small v-if="!referee">如无候选裁判，可在用户管理中为其他账号授予裁判角色。</small>
   </template>
   <template v-else>
    <div v-for="v in edit.versions" :key="v.old_version" class="line">
     <small>版本 {{v.old_version}} · {{when(v.revised_at)}} · {{v.nickname}}　{{v.reason}}</small>
     <button type="button" class="outline" :disabled="JSON.parse(v.winners).length!==wins.length" @click="wins=JSON.parse(v.winners)">载入原比分</button>
    </div>
    <small>请核对每局胜方。变更比赛胜负将重算积分及晋级结果，已有后续录分或积分结算时会阻止变更。</small>
    <div class="actions">
     <label v-for="(g,i) in edit.games" :key="g.game_no">第 {{g.game_no}} 局胜方<select v-model="wins[i]"><option :value="m.team_a">{{m.a}}</option><option :value="m.team_b">{{m.b}}</option></select></label>
    </div>
    <button class="outline" type="button" :disabled="busy" @click="preview">预览改判影响</button>
    <div class="rules stack" v-if="impact">
     <b>{{impact.sa}} : {{impact.sb}} · {{impact.winner?teamName(impact.winner)+' 胜':'恢复比赛'}}　{{impact.ratingChanged?'重算积分':'积分不变'}}</b>
     <small v-if="impact.finalChanged">冠军归属将同步更新</small>
     <small>后续对阵变动 {{impact.affected.length}} 场</small>
     <small v-for="v in impact.affected" :key="v.id">第 {{v.slot_no}} 场　{{teamName(v.team_a)}} vs {{teamName(v.team_b)}} → {{teamName(v.nextA)}} vs {{teamName(v.nextB)}} · 撤销 {{v.removed}} 条签到</small>
    </div>
   </template>
   <input required maxlength="200" v-model="reason" placeholder="填写修改原因">
   <div class="actions"><button class="accent" :disabled="busy||!reason.trim()">确认修改</button><button type="button" class="outline" @click="edit=null">取消</button></div>
  </form>
 </div>
</div>
</template>
<style scoped>
.match-tools summary{font-size:14px;color:var(--gray);padding:9px 0}
.match-tools .actions{margin-top:5px}
.adjust{margin-top:16px;border-top:1px solid var(--line);padding-top:18px}
.stack,.actions,.actions label{max-width:100%;min-width:0;overflow-wrap:anywhere}
.actions select{max-width:min(74vw,400px)}
</style>
