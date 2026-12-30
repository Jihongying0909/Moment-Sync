import * as THREE from 'three'

// 根据风物点位搭建简化纸艺地标，不作为真实建筑测绘模型。
export function addCampusBuildings({scene,spots,mesh,material,resources}){
 const walls=material('#f8f3e5'),trim=material('#d5c8ad'),glass=material('#b3c9be'),roof=material('#b6bea2'),warm=material('#e5d5a8')
 const heights=new Map()
 const timber=material('#ae7651'), porch=material('#789987')
 function block(g,w,h,d,x,y,z,m=walls){return mesh(new THREE.BoxGeometry(w,h,d),m,x,y,z,g)}
 function windows(g,w,h,d,cols=5,rows=3){for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){const x=-w*.38+col*w*.76/Math.max(cols-1,1),y=.19+row*(h-.3)/Math.max(rows,1);block(g,.065,.09,.012,x,y,d/2+.008,glass);block(g,.065,.09,.012,x,y,-d/2-.008,glass)}for(let row=0;row<rows;row++)for(let col=0;col<3;col++){const z=-d*.32+col*d*.32,y=.19+row*(h-.3)/Math.max(rows,1);block(g,.012,.09,.065,w/2+.008,y,z,glass);block(g,.012,.09,.065,-w/2-.008,y,z,glass)}}
 for(const s of spots){if(s.category!=='ARCHITECTURE'&&!/图书馆|演会|汇元|启明|四方|惟品|听山/.test(s.name))continue
  const g=new THREE.Group();g.name='landmark-'+s.code;g.position.set((Number(s.mapX)/100-.5)*9,.015,(Number(s.mapY)/100-.5)*12);scene.add(g)
  let height=.9
  for(let step=0;step<3;step++)block(g,.54-step*.04,.035,.13,0,.02+step*.03,.78-step*.1,step===2?timber:trim)
  block(g,.56,.038,.23,0,.32,.52,porch)
  for(const x of [-.23,.23])block(g,.028,.24,.028,x,.195,.602,timber)
  // 浅色地台遮盖底图原建筑的一小片区域，避免画面出现双重轮廓。
  block(g,1.4,.045,1.05,0,.022,0,trim);block(g,1.32,.025,.97,0,.057,0,walls)
  if(/惟品/.test(s.name)){height=.85;block(g,.16,.7,.22,-.48,.4,0);block(g,.16,.7,.22,.48,.4,0);block(g,1.2,.18,.28,0,.82,0,trim);block(g,.55,.08,.3,0,.95,0,warm)}
  else if(/日晷/.test(s.name)){height=.78;mesh(new THREE.CylinderGeometry(.56,.64,.10,18),trim,0,.09,0,g);mesh(new THREE.CylinderGeometry(.24,.28,.22,14),walls,0,.22,0,g);const ring=mesh(new THREE.TorusGeometry(.28,.045,8,24),warm,0,.48,0,g);ring.rotation.x=.58;const needle=mesh(new THREE.CylinderGeometry(.016,.016,.68,6),roof,0,.50,0,g);needle.rotation.x=-.98}
  else if(/明律/.test(s.name)){height=.88;for(const side of [-1,1]){block(g,.24,.64,.84,side*.46,.39,0);block(g,.84,.64,.22,0,.39,side*.36)}for(let i=0;i<5;i++)mesh(new THREE.CylinderGeometry(.022,.026,.76,6),material('#759a74'),-.18+i*.09,.44,(i%2-.5)*.16,g)}
  else if(/演会/.test(s.name)){height=.72;const hall=mesh(new THREE.CylinderGeometry(.58,.62,.5,12),walls,0,.32,0,g);hall.scale.z=.72;const lid=mesh(new THREE.ConeGeometry(.66,.22,12),roof,0,.68,0,g);lid.scale.z=.72;block(g,.28,.22,.08,0,.23,.45,glass);for(let i=0;i<5;i++)block(g,.055,.32,.035,-.42+i*.21,.3,.42,trim)}
  else if(/四方/.test(s.name)){height=.83;for(const side of [-1,1]){block(g,.30,.62,.82,side*.43,.39,0);block(g,.36,.06,.88,side*.43,.73,0,roof);for(let i=0;i<3;i++)block(g,.10,.10,.02,side*.43,.25+i*.15,.425,glass)}block(g,.60,.12,.26,0,.55,0,trim);block(g,.60,.07,.24,0,.3,0,warm)}
  else if(/启明/.test(s.name)){height=1.15;block(g,1.02,.84,.65,0,.5,0);block(g,1.14,.1,.76,0,.97,0,roof);block(g,.52,.20,.60,-.18,1.10,0,walls);windows(g,1.02,.9,.65,7,5);for(let i=0;i<4;i++)block(g,1.06,.025,.7,0,.25+i*.18,0,trim)}
  else if(/汇元/.test(s.name)){height=1.32;block(g,.48,1.08,.54,0,.62,0);for(const side of [-1,1]){block(g,.34,.62,.54,side*.41,.39,0);block(g,.40,.06,.6,side*.41,.75,0,roof)}block(g,.58,.08,.65,0,1.2,0,roof);windows(g,.48,1.15,.54,3,6);block(g,.20,.18,.07,0,.2,.31,glass)}
  else{height=.92;block(g,1.06,.65,.66,0,.41,0);block(g,1.16,.08,.77,0,.79,0,roof);windows(g,1.06,.74,.66,6,4);block(g,.32,.13,.80,0,.10,.15,trim)}
  heights.set(String(s.id),height+.45)
  // 台阶与楼前纸艺绿植。
  for(let i=0;i<3;i++)block(g,.48+i*.1,.03,.10,0,.10-i*.025,.57+i*.08,trim)
  for(const side of [-1,1]){block(g,.20,.08,.22,side*.58,.10,.43,trim);mesh(new THREE.ConeGeometry(.12,.28,5),roof,side*.58,.28,.43,g)}
 }
 return heights
}
