<script setup>
import {ref,reactive,watch,defineAsyncComponent,computed} from 'vue'
import {
  admin, adminError, api, ask, busy, formats, me, mutate, ranking, refresh, run,
  statusLabel, toast, when
} from './state'
import InfoEditor from './InfoEditor.vue'
const Control=defineAsyncComponent(()=>import('./Control.vue'))
const Monitor=defineAsyncComponent(()=>import('./Monitor.vue'))
const Insights=defineAsyncComponent(()=>import('./Insights.vue'))
const revision=ref(0)
function exportData(){
 run(async()=>{
  await refresh()
  if(!admin.value||adminError.value)throw Error('无法更新数据，请稍后重试')
  const {download}=await import('./exports')
  await download(admin.value,ranking.value)
  toast('已生成含 5 张工作表的赛事数据')
 })
}
async function discard(e){
 const draft=e.status==='DRAFT'
 if(draft){
  if(await ask('删除草稿','删除《'+e.name+'》后无法恢复。'))run(()=>mutate('arena/events/'+e.id,{},'已删除草稿','DELETE'))
  return
 }
 const reason=await ask('取消赛事','《'+e.name+'》将撤下公开赛程并通知参赛成员，操作后无法重新开放。',{reason:'取消原因'})
 if(reason)act('events/'+e.id+'/cancel',{reason},'赛事已取消')
}
import {games} from './data'
import Dashboard from './Dashboard.vue'
const Schedule=defineAsyncComponent(()=>import('./Schedule.vue'))
const evaluation=ref(null),weights=ref(null)
const labels={cf:'协同过滤',affinity:'同类赛事',game:'游戏偏好',following:'关注对象',heat:'热门排名',diversity:'重复项目扣分'}
function configure(){run(async()=>{weights.value=await api('recommend/weights')})}
function saveWeights(){run(async()=>{
 await api('recommend/weights',weights.value,'PUT')
 evaluation.value=null;await refresh();toast('权重已保存，重新评估可查看效果')
})}
const sections={
 '运营概览':['运营概览'],
 '赛事管理':['赛事列表','报名审核','赛程编排','赛事实况','申诉裁决'],
 '推荐分析':['推荐分析'],
 '用户管理':['账号权限'],
 '系统管理':['服务监控','操作记录']
}
const storageKey='ss:admin-tab:'+me.value.id
function savedTab(){
 try{
   const name=sessionStorage.getItem(storageKey)
   if(name==='发布赛事'||Object.values(sections).flat().includes(name))return name
 }catch{}
 return '运营概览'
}
const tab=ref(savedTab()),filter=ref(''),history=ref(false)
watch(tab,name=>{
 try{sessionStorage.setItem(storageKey,name)}catch{}
})
const section=computed(()=>tab.value==='发布赛事'?'赛事管理':Object.keys(sections).find(key=>sections[key].includes(tab.value)))
const selection=ref([]),batchReason=ref(''),rulings=reactive({})
async function batch(approve){
 const ids=selection.value
 if(!ids.length||!await ask(approve?'通过报名':'驳回报名','本次将处理选中的 '+ids.length+' 条报名。'))return
 run(async()=>{await mutate('arena/entries/batch',{ids,approve,reason:batchReason.value},'已完成批量审核');selection.value=[];batchReason.value=''})
}
const form=reactive({format:'SINGLE',bestOf:3,hours:2,rest:0,venue:'',equipment:'',name:'',game:'LOL',capacity:4,deadline:'',start:''})
watch(()=>[form.bestOf,form.game],([n,g])=>form.hours=Math.ceil(n/2)+(['VAL','CS2'].includes(g)&&n>1?1:0))
const extension=reactive({}),reasons=reactive({})
function act(url,body={},msg='操作成功'){run(()=>mutate('arena/'+url,body,msg))}
function create(){
 run(async()=>{await mutate('arena/events',form,'已保存为草稿');tab.value='赛事列表';form.name=''})
}
function extend(e){
 if(!extension[e.id])extension[e.id]={deadline:e.deadline.slice(0,16),start:e.start_at.slice(0,16)}
 else delete extension[e.id]
}
async function change(user,enabled){
 if(user.enabled&&!enabled&&!await ask('停用账号','停用后，'+user.nickname+' 将无法登录。'))return
 run(async()=>{await mutate('account/users/'+user.id,{enabled,role:user.role},'账号状态已更新','PUT')})
}
function evaluate(){run(async()=>{evaluation.value=await api('recommend/evaluation')})}
const rateOf=n=>(n*100).toFixed(1)+'%'
function rate(n){return (100*n/evaluation.value.samples).toFixed(1)+'%'}
function train(){run(async()=>{const data=await api('recommend/train',{});evaluation.value=null;revision.value++;toast('已训练 '+data.pairs+' 组赛事相似度')})}
</script>
<template>
 <div class="heading"><h2>管理后台</h2><button class="more" @click="run(refresh);revision++">刷新数据</button><button class="outline" :disabled="busy||!admin" @click="exportData">导出 Excel</button></div>
 <div class="admin-frame">
  <div class="filters admin-nav" aria-label="后台主菜单">
   <button v-for="(items,name) in sections" :key="name" :class="{selected:section===name}" :aria-pressed="section===name" @click="tab=items[0]">{{name}}</button>
  </div>
  <div class="admin-content">
   <div v-if="sections[section].length>1" class="admin-sub" :aria-label="section">
    <button v-for="name in sections[section]" :key="name" :class="{lime:tab===name}" :aria-pressed="tab===name" @click="tab=name">{{name}}</button>
    <button class="accent" v-if="tab==='赛事列表'" @click="tab='发布赛事'">发布赛事</button>
   </div>
 <p v-if="adminError" role="alert">{{adminError}}</p>
 <div v-else-if="!admin" class="loading-shell" role="status" aria-label="正在加载管理数据"><div></div><div></div></div>
 <template v-if="admin">
  <Dashboard v-if="tab==='运营概览'"/>
  <div v-else-if="tab==='推荐分析'" class="stack">
   <div class="line panel pad"><span>个性化推荐 · 全站数据 · 每日 02:00 更新</span><div class="actions"><button class="outline" @click="configure">推荐权重</button><button class="outline" @click="train">重新训练</button><button class="outline" @click="evaluate">评估推荐</button></div></div>
   <form class="panel pad stack" v-if="weights" @submit.prevent="saveWeights">
    <h3>混合推荐权重</h3><div class="actions"><label v-for="(label,k) in labels" :key="k">{{label}}<input type="number" style="max-width:90px" v-model.number="weights[k]" min="0" max="100" required></label></div>
    <div class="actions"><button class="accent" :disabled="busy">保存权重</button><button type="button" class="outline" @click="weights={cf:45,affinity:20,game:25,following:35,heat:10,diversity:12}">填入默认值</button><button type="button" @click="weights=null">收起</button></div>
   </form>
   <div v-if="evaluation" class="panel pad">
    <template v-if="evaluation.samples"><h3>前三命中率 · {{evaluation.samples}} 人</h3>
    <small>按最后一次有效收藏回测，结果仅代表当前样本。</small>
    <div class="compare-rate" v-for="(name,k) in {hybrid:'混合推荐',pure:'仅 ItemCF',cf:'ItemCF + 热门补位',hot:'热门榜'}" :key="k">
     <div class="line"><b>{{name}}</b><span>{{evaluation[k]}} / {{evaluation.samples}} 人 · {{rate(evaluation[k])}}</span></div>
     <div class="track"><div :style="{width:rate(evaluation[k]),background:k==='cf'?'var(--green)':k==='pure'?'#43d5c8':'#839aff'}"></div></div>
    </div>
    <h3>历史候选与分组</h3>
     <div class="compare-rate" v-for="(row,group) in evaluation.cohorts" :key="group">
      <div class="line"><b>{{group}} · {{row.samples}} 人</b><span>{{row.samples?'命中 '+rateOf(row.recall)+'　NDCG '+rateOf(row.ndcg):'样本不足'}}</span></div>
      <progress max="1" :value="row.recall"></progress>
     </div>
     <h3>权重对照实验</h3>
     <div v-for="row in evaluation.experiments" :key="row.name" class="compare-rate">
      <div class="line"><b>{{row.name}}</b><small>命中 {{rateOf(row.score.recall)}} · NDCG {{rateOf(row.score.ndcg)}}</small></div>
      <progress max="1" :value="row.score.ndcg"></progress>
      <small>协同 {{row.weights.cf}} · 同类 {{row.weights.affinity}} · 热度 {{row.weights.heat}} · 去重扣分 {{row.weights.diversity}}</small>
     </div>
     <h3>混合推荐 · 前三项</h3>
     <div class="actions"><b v-for="(name,key) in {precision:'Precision@3',recall:'Recall@3',ndcg:'NDCG@3',coverage:'候选覆盖率'}" :key="key">{{name}}　{{(100*evaluation.metrics[key]).toFixed(1)}}%</b></div>
     <details class="method"><summary>评估方法与样本说明</summary>
    <p>留出每人最后一次有效收藏，用更早的记录重新计算推荐。前三项包含该赛事即算命中。混合推荐按当时可得的行为和热度评估，不使用事后偏好与反馈。结果仅代表这批样本。</p>
     <p>按收藏发生时间查找当时已开放且未完赛、未撤赛的项目，移除已见赛事。每人有 {{evaluation.history.min}} 至 {{evaluation.history.max}} 个候选，跳过 {{evaluation.history.skipped}} 个目标不可见的样本。{{evaluation.history.estimated}} 项旧赛事使用创建时间估算开放时间。</p>
     <small>按留出日前可见的历史兴趣分组。曾浏览或收藏不足 3 个不同赛事归入新用户，达到 3 个归入活跃用户。旧收藏没有完整的撤销历史。</small>
     <p>每人只留出一个目标，因此召回率等于命中率。精确率按三个推荐位计，NDCG 更看重排在前面的命中，覆盖率按推荐过的不同赛事占候选赛事的比例计算。</p>
     <p>其中 {{evaluation.filled}} 人使用了热门补位，额外命中 {{evaluation.cf-evaluation.pure}} 人。统计至少一次有效收藏且目标当时可见的用户。</p>
    <p v-if="evaluation.misses.length">ItemCF 加热门补位未命中示例 · {{evaluation.misses.join(' / ')}}</p>
     </details>
    </template>
    <p v-else>没有符合条件的收藏记录，暂时无法评估。</p>
   </div>
   <Insights :revision="revision"/>
  </div>
  <Monitor v-else-if="tab==='服务监控'" :revision="revision"/>
  <Control v-else-if="tab==='赛事实况'||tab==='操作记录'" :tab="tab"/>
  <form v-else-if="tab==='发布赛事'" class="panel pad stack form" @submit.prevent="create">
   <div class="line"><h3>新建赛事</h3><button type="button" class="more" @click="tab='赛事列表'">返回列表</button></div><label>赛事名称<input required maxlength="80" v-model="form.name"></label>
   <label>比赛项目<select v-model="form.game"><option v-for="(n,g) in games" :key="g" :value="g">{{n}}</option></select></label>
   <label>队伍规模<select v-model="form.capacity"><option :value="4">四队</option><option :value="8">八队</option><option :value="16">十六队</option><option :value="32">三十二队</option></select></label>
   <label>赛制<select aria-label="赛制" v-model="form.format"><option v-for="(title,key) in formats" :key="key" :value="key">{{title}}</option></select></label>
   <small v-if="form.format==='DOUBLE'">双败出局。败者组冠军若赢下总决赛，系统自动追加重置决赛。</small>
   <small v-if="form.format==='GROUP'||form.format==='SWISS'">{{form.format==='GROUP'?'每组四队单循环，前两名交叉晋级。':'共 '+Math.min(form.capacity-1,Math.log2(form.capacity)+1)+' 轮，优先同战绩配对，前四名晋级。'}}按胜场、净胜局、原抽签顺序排名。</small>
   <label>每场局数<select aria-label="每场局数" v-model="form.bestOf"><option v-for="n in [1,3,5]" :key="n" :value="n">BO{{n}}</option></select></label>
   <label>每场占用（小时）<input type="number" min="1" max="8" required v-model.number="form.hours"></label>
   <label>轮间休息（小时）<input type="number" min="0" max="4" required v-model.number="form.rest"></label>
   <label>场地<input maxlength="50" placeholder="如 A101，留空不限制场地" v-model.trim="form.venue"></label>
   <label>设备编号<input maxlength="120" placeholder="多套独占设备用逗号分隔" v-model.trim="form.equipment"></label>
   <small>相同场地或设备在同一时段仅安排一场。预留时长可按需修改。</small>
   <label>报名截止<input type="datetime-local" required v-model="form.deadline"></label>
   <label>开赛时间（整点）<input type="datetime-local" required step="3600" v-model="form.start"></label>
   <button class="accent" :disabled="busy">保存草稿</button>
  </form>
  <div v-else-if="tab==='赛事列表'" class="stack">
   <div v-for="e in admin.events" :key="e.id" class="panel pad">
    <div class="line"><div><h3>{{e.name}} · {{statusLabel[e.status]}}</h3><p>{{e.capacity}} 支战队　{{when(e.deadline)}} 截止　{{when(e.start_at)}} 开赛</p></div>
     <div class="actions">
      <button v-if="e.status==='PUBLISHED'&&!admin.matches.some(m=>m.event_id===e.id&&m.sa+m.sb)" class="outline" @click="extend(e)">整体延期</button>
      <button v-if="['DRAFT','OPEN'].includes(e.status)" class="outline" @click="extend(e)">调整时间</button>
      <button v-if="e.status==='DRAFT'" class="accent" @click="act('events/'+e.id+'/open')">开放报名</button>
      <button v-if="e.status==='OPEN'" class="accent" @click="act('events/'+e.id+'/draw',{},'已抽签，请前往赛程编排')">抽签</button>
      <button v-if="e.status==='DRAWN'" class="accent" @click="filter=e.id;tab='赛程编排'">排期</button>
      <button v-if="['DRAFT','OPEN','DRAWN','PUBLISHED'].includes(e.status)&&!admin.matches.some(m=>m.event_id===e.id&&m.sa+m.sb)" class="outline red" @click="discard(e)">{{e.status==='DRAFT'?'删除草稿':'取消赛事'}}</button>
      <small v-if="e.reason">{{e.reason}}</small>
     </div>
    </div>
    <InfoEditor v-if="e.status!=='CANCELLED'" :key="e.id+':'+e.bulletin+e.prizes+e.rules" :event="e"/>
    <div v-if="extension[e.id]&&e.status==='PUBLISHED'" class="actions">
     <small>全部对局顺延，保留原签位与裁判，已签到战队需重新签到。</small>
     <input type="datetime-local" aria-label="延期至" step="3600" v-model="extension[e.id].start">
     <input placeholder="延期原因" maxlength="200" v-model="extension[e.id].reason">
     <button class="accent" :disabled="!extension[e.id].reason?.trim()" @click="act('events/'+e.id+'/postpone',extension[e.id],'已顺延全部场次')">确认延期</button>
    </div>
    <div v-else-if="extension[e.id]" class="actions">
     <label>报名截止<input type="datetime-local" v-model="extension[e.id].deadline"></label>
     <label>整点开赛<input type="datetime-local" v-model="extension[e.id].start"></label>
     <button class="accent" @click="act('events/'+e.id+'/extend',extension[e.id])">确认时间</button>
    </div>
   </div>
  </div>
  <div v-else-if="tab==='报名审核'" class="stack">
   <button class="outline" @click="history=!history">{{history?'只看待审':'查看全部记录'}}</button>
   <div class="actions" v-if="admin.entries.some(x=>x.status==='PENDING')">
    <button class="outline" @click="selection=selection.length?[]:admin.entries.filter(x=>x.status==='PENDING').map(x=>x.id).slice(0,100)">{{selection.length?'清空选择':'全选待审'}}</button>
    <button class="accent" :disabled="!selection.length" @click="batch(true)">批量通过 {{selection.length}}</button>
    <input maxlength="200" v-model="batchReason" placeholder="批量驳回原因">
    <button class="outline" :disabled="!selection.length||!batchReason.trim()" @click="batch(false)">批量驳回</button>
   </div>
   <div v-for="x in admin.entries.filter(x=>history||x.status==='PENDING')" :key="x.id" class="panel pad">
    <h3><input v-if="x.status==='PENDING'" type="checkbox" v-model="selection" :value="x.id" :aria-label="'选择'+x.team_name"> {{x.name}} · {{x.team_name}}</h3><small>{{when(x.submitted_at)}} 提交</small><p>{{x.players}}</p>
    <div v-if="x.status==='PENDING'" class="actions"><button class="accent" @click="act('entries/'+x.id+'/review',{approve:true})">通过</button>
     <input placeholder="驳回原因" v-model="reasons[x.id]"><button class="outline" @click="act('entries/'+x.id+'/review',{approve:false,reason:reasons[x.id]})">驳回</button>
    </div><small v-else>{{statusLabel[x.status]}} {{x.reason}}</small>
   </div>
   <p v-if="!history&&!admin.entries.some(x=>x.status==='PENDING')">暂无待审核报名</p>
  </div>
  <div v-else-if="tab==='申诉裁决'" class="stack">
   <p v-if="!admin.appeals.length">暂无申诉</p>
   <div v-for="a in admin.appeals" :key="a.id" class="panel pad stack">
    <h3>{{a.name}} · 场次 #{{a.match_id}}</h3><small>{{a.team_name}}　{{a.nickname}}　{{when(a.created_at)}}</small>
    <p>{{a.reason}}</p><b v-if="a.ruling" class="lime">已裁决　{{a.ruling}}</b>
    <template v-else>
     <small>裁决将通知申诉人。需要纠正比分时请先在赛事实况中核实处理。</small>
     <input v-model="rulings[a.id]" maxlength="300" placeholder="填写裁决与处理依据">
     <button :disabled="!rulings[a.id]?.trim()" class="accent" @click="act('appeals/'+a.id,{reason:rulings[a.id]})">提交裁决</button>
    </template>
   </div>
  </div>
  <Schedule v-else-if="tab==='赛程编排'" v-model="filter"/>
  <div v-else-if="tab==='账号权限'" class="stack">
   <div class="panel pad line" v-for="u in admin.users" :key="u.id"><span>{{u.nickname}} · {{u.login}}</span>
    <div v-if="me.id!==u.id" class="actions">
     <select v-model="u.role"><option value="STUDENT">学生</option><option value="REF">裁判</option><option value="ADMIN">管理员</option></select>
     <button class="outline" @click="change(u,!!u.enabled)">保存权限</button><button class="accent" @click="change(u,!u.enabled)">{{u.enabled?'停用':'启用'}}</button>
    </div><small v-else>当前账号</small>
   </div>
  </div>
 </template>
 </div></div>
</template>
<style scoped>
.admin-content{min-width:0;overflow-wrap:anywhere}
.admin-nav{align-self:start}
.admin-sub{display:flex;gap:12px 21px;flex-wrap:wrap;align-items:center;margin-bottom:20px;padding:0 0 13px;border-bottom:1px solid var(--line)}
.admin-sub button{min-height:34px;font-size:14px}
.admin-sub button:not(.accent):hover{color:var(--green)}
.admin-sub .accent{margin-left:auto}
.method summary{color:var(--gray)}
@media(max-width:620px){
 .admin-nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
 .admin-nav button{padding:10px 2px;justify-content:center;font-size:13px}
 .admin-sub{gap:6px 14px}
}
@media(min-width:1060px){
.admin-frame{display:grid;grid-template-columns:154px minmax(0,1fr);gap:22px}
.admin-nav{display:grid;position:sticky;top:90px;background:#14191f;border:1px solid var(--line);border-radius:14px;padding:10px;margin:0}
.admin-nav button{text-align:left;width:100%;padding:12px 19px}
}

progress{width:100%;height:10px;accent-color:var(--green)}
.method,.compare-rate{margin-top:18px}
.compare-rate{font-size:14px}
.track{border-radius:8px;overflow:hidden;background:#333945;margin:10px 0;height:13px}
.track>div{height:100%}
</style>
