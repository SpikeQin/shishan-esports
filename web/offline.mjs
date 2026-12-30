import { readFile,writeFile,mkdir,readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { previewFile } from './src/brand.js'

const read = p=>readFile('dist/'+p,'utf8')
const folder=resolve('../preview')
await mkdir(folder,{recursive:true})
let html=await read('index.html')
const script=html.match(/<script[^>]*src="\.\/([^"]+)"[^>]*><\/script>/)
const style=html.match(/<link[^>]*href="\.\/([^"]+\.css)"[^>]*>/)
const code=await read(script[1])
const css=await read(style[1])
const media={}
const data={}
async function collect(path){
 const response=await fetch('http://127.0.0.1:18080/'+path)
 if(!response.ok)throw Error(path)
 data[path]=await response.json()
}
await Promise.all(['arena/events','arena/matches','arena/ranking','arena/teams','recommend/hot'].map(collect))
for(const item of data['arena/events'])await collect('arena/events/'+item.id)
for(const item of data['arena/matches'])await collect('arena/matches/'+item.id)
for(const [kind,items] of [['team',data['arena/teams']],['event',data['arena/events']]]){
 for(const item of items.filter(x=>x.cover||x.crest)){
   const r=await fetch('http://127.0.0.1:18080/arena/art/'+kind+'/'+item.id)
   if(!r.ok)throw Error('Failed to read custom artwork')
   media[kind+':'+item.id]='data:image/png;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64')
 }
}
const crests=(await readdir('dist')).filter(file=>/^(crest|event)-.*\.webp$/.test(file))
for(const name of ['hero.webp','LOL.webp','VAL.webp','HOK.webp','CS2.webp','mark.svg','avatar.svg',...crests]){
  media[name]='data:image/'+(name.endsWith('svg')?'svg+xml':'webp')+';base64,'+(await readFile('dist/'+name)).toString('base64')
}
html=html.replace(style[0],()=>'<style>'+css+'</style>').replace('./mark.svg',media['mark.svg'])
  .replace(script[0],()=>'<script>window.SS_DATA='+JSON.stringify(data).replaceAll('<','\\\\u003c')+';window.SS_ASSETS='+JSON.stringify(media)+'</script><script type="module">'+code.replace(/<\/script/gi,'<\\/script')+'</script>')
await writeFile(resolve(folder,previewFile),html)
