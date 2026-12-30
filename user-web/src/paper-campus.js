import * as THREE from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {addCampusBuildings} from './paper-buildings.js'
import {addCampusLandscape} from './paper-landscape.js'

export function spotPosition(spot){return new THREE.Vector3((Number(spot.mapX)/100-.5)*9,.65,(Number(spot.mapY)/100-.5)*12)}
// 整座校园以实体纸艺重绘，交互点位沿用手绘坐标，不代表真实建筑测绘。
export function createPaperCampus(host,{campus,spots,landmarks=spots,onProject,onError,reducedMotion=false}){
 const scene=new THREE.Scene();scene.background=new THREE.Color('#f0eddf')
 const camera=new THREE.PerspectiveCamera(38,1,.1,100);camera.position.set(10,14,15)
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;host.appendChild(renderer.domElement)
 const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.07;controls.minDistance=8;controls.maxDistance=30;controls.minPolarAngle=.15;controls.maxPolarAngle=Math.PI*.46;controls.target.set(0,0,0);controls.enablePan=true
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1
 const ambient=new THREE.HemisphereLight('#fff9e5','#b8c3a6',1.8);scene.add(ambient)
 const sun=new THREE.DirectionalLight('#fff5d9',2.3);sun.position.set(-7,15,9);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-12;sun.shadow.camera.right=12;sun.shadow.camera.top=12;sun.shadow.camera.bottom=-12;sun.shadow.normalBias=.03;scene.add(sun)
 const resources=[];const material=(color)=>{const m=new THREE.MeshStandardMaterial({color,roughness:.95});resources.push(m);return m}
 const cream=material('#fffaf0'),edge=material('#d1c5a7'),bark=material('#9d8767')
 function mesh(geometry,mat,x,y,z,parent=scene){resources.push(geometry);const m=new THREE.Mesh(geometry,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
 mesh(new THREE.BoxGeometry(9.3,.24,12.3),edge,0,-.24,0);mesh(new THREE.BoxGeometry(9.15,.10,12.15),cream,0,-.07,0)
 // Alternating layers leave a visible cut edge around the foam board.
 mesh(new THREE.BoxGeometry(9.44,.06,12.44),cream,0,-.39,0)
 mesh(new THREE.BoxGeometry(9.52,.06,12.52),material('#9baa8c'),0,-.45,0)
 const floor=mesh(new THREE.PlaneGeometry(200,200),material('#f0eddf'),0,-.5,0);floor.rotation.x=-Math.PI/2;floor.castShadow=false
 const landscape=addCampusLandscape({scene,campus,spots:landmarks,mesh,material,resources})
 const landmarkHeights=addCampusBuildings({scene,spots:landmarks,mesh,material,resources})
 const markers=spots.map(s=>{const p=spotPosition(s);const elevation=landmarkHeights.get(String(s.id))||.65;p.y=elevation;const group=new THREE.Group();group.position.copy(p);scene.add(group);const ring=mesh(new THREE.TorusGeometry(.19,.035,6,24),material(s.stamped?'#a4523c':'#c5a45e'),0,-.3,0,group);ring.rotation.x=-Math.PI/2;mesh(new THREE.CylinderGeometry(.025,.025,.4,5),bark,0,-.18,0,group);return {spot:s,group,ring,elevation}})
 let size={width:1,height:1},frame,disposed=false,focus=null,last=performance.now()
 function resize(){size={width:Math.max(host.clientWidth,1),height:Math.max(host.clientHeight,1)};renderer.setSize(size.width,size.height);camera.aspect=size.width/size.height;camera.updateProjectionMatrix()}
 const observer=new ResizeObserver(resize);observer.observe(host);resize()
 function animate(now){if(disposed)return;const dt=Math.min((now-last)/1000,.1);last=now;if(focus){const a=reducedMotion?1:1-Math.exp(-dt*5);controls.target.lerp(focus.target,a);camera.position.lerp(focus.position,a);if(camera.position.distanceTo(focus.position)<.015)focus=null}controls.update();markers.forEach((m,i)=>{m.group.position.y=m.elevation+(reducedMotion?0:Math.sin(now*.0014+i)*.06);if(m.spot.inSeason&&!reducedMotion)m.ring.scale.setScalar(1+Math.sin(now*.002+i)*.12)});renderer.render(scene,camera);const projected=markers.map(m=>{const p=m.group.position.clone().project(camera);return{id:String(m.spot.id),x:(p.x+1)*size.width/2,y:(1-p.y)*size.height/2,visible:p.z>-1&&p.z<1&&Math.abs(p.x)<1.05&&Math.abs(p.y)<1.05}});onProject(projected);frame=requestAnimationFrame(animate)}
 scene.onBeforeRender=()=>{if(!reducedMotion)landscape.update(performance.now())}
 frame=requestAnimationFrame(animate);const interrupt=()=>{focus=null};controls.addEventListener('start',interrupt)
 return {light(night){
   floor.material.color.set(night?'#32405b':'#f0eddf')
   scene.background.set(night?'#26334d':'#f0eddf')
   ambient.color.set(night?'#96baff':'#fff9e5')
   ambient.intensity=night?1.2:1.8
   sun.color.set(night?'#ffe5b2':'#fff5d9')
   sun.intensity=night?.84:2.3
   renderer.toneMappingExposure=night?.72:1.1
 },focus(spot){const p=spotPosition(spot);focus={target:new THREE.Vector3(p.x,0,p.z),position:new THREE.Vector3(p.x+4,8,p.z+7)}},reset(){focus={target:new THREE.Vector3(),position:new THREE.Vector3(10,14,15)}},zoom(factor){const delta=camera.position.clone().sub(controls.target);const next=THREE.MathUtils.clamp(delta.length()*factor,8,30);camera.position.copy(controls.target).add(delta.normalize().multiplyScalar(next))},dispose(){disposed=true;cancelAnimationFrame(frame);renderer.setAnimationLoop(null);observer.disconnect();controls.dispose();resources.forEach(r=>r.dispose());renderer.dispose();renderer.domElement.remove()}}
}
