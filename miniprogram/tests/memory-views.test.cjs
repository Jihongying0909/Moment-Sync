const {test}=require('node:test');
const assert=require('node:assert/strict');
function page(file) {
  let instance;
  const source=require('node:fs').readFileSync(require.resolve(file),'utf8');
  require('node:vm').runInNewContext(source,{require:()=>({}),Page:p=>{instance=p;}});
  instance.setData=patch=>Object.assign(instance.data,patch);
  return instance;
}
test('个人页直接进入指定记忆视图，登录回跳也保留视图',()=>{
  const profile=page('../pages/profile/index.js');
  const timeline=page('../modules/memory/pages/timeline/index.js');
  timeline.loadTimeline=()=>{};
  let count=0;
  profile.ensureAuthedNavigate=(url,open)=>open({openTimeline(query){
    count++;
    assert.ok(url.endsWith('?view='+query.view));
    timeline.onLoad(query);
  }});
  for(const view of ['calendar','footprint','badges','film']) {
    profile.onOpenMemoryView({currentTarget:{dataset:{view}}});
    assert.equal(timeline.data.activeView,view);
  }
  profile.onOpenMemoryView({currentTarget:{dataset:{view:'bad'}}});
  assert.equal(count,4);
});
test('放映机单张不播放，多张可循环，退出暂停',()=>{
  const t=page('../modules/memory/pages/timeline/index.js');
  const step=step=>t.stepFilm({currentTarget:{dataset:{step}}});
  t.data.film=[{}];t.toggleFilm();step(-1);
  assert.equal(t.data.playing,false);assert.equal(t.data.frame,0);
  t.data.film=[{},{},{}];t.toggleFilm();step(-1);
  assert.equal(t.data.playing,true);assert.equal(t.data.frame,2);
  step(1);assert.equal(t.data.frame,0);
  t.onHide();assert.equal(t.data.playing,false);
});

test('视频不当照片用，混合媒体仅取图片',()=>{
  const {normalizePostPreview}=require('../modules/memory/services/memory-model')
  const media=[{type:'VIDEO',url:'/test.mp4'}]
  assert.equal(normalizePostPreview({id:'1',media}).imageUrl,'')
  media.push({type:'IMAGE',url:'/test.jpg'})
  assert.equal(normalizePostPreview({id:'1',media}).imageUrl,'/test.jpg')
})
test('筛选年度、跳过坏图、恢复重试、离页销毁音频',()=>{
 const t=page('../modules/memory/pages/timeline/index.js')
 t.fullFilm=['2024','2025','2025'].map((year,id)=>({displayDate:year+'-02-04',id}))
 t.filterFilm('2025')
 assert.equal(t.data.film.length,2)
 t.stepFilm({currentTarget:{dataset:{step:1}}})
 t.skipPhoto({currentTarget:{dataset:{id:1}}})
 assert.equal(t.data.film[t.data.frame].id,2)
 t.retryFilm()
 assert.equal(t.data.film.length,2)
 let destroyed=0;t.audio={destroy(){destroyed++}}
 t.onHide();t.onUnload();assert.equal(destroyed,1)
})