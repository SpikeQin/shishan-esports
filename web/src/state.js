import {ref,computed,shallowRef} from 'vue'

export const offline=!!window.SS_ASSETS, snapshot=window.SS_DATA||{}
export const events=shallowRef([]),teams=shallowRef([]),matches=shallowRef([]),ranking=shallowRef([]),hotIds=ref([]),personal=ref([]),saved=ref([])
export const matchIndex=computed(()=>{
  const index=new Map()
  for(const m of matches.value){
    if(!index.has(m.event_id))index.set(m.event_id,[])
    index.get(m.event_id).push(m)
  }
  return index
})
export const eventMatches=id=>matchIndex.value.get(id)||[]
export const me=ref(null),notice=ref(''),error=ref(''),busy=ref(false),mine=ref({entries:[],requests:[],applied:[]})
export const page=ref(0),modal=ref(''),live=ref(null),admin=ref(null)
export const adminError=ref(''),recommendDown=ref(false),explanation=ref(null)
export const occupied=e=>e.count+(e.pending||0)
export const entryLabel=e=>e.state==='报名中'&&occupied(e)>=e.capacity?'名额已满':e.state
export const myTeams=computed(()=>teams.value.filter(t=>t.players.some(p=>p.user_id===me.value?.id)))
export const avatar=computed(()=>me.value&&mine.value.avatar?'/api/arena/art/avatar/'+me.value.id+'?v='+mine.value.avatar:asset('avatar.svg'))
function showPage(kind,id){
  if(!id)return
  modal.value=''
  location.hash=kind+'/'+id
}
export const openTeam=id=>showPage('team',id)
export const openEvent=e=>showPage('event',e?.id)
export const formats={SINGLE:'单败淘汰',DOUBLE:'双败淘汰',SWISS:'瑞士轮 + 四强淘汰',GROUP:'小组循环 + 淘汰赛'}
export const profile=ref(null),preferences=ref(null),filters=ref({})
export function openPlayer(p){
  profile.value=p
  modal.value='player'
}
export const rosterFor=(t,id)=>t.roster?.filter(p=>p.event_id===id)||[]
export const titleFor=(t)=>events.value.filter(e=>e.champion===t.id)
export const winRate=t=>t.played?(100*t.wins/t.played).toFixed(1)+'%':'—'
export const signed=n=>n==null?'—':n>0?'+'+n:String(n)
export const isAdmin=computed(()=>me.value?.role==='ADMIN')
export const isRef=computed(()=>me.value?.role==='REF')
export const statusLabel={CANCELLED:'已取消',WITHDRAWN:'已撤回',READY:'待开赛',WAITING:'待晋级',LIVE:'进行中',FINISHED:'已结束',JOINED:'已加入',PENDING:'待审核',REJECTED:'已驳回',APPROVED:'已通过',DRAWN:'已抽签',OPEN:'报名阶段',DRAFT:'草稿',PUBLISHED:'已发布'}
export const when=t=>t?t.slice(5,16).replace('-','.').replace('T',' '):'待排期'
export const isMulti=m=>m?.format&&m.format!=='SINGLE'
export function phase(m){
 const r=m.round_no,k=Math.log2(m.capacity)
 if(m.format==='GROUP'&&r<=3)return '小组循环 '+r
 if(m.format==='SWISS'){
  const n=Math.min(m.capacity-1,k+1)
  return r<=n?'瑞士轮 '+r:r===n+1?'半决赛':'决赛'
 }
 if(m.format==='DOUBLE'){
  if(r>=3*k-1)return r===3*k-1?'总决赛':'重置决赛'
  if(r===1||r%3===0)return '胜者组 '+(1+Math.floor(r/3))
  return '败者组 '+(r-1-Math.floor(r/3))
 }
 const n=m.capacity/2**(r-1-(m.format==='GROUP'?2:0))
 return ({2:'决赛',4:'半决赛',8:'八强赛',16:'十六强赛',32:'三十二强赛'})[n]||'对局'
}
export const matchStatus=m=>m.status==='READY'&&Date.parse(m.start_at)<Date.now()?'开赛超时':statusLabel[m.status]
export const round=m=>m.round_label?(m.stage==='淘汰赛'?m.round_label:m.stage+' · '+m.round_label):phase(m)
export const matchDate=m=>m.stage?m.start_at.slice(0,10).replaceAll('-','.'):when(m.finished_at||m.start_at)
export const confirmation=shallowRef(null)
export function ask(action,message,{reason='',limit=200}={}){
  if(confirmation.value||busy.value)return Promise.resolve(false)
  return new Promise(resolve=>{confirmation.value={action,message,reason,limit,resolve}})
}
let timer
export function toast(msg){
  notice.value=msg;clearTimeout(timer)
  timer=setTimeout(()=>notice.value='',3500)
}
// Only share concurrent reads. Never reuse a completed response or cross a write boundary.
const pendingReads=new Map()
let accountEpoch=0
function resetAccount(){
  accountEpoch++
  generation++
  mineRequest++
  adminLoad++
  feedRequest++
  pendingReads.clear()
  live.value=profile.value=null
  me.value=null;admin.value=null;mine.value={entries:[],requests:[],applied:[]}
  preferences.value=null;filters.value={};explanation.value=null;personal.value=[];saved.value=[];adminError.value=''
}
export function api(path,body,method){
  if(body!==undefined||method&&method!=='GET'){
    pendingReads.clear()
    return request(path,body,method).finally(()=>pendingReads.clear())
  }
  const key=(me.value?.id||'guest')+'/'+path
  if(pendingReads.has(key))return pendingReads.get(key)
  const read=request(path).finally(()=>{
    if(pendingReads.get(key)===read)pendingReads.delete(key)
  })
  pendingReads.set(key,read)
  return read
}
async function request(path,body,method){
  const epoch=accountEpoch
  if(offline){
    if(body===undefined && path in snapshot)return snapshot[path]
    throw Error('请打开本机站点使用此功能')
  }
  const user=me.value?.id
  let r
  try{
    const timed=path.startsWith('recommend/')&&!['recommend/train','recommend/evaluation'].includes(path)
    r=await fetch('/api/'+path,{method:method||(body===undefined?'GET':'POST'),credentials:'same-origin',
      signal:AbortSignal.timeout(timed?4000:30000),
      headers:body===undefined?{}:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  }catch(e){throw Error(e.name==='TimeoutError'?'请求超时，请刷新后确认结果':'连接失败，请检查本机服务')}
  const data=await r.json().catch(()=>null)
  if(epoch!==accountEpoch&&user)throw Error('登录状态已变化，请重新操作')
  if(!r.ok){
    if(r.status===401 && user && user===me.value?.id){
      resetAccount();page.value=0;modal.value='login'
      throw Error('登录已失效，请重新登录')
    }
    const reason=r.status<500&&typeof data?.message==='string'&&data.message.length<160?data.message:''
    const failure=Error(reason||({429:'请求过于频繁，请稍后再试',404:'内容已下架或不存在',400:'请检查输入内容',401:'请核对账号和密码',403:'无操作权限',409:'记录冲突，请刷新'})[r.status]||'服务暂不可用')
    failure.status=r.status
    throw failure
  }
  return data
}
export async function run(fn){
  if(busy.value){toast('操作处理中，请稍候');return}
  busy.value=true
  try{await fn()}catch(e){toast(e.message)}finally{busy.value=false}
}
export function login(){
  if(offline){window.location.href='http://127.0.0.1:5173/';return}
  modal.value='login'
}
export function go(i,{reuseMine=false}={}){
  const sameProfile=[4,8].includes(page.value)&&[4,8].includes(i)
  page.value=i;modal.value='';if(!sameProfile)window.scrollTo(0,0)
  if(i===5)loadAdmin().catch(e=>toast(e.message))
  if(!reuseMine&&(i===2||i===8)&&me.value)loadMine().catch(e=>toast(e.message))
}
let mineRequest=0
export async function loadMine(){
  const id=me.value?.id
  if(!id)return
  const token=++mineRequest
  const v=await api('arena/mine')
  if(token===mineRequest&&me.value?.id===id)mine.value=v
}
let adminLoad=0
export async function loadAdmin(){
  const id=me.value?.id,request=++adminLoad
  adminError.value=''
  const valid=()=>request===adminLoad&&isAdmin.value&&me.value?.id===id
  const metrics=Promise.all(['recommend/visits','recommend/audience'].map(p=>api(p))).catch(()=>null)
  try{
    const [data,entries,users]=await Promise.all(['arena/admin','arena/entries','account/users'].map(p=>api(p)))
    if(!valid())return
    const audience=await metrics
    if(valid())admin.value={...data,entries,users,traffic:audience?'ready':'offline',visits:audience?.[0],audience:audience?.[1]}
  }catch(e){if(valid())adminError.value='管理数据加载失败，请刷新数据。';throw e}
}
let generation=0,feedRequest=0
export async function refreshRecommendations(){
  const token=++feedRequest,account=me.value?.id
  try{
    const [hot,marks=[],picks=[]]=await Promise.all((account?
      ['recommend/hot','recommend/favorites','recommend/feed']:['recommend/hot']).map(p=>api(p)))
    if(token!==feedRequest||account!==me.value?.id)return
    hotIds.value=hot
    saved.value=marks
    applyFeed(picks)
    recommendDown.value=false
    error.value=''
  }catch{
    if(token!==feedRequest||account!==me.value?.id)return
    hotIds.value=events.value.filter(e=>e.state!=='已结束').map(e=>e.id)
    recommendDown.value=true
    personal.value=[]
    error.value='推荐暂不可用，已按开赛时间展示。'
  }
}
export function mergeMatches(rows){
  const prior=new Map(matches.value.map(m=>[m.id,m]))
  matches.value=rows.map(m=>{
    const old=prior.get(m.id)
    return old&&old.version>m.version?old:m
  })
}
export async function refresh(){
  const token=++generation
  const [catalog,all,fixtures,points]=await Promise.all(['arena/events','arena/teams','arena/matches','arena/ranking'].map(p=>api(p)))
  if(token!==generation)return
  events.value=catalog
  teams.value=all
  mergeMatches(fixtures)
  ranking.value=points
  const account=me.value?.id
  const own=loadMine().catch(e=>{if(me.value?.id===account)toast(e.message)})
  const dashboard=isAdmin.value&&page.value===5?loadAdmin().catch(e=>toast(e.message)):null
  await Promise.all([own,dashboard,refreshRecommendations()])
}
// A different tab may have changed the login cookie while this view was open.
export async function syncSession(){
  const current=await api('account/me')
  if(current.id===me.value?.id&&current.role===me.value?.role)return
  resetAccount()
  modal.value=''
  me.value=current
  await refresh()
}
export async function init(){
  try{
    if(!offline&&!me.value)me.value=await api('account/me').catch(()=>null)
    await refresh()
  }catch{error.value='未连接到赛事服务，请启动本机项目后重试。'}
}
export async function logout(){
  await api('account/logout',{})
  resetAccount()
  go(0);await refresh()
}
export function toggle(id){
  if(!me.value)return login()
  run(async()=>{
    const enabled=!saved.value.includes(id)
    await api('recommend/favorites/'+id,{enabled},'PUT')
    saved.value=enabled?[id,...saved.value]:saved.value.filter(i=>i!==id)
    toast(enabled?'已收藏赛事':'已取消收藏')
    await reloadFeed()
  })
}
export async function recordView(e){
  if(me.value?.role==='STUDENT'&&!recommendDown.value){
    const id=me.value.id
    try{
      await api('recommend/views/'+e.id,{})
      if(id!==me.value?.id)return
      await reloadFeed()
    }catch{if(me.value?.id===id)toast('推荐服务暂不可用，仍可查看赛事')}
  }
}
export async function mutate(path,body={},message='已保存',method){
  const result=await api(path,body,method)
  toast(message);await refresh();return result
}
function applyFeed(data){
  personal.value=data.items||[]
  preferences.value=data.prefs||null
  filters.value=data.feedback||{}
}
export async function reloadFeed(){
  const id=me.value?.id
  const token=++feedRequest
  const feed=await api('recommend/feed')
  if(token===feedRequest&&id&&id===me.value?.id)applyFeed(feed)
}
export function savePrefs(prefs,close=false){
 if(!me.value)return login()
 run(async()=>{
  await api('recommend/preferences',prefs,'PUT')
  await reloadFeed()
  if(close)modal.value=''
  toast('已更新偏好与推荐')
 })
}
export function follow(kind,id){
 if(!me.value)return login()
 const p=preferences.value
 if(!p)return toast('推荐服务暂不可用')
 savePrefs({...p,[kind]:p[kind].includes(id)?p[kind].filter(i=>i!==id):[...p[kind],id]})
}
export function react(id,kind){
 run(async()=>{
   await api('recommend/feedback/'+id,{kind},'PUT')
   await reloadFeed()
   if(modal.value==='why')modal.value=''
   toast(kind==='RESET'?'已恢复推荐':'已调整推荐，可在兴趣管理中恢复')
 })
}
const winterCovers=new Map([
  ['2026 IEM 北京站四强赛','event-12'],['北辰高校邀请赛','event-9'],['稷下争锋赛','event-7'],['荒漠突围赛','event-8'],
  ['霓虹高校杯','event-2'],['长安巅峰杯','event-3'],['蚀山冬季邀请赛','hero'],
  ['星火高校联赛','event-10'],['无畏契约夜场赛','event-6'],['CS2 八强排位战','event-4'],
  ['峡谷四强争霸赛','event-5'],['王者收官邀请赛','event-7'],['峡谷年终挑战赛','event-1'],
  ['无畏校园公开赛','event-2'],['峡谷收官巅峰杯','event-9']
])
export const cover=e=>e.cover?(window.SS_ASSETS?.['event:'+e.id]||'/api/arena/art/event/'+e.id+'?v='+e.cover):asset((Number(e.id)<=12?'event-'+e.id:winterCovers.get(e.name)||e.game)+'.webp')
export const asset=name=>window.SS_ASSETS?.[name]??new URL('./'+name,document.baseURI).href
