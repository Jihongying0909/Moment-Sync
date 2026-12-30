import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {compile} from '@vue/compiler-dom'
for(const name of ['inbox','chat-tools','campus-map','journal-view','camera','companion','mail','notifications','people','features','social-hub','profile','spot-detail','post-actions','post-editor','post-detail','feed-bar','user-card','annual-report','workshop','main'])test(name+' Vue 模板可编译',()=>{
 const source=readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')
 for(const match of source.matchAll(/template:\s*`([\s\S]*?)`/g))compile(match[1])
})
