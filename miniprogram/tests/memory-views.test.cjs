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
