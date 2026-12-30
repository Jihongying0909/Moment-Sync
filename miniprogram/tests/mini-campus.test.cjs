const {test}=require('node:test');const assert=require('node:assert/strict');
const {buildCampus,projectedScene,project,position}=require('../modules/scenery/services/mini-campus');
test('两校区有独立实体场景，旋转缩放后的面顶点有限且按深度排列',()=>{
 const y=buildCampus('YUEHAI'),l=buildCampus('LIHU');assert.ok(y.length>500);assert.ok(l.length>500);assert.notDeepEqual(y,l);
 for(const faces of [y,l])for(const yaw of [-3,0,2]){const view=projectedScene(faces,{yaw,pitch:.7,zoom:1.5},350,380);assert.equal(view.length,faces.length);view.forEach((f,i)=>{if(i)assert.ok(f.depth>=view[i-1].depth);for(const p of f.points)assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));});}
});
test('地图中心投影居中，高处向上，缩放扩大中心外点位距离',()=>{
 const c={yaw:0,pitch:.8,zoom:1};const center=project(position(50,50),c,350,380),high=project(position(50,50,2),c,350,380);assert.equal(center.x,175);assert.ok(high.y<center.y);
 const a=project(position(80,50),c,350,380),b=project(position(80,50),{...c,zoom:2},350,380);assert.ok(b.x-center.x>a.x-center.x);
});


test('纸艺地图按画布取景，两校区选中标牌优先且不重叠',()=>{
 const {fitView,layoutPins}=require('../modules/scenery/services/mini-campus');
 const sql=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../../database/seed.sql'),'utf8');
 const coords=[...sql.matchAll(/'SZU-(YH|LH)-\d+'[^\n]*\n\s*JSON_ARRAY\([^)]*\),\s*'[^']+',\s*([\d.]+),\s*([\d.]+),\s*'\/uploads\/scenery\//g)];
 for(const campus of ['YUEHAI','LIHU']) {
   const spots=coords.filter(m=>m[1]===(campus==='YUEHAI'?'YH':'LH'));
   assert.ok(spots.length>=10);
   for(const w of [280,375]) for(const yaw of [-.65,1.7]) {
     const h=w*.89,camera={yaw,pitch:.78,zoom:1};
     const scene=projectedScene(buildCampus(campus),camera,w,h);
     const view=fitView(scene,1,w,h);
     const pin=p=>({x:view.x+p.x*view.scale,y:view.y+p.y*view.scale});
     const vertices=scene.flatMap(f=>f.points.map(pin));
     assert.ok(vertices.every(p=>p.x>0&&p.x<w&&p.y>0&&p.y<h));
     const pins=spots.map(m=>pin(project(position(+m[2],+m[3],.2),camera,w,h)));
     for(const selected of pins) {
       const labels=layoutPins(pins.map(p=>({...p,active:p===selected,width:p===selected?100:40})),w,h,5);
       assert.ok(labels[0].p.active);
       labels.forEach((p,i)=>{
         assert.ok(p.x>=0&&p.y>=0&&p.x+p.w<=w&&p.y+p.h<=h);
         for(const b of labels.slice(0,i)) assert.ok(p.x>=b.x+b.w||b.x>=p.x+p.w||p.y>=b.y+b.h||b.y>=p.y+p.h);
       });
     }
   }
 }
});

test('相邻地点合并，优先选中点，菜单不丢失地点',()=>{
 const {clusterPins}=require('../modules/scenery/services/mini-campus')
 const places=Array.from({length:8},(_,id)=>({id,x:100+id,y:120,active:id===4}))
 const groups=clusterPins(places)
 assert.equal(groups[0].id,4)
 assert.ok(groups.every(g=>g.members.length<=6))
 assert.equal(new Set(groups.flatMap(g=>g.members.map(m=>m.id))).size,8)
})