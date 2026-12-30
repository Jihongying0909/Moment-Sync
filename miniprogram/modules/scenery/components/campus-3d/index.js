const model=require('../../services/mini-campus');
Component({properties:{night:{type:Boolean,value:false},campus:{type:String,value:'YUEHAI'},spots:{type:Array,value:[]},selectedId:{type:String,value:''}},observers:{campus(){this._faces=null;this.reset();},'spots,selectedId,night'(){this.schedule();}},lifetimes:{attached(){this._camera={yaw:-.65,pitch:.78,zoom:1};this._alive=true;},ready(){this.init();},detached(){this._alive=false;if(this._frame&&this._canvas)this._canvas.cancelAnimationFrame(this._frame);this._canvas=null;this._ctx=null;this._faces=null;}},pageLifetimes:{resize(){this.init();}},methods:{
 init(){if(!this._alive)return;this.createSelectorQuery().select('#campusCanvas').fields({node:true,size:true,rect:true}).exec(results=>{if(!this._alive)return;const box=results&&results[0];try{if(!box||!box.node||!box.width||!box.height)throw Error();this._canvas=box.node;this._box=box;const info=typeof wx.getWindowInfo==='function'?wx.getWindowInfo():wx.getSystemInfoSync(),dpr=Math.min(info.pixelRatio||1,2);box.node.width=box.width*dpr;box.node.height=box.height*dpr;this._ctx=box.node.getContext('2d');this._ctx.scale(dpr,dpr);this.paint();}catch(_){this.triggerEvent('unavailable');}});},
 schedule(){if(!this._ctx||this._frame||!this._alive)return;this._frame=this._canvas.requestAnimationFrame(()=>{this._frame=null;if(this._alive)this.paint();});},
 paint(){if(!this._ctx)return;const ctx=this._ctx,w=this._box.width,h=this._box.height;if(!this._faces)this._faces=model.buildCampus(this.data.campus);ctx.clearRect(0,0,w,h);
  const sky=ctx.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,this.data.night?'#28354f':'#e4efea');
  sky.addColorStop(1,this.data.night?'#475371':'#f7efd9');
  ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  const scene=model.projectedScene(this._faces,this._camera,w,h);
  const view=model.fitView(scene,this._camera.zoom,w,h);
  ctx.save();ctx.translate(view.x,view.y);ctx.scale(view.scale,view.scale);
  scene.forEach(f=>{ctx.beginPath();f.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=f.color;ctx.fill();ctx.strokeStyle=f.color;ctx.lineWidth=.6;ctx.stroke();});ctx.restore();if(this.data.night){
   ctx.fillStyle='rgba(18,36,82,.48)';ctx.fillRect(0,0,w,h);
   for(let i=0;i<26;i++){
     const x=(i*73+13)%w,y=(i*i*7+19)%h;
     ctx.fillStyle='rgba(255,238,168,.75)';ctx.fillRect(x,y,2,2);
   }
  }
  ctx.font='bold 12px sans-serif';
  const rawPins=this.data.spots.map(s=>{
    const point=model.project(model.position(+s.mapX,+s.mapY,.2),this._camera,w,h);
    const id=String(s.id),active=id===String(this.data.selectedId);
    const text=String((active && s.name)||s.stampLabel||s.name||'风物').slice(0,9);
    return {id,active,text,name:s.name||text,x:view.x+view.scale*point.x,y:view.y+view.scale*point.y,
      width:ctx.measureText(text).width+16,color:active?'#294e42':s.stamped?'#a14d36':'#526941'};
  }).filter(p=>p.x>=0 && p.x<=w && p.y>=0 && p.y<=h);
  const pins=model.clusterPins(rawPins);
  const labels=model.layoutPins(pins,w,h,Math.round(5*this._camera.zoom));
  this._hits=[];
  for(const {x,y,w:width,h:height,p} of labels) {
    ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(x+width/2,y+height/2);
    ctx.strokeStyle=p.color;ctx.lineWidth=1;ctx.stroke();
  }
  for(const {x,y,w:width,h:height,p} of labels) {
    const r=height/2;
    ctx.beginPath();ctx.arc(x+r,y+r,r,Math.PI/2,Math.PI*1.5);
    ctx.arc(x+width-r,y+r,r,-Math.PI/2,Math.PI/2);ctx.closePath();
    ctx.fillStyle=p.active?p.color:'#fffdf4';ctx.fill();
    ctx.strokeStyle=p.color;ctx.stroke();
    ctx.fillStyle=p.active?'#fffdf4':p.color;ctx.textAlign='center';
    ctx.fillText(p.text,x+width/2,y+16);
    this._hits.push({id:p.id,x,y,w:width,h:height});
  }
  this._pins=pins;
  for(const p of pins.sort((a,b)=>Number(a.active)-Number(b.active))) {
    ctx.beginPath();ctx.arc(p.x,p.y,p.members.length>1?9:p.active?7:4.5,0,2*Math.PI);
    ctx.fillStyle=p.color;ctx.fill();ctx.strokeStyle=p.active?'#ffe292':'#fffdf4';ctx.lineWidth=2;ctx.stroke();
    if(p.members.length>1){
      ctx.fillStyle='#fff';ctx.textAlign='center';ctx.fillText(String(p.members.length),p.x,p.y+4)
    }
  }
 },
 point(t){return{x:t.x!==undefined?t.x:t.clientX-this._box.left,y:t.y!==undefined?t.y:t.clientY-this._box.top};},
 touchStart(e){if(!this._box)return;const p=e.touches.map(t=>this.point(t));this._gesture={start:p,last:p,moved:false,zoom:this._camera.zoom};},
 touchMove(e){if(!this._gesture)return;const p=e.touches.map(t=>this.point(t)),g=this._gesture;if(p.length===2&&g.start.length===2){const a=Math.hypot(g.start[0].x-g.start[1].x,g.start[0].y-g.start[1].y);if(a)this._camera.zoom=model.clamp(g.zoom*Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)/a,.65,2.8);g.moved=true;}else if(p.length===1&&g.last.length===1){const dx=p[0].x-g.last[0].x,dy=p[0].y-g.last[0].y;this._camera.yaw+=dx*.009;this._camera.pitch=model.clamp(this._camera.pitch+dy*.006,.35,1.3);if(Math.hypot(p[0].x-g.start[0].x,p[0].y-g.start[0].y)>5)g.moved=true;}g.last=p;this.schedule();},
 touchEnd(e){const g=this._gesture;if(g&&!g.moved&&g.start.length===1){const p=g.start[0],hit=[...(this._hits||[])].reverse().find(r=>p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h);let best=hit,distance=hit?0:13;
    for(const pin of this._pins||[]) {
      const d=Math.hypot(p.x-pin.x,p.y-pin.y);
      if(d<distance || (hit && d<5 && best===hit)){distance=d;best=pin;}
    }
    if(best){
      const group=this._pins.find(p=>p.id===best.id)
      if(group&&group.members.length>1){
        const campus=this.data.campus
        wx.showActionSheet({itemList:group.members.slice(0,6).map(p=>p.name),success:({tapIndex})=>{
          if(this._alive&&campus===this.data.campus)this.triggerEvent('select',{id:group.members[tapIndex].id})
        }})
      }else this.triggerEvent('select',{id:best.id})
    }}this._gesture=null;},touchCancel(){this._gesture=null;},zoomIn(){this.zoom(1.18);},zoomOut(){this.zoom(.85);},zoom(factor){this._camera.zoom=model.clamp(this._camera.zoom*factor,.65,2.8);this.schedule();},reset(){this._camera={yaw:-.65,pitch:.78,zoom:1};this._gesture=null;this.schedule();}
}});
