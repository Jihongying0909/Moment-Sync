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
