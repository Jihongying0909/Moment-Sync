const {getServices}=require('../../app')
const key='moment.camera.v1'
const modes=['auto','wave','read','run','photo','sleep']
const lines={
 wave:['嗨，点我聊聊天吧！','今天有什么想记下来的？'],
 read:['给今天夹一枚书签吧。','翻到哪一页啦？'],
 run:['去操场吹吹风吧！','伸个懒腰，休息一下吧。'],
 photo:['咔嚓！把这一刻收好。','今天的天空是什么颜色？']
}
const clamp=(v,max=1)=>Math.max(0,Math.min(max,v))
Component({
 data:{
   ready:false,compact:false,dock:false,x:0,y:0,mode:'auto',pose:'wave',quiet:false,line:'',menu:false,
   actions:modes,labels:['自由活动','招手','看书','跑步','拍照','睡觉'],
   links:['时光归档','校园足迹','回忆录','年度报告','拾光日历','我的徽章','时光放映机']
 },
 lifetimes:{
   attached(){this.start()},
   detached(){this.stop()}
 },
 pageLifetimes:{
   show(){this.start()},
   hide(){this.stop()},
   resize(){this.layout()}
 },
 methods:{
   start(){
     this.stop()
     let saved={}
     try{saved=wx.getStorageSync(key)||{}}catch(_){}
     const mode=modes.includes(saved.mode)?saved.mode:'auto'
     this.anchor=saved.anchor
     const page=typeof getCurrentPages==='function'?getCurrentPages().slice(-1)[0]:null
     const route=page&&page.route||'',hour=new Date().getHours()
     const pose=hour>=23||hour<6?'sleep':route.includes('scenery')?'photo':route.includes('memory')?'read':route.includes('social')?'run':'wave'
     this.setData({mode,pose:mode==='auto'?pose:mode,quiet:!!saved.quiet,dock:!!saved.dock,compact:false,line:'',menu:false})
     this.layout()
     this.activity=setInterval(()=>{
       if(this.data.mode!=='auto'||this.data.menu||this.drag||this.data.line)return
       const options=modes.slice(1).filter(x=>x!==this.data.pose)
       this.setData({pose:options[Math.floor(Math.random()*options.length)]})
     },18000)
     this.chatter=setInterval(()=>{
       const pool=lines[this.data.pose]
       if(!pool||this.data.quiet||this.data.menu||this.drag)return
       this.setData({line:pool[Math.floor(Math.random()*pool.length)]})
       this.fade=setTimeout(()=>this.setData({line:''}),4800)
     },55000)
   },
   stop(){
     clearTimeout(this.restore)
     clearInterval(this.activity)
     clearInterval(this.chatter)
     clearTimeout(this.fade)
     this.drag=null
   },
   scrolling(){
     if(this.drag||this.data.menu)return
     if(!this.data.compact)this.setData({compact:true,line:''})
     clearTimeout(this.restore)
     this.restore=setTimeout(()=>this.setData({compact:false}),650)
   },
   edge(e){this.setData({dock:e.detail.value});this.save()},
   layout(){
     const info=wx.getWindowInfo?wx.getWindowInfo():wx.getSystemInfoSync()
     const width=info.windowWidth,height=info.windowHeight
     this.w=Math.max(1,width-76)
     this.h=Math.max(1,height-95)
     const a=this.anchor
     const valid=a&&Number.isFinite(a.x)&&Number.isFinite(a.y)
     this.position(valid?a.x*this.w:this.w,valid?a.y*this.h:this.h-76)
   },
   position(x,y){
     x=Math.round(clamp(x,this.w))
     y=Math.round(clamp(y,this.h))
     this.setData({ready:true,x:x+6,y:y+6,right:x>this.w/2,above:y>this.h/2})
   },
   save(){
     const {mode,quiet}=this.data
     try{wx.setStorageSync(key,{mode,quiet,anchor:this.anchor,dock:this.data.dock})}catch(_){}
   },
   begin(e){
     const t=e.touches[0]
     this.moved=false
     this.drag={x:t.clientX,y:t.clientY,left:this.data.x-6,top:this.data.y-6}
     this.setData({line:''})
   },
   move(e){
     if(!this.drag)return
     const t=e.touches[0],d=this.drag,dx=t.clientX-d.x,dy=t.clientY-d.y
     if(!this.moved&&dx*dx+dy*dy<36)return
     this.moved=true
     this.position(d.left+dx,d.top+dy)
   },
   end(){
     if(this.drag&&this.moved){
       if(this.data.dock)this.position(this.data.right?this.w:0,this.data.y-6)
       this.anchor={x:(this.data.x-6)/this.w,y:(this.data.y-6)/this.h}
       this.save()
     }
     this.drag=null
   },
   options(){this.setData({menu:!this.data.menu,line:''})},
   pick(e){
     const mode=e.currentTarget.dataset.mode
     this.setData({mode,pose:mode==='auto'?'wave':mode,menu:false,line:''})
     this.save()
   },
   reset(){this.anchor=null;this.layout();this.save();this.options()},
   mute(e){this.setData({quiet:e.detail.value,line:''});this.save()},
   chat(){if(!this.moved)this.open(-1)},
   shortcut(e){this.open(Number(e.currentTarget.dataset.index))},
   open(index){
     if(this.navigating)return
     const {auth,router}=getServices()
     const {AGENT_CHAT,TIMELINE,STORIES,ANNUAL_REPORT}=router.ROUTES
     const view=['calendar','badges','film'][index-4]
     const target=view?TIMELINE+'?view='+view:[TIMELINE,TIMELINE+'?view=footprint',STORIES,ANNUAL_REPORT][index]||AGENT_CHAT
     this.setData({menu:false,line:''})
     this.navigating=true
     Promise.resolve().then(()=>{
       if(!auth.isAuthenticated()){
         auth.saveRedirect(target)
         return router.openLogin()
       }
       if(view)return router.openTimeline({view})
       if(index===0||index===1)return router.openTimeline({view:index?'footprint':'archive'})
       if(index===2)return router.openStories()
       if(index===3)return router.openAnnualReport()
       return router.openAgentChat()
     }).catch(()=>wx.showToast({title:'暂时无法打开，请稍后重试',icon:'none'}))
       .finally(()=>{this.navigating=false})
   },
   noop(){}
 }
})
