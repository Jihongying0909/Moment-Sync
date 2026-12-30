import { CameraPal } from './camera.js'

const modes = {auto:'自由活动',wave:'招手',sleep:'睡觉',read:'看书',run:'跑步',photo:'拍照'}
const lines = {
 wave:['今天有什么想记下来的？','嗨，点我聊聊天吧！','路过一朵云，像不像棉花糖？'],
 read:['翻到哪一页啦？','给今天夹一枚书签吧。','这一页，有夏天的味道。'],
 photo:['咔嚓！把这一刻收好。','今天的天空是什么颜色？','一起去湖边找倒影吧！'],
 run:['慢慢来，我陪你跑。','伸个懒腰，活动一下吧！','下一站，操场见！']
}
function contextual(page){
 const hour=new Date().getHours()
 if(hour>=23||hour<6)return 'sleep'
 return ({scenery:'photo',memory:'read',social:'run'})[page]||'wave'
}
const key='moment.camera.v1'
export function place(x,y,width,height,w,h){
 return {x:Math.round(Math.max(8,Math.min(x,width-w-8))),y:Math.round(Math.max(8,Math.min(y,height-h-8)))}
}
export const Companion = {
 components:{CameraPal},
 emits:['open'],
 props:['page','thinking','hidden','account'],
 data(){
   let saved
   try{saved=JSON.parse(localStorage.getItem(key))}catch{}
   const mode=Object.keys(modes).includes(saved?.mode)?saved.mode:'auto'
   return {growth:null,modes,mode,compact:false,dock:!!saved?.dock,pose:mode==='auto'?contextual(this.page):mode,quiet:!!saved?.quiet,
     point:null,anchor:Number.isFinite(saved?.anchor?.x)&&Number.isFinite(saved?.anchor?.y)?saved.anchor:null,menu:false,line:'',drag:null,moved:false,above:true,offset:0}
 },
 mounted(){
   this.updateGrowth=e=>{
     if(!this.account||String(e.detail.account)!==String(this.account))return
     if(e.detail.memoryCount)this.remind({detail:'去年今天，你留下了 '+e.detail.memoryCount+' 条印记。'})
     const xp=e.detail.experience||0
     const icon=['','🌱','🌼','🌟','👑'][[30,80,200,500].filter(n=>xp>=n).length]
     this.growth={icon,level:e.detail.level,xp,next:[30,80,200,500].find(n=>xp<n)}
   }
   this.remind=e=>{
     if(this.quiet||this.hidden||this.menu||document.hidden||this.lastTip===e.detail)return
     this.lastTip=e.detail;this.line=e.detail
     clearTimeout(this.fade)
     this.fade=setTimeout(()=>this.line='',4800)
   }
   window.addEventListener('pal-reminder',this.remind)
   window.addEventListener('pal-growth',this.updateGrowth)
   this.layout()
   window.addEventListener('resize',this.layout)
   window.addEventListener('scroll',this.scrolling,true)
   document.addEventListener('pointerdown',this.outside)
   this.activity=setInterval(()=>{
     if(this.hidden||this.menu||this.drag||this.thinking||document.hidden)return
     if(this.mode==='auto'&&!this.line){
       const choices=Object.keys(modes).filter(m=>m!=='auto'&&m!==this.pose)
       this.pose=choices[Math.floor(Math.random()*choices.length)]
     }
   },18000)
   this.schedule()
 },
 beforeUnmount(){
   window.removeEventListener('pal-reminder',this.remind)
   window.removeEventListener('pal-growth',this.updateGrowth)
   clearInterval(this.activity)
   clearTimeout(this.chatter)
   clearTimeout(this.fade)
   window.removeEventListener('resize',this.layout)
   window.removeEventListener('scroll',this.scrolling,true);clearTimeout(this.restore)
   document.removeEventListener('pointerdown',this.outside)
 },
 watch:{
   account(){this.growth=null;this.lastTip='';this.line=''},
   page(){if(this.mode==='auto')this.pose=contextual(this.page);this.menu=false;this.line='';this.layout()},
   hidden(){this.menu=false;this.line='';this.drag=null;this.$nextTick(this.layout)}
 },
 methods:{
   scrolling(e){
     if(this.hidden||this.menu||this.drag||e.target?.closest?.('.messages,.guide-log,.pocket'))return
     this.compact=true
     clearTimeout(this.restore);this.restore=setTimeout(()=>this.compact=false,650)
   },
   focus(opts){this.$refs.face?.focus(opts)},
   outside(e){if(!this.$el.contains(e.target))this.menu=false},
   schedule(){
     this.chatter=setTimeout(()=>{
       const pool=lines[this.pose]
       if(pool&&!this.quiet&&!this.hidden&&!document.hidden&&!this.menu&&!this.drag&&!this.thinking){
         this.line=pool[Math.floor(Math.random()*pool.length)]
         this.fade=setTimeout(()=>this.line='',4800)
       }
       this.schedule()
     },45000+Math.random()*35000)
   },
   save(){
     try{localStorage.setItem(key,JSON.stringify({mode:this.mode,quiet:this.quiet,anchor:this.anchor,dock:this.dock}))}catch{}
   },
   jump(detail){
     this.menu=false
     const show=()=>window.dispatchEvent(new CustomEvent('journal-tab',{detail}))
     if(location.hash==='#memory')show()
     else{
       window.addEventListener('hashchange',()=>this.$nextTick(show),{once:true})
       location.hash='memory'
     }
   },
   choose(m){
     this.mode=m
     this.pose=m==='auto'?'wave':m
     this.menu=false
     this.save()
     this.focus()
   },
   layout(){
     if(this.hidden)return
     const a=this.anchor
     const x=a?a.x*(innerWidth-this.$el.offsetWidth):innerWidth-115
     const y=a?a.y*(innerHeight-this.$el.offsetHeight):innerHeight-(this.page==='chat'?260:140)
     this.move(x,y)
   },
   move(x,y){
     const {offsetWidth:w,offsetHeight:h}=this.$el
     this.point=place(x,y,innerWidth,innerHeight,w,h)
     this.above=this.point.y+h/2>innerHeight/2
     this.offset=Math.max(8,Math.min(innerWidth-224,this.point.x+w/2-108))-this.point.x
   },
   start(e){
     if(!e.isPrimary||e.button!==0)return
     this.menu=false
     this.line=''
     this.moved=false
     this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,from:this.point}
     e.currentTarget.setPointerCapture(e.pointerId)
   },
   track(e){
     const d=this.drag
     if(!d||e.pointerId!==d.id)return
     const dx=e.clientX-d.x,dy=e.clientY-d.y
     if(!this.moved&&Math.hypot(dx,dy)<5)return
     this.moved=true
     this.move(d.from.x+dx,d.from.y+dy)
   },
   end(e){
     if(this.drag?.id!==e.pointerId)return
     this.drag=null
     if(!this.moved)return
     if(this.dock)this.move(this.point.x+this.$el.offsetWidth/2<innerWidth/2?8:innerWidth,this.point.y)
     this.anchor={x:this.point.x/Math.max(1,innerWidth-this.$el.offsetWidth),y:this.point.y/Math.max(1,innerHeight-this.$el.offsetHeight)}
     this.save()
   },
   open(e){if(!this.moved||!e.detail)this.$emit('open')}
 },
 template:`<div v-show="!hidden" class="pocket" :class="{above,compact:compact&&!menu&&!drag,moving:drag&&moved}" :style="point?{left:point.x+'px',top:point.y+'px','--offset':offset+'px'}:{}" @keydown.esc="menu=false;focus()">
   <button type="button" ref="face" class="pet-face" aria-label="和小拾聊聊，打开拾光助手" title="点击聊天 · 拖动换位置" @pointerdown="start" @pointermove="track" @pointerup="end" @lostpointercapture="end" @pointercancel="end" @click="open">
     <span v-if="growth?.icon" aria-hidden="true" class="pal-award">{{growth.icon}}</span>
     <camera-pal :pose="thinking?'read':pose"/>
   </button>
   <button type="button" class="pet-mode" aria-label="小拾动作与设置" :aria-expanded="menu" @click="menu=!menu;line=''">小拾 <span>{{menu?'×':'···'}}</span></button>
   <section v-if="menu" class="pet-options" aria-label="小拾动作">
     <strong>小拾在做什么？</strong>
     <div><button type="button" v-for="(label,id) in modes" :aria-pressed="mode===id" @click="choose(id)">{{label}}</button></div>
     <div v-if="growth" class="growth-stamp">{{growth.icon}} {{growth.level}} · {{growth.xp}} 经验<br>{{growth.next?'距下一枚装饰还差 '+(growth.next-growth.xp)+' 经验':'已解锁全部装饰'}}</div>
     <div class="pet-links"><button @click="jump('calendar')">拾光日历</button><button @click="jump('trail')">个人足迹</button><button @click="jump('stories')">回忆录</button><button @click="jump('badges')">我的徽章</button><button type="button" @click="jump('film')">时光放映机</button></div>
     <label><input type="checkbox" v-model="dock" @change="save"> 拖动后贴边</label>
     <label><input type="checkbox" v-model="quiet" @change="save"> 安静模式</label>
     <button type="button" @click="anchor=null;layout();save();menu=false">位置复原</button>
   </section>
   <div v-else-if="line" class="pet-line">{{line}}</div>
 </div>`
}
