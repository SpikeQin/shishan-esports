import {ref,computed} from 'vue'
export const fragment=ref(location.hash)
window.addEventListener('hashchange',()=>fragment.value=location.hash)
export const screenId=computed(()=>fragment.value.match(/^#watch\/(\d+)$/)?.[1])
export function watchMatch(id){
 location.hash='watch/'+id
}
export function leaveScreen(){
 if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
 location.hash='home'
}
export async function copyLink(path){
 const url=location.origin+'/'+path
 try{await navigator.clipboard.writeText(url);return '链接已复制'}
 catch{window.prompt('复制链接',url);return ''}
}
