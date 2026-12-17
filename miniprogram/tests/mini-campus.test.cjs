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
