<script setup>
import {run,mutate} from './state'
const props=defineProps({kind:String,id:String})
function save(png){
 return mutate('arena/art/'+props.kind+'/'+props.id,{png},'图片已更新','PUT')
}
function upload(e){
 const file=e.target.files[0];e.target.value=''
 if(!file)return
 run(async()=>{
   if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8000000)throw Error('请选择 8 MB 以内的 PNG、JPG 或 WebP 图片')
   const img=await createImageBitmap(file)
   const factor=Math.min(1,(['avatar','team'].includes(props.kind)?384:820)/Math.max(img.width,img.height))
   const canvas=document.createElement('canvas')
   canvas.width=Math.max(1,Math.round(img.width*factor));canvas.height=Math.max(1,Math.round(img.height*factor))
   canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
   img.close()
   await save(canvas.toDataURL().split(',')[1])
 })
}
</script>
<template>
 <div class="actions">
  <label class="outline">上传{{kind==='avatar'?'头像':kind==='team'?'队徽':'封面'}}<input hidden type="file" accept="image/png,image/jpeg,image/webp" @change="upload"></label>
  <button type="button" class="lime" @click="run(()=>save(null))">恢复默认图片</button>
 </div>
</template>
<style scoped>label{cursor:pointer}input[hidden]{display:none}</style>
