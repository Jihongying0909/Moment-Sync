const assert=require('node:assert/strict')
const {test}=require('node:test')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {runInNewContext}=require('node:vm')
function fixture(){
  const timers=new Map(),calls=[]
  let saved,pal
  const router={ROUTES:{},openAgentChat:()=>calls.push('chat'),openTimeline:q=>calls.push(q.view)}
  const wx={getStorageSync:()=>saved,setStorageSync:(_,v)=>saved=v,getWindowInfo:()=>({windowWidth:375,windowHeight:700})}
  runInNewContext(readFileSync(join(__dirname,'../components/camera-pal/index.js'),'utf8'),{
    Component:c=>pal={...c,...c.methods,setData(p){Object.assign(this.data,p)}},
    wx,require:()=>({getServices:()=>({router,auth:{isAuthenticated:()=>true}})}),
    setInterval(fn,ms){timers.set(ms,fn);return ms},clearInterval:ms=>timers.delete(ms),clearTimeout(){},setTimeout(){}
  })
  pal.lifetimes.attached.call(pal)
  return {pal,timers,calls}
}
const touch=(clientX,clientY)=>({touches:[{clientX,clientY}]})
const event=mode=>({currentTarget:{dataset:{mode}}})
test('拖动限制在窗口内，切页还原位置，松手不会误开助手',async()=>{
 const {pal,calls}=fixture()
 pal.begin(touch(300,500));pal.move(touch(-500,1000));pal.end();pal.chat()
 await Promise.resolve()
 assert.equal(calls.length,0)
 assert.equal(pal.data.x,6)
 assert.ok(pal.data.y+83<=700)
 pal.stop();pal.start()
 assert.equal(pal.data.x,6)
 pal.begin(touch(10,610));pal.end();pal.chat()
 await Promise.resolve()
 assert.deepEqual(calls,['chat'])
})
test('小拾睡觉和静音时不说话，离开页面停用时钟',()=>{
 const {pal,timers}=fixture()
 pal.pick(event('sleep'));timers.get(55000)()
 assert.equal(pal.data.line,'')
 pal.pick(event('read'));timers.get(55000)()
 assert.ok(pal.data.line)
 pal.mute({detail:{value:true}});pal.start();timers.get(55000)()
 assert.equal(pal.data.line,'')
 assert.equal(pal.data.pose,'read')
 pal.stop()
 assert.equal(timers.size,0)
})
test('故事集翻页锁定、边界和方向',()=>{
 let page
 runInNewContext(readFileSync(join(__dirname,'../modules/memory/pages/story-detail/index.js'),'utf8'),{
  Page:p=>page=p,require:()=>({}),clearTimeout(){},setTimeout(){}
 })
 page.setData=patch=>Object.assign(page.data,patch)
 page.data.story={posts:[{},{},{}]}
 const flip=step=>page.flip({currentTarget:{dataset:{step}}})
 flip(-1);assert.equal(page.data.leaf,0)
 flip(1);flip(1);assert.equal(page.data.leaf,1)
 page.finishFlip();flip(-1);assert.equal(page.data.reverse,true)
})

test('双击小拾打开页面内迷你AI聊天框并支持直接问答与展开全屏',async()=>{
  const timers=new Map(),calls=[]
  let saved={},pal,nowMs=1000
  const realNow=Date.now
  Date.now=()=>nowMs
  try{
    const router={
      ROUTES:{AGENT_CHAT:'/modules/agent/pages/chat/index'},
      openAgentChat:()=>calls.push('fullChat'),
      openDetail:id=>calls.push('post:'+id)
    }
    const http={
      request:async(opts)=>{
        calls.push('api:'+opts.path+':'+opts.data.message)
        return {
          reply:'为你找到了在汇典楼写下的两篇印记～',
          posts:[{id:'240',title:'图书馆早八自习记录',campusLocation:'汇典楼',createdAt:'2026-12-28 08:30:00'}]
        }
      }
    }
    const wx={
      getStorageSync:k=>saved[k],
      setStorageSync:(k,v)=>{saved[k]=v},
      removeStorageSync:k=>{delete saved[k]},
      getWindowInfo:()=>({windowWidth:375,windowHeight:700})
    }
    runInNewContext(readFileSync(join(__dirname,'../components/camera-pal/index.js'),'utf8'),{
      Component:c=>pal={...c,...c.methods,setData(p){Object.assign(this.data,p)}},
      wx,Date,
      require:()=>({getServices:()=>({router,http,auth:{isAuthenticated:()=>true,getUser:()=>({id:'6',nickname:'吉虹颖'})}})}),
      setInterval(fn,ms){timers.set(ms,fn);return ms},clearInterval:ms=>timers.delete(ms),clearTimeout(){},setTimeout(){}
    })
    pal.lifetimes.attached.call(pal)

    // 单击一下不会直接跳走，也不会立刻打开迷你聊天框
    pal.moved=false
    pal.tapCamera()
    assert.equal(pal.data.miniChat,false)
    assert.equal(calls.length,0)

    // 220ms 内第二次点击（双击） -> 立即弹出迷你 AI 聊天框！
    nowMs+=220
    pal.tapCamera()
    assert.equal(pal.data.miniChat,true)

    // 在迷你聊天框内直接发送消息并收到关联印记卡片
    pal.onMiniInput({detail:{value:'找找图书馆的印记'}})
    await pal.onMiniSend()
    assert.equal(pal.data.miniMessages.length,3)
    assert.equal(pal.data.miniMessages[2].posts[0].id,'240')
    assert.ok(Array.isArray(saved['pal.history.6']))

    // 点击卡片打开印记详情并自动收起迷你框
    pal.onMiniOpenPost({currentTarget:{dataset:{id:'240'}}})
    assert.equal(pal.data.miniChat,false)
    assert.ok(calls.includes('post:240'))

    // 再次双击唤出后点击「展开 ↗」可进入全屏拾光助手
    nowMs+=1000
    pal.tapCamera()
    nowMs+=180
    pal.tapCamera()
    assert.equal(pal.data.miniChat,true)
    pal.expandFullChat()
    await Promise.resolve()
    assert.equal(pal.data.miniChat,false)
    assert.ok(calls.includes('fullChat'))
  }finally{
    Date.now=realNow
  }
})
