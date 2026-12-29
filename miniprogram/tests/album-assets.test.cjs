const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const images = require('../services/cloud-images')
test('story covers and timeline photos resolve to actual bundled illustrations',async()=>{
 const dir=path.join(__dirname,'../../deploy/wechat/covers')
 for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.jpg'))){
   const url='/uploads/scenery/'+file.replace('.jpg','.webp')
   const resolved=images.displayUrl(url,{mode:'http'},true)
   assert.equal(resolved,'/modules/memory/covers/'+file)
   assert.equal(images.displayUrl(url,{mode:'cloud'},true),'/assets/scenery/'+file)
   assert.ok(fs.readFileSync(path.join(__dirname,'..',resolved)).equals(fs.readFileSync(path.join(dir,file))))
 }
})
test('local uploads use configured host and private cloud URLs retain tickets',()=>{
 const env={mode:'http',apiBaseUrl:'http://localhost:8080/api'}
 assert.equal(images.displayUrl('/uploads/scenery/avatar-01.webp',env),'http://localhost:8080/uploads/scenery/avatar-01.webp')
 const privateUrl='/api/files/images/00000000-0000-0000-0000-000000000000.jpg?ticket=a'
 assert.equal(images.displayUrl(privateUrl,{mode:'cloud'}),privateUrl)
 assert.equal(images.displayUrl('wxfile://tmp/a.jpg',env),'wxfile://tmp/a.jpg')
})
