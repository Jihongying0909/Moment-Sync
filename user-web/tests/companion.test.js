import {test} from 'node:test'
import assert from 'node:assert/strict'
import {place,Companion} from '../src/companion.js'

test('小拾拖动及窗口缩小时保留完整按钮',()=>{
  assert.deepEqual(place(-200,-100,390,700,72,94),{x:8,y:8})
  assert.deepEqual(place(900,900,390,700,72,94),{x:310,y:598})
})
test('拖动后不打开聊天，轻点及键盘激活仍可打开',()=>{
  const events=[]
  const pet={...Companion.methods,point:{x:40,y:40},move(x,y){this.point={x,y}},$emit:e=>events.push(e)}
  const start={isPrimary:true,button:0,pointerId:1,clientX:0,clientY:0,currentTarget:{setPointerCapture(){}}}
  pet.start(start)
  pet.track({...start,clientX:36})
  pet.open({detail:1})
  assert.deepEqual(pet.point,{x:76,y:40})
  assert.equal(events.length,0)
  pet.open({detail:0})
  pet.start(start)
  pet.track({...start,clientX:2})
  pet.open({detail:1})
  assert.deepEqual(events,['open','open'])
})
test('切换指定动作并保留选择，自动模式从招手开始',()=>{
  const pet={save(){this.saved=this.mode},focus(){}}
  for(const action of ['read','run','photo','sleep','wave','auto']){
    Companion.methods.choose.call(pet,action)
    assert.equal(pet.pose,action==='auto'?'wave':action)
    assert.equal(pet.saved,action)
    assert.equal(pet.menu,false)
  }
})
test('贴边拖动后菜单仍在视口内，释放再定位保持位置',()=>{
  const original=[globalThis.innerWidth,globalThis.innerHeight]
  try{
    globalThis.innerWidth=390
    globalThis.innerHeight=700
    const pet={...Companion.methods,$el:{offsetWidth:72,offsetHeight:94},save(){},drag:{id:4},moved:true}
    pet.move(390,-4)
    pet.end({pointerId:4})
    assert.equal(pet.drag,null)
    pet.layout()
    assert.deepEqual(pet.point,{x:310,y:8})
    assert.equal(pet.above,false)
    assert.equal(pet.point.x+pet.offset+216,382)
  }finally{
    ;[globalThis.innerWidth,globalThis.innerHeight]=original
  }
})
