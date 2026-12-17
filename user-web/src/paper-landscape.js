import * as THREE from 'three'

// 手绘底图的百分比坐标；模型是纸艺重绘，不是校园测绘数据。
const X=x=>(x/100-.5)*9, Z=y=>(y/100-.5)*12
const outline=[[3,26],[63,2],[71,18],[68,39],[83,40],[98,47],[91,66],[94,87],[65,96],[36,98],[25,82],[24,58]]
const north=[[8,31],[12,22],[28,13],[44,9],[59,3],[69,5],[79,17],[89,18],[93,25],[81,31],[60,29],[42,38],[22,36]]
export function addCampusLandscape({scene,campus,spots,mesh,material,resources}){
 const lihu=campus==='LIHU',group=new THREE.Group();group.name='complete-paper-landscape';scene.add(group)
 const grass=material('#b5c394'),bank=material('#ded3ad'),water=material('#83b9c0'),waterLight=material('#c2e1d7'),path=material('#f8efd7'),road=material('#c9c6af'),white=material('#fff7e5'),brick=material('#c38e72'),roof=material('#899f92'),glass=material('#70948e'),trunk=material('#9c8062'),greens=['#7d9b75','#9bb28a','#b7c798','#cad3a0'].map(material),pink=material('#d9abb0'),yellow=material('#e4c777')
 const animated=[],hills=[]
 function terrain(x,z){return hills.reduce((height,h)=>Math.max(height,h.height*Math.sqrt(Math.max(0,1-((x-h.x)/h.sx)**2-((z-h.z)/h.sz)**2))),0)+.13}
 function box(w,h,d,x,y,z,m=white,parent=group){return mesh(new THREE.BoxGeometry(w,h,d),m,x,y,z,parent)}
 function polygon(points,depth,y,m){const s=new THREE.Shape();points.forEach(([x,z],i)=>i?s.lineTo(X(x),-Z(z)):s.moveTo(X(x),-Z(z)));s.closePath();const geo=new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:false});geo.rotateX(-Math.PI/2);return mesh(geo,m,0,y,0,group)}
 function ribbon(points,width,y,m){const curve=new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(X(x),y,Z(z))));const vertices=[],indices=[];const steps=points.length*12;for(let i=0;i<=steps;i++){const t=i/steps,p=curve.getPoint(t),v=curve.getTangent(t),n=new THREE.Vector3(-v.z,0,v.x).normalize().multiplyScalar(width/2);vertices.push(p.x+n.x,p.y,p.z+n.z,p.x-n.x,p.y,p.z-n.z);if(i<steps){const a=i*2;indices.push(a,a+2,a+1,a+1,a+2,a+3)}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();const r=mesh(g,m,0,0,0,group);r.castShadow=false;return r}
 function lake(points){polygon(points,.13,.012,bank);const cx=points.reduce((a,p)=>a+p[0],0)/points.length,cz=points.reduce((a,p)=>a+p[1],0)/points.length;polygon(points.map(([x,z])=>[cx+(x-cx)*.92,cz+(z-cz)*.94]),.025,.146,water);for(let i=0;i<4;i++){const g=new THREE.Group();group.add(g);g.position.set(X(cx)+(i-1.5)*.13,.178,Z(cz)+(i%2)*.19);const arc=mesh(new THREE.TorusGeometry(.16+i*.035,.009,3,24,Math.PI*.8),waterLight,0,0,0,g);arc.rotation.x=-Math.PI/2;animated.push({g,base:g.position.z,phase:i})}}
 function hill(x,z,sx,sz,height){const h=mesh(new THREE.SphereGeometry(1,12,6,0,Math.PI*2,0,Math.PI/2),greens[1],X(x),.12,Z(z),group);h.scale.set(sx,height,sz);hills.push({x:X(x),z:Z(z),sx,sz,height})}
 function tree(x,z,i=0,base=.16){const px=X(x),pz=Z(z),h=.28+(i%4)*.07;base=Math.max(.15,terrain(px,pz));mesh(new THREE.CylinderGeometry(.025,.04,h,5),trunk,px,base+h/2,pz,group);const color=i%17===0?pink:i%19===0?yellow:greens[i%4];if(i%3===0){mesh(new THREE.ConeGeometry(.15,h+.18,5),color,px,base+h+.08,pz,group)}else{const crown=mesh(new THREE.IcosahedronGeometry(.19+(i%3)*.025,0),color,px,base+h+.1,pz,group);crown.scale.y=1.25}}
 function building(x,z,w,d,h,i=0,rotation=0){if(spots.some(s=>(s.category==='ARCHITECTURE'||/听山/.test(s.name))&&Math.hypot(X(s.mapX)-X(x),Z(s.mapY)-Z(z))<.8))return;const g=new THREE.Group();g.position.set(X(x),.15,Z(z));g.rotation.y=rotation;group.add(g);const wall=i%3===0?brick:white;box(w,h,d,0,h/2,0,wall,g);box(w+.055,.055,d+.055,0,h+.025,0,i%3===0?bank:roof,g);box(w+.09,.04,d+.09,0,.025,0,bank,g);for(let r=0;r<Math.max(1,Math.floor(h/.15));r++){box(w*.81,.035,.012,0,.13+r*.15,d/2+.008,glass,g);box(.012,.035,d*.73,w/2+.008,.13+r*.15,0,glass,g)}if(i%4===0)box(w*.35,.08,d*.4,0,h+.09,0,bank,g)}
 // 整片校园有纸层厚度，原图里所有建筑区均用实体楼群重绘。
 polygon(outline,.20,-.19,bank);polygon(outline,.055,.015,grass)
 if(lihu){polygon(north,.18,.07,greens[1]);hill(37,23,1.7,1.25,.6);hill(60,14,1.4,1.15,.85);hill(77,23,1.25,.72,.48)
  lake([[42,39],[48,40],[52,45],[62,46],[71,42],[75,43],[70,48],[71,52],[62,54],[54,54],[48,53],[44,49],[42,46],[39,46]])
  lake([[48,33],[54,32],[55,35],[52,39],[51,40],[49,39]])
 }else{hill(54,64,.68,.72,.32);hill(24,30,.75,1.15,.26)}
 lake([[47,58],[48,60],[45,64],[44,67],[40,69],[38,70],[36,68],[36,65],[40,63],[43,61]])
 lake([[32,71],[36,71],[36,74],[33,79],[31,81],[30,78],[30,74]])
 lake([[21,31],[23,32],[24,34],[21,35],[19,34]])
 if(lihu)lake([[70,53],[72,54],[70,67],[66,76],[62,82],[58,85],[57,83],[62,77],[66,65]])
 const mainRoad=[[65,6],[68,20],[67,36],[66,52],[64,68],[62,82],[66,94]]
 ribbon(mainRoad,.25,.09,road);ribbon(mainRoad,.025,.098,white)
 const spine=[[47,12],[50,24],[57,32],[51,39],[43,46],[30,54],[29,66],[34,80],[49,94]]
 ribbon(spine,.17,.087,lihu?path:brick)
 for(const route of [[[26,38],[37,41],[44,48],[49,55],[61,59],[72,61],[86,63]],[[34,90],[46,83],[58,72],[62,58],[69,43],[79,38]],[[23,29],[29,22],[39,19],[50,22],[61,26]],[[28,56],[38,53],[42,45],[50,42],[58,40]],[[73,88],[81,83],[87,73],[87,58],[83,47]],[[38,72],[43,77],[52,80],[59,84]]])ribbon(route,.105,.092,path)
 if(lihu)ribbon([[16,35],[19,24],[30,19],[32,23],[45,21],[55,17],[49,12],[56,7],[61,8],[59,11],[65,11],[61,16]],.09,.73,path)
 // 南区宿舍、东部教学区、中心庭院：逐栋搭建，屋顶、窗带和底座都可从侧面看到。
 for(let row=0;row<5;row++)for(let col=0;col<5;col++)building(38+col*4.3+Math.sin(row)*1.6,73+row*3.7,.25+(col%2)*.08,.32,.32+((row+col)%4)*.12,row*5+col,-.25)
 for(let row=0;row<5;row++)for(let col=0;col<3;col++)building(78+col*4,47+row*8,.33,.50,.4+((row+col)%3)*.17,40+row*3+col,-.32)
 for(const [i,b]of [[35,45,.5,.45,.55],[43,47,.5,.38,.65],[50,46,.3,.6,.48],[56,45,.25,.7,.6],[36,57,.55,.35,.43],[51,56,.38,.38,.46],[61,54,.30,.5,.4],[32,26,.65,.34,.5],[26,27,.42,.4,.43],[25,24,.3,.45,.43],[34,19,.52,.35,.5],[44,16,.4,.5,.65],[49,24,.55,.38,.45]].entries()){if(!lihu||b[1]>37)building(...b,i+70,.15)}
 if(lihu){for(let r=0;r<4;r++)for(let c=0;c<3;c++)building(23+c*4,36+r*3.5,.3,.42,.37+(r%2)*.16,100+r*3+c,.3);building(60,28,.32,.42,.6,118);building(65,26,.27,.34,.72,119);building(76,23,.25,.3,.85,120)}
 // 椭圆跑道由层叠实体纸环构成，场地、看台、球门一起抬离地面。
 if(!lihu){const g=new THREE.Group();g.position.set(X(64),.12,Z(20));g.rotation.y=-.25;group.add(g);function oval(a,b,y,m){const o=mesh(new THREE.CylinderGeometry(1,1,.045,48),m,0,y,0,g);o.scale.set(a,1,b)}oval(.65,.99,.02,bank);oval(.59,.93,.05,brick);for(let i=0;i<4;i++){const ring=mesh(new THREE.TorusGeometry(1,.005,3,64),white,0,.08+i*.001,0,g);ring.rotation.x=-Math.PI/2;ring.scale.set(.48+i*.027,.78+i*.034,1)}oval(.40,.69,.08,greens[1]);box(.012,.008,1.2,0,.11,0,white,g);for(const side of [-1,1]){box(.30,.01,.012,0,.11,side*.55,white,g);for(let i=0;i<3;i++)box(.15+i*.04,.06,.9,-.73-i*.06,.06+i*.06,0,bank,g)}
  for(let i=0;i<3;i++){box(.35,.035,.49,X(47+i*4.5),.14,Z(19),roof);box(.31,.01,.015,X(47+i*4.5),.165,Z(19),white)}}
 // 林带沿湖、山体和道路生长，保留楼体与邮戳的可读性。
 let seed=lihu?937:421;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
 const zones=lihu?[[18,78,15,29,85],[45,61,60,68,25],[28,57,91,95,18],[18,20,39,51,14]]:[[11,20,26,40,25],[23,36,33,42,26],[49,61,59,69,24],[34,56,91,95,18],[48,64,9,13,12]]
 zones.forEach(([a,b,c,d,count])=>{for(let i=0;i<count;i++){const x=a+rnd()*(b-a),z=c+rnd()*(d-c);if(!spots.some(s=>Math.hypot(X(s.mapX)-X(x),Z(s.mapY)-Z(z))<.35))tree(x,z,i,lihu&&z<29?.48:.14)}})
 for(let i=0;i<25;i++)tree(69+i*.48,49+i*1.56,i)
 // 亲水木桥：桥面、桥墩、两侧栏杆，而非底图上的线条。
 const bridge=new THREE.Group();bridge.position.set(X(lihu?67:42),.30,Z(lihu?60:64));bridge.rotation.y=lihu?1.3:.65;group.add(bridge);box(.24,.055,1.15,0,0,0,bank,bridge);for(const side of [-1,1]){box(.025,.025,1.15,side*.12,.19,0,white,bridge);for(let i=0;i<6;i++)box(.025,.2,.025,side*.12,.09,-.51+i*.20,white,bridge);box(.07,.27,.10,side*.07,-.13,-.4,bank,bridge);box(.07,.27,.10,side*.07,-.13,.4,bank,bridge)}
 // 北部山道贴合山体表面，不悬浮于山坡上方。
 group.children.filter(m=>m.geometry?.type==='BufferGeometry').forEach(m=>{const a=m.geometry.getAttribute('position');for(let i=0;i<a.count;i++)if(a.getY(i)>.5)a.setY(i,terrain(a.getX(i),a.getZ(i))+.02);a.needsUpdate=true;m.geometry.computeVertexNormals()})
 return {update(time){animated.forEach(({g,base,phase})=>{g.position.z=base+Math.sin(time*.0006+phase)*.035})}}
}
