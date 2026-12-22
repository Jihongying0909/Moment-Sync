import {test} from 'node:test'
import assert from 'node:assert/strict'
import {watercolorPixels} from '../src/watercolor.js'
test('水彩处理保留尺寸和透明度，不修改原始照片像素',()=>{
 const data=new Uint8ClampedArray([20,60,30,255,210,200,170,128,50,90,100,0,220,210,180,255]);const original=data.slice()
 const out=watercolorPixels({width:2,height:2,data},.8)
 assert.equal(out.length,data.length);assert.deepEqual(data,original);assert.notDeepEqual(out,data)
 for(let i=3;i<data.length;i+=4)assert.equal(out[i],data[i])
 assert.deepEqual(out,watercolorPixels({width:2,height:2,data},.8))
})
test('零强度还原原片，边界像素与小尺寸图片能处理',()=>{
 const data=new Uint8ClampedArray([12,34,56,255]);assert.deepEqual(watercolorPixels({width:1,height:1,data},0),data)
 assert.equal(watercolorPixels({width:1,height:1,data},1).length,4)
 assert.throws(()=>watercolorPixels({width:0,height:1,data}),/无效/)
})
