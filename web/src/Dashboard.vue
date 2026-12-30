<script setup>
import {ref,computed,watch,onMounted,onUnmounted} from 'vue'
import {use,init} from 'echarts/core'
import {BarChart,LineChart,PieChart} from 'echarts/charts'
import {TooltipComponent,GridComponent,LegendComponent,TitleComponent} from 'echarts/components'
import {CanvasRenderer} from 'echarts/renderers'
import {admin,events,openEvent} from './state'
import {ElRadioGroup,ElRadioButton} from 'element-plus'
import 'element-plus/es/components/radio-group/style/css'
import 'element-plus/es/components/radio-button/style/css'
import {games} from './data'
use([BarChart,LineChart,PieChart,TooltipComponent,GridComponent,LegendComponent,TitleComponent,CanvasRenderer])

const view=ref('报名进度'),game=ref(''),plot=ref(),ring=ref()
const traffic=computed(()=>admin.value.traffic==='ready')
const chartTabs=computed(()=>traffic.value?['报名进度','七日访问','七日报名','赛事访客']:['报名进度','七日报名'])
watch(traffic,ready=>{if(!ready&&!chartTabs.value.includes(view.value))view.value='报名进度'})
const eventSet=computed(()=>new Set(admin.value.events.filter(e=>!game.value||e.game_code===game.value).map(e=>e.id)))
const rows=computed(()=>events.value.filter(e=>eventSet.value.has(e.id)))
const matches=computed(()=>admin.value.matches.filter(m=>eventSet.value.has(m.event_id)))
const entries=computed(()=>admin.value.entries.filter(x=>eventSet.value.has(x.event_id)))
const breakdown=computed(()=>{
 const counts={未开始:0,进行中:0,已完成:0}
 for(const m of matches.value)counts[m.status==='LIVE'?'进行中':m.status==='FINISHED'?'已完成':'未开始']++
 return Object.entries(counts).map(([name,value])=>({name,value}))
})
const metrics=computed(()=>{
 const totals=new Map((admin.value.audience?.events||[]).map(v=>[v.id,v.visitors]))
 return rows.value.map(e=>({...e,total:totals.get(e.id)||0})).sort((a,b)=>b.total-a.total)
})
const week=computed(()=>admin.value.trend.map((day,i)=>({
 label:day.dayLabel,
 visits:!traffic.value?null:game.value?(admin.value.audience.days.find(v=>v.game===game.value&&v.dayKey===day.dayKey)?.total||0):admin.value.visits[i]?.total,
 submitted:game.value?entries.value.filter(x=>x.submitted_at.slice(0,10)===day.dayKey).length:day.total
})))
const cards=computed(()=>({
 '赛事总数':eventSet.value.size,'待审报名':entries.value.filter(e=>e.status==='PENDING').length,
 '已完赛场次':breakdown.value[2].value,'今日访客':week.value.at(-1)?.visits??'—'
}))
const help={
 报名进度:'报名中的赛事按项目汇总。待审战队暂占名额，驳回后释放。',
 七日访问:'同一用户在所选范围内每天只计一次。',
 七日报名:'按提交日统计，驳回后重新提交另计一次。',
 赛事访客:'近七日每场赛事的去重访客，点击柱形或赛事名称查看详情。'
}
const noData=ref(false)
let main,donut,observer
function inspect(i){
 const e=metrics.value[i]
 if(e)openEvent(e)
}
function draw(){
 if(!main)return
 const common={backgroundColor:'transparent',color:['#bcfb37','#839aff','#43d5c8'],animationDuration:300,
  tooltip:{trigger:'axis',renderMode:'richText',backgroundColor:'#1e222a',borderColor:'#414956',textStyle:{color:'#fff'}}}
 const progress=view.value==='报名进度',compare=view.value==='赛事访客',visits=view.value==='七日访问'
 const keys=Object.keys(games).filter(g=>!game.value||game.value===g)
 const opened=keys.map(g=>rows.value.filter(e=>e.game===g&&e.state==='报名中'))
 const bar=(name,data)=>({type:'bar',name,data,barMaxWidth:32,itemStyle:{borderRadius:[5,5,0,0]}})
 const series=progress?[{...bar('已通过',opened.map(es=>es.reduce((n,e)=>n+e.count,0))),stack:'entries'},
  {...bar('待审核',opened.map(es=>es.reduce((n,e)=>n+(e.pending||0),0))),stack:'entries'},
  bar('容量',opened.map(es=>es.reduce((n,e)=>n+e.capacity,0)))]:
  compare?[bar('七日访客',metrics.value.map(e=>e.total))]:
  [{type:'line',name:visits?'访客人数':'报名队次',data:week.value.map(d=>visits?d.visits:d.submitted),smooth:0.23,symbolSize:7,areaStyle:{opacity:0.09}}]
 noData.value=!series.some(s=>s.data.some(x=>x>0))
 const labels=progress?keys.map(g=>games[g]):compare?metrics.value.map(e=>e.name):week.value.map(d=>d.label)
 main.setOption({...common,legend:{top:8},grid:{left:5,right:12,top:61,bottom:8,containLabel:true},
  xAxis:{type:'category',data:labels,axisLabel:{interval:0,rotate:compare?42:main.getWidth()<480?30:0,
   formatter:s=>s.length>9?s.slice(0,8)+'…':s}},
  yAxis:{type:'value',minInterval:1,splitLine:{lineStyle:{color:'#303642'}}},series},true)
 donut.setOption({...common,tooltip:{trigger:'item',renderMode:'richText'},legend:{bottom:8},
  title:{text:String(matches.value.length),subtext:'总场次',left:'center',top:'33%',textStyle:{color:'#f8fafc',fontSize:32}},
  series:[{type:'pie',center:['50%','43%'],radius:['53%','70%'],label:{show:false},
   color:['#839aff','#bcfb37','#43d5c8'],itemStyle:{borderColor:'#181c22',borderWidth:3,borderRadius:5},data:breakdown.value}]},true)
}
onMounted(()=>{
 main=init(plot.value,'dark');donut=init(ring.value,'dark')
 main.on('click',e=>{if(view.value==='赛事访客')inspect(e.dataIndex)})
 observer=new ResizeObserver(()=>{main.resize();donut.resize();draw()})
 observer.observe(plot.value);observer.observe(ring.value);draw()
})
watch([game,view,admin,events],draw,{flush:'post'})
onUnmounted(()=>{observer.disconnect();main.dispose();donut.dispose()})
</script>
<template>
 <div class="line scope"><h3>赛事运营</h3><label>游戏项目 <select aria-label="看板项目" v-model="game"><option value="">全部项目</option><option v-for="(name,id) in games" :key="id" :value="id">{{name}}</option></select></label></div>
 <div class="metrics"><div class="panel pad" v-for="(v,k) in cards" :key="k">{{k}}<h2>{{v}}</h2></div></div>
 <p v-if="!traffic" role="status">{{admin.traffic==='loading'?'正在读取访客数据…':'访客统计暂不可用，仍可查看报名进度和赛况。'}}</p>
 <div class="graphs">
  <div class="panel pad chart">
   <ElRadioGroup v-model="view" class="chart-options" size="small" aria-label="看板指标">
    <ElRadioButton v-for="v in chartTabs" :key="v" :value="v">{{v}}</ElRadioButton>
   </ElRadioGroup>
   <div class="plot-scroll"><div class="plot" ref="plot" :style="{minWidth:view==='赛事访客'?metrics.length*59+'px':'0'}"></div></div>
   <small><b v-if="noData">暂无记录 · </b>{{help[view]}}</small>
   <div class="actions visits" v-if="view==='赛事访客'"><button v-for="(e,i) in metrics" :key="e.id" @click="inspect(i)">{{e.name}} · {{e.total}}</button></div>
  </div>
  <div class="panel pad chart"><h3>赛况分布</h3><div ref="ring" class="plot"></div>
   <small>{{matches.length?breakdown.map(b=>b.name+' '+b.value).join('　'):'暂无记录'}}</small>
  </div>
 </div>
</template>
<style scoped>
.scope select{background:#20252f;border:1px solid #3a414f;border-radius:8px;color:white;padding:9px 12px;margin-left:8px}
.scope label{font-size:14px;color:var(--gray)}
.graphs{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(310px,1fr);gap:18px}
.plot-scroll{overflow-x:auto;max-width:100%}
.plot{height:300px}
.chart-options :deep(.el-radio-button__inner){font-size:14px;padding:10px 12px}
.visits button{color:var(--green);font-size:12px;padding:8px 0}
@media(max-width:950px){.graphs{display:block}.chart-options :deep(.el-radio-button__inner){font-size:12px;padding:9px 5px}}
</style>
