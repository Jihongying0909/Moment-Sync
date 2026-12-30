import test from 'node:test'
import assert from 'node:assert/strict'
import {echoes} from '../src/echoes.js'
import mini from '../../miniprogram/utils/echoes.js'
test('同一印记的不同动作保留语义，跨页重叠事件去重，两端一致',()=>{
 const e={actorId:'7',postId:'11',title:'约定',createdAt:'2026-07-09T00:58:22',type:'COMMENT',id:'COMMENT-1'}
 const events=[e,e,{...e,type:'WARM',id:'WARM-2'},{...e,actorId:'8',id:'COMMENT-3'},
   {...e,id:'FOLLOW-8',type:'FOLLOW',postId:null,createdAt:'2026-06-09T12:05:00'}]
 const rows=echoes(events,7,'小禾')
 assert.deepEqual(rows,mini.echoes(events,7,'小禾'))
 assert.equal(rows.length,3)
 assert.deepEqual(rows[0].actions,['评论','温暖'])
 assert.equal(rows[1].who,'我')
 assert.equal(rows[1].month,'')
 assert.equal(rows[2].month,'2026 年 06 月')
 assert.ok(!rows[2].postId)
 assert.equal(rows[0].time,'09 日 00:58')
})
