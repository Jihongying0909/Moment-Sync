// 以真实三维顶点作透视投影，Canvas 2D 绘制排序后的可见面；不加载 WebView 或模型库。
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const position=(x,z,y=0)=>[(x/100-.5)*9,y,(z/100-.5)*12];
function project(v,camera,width,height){const yaw=camera.yaw,pitch=camera.pitch,c=Math.cos(yaw),s=Math.sin(yaw),x=v[0]*c-v[2]*s,z=v[0]*s+v[2]*c,depth=z*Math.cos(pitch)+v[1]*Math.sin(pitch),f=22/(22-depth),scale=Math.min(width/16,height/16)*camera.zoom;return{x:width/2+x*f*scale,y:height*.48+(z*Math.sin(pitch)-v[1]*Math.cos(pitch))*f*scale,depth};}
function buildCampus(campus){const faces=[];const add=(points,color)=>faces.push({points,color});
 function box(x,z,w,d,h,color='#f6edda',base=.08){const [a,,b]=position(x,z),p=[[a-w/2,base,b-d/2],[a+w/2,base,b-d/2],[a+w/2,base,b+d/2],[a-w/2,base,b+d/2]];const q=p.map(v=>[v[0],base+h,v[2]]);// Paper eaves, recessed roof and a soft cut-paper shadow on the ground.
 if(h>.32){
   add(p.map(([x,y,z])=>[x+h*.32,y-.02,z+h*.17]),'#9dad86');
   const roof=q.map(([x,y,z])=>[a+(x-a)*1.06,y+.02,b+(z-b)*1.06]);
   add(roof,'#ffefd1');
   add(roof.map(([x,y,z])=>[a+(x-a)*.83,y+.033,b+(z-b)*.83]),h>.74?'#79968e':color==='#c6967f'?'#c98263':'#8fae9d');
 }
 add(q,'#a5b8a6');for(let i=0;i<4;i++)add([p[i],p[(i+1)%4],q[(i+1)%4],q[i]],i%2?color:'#ebd5b5');if(h>.46){
   for(let k=1;k<=(h>.8?3:2);k++){
     const y=base+k*h/(h>.8?4:3),x=a+w/2+.006;
     add([[x,y,b-d*.38],[x,y,b+d*.38],[x,y+.045,b+d*.38],[x,y+.045,b-d*.38]],'#648780')
   }
 }
 if(h>.3){const yy=base+h*.68;add([[a-w/2,yy,b+d/2+.002],[a+w/2,yy,b+d/2+.002],[a+w/2,yy+.035,b+d/2+.002],[a-w/2,yy+.035,b+d/2+.002]],'#8ca99a');}}
 function layer(poly,h,color,base=0){const top=poly.map(p=>position(p[0],p[1],base+h));add(top,color);poly.forEach((p,i)=>{const n=poly[(i+1)%poly.length];add([position(...p,base),position(...n,base),top[(i+1)%poly.length],top[i]],base<-.3?'#809e97':base<0?'#ccbb97':'#c4bc99');});}
 const lihu=campus==='LIHU';const outline=[[4,25],[62,3],[72,20],[69,39],[85,40],[96,49],[90,68],[94,87],[65,97],[36,98],[25,80],[24,58]]
 const contour=k=>outline.map(([x,y])=>[50+(x-50)*k,50+(y-50)*k])
 layer(contour(1.055),.11,'#9db6ad',-.42)
 const outer=faces.length
 layer(contour(1.027),.13,'#f8ebc9',-.31)
 const inner=faces.length
 layer(outline,.18,'#bdcf9e',-.18)
 // Draw the whole base first. Sorting a campus-wide polygon by its centroid
 // otherwise paints over distant buildings, paths and trees.
 faces.forEach((face,i)=>{face.ground=i===0?-5:i<outer?-6:i===outer?-3:i<inner?-4:i===inner?-1:-2;});
 function lake(poly){layer(poly,.10,'#e3d5b3',.03);const cx=poly.reduce((a,p)=>a+p[0],0)/poly.length,cz=poly.reduce((a,p)=>a+p[1],0)/poly.length;layer(poly.map(([x,z])=>[cx+(x-cx)*.91,cz+(z-cz)*.93]),.015,'#81babb',.14);
 for(const [dx,dz] of [[0,0],[-.6,.8],[.7,-.5]]){
   add([[cx-1+dx,cz+dz],[cx+1+dx,cz+dz],[cx+.6+dx,cz+dz+.3],[cx-.7+dx,cz+dz+.3]].map(([x,z])=>position(x,z,.17)),'#d9ede0')
 }}
 lake([[47,58],[48,61],[44,67],[39,70],[36,68],[36,65],[41,62]]);lake([[32,71],[36,71],[35,75],[31,81],[30,77]]);
 if(lihu){layer([[10,31],[16,21],[34,12],[60,3],[72,8],[88,20],[92,25],[70,29],[45,34],[25,37]],.30,'#a2b78c',.07);lake([[42,40],[48,41],[53,46],[63,46],[73,43],[71,50],[63,54],[53,54],[47,51],[43,46],[39,46]]);lake([[51,32],[55,33],[54,37],[51,40],[49,38]]);}
 function road(points){for(let i=1;i<points.length;i++){const a=position(...points[i-1],.09),b=position(...points[i],.09),dx=b[0]-a[0],dz=b[2]-a[2],n=Math.hypot(dx,dz),w=.06;add([[a[0]-dz/n*w,.09,a[2]+dx/n*w],[b[0]-dz/n*w,.09,b[2]+dx/n*w],[b[0]+dz/n*w,.09,b[2]-dx/n*w],[a[0]+dz/n*w,.09,a[2]-dx/n*w]],'#f7efd9');}}
 road([[65,8],[67,35],[65,58],[61,82],[66,94]]);road([[46,15],[55,32],[42,46],[30,55],[30,69],[40,85],[49,94]]);road([[26,54],[41,48],[54,54],[72,61],[86,65]]);
 for(let r=0;r<5;r++)for(let c=0;c<5;c++)box(38+c*4.5,74+r*3.7,.29,.37,.3+((r+c)%4)*.12,(r+c)%3?'#eee9d8':'#c6967f');
 for(let r=0;r<5;r++)for(let c=0;c<3;c++)box(78+c*4,47+r*8,.34,.53,.35+((r+c)%3)*.18);
 [[34,44],[43,46],[52,45],[36,57],[60,55]].forEach(([x,z],i)=>box(x,z,.6,.46,.55+i*.05));
 if(!lihu){[[30,23],[37,18],[45,16],[48,25]].forEach(([x,z])=>box(x,z,.6,.4,.65));box(45,34,.65,.60,1.3);box(72,46,.55,1.3,.8);box(26,46,.7,.55,.55);
  const oval=[];for(let i=0;i<40;i++){const a=i/40*Math.PI*2;oval.push([64+Math.cos(a)*7,20+Math.sin(a)*9]);}layer(oval,.04,'#c69173',.1);layer(oval.map(([x,z])=>[64+(x-64)*.7,20+(z-20)*.76]),.02,'#b2c798',.15);
 }else{box(68,36,1,.7,1.15);box(78,54,.35,.9,.85);box(84,54,.35,.9,.85);box(81,54,.5,.22,.13,'#e4dac0',.68);for(let r=0;r<4;r++)for(let c=0;c<3;c++)box(23+c*4,36+r*4,.27,.4,.48,'#c5967f');}
 let seed=lihu?77:31;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 function tree(x,z,i,base=.1){const v=position(x,z,base),h=.45+(i%3)*.10,r=.16,tip=[v[0],base+h,v[2]],color=['#7caa7c','#a6c98e','#779e91','#e0b477'][i%4];const ring=[];for(let j=0;j<5;j++){const a=j/5*Math.PI*2;ring.push([v[0]+Math.cos(a)*r,base+.1,v[2]+Math.sin(a)*r]);}for(let j=0;j<5;j++)add([ring[j],ring[(j+1)%5],tip],j%2?color:'#8ea57a');}
 const zones=lihu?[[18,79,15,28,70],[48,59,59,68,22],[34,58,91,95,18]]:[[11,20,26,40,22],[23,36,33,40,22],[50,60,59,68,24],[35,56,91,95,18]];
 zones.forEach(([a,b,c,d,count])=>{for(let i=0;i<count;i++)tree(a+random()*(b-a),c+random()*(d-c),i,lihu&&d<30?.38:.1);});
 // Boardwalk and two railings over the lake.
 box(42,64,.28,1.12,.09,'#decba6',.22)
 for(const x of [40.6,43.4])box(x,64,.028,1.11,.08,'#b88161',.32)
 for(const [x,z] of [[50,22],[54,27],[58,33],[65,45],[60,76],[65,81],[69,86],[71,91]]){
   tree(x,z,3);tree(x+1.7,z+2,0)
 }
 return faces;
}
function projectedScene(faces,camera,width,height){return faces.map(f=>{const points=f.points.map(p=>project(p,camera,width,height));return{color:f.color,points,depth: f.ground ? f.ground * 100 : points.reduce((a,p)=>a+p.depth,0)/points.length};}).sort((a,b)=>a.depth-b.depth);}
// Fit the island and all its interactive points with one transform.
function fitView(scene,zoom,w,h) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const face of scene) for(const p of face.points) {
    left=Math.min(left,p.x); right=Math.max(right,p.x);
    top=Math.min(top,p.y); bottom=Math.max(bottom,p.y);
  }
  const scale=Math.min(w*.9/(right-left),h*.83/(bottom-top))*zoom;
  return {scale,x:(w-(left+right)*scale)/2,y:(h-(top+bottom)*scale)/2};
}

function layoutPins(points,w,h,limit) {
  const labels=[];
  const overlaps=(a,b)=>a.x<b.x+b.w+3 && b.x<a.x+a.w+3 && a.y<b.y+b.h+3 && b.y<a.y+a.h+3;
  const dots=points.map(p=>({x:p.x-6,y:p.y-6,w:12,h:12}));
  for(const p of [...points].sort((a,b)=>Number(b.active)-Number(a.active))) {
    if(labels.length>=limit) break;
    const width=Math.min(w-10,p.width),height=23;
    const places=[[-width/2,-35],[-width/2,12],[12,-11],[-width-12,-11],[-width/2,-51],[-width/2,28]];
    let fallback;
    for(const [dx,dy] of places) {
      const box={x:clamp(p.x+dx,5,w-width-5),y:clamp(p.y+dy,5,h-height-5),w:width,h:height,p};
      if(labels.some(l=>overlaps(box,l)) || overlaps(box,{x:p.x-5,y:p.y-5,w:10,h:10})) continue;
      if(!dots.some(d=>overlaps(box,d))) {fallback=box;break;}
      if(p.active && !fallback) fallback=box;
    }
    if(fallback) labels.push(fallback);
  }
  return labels;
}
function clusterPins(pins,radius=16) {
  const groups=[]
  for(const pin of [...pins].sort((a,b)=>Number(b.active)-Number(a.active))){
    const group=groups.find(g=>g.members.length<6&&Math.hypot(g.x-pin.x,g.y-pin.y)<radius)
    if(group) group.members.push(pin)
    else groups.push({...pin,members:[pin]})
  }
  return groups
}
module.exports={clusterPins,buildCampus,project,projectedScene,position,clamp,fitView,layoutPins};
