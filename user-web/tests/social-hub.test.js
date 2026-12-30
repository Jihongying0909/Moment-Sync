import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRenderer,h} from 'vue'
import {SocialHub,BUDDY_SCENES,PACT_TEMPLATES,normalizeSceneKey,sceneMeta,formatClock} from '../src/social-hub.js'

function mountHub(t,user,handler){
  const saved=new Map()
  const globals={
    window:new EventTarget(),
    sessionStorage:{getItem:()=>null},
    fetch:async(path,options)=>Response.json({code:0,data:await handler(path,options)})
  }
  for(const [k,v] of Object.entries(globals)){
    saved.set(k,Object.getOwnPropertyDescriptor(globalThis,k))
    Object.defineProperty(globalThis,k,{value:v,configurable:true})
  }
  let ctx
  const host=createRenderer({createElement:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}})
  const app=host.createApp({setup(){ctx=SocialHub.setup({user},{emit(){}});return ()=>h('div')}})
  app.mount({})
  t.after(()=>{
    app.unmount()
    for(const [k,v] of saved){
      if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]
    }
  })
  return ctx
}
const tick=()=>new Promise(r=>setImmediate(r))

test('六大结伴打卡场景识别与番茄钟时间格式化',()=>{
  assert.equal(BUDDY_SCENES.length,7)
  assert.ok(PACT_TEMPLATES.length>=6)
  assert.equal(normalizeSceneKey('阅读摘录'),'READING')
  assert.equal(normalizeSceneKey('期末图书馆自习'),'STUDY')
  assert.equal(normalizeSceneKey('元平夜跑'),'SPORTS')
  assert.equal(normalizeSceneKey('花期摄影约拍'),'PHOTO')
  assert.equal(normalizeSceneKey('算法竞赛共学'),'SKILL')
  assert.equal(normalizeSceneKey('早起早餐习惯'),'LIFE')
  assert.equal(sceneMeta('READING').badge,'📖 阅读摘录')
  assert.equal(formatClock(25*60),'25:00')
  assert.equal(formatClock(65),'01:05')
})

test('同频广场加载共学看板、番茄专注带入时长与提交图文打卡闭环',async t=>{
  const calls=[]
  let checkinsSubmitted=0
  const hub=mountHub(t,{id:'2',nickname:'小光'},async(path,opts)=>{
    calls.push({path,method:opts?.method||'GET',body:opts?.body})
    if(path==='/api/buddies/pulse'){
      return {activeRooms:6,totalParticipants:22,totalCheckins:38,totalFocusMinutes:1680,spotlights:[]}
    }
    if(path.startsWith('/api/buddies?')){
      return {items:[{id:'301',userId:'2',title:'乡土中国共读打卡',category:'READING',memberCount:3,maxMembers:6,targetDays:7,dailyMinutes:45,checkinCount:9}],total:1}
    }
    if(path==='/api/buddies/301'){
      return {
        id:'301',userId:'2',title:'乡土中国共读打卡',category:'READING',joined:true,
        signupCount:3,capacity:6,targetDays:7,dailyMinutes:45,myStreakDays:3,
        leaderboard:[{userId:'2',nickname:'小光',checkinCount:3,streakDays:3,focusMinutes:135,checkedInToday:checkinsSubmitted>0}],
        checkins:[]
      }
    }
    if(path==='/api/buddies/301/messages')return []
    if(path==='/api/buddies/301/checkins'){
      checkinsSubmitted++
      return {id:'901',streakDays:4,postId:'501',checkinCount:10,totalFocusMinutes:1725}
    }
    return {items:[],total:0}
  })
  await tick();await tick()
  assert.equal(hub.pulse.value.activeRooms,6)
  assert.equal(hub.list.value.length,1)

  await hub.openItem({id:'301'},'buddies')
  assert.equal(hub.detail.value.title,'乡土中国共读打卡')

  hub.selectPomoPreset(45)
  assert.equal(hub.pomoLeft.value,45*60)
  hub.completePomo()
  assert.equal(hub.pomoDone.value,true)
  assert.equal(hub.checkinForm.value.focusMinutes,45)
  assert.match(hub.checkinForm.value.content,/45 分钟/)

  await hub.submitCheckin()
  assert.equal(checkinsSubmitted,1)
  assert.match(hub.notice.value,/连续打卡 4 天/)

  hub.togglePomo()
  assert.equal(hub.pomoRunning.value,true)
  hub.closeDetail()
  assert.equal(hub.pomoRunning.value,false)
  assert.equal(hub.detail.value,null)
})

test('我的今日打卡待办提醒看板汇总待打卡数与已完成数',async t=>{
  const hub=mountHub(t,{id:'2',nickname:'小光'},async(path)=>{
    if(path==='/api/buddies/pulse'){
      return {
        activeRooms:17,totalParticipants:68,totalCheckins:36,todayCheckins:18,totalFocusMinutes:1820,
        myJoinedCount:3,myCheckedTodayCount:1,myPendingTodayCount:2,
        myTodos:[
          {id:'204',title:'期末早八图书馆沉浸自习',category:'STUDY',joined:true,checkedInToday:false,myStreakDays:2,dailyMinutes:90},
          {id:'212',title:'深大落日与晚霞猎人',category:'PHOTO',joined:true,checkedInToday:false,myStreakDays:1,dailyMinutes:30},
          {id:'203',title:'乡土中国共读摘录',category:'READING',joined:true,checkedInToday:true,myStreakDays:3,dailyMinutes:45}
        ],
        spotlights:[{id:'205',title:'六级每日150词打卡',category:'STUDY',joined:false,memberCount:4,maxMembers:8,checkinCount:5}]
      }
    }
    return {items:[],total:0}
  })
  await tick();await tick()
  assert.equal(hub.displayPulse.value.myJoinedCount,3)
  assert.equal(hub.displayPulse.value.myPendingTodayCount,2)
  assert.equal(hub.displayPulse.value.myCheckedTodayCount,1)
  assert.equal(hub.displayPulse.value.myTodos[0].checkedInToday,false)
  assert.equal(hub.displayPulse.value.spotlights.length,1)
})


test('发起结伴打卡可选创建打卡群聊，并支持退出打卡与退出圈子',async t=>{
  const calls=[]
  const hub=mountHub(t,{id:'6',nickname:'吉虹颖'},async(path,opts)=>{
    const method=opts?.method||'GET'
    const body=opts?.body?JSON.parse(opts.body):null
    calls.push({path,method,body})
    if(path==='/api/buddies'&&method==='POST'){
      return {id:'401',hasGroupChat:Boolean(body?.createGroupChat),conversationId:body?.createGroupChat?'8801':null}
    }
    if(path==='/api/buddies/401'){
      return {id:'401',userId:'6',title:body?.title||'晚霞打卡团',category:'PHOTO',joined:true,hasGroupChat:true,conversationId:'8801',signupCount:1,capacity:6}
    }
    if(path==='/api/buddies/401/messages')return []
    if(path==='/api/buddies/212/signups/me'&&method==='DELETE')return {joined:false}
    if(path==='/api/circles/9/members/me'&&method==='DELETE')return {joined:false}
    return {items:[],total:0}
  })
  await tick();await tick()

  hub.openCreate('buddies')
  assert.equal(hub.form.value.createGroupChat,true)
  hub.form.value.title='文山湖晚霞追光打卡局'
  hub.form.value.groupChatName='文山湖追光打卡群'
  await hub.saveCreate()
  const createCall=calls.find(c=>c.path==='/api/buddies'&&c.method==='POST')
  assert.equal(createCall.body.createGroupChat,true)
  assert.equal(createCall.body.groupChatName,'文山湖追光打卡群')
  assert.match(hub.notice.value,/专属打卡群聊已同步创建/)

  await hub.leaveBuddyItem({id:'212',title:'落日打卡'},false)
  assert.ok(calls.some(c=>c.path==='/api/buddies/212/signups/me'&&c.method==='DELETE'))

  await hub.leaveCircleItem({id:'9',name:'校园摄影社'},false)
  assert.ok(calls.some(c=>c.path==='/api/circles/9/members/me'&&c.method==='DELETE'))
})
