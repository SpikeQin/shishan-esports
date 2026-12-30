import { chromium } from 'playwright-core'
import { previewFile } from './src/brand.js'
import { mkdirSync,readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

import {initialTeams} from '../db/rosters-2026.mjs'

const site=process.argv[2]||pathToFileURL(resolve('../preview',previewFile)).href
const db=process.env.SS_SCHEMA||'shishan_arena'
const online=site.startsWith('http')&&!site.includes('5174')
mkdirSync('../preview',{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 for(const width of [1440,390,768,1024,360]){
  const errors=[]
  const page=await browser.newPage({viewport:{width,height:width===1440?970:844},locale:'zh-CN'})
  page.setDefaultTimeout(6500)
  page.on('pageerror',err=>{console.log(err.message);errors.push(err.message)})
  const button=name=>page.getByRole('button',{name,exact:true}).first()
  const click=async name=>button(name).click()
  async function fit(){
    const w=await page.evaluate(()=>document.documentElement.scrollWidth)
    assert.equal(w,width)
  }
  const capture=async name=>{if(db==='shishan_arena'&&!online)await page.screenshot({path:'../preview/'+name+'.png'})}
  try{
   await page.goto(site)
   await page.waitForSelector('article')
   await page.waitForSelector('.hero .cta')
   await page.evaluate(()=>document.fonts.ready)
   await fit()
   if(width===390||width===1440)await capture(width===390?'手机端':'首页')
   await click('下一场')
   const focus=page.locator('.dots button[aria-label*="无畏契约院系对抗赛"]')
   if(await focus.count())await focus.click()
   else{
     await click('赛事中心')
     await page.locator('article').filter({hasText:'无畏契约院系对抗赛'}).locator('.card').click()
   }
   if(await focus.count())await click('查看赛事')
   await click('参赛阵容')
   await page.getByText(/ZmjjKK/).first().waitFor()
   await click('首页')
   await click('我的战队')
   await page.getByText(initialTeams[0].players[5],{exact:true}).last().waitFor()
   const crests=await page.locator('.club .team-logo').evaluateAll(nodes=>Promise.all(nodes.map(async img=>{
     await img.decode()
     const rect=img.getBoundingClientRect(),label=img.parentElement.getBoundingClientRect()
     return {key:img.dataset.crest,fit:getComputedStyle(img).objectFit,dy:Math.abs(rect.top+rect.bottom-label.top-label.bottom)/2,
       offline:img.src.startsWith('data:image/webp'),square:rect.width===rect.height&&rect.width>0}
   })))
   assert.equal(new Set(crests.map(c=>c.key)).size,64)
   for(const c of crests)assert.ok(c.square&&c.dy<=1&&c.fit==='contain'&&(online||c.offline),JSON.stringify(c))
   await fit()
   if(width===1440)await capture('战队名录')
   await page.getByPlaceholder('搜索战队或选手').fill('Faker')
   assert.equal(await page.locator('.club').count(),1)
   await click('积分榜')
   await page.waitForSelector('tbody tr')
   await fit()
   await click('搜索赛事')
   await page.getByLabel('搜索赛事或游戏').fill('CS2')
   assert.ok(await page.locator('article').count()>=3)
   await page.locator('article').filter({hasText:'IEM 科隆 Major'}).waitFor()
   await click('首页')
   await page.locator('button.match').first().click()
   await page.waitForSelector('.board')
   await click('关闭')
   if(online && [390,1440].includes(width)){
    const rows=readFileSync('../.local/'+db+'-accounts.txt','utf8').trim().split('\n').slice(1).map(l=>l.split('\t'))
    const captain=rows.find(([name])=>name===initialTeams[0].players[0])[1]
    const referees=rows.filter(([,login])=>login==='referee'||login==='referee2').map(([,login])=>login)
    assert.ok(referees.includes('referee'))
    for(const name of [captain,...referees,'admin']){
      const [,login,pwd]=rows.find(r=>r[1]===name)
      await click('登录')
      await page.getByPlaceholder('请输入账号').fill(login)
      await page.locator('[type=password]').fill(pwd)
      await page.locator('dialog .accent').click()
      await page.waitForSelector('dialog[open]',{state:'hidden'})
      await page.waitForSelector('.account')
      if(name===captain){
        await click('我的战队')
        await page.getByText('队长',{exact:true}).first().waitFor()
        // 首页热度和固定赛程都会变化，按蚀山制造的实际报名资格选择赛事。
        const get=async path=>(await page.request.get(new URL('/api/arena/'+path,site).href,{failOnStatusCode:true})).json()
        const [events,{entries}]=await Promise.all([get('events'),get('mine')])
        const open=events.find(e=>e.game==='LOL'&&e.state==='报名中'&&e.count+e.pending<e.capacity&&
          !entries.some(r=>r.event_id===e.id&&!['REJECTED','WITHDRAWN'].includes(r.status)))
        const event=open||events.find(e=>e.game==='LOL'&&e.state==='已结束')
        assert.ok(event,'缺少可验证的英雄联盟赛事')
        await page.goto(new URL('#event/'+event.id,site).href)
        await page.locator('.mast h2').filter({hasText:event.name}).waitFor()
        if(open){
          await page.waitForSelector('.pick')
          assert.equal(await page.locator('.pick input:checked').count(),5)
          assert.equal(await page.locator('.pick input').count(),6)
        }else{
          await page.locator('.mast small').filter({hasText:'已结束'}).waitFor()
          assert.equal(await page.locator('.registration').count(),0)
        }
        console.log('报名状态验证',event.name,event.state)
        await click('首页')
        await click('为你推荐')
        await page.waitForSelector('.reason')
      }else{
        await page.locator('.account').click()
        if(name==='admin'){
          await click('赛事管理与看板')
          await page.waitForSelector('canvas')
          await page.getByText('七日访问',{exact:true}).click()
          await page.waitForTimeout(850)
          if(width===1440 && db==='shishan_arena')await page.screenshot({path:'../preview/运营看板.png'})
          await fit()
          for(const tab of ['赛事管理','报名审核','赛事列表','发布赛事','返回列表','赛程编排','用户管理','系统管理']){
            await click(tab)
            await fit()
          }
        }else{
          await click('执裁工作台')
          await page.waitForSelector('button.match')
        }
      }
      await page.locator('.account').click()
      await click('退出登录')
      await button('登录').waitFor()
    }
   }
   assert.deepEqual(errors,[])
   console.log(width,online?'app':'offline','passed')
  }catch(e){await page.screenshot({path:'../.local/issue.png'});throw e}finally{await page.close()}
 }
}finally{await browser.close()}
