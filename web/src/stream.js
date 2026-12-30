// One retry timer per viewer. Re-read the snapshot after a gap in delivery.
export function subscribe(path,{onFrame,onState}){
 let source,timer,attempt=0,disposed=false,connected=false
 function release(){
  clearTimeout(timer)
  if(!source)return
  source.onmessage=source.onopen=source.onclose=source.onerror=null
  source.close()
  source=null
 }
 function ready(){
  const resumed=connected
  connected=true
  attempt=0
  onState(true,resumed)
 }
 function retry(){
  release()
  if(disposed)return
  onState(false)
  if(navigator.onLine)timer=setTimeout(connect,Math.min(12000,1000*2**attempt++))
 }
 function connect(){
  if(disposed||source)return
  clearTimeout(timer)
  if(!navigator.onLine){onState(false);return}
  try{
   const protocol=location.protocol==='https:'?'wss:':'ws:'
   source=new WebSocket(protocol+'//'+location.host+'/ws/'+path)
   source.onopen=ready
   source.onclose=retry
   source.onmessage=event=>{
    let frame
    try{frame=JSON.parse(event.data)}catch{retry();return}
    if(frame?.id!=null)onFrame(frame)
   }
  }catch{retry()}
 }
 window.addEventListener('online',connect)
 window.addEventListener('offline',retry)
 connect()
 return ()=>{
  disposed=true
  window.removeEventListener('online',connect)
  window.removeEventListener('offline',retry)
  release()
 }
}
