<script setup>
import {ref,onMounted,onUnmounted,watch} from 'vue'
import {use,init} from 'echarts/core'
import {HeatmapChart,RadarChart} from 'echarts/charts'
import {GridComponent,TooltipComponent,VisualMapComponent,RadarComponent} from 'echarts/components'
import {CanvasRenderer} from 'echarts/renderers'
import {api,events} from './state'
import {games} from './data'
use([HeatmapChart,RadarChart,GridComponent,TooltipComponent,VisualMapComponent,RadarComponent,CanvasRenderer])
const props=defineProps({personal:Boolean,revision:Number})
const data=ref(null),failure=ref(''),plot=ref(null)
const titles=ids=>ids.map(id=>events.value.find(e=>e.id===id)?.name).filter(Boolean)
let chart,observer
async function draw(){
 failure.value=''
 try{
  const info=await api(props.personal?'recommend/interests':'recommend/model')
  if(!chart)return
  data.value=info
  const tooltip={renderMode:'richText',confine:true}
  if(props.personal){
   const scores=Object.keys(games).map(k=>Number(info.find(e=>e.game===k)?.weight||0))
   const max=Math.max(...scores,3)
   chart.setOption({backgroundColor:'transparent',color:['#bafa36'],tooltip,
     radar:{radius:'59%',indicator:Object.values(games).map((name,i)=>({name:name+' '+scores[i],max})),axisName:{fontSize:11,color:'#eef2fb'},splitArea:{areaStyle:{color:['#171e26','#222831']}}},
     series:[{type:'radar',data:[{name:'兴趣权重',value:scores,areaStyle:{opacity:.27}}]}]})
  }else{
   const ids=events.value.filter(e=>e.state!=='已结束').slice(0,12).map(e=>e.id)
   const names=titles(ids)
   const cells=info.edges.filter(r=>ids.includes(r.sourceId)&&ids.includes(r.neighborId)).map(r=>[ids.indexOf(r.neighborId),ids.indexOf(r.sourceId),r.similarity])
   const axis={type:'category',data:names,axisLabel:{interval:0,formatter:s=>s.length>8?s.slice(0,7)+'…':s}}
   chart.setOption({backgroundColor:'transparent',tooltip:{...tooltip,formatter:e=>names[e.value[1]]+' → '+names[e.value[0]]+'\n相似度 '+e.value[2].toFixed(3)},
    grid:{top:14,left:120,right:32,bottom:158},xAxis:{...axis,axisLabel:{...axis.axisLabel,rotate:38}},yAxis:axis,
    visualMap:{min:0,max:1,orient:'horizontal',bottom:4,left:'center',inRange:{color:['#172335','#3b64a2','#29bda3','#c4ff34']}},
    series:[{type:'heatmap',data:cells,label:{show:true,color:'#fff',textBorderColor:'#121921',textBorderWidth:2,formatter:e=>e.value[2].toFixed(2)},itemStyle:{borderWidth:2,borderColor:'#16191f'}}]},true)
  }
 }catch{failure.value='推荐分析暂不可用，请稍后重试'}
}
onMounted(()=>{
 chart=init(plot.value,'dark')
 observer=new ResizeObserver(()=>chart?.resize());observer.observe(plot.value);draw()
})
watch(()=>props.revision,draw)
onUnmounted(()=>{observer?.disconnect();chart?.dispose();chart=null})
</script>
<template>
 <div :class="personal?'personal-plot':'panel pad model'">
  <h3>{{personal?'我的兴趣分布':'赛事相似度与模型覆盖'}}</h3>
  <p v-if="failure">{{failure}}</p>
  <template v-if="data&&!personal">
   <p>最近训练　{{data.trained}}　·　当前行为样本 {{data.profiles}} 人　·　相似关系 {{data.edges.length}} 条</p>
   <p>仅 ItemCF 的前三项覆盖 <strong class="lime">{{data.available?(100*data.reached/data.available).toFixed(1)+'%':'—'}}</strong>，共 {{data.reached}} / {{data.available}} 场候选赛事进入过推荐结果。</p>
   <p>新用户初次推荐　{{titles(data.cold).join('　/　')||'暂无候选赛事'}}</p>
  </template>
  <div class="plot-window"><div ref="plot" :class="personal?'radar':'heat'"></div></div>
  <small v-if="personal">{{data?.length?'根据近 30 天的浏览和当前收藏计算。':'浏览或收藏喜欢的赛事后，这里会展示你的兴趣分布。'}}</small>
  <small v-else>按开赛时间展示前 12 场未完赛项目。行是兴趣来源，列是推荐候选。空格表示自身或未进入前十相似项。</small>
 </div>
</template>
<style scoped>
.model{margin-top:18px}
.plot-window{overflow-x:auto;max-width:100%}
.heat{min-width:760px;height:550px}
.radar{height:256px}
.personal-plot{min-width:0}.personal-plot h3{font-size:16px}
</style>
