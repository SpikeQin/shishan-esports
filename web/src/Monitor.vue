<script setup>
import {computed,onMounted,onUnmounted,ref,watch} from 'vue'
import {Activity,RefreshCw} from 'lucide-vue-next'
import {api} from './state'
const traffic=ref(),registry=ref(),cache=ref(),broker=ref(),pending=ref(false),sample=ref(null)
const names={account:'账号服务',arena:'赛事服务',recommend:'推荐服务'}
const fmt=n=>new Date(n).toLocaleTimeString('zh-CN',{hour12:false})
const ratio=(a,b)=>b?(a*100/b).toFixed(1)+'%':'—'
const state=x=>!x?'未响应':!x.enabled?'未启用':x.connected?'已连接':'已断开'
const totals=computed(()=>traffic.value?.total)
const max=computed(()=>Math.max(1,...(traffic.value?.trend||[]).map(s=>s.requests)))
async function load(){
 if(pending.value||document.hidden)return
 pending.value=true
 try{
  const values=await Promise.all(['monitor/traffic','arena/registry','recommend/telemetry','arena/telemetry'].map(path=>api(path).catch(()=>null)))
  ;[traffic.value,registry.value,cache.value,broker.value]=values
 }finally{pending.value=false}
}
const props=defineProps({revision:Number})
watch(()=>props.revision,load)
let timer
onMounted(()=>{load();timer=setInterval(load,10000)})
onUnmounted(()=>clearInterval(timer))
</script>
<template>
 <section class="stack monitor">
  <div class="line"><h3><Activity :size="18"/> 实时服务监控</h3><button class="outline" @click="load" :disabled="pending"><RefreshCw :size="14"/> {{traffic?fmt(traffic.time):'刷新'}}</button></div>
  <div v-if="totals" class="cards">
   <div v-for="(value,key) in {'请求量':totals.requests,'P95 延迟':totals.p95+' ms','服务异常率':ratio(totals.errors,totals.requests),'限流与熔断':totals.blocked}" :key="key" class="pad panel">
    <small>{{key}}</small><b>{{value}}</b></div>
  </div>
  <small>最近 5 分钟 · 每 10 秒更新</small>
  <div class="panel pad stack">
   <h3>服务健康状态</h3>
   <div class="node root">浏览器 → API 网关 <span :class="registry?.health.gateway==='UP'?'lime':'red'">{{registry?.health.gateway||'未知'}}</span></div>
   <div class="branches"><div v-for="(name,k) in names" :key="k" class="node">
    <div class="line"><b>{{name}}</b><small :class="registry?.health[k]==='UP'?'lime':'red'">{{registry?.health[k]||'未知'}}</small></div>
   </div></div>
   <div class="bars" v-if="traffic"><div v-for="(row,i) in traffic.trend" :key="i"><b>{{row.requests}}</b><i :style="{height:3+row.requests*58/max+'px'}"></i><small>{{5-i}} 分钟前</small></div></div>
   <small v-else-if="!pending">网关监控暂不可用，稍后自动重试。</small>
  </div>
  <details class="panel pad registry">
    <summary>{{registry?.enabled?'Nacos 注册实例':registry?'本机直连模式':'注册中心不可用'}}与接口文档</summary>
    <div class="instances" v-if="registry?.enabled"><div v-for="(n,k) in registry.instances" :key="k"><b>{{k}}</b><span :class="n?'lime':'red'">{{n}} 个可用实例</span></div></div>
    <div class="actions"><small>本机 Swagger 接口文档</small>
     <a class="lime" v-for="(name,port) in {18081:'账号',18082:'赛事',18083:'推荐'}" :key="port" :href="'http://127.0.0.1:'+port+'/swagger-ui/index.html'" target="_blank" rel="noopener">{{name}} ↗</a>
    </div>
   </details>
  <details class="panel pad middleware">
   <summary>缓存与消息队列</summary>
   <div class="stack">
   <div class="line"><h3>Redis 热榜缓存</h3><b>{{state(cache?.redis)}}</b></div>
   <div class="actions" v-if="cache"><b class="lime">命中率 {{ratio(cache.redis.hits,cache.redis.hits+cache.redis.misses)}}</b><small>命中 {{cache.redis.hits}} · 未命中 {{cache.redis.misses}} · 失效请求 {{cache.redis.invalidations}} · 直接回源 {{cache.redis.fallback}}</small></div>
   <div class="line"><h3>RabbitMQ 结算消息</h3><small>发布端 {{state(broker)}} · 消费端 {{state(cache?.consumer)}}</small></div>
   <div class="actions"><b>已确认发送 {{broker?.sent??'—'}}</b><b>已消费 {{cache?.consumer.consumed??'—'}}</b><small>发送失败 {{broker?.failed??'—'}}</small></div>
   <small>计数从各自服务最近一次启动时开始，尚未产生比赛结算时发布端按需连接。</small>
   </div>
  </details>
  <details class="panel pad requests" v-if="traffic">
   <summary>接口耗时与异常记录</summary>
   <div class="stack">
    <small>最近 5 分钟内最多统计 8192 次请求</small>
    <div v-for="(row,k) in traffic.services" :key="k" class="line">
     <b>{{names[k]}}</b><small>{{row.requests}} 次 · 平均 {{row.mean}} ms · P95 {{row.p95}} ms · 错误 {{row.errors}} · 阻断 {{row.blocked}}</small>
    </div>
   <h3>推荐服务异常与恢复</h3>
   <small v-if="!traffic.history.length">本次启动后暂无阻断或异常记录</small>
   <div class="line" v-for="x in traffic.history" :key="x.id"><small>{{fmt(x.time)}} · {{x.route}}</small><b :class="x.status<400?'lime':'red'">{{x.protection||(x.status<400?'恢复':'异常')}} {{x.status}}</b></div>
   <div class="line"><h3>最近请求</h3><small>点击查看调用明细</small></div>
   <div class="rules stack" v-if="sample"><small>请求编号　{{sample.id}}</small>
    <b>网关 → {{names[sample.service]}} {{sample.authMs!=null?'→ 账号校验':''}}</b>
    <small>总耗时 {{sample.ms}} ms　{{sample.authMs!=null?'其中身份校验 '+sample.authMs+' ms':''}}</small>
   </div>
   <button v-for="row in traffic.recent" :key="row.id" class="line" @click="sample=row">
    <small>{{fmt(row.time)}}　{{row.route}}</small><b>{{row.status}} · {{row.ms}} ms</b>
   </button>
   </div>
  </details>
 </section>
</template>
<style scoped>
.monitor summary{cursor:pointer;font-weight:bold}.monitor details[open]>summary{color:var(--green);margin-bottom:16px}
.instances{display:grid;grid-template-columns:repeat(auto-fit,minmax(158px,1fr));gap:10px;margin:14px 0}
.instances>div{display:grid;gap:7px;border:1px solid var(--line);padding:12px;border-radius:10px}
.instances span{font-size:13px}
.monitor{min-width:0;overflow-wrap:anywhere}.monitor h3{margin:0}.monitor .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(140px,100%),1fr));gap:10px}.cards b{display:block;color:var(--green);font-size:24px;margin-top:8px}
.node{background:#101419;border:1px solid #334051;padding:15px 12px;border-radius:10px;position:relative;display:grid;gap:7px}.root{display:block;text-align:center;align-self:center;border-color:#79a52c}.root span{margin-left:5px}.branches{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:16px;position:relative}
.branches:before{content:"";position:absolute;left:16%;right:16%;top:-16px;border-top:1px solid #759853}.branches .node:before,.root:after{content:"";position:absolute;left:50%;height:16px;top:-17px;border-left:1px solid #759853}.root:after{top:100%;height:19px}
.bars{display:flex;align-items:flex-end;justify-content:space-around;text-align:center;gap:5px}.bars i{display:block;background:#83bfff;border-radius:3px;max-width:52px;margin:6px auto}.bars small{font-size:11px}
@media(max-width:800px){.branches{grid-template-columns:1fr;margin-top:0}.branches:before,.branches .node:before,.root:after{display:none}.monitor .cards{grid-template-columns:1fr 1fr}.monitor .cards .panel{padding:14px}.monitor .cards b{font-size:18px}}
</style>
