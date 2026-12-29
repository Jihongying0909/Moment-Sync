import test from 'node:test'
import assert from 'node:assert/strict'
import {recipientLabel} from '../src/recipient-label.js'
import miniLabel from '../../miniprogram/utils/recipient-label.js'

for (const label of [recipientLabel,miniLabel]) {
  test('share labels distinguish peers, groups and missing profiles',()=>{
    const room={id:'15',type:'DIRECT',name:'旧标题',peer:{nickname:'小云',id:'7'}}
    assert.equal(label(room),'小云 · 拾光号 7')
    assert.notEqual(label(room),label({...room,peer:{nickname:'小云',id:'17'}}))
    assert.equal(label({id:'19',type:'GROUP',name:'123'}),'群聊 · 123 · #19')
    assert.equal(label({id:'20',type:'DIRECT'}),'同学 · 私聊 #20')
  })
}
