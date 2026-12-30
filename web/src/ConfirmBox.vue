<script setup>
import {ref,watch,onMounted,onBeforeUnmount} from 'vue'
import {confirmation,modal,me,page} from './state'
import {fragment} from './screen'

const dialog=ref(null),note=ref('')
const task=confirmation.value
function finish(ok=false){
 if(confirmation.value!==task)return
 if(ok&&task.reason&&!note.value.trim())return
 dialog.value?.close()
 confirmation.value=null
 task.resolve(ok&&(task.reason?note.value.trim():true))
}
watch([modal,page,fragment,()=>me.value?.id],()=>finish(),{flush:'sync'})
onMounted(()=>dialog.value.showModal())
onBeforeUnmount(()=>finish())
</script>
<template>
 <dialog class="confirm-box" ref="dialog" aria-labelledby="action-name" aria-describedby="action-note" @cancel.prevent="finish()">
  <form @submit.prevent="finish(true)">
   <h2 id="action-name">{{task.action}}</h2>
   <p id="action-note">{{task.message}}</p>
   <label v-if="task.reason">{{task.reason}}
    <textarea v-model="note" required :maxlength="task.limit" rows="3" :placeholder="'请填写'+task.reason" autofocus></textarea>
    <small>{{note.length}} / {{task.limit}}</small>
   </label>
   <div class="actions">
    <button type="button" class="outline" :autofocus="!task.reason" @click="finish()">返回</button>
    <button type="submit" class="accent" :disabled="!!task.reason&&!note.trim()">确认{{task.action}}</button>
   </div>
  </form>
 </dialog>
</template>
