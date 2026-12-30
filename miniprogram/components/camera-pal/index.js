const {getServices}=require('../../app')
const key='moment.camera.v1'
const modes=['auto','wave','read','run','photo','sleep']
const lines={
 wave:['嗨，双击我打开小聊天框吧！','今天有什么想记下来的？'],
 read:['给今天夹一枚书签吧。','翻到哪一页啦？'],
 run:['去操场吹吹风吧！','伸个懒腰，休息一下吧。'],
 photo:['咔嚓！把这一刻收好。','今天的天空是什么颜色？']
}
const MINI_QUICK_PROMPTS=[
 {label:'❀ 当季风物',prompt:'本月深大粤海校区哪里最出片？'},
 {label:'☼ 近期印记',prompt:'找找我最近写下的校园印记'},
 {label:'◎ 同频同学',prompt:'推荐和我同频的校园同学'},
 {label:'▤ 故事草稿',prompt:'帮我把近期印记整理成故事集草稿'}
]
const MINI_WELCOME={
 id:'welcome',
 role:'assistant',
 content:'嗨！双击唤出我啦～可以随时问我当季深大风物、检索你的校园印记，或者寻找同频同学。',
 posts:[],
 similarUsers:[],
 scenerySpots:[],
 storyDraft:null
}
const clamp=(v,max=1)=>Math.max(0,Math.min(max,v))
const cleanText=v=>v===null||v===undefined?'':String(v).replace(/[\u200B-\u200D\uFEFF]/g,'').trim()
const parseId=v=>{const t=cleanText(v);return /^[1-9]\d*$/.test(t)?t:''}

function isSceneryQuery(text){
 return /出片|风物|赏花|集章|落羽杉|蓝花楹|三角梅|异木棉|粤海|丽湖|当季/.test(String(text||''))
}
function parseCampusMonth(text){
 const campus=/丽湖/.test(text)?'LIHU':'YUEHAI'
 const m=String(text||'').match(/(1[0-2]|[1-9])\s*月/)
 return {campus,month:m?Number(m[1]):(new Date().getMonth()+1)}
}
function normalizeMiniReply(raw){
 const src=raw&&typeof raw==='object'?raw:{}
 const reply=cleanText(src.reply??src.answer??src.message)||'已为你整理好相关校园记忆。'
 const rawPosts=Array.isArray(src.posts)?src.posts:(Array.isArray(src.retrievedPosts)?src.retrievedPosts:[])
 const posts=rawPosts.map(p=>{
   if(!p||typeof p!=='object')return null
   const id=parseId(p.id??p.postId??p.post_id)
   if(!id)return null
   return {
     id,
     title:cleanText(p.title)||'校园印记',
     campusLocation:cleanText(p.campusLocation??p.campus_location),
     displayDate:cleanText(p.eventDate??p.event_date??p.createdAt??p.created_at).slice(0,10)
   }
 }).filter(Boolean).slice(0,3)

 const rawUsers=Array.isArray(src.similarUsers)?src.similarUsers:(Array.isArray(src.similar_users)?src.similar_users:[])
 const similarUsers=rawUsers.map(u=>{
   if(!u||typeof u!=='object')return null
   const userId=parseId(u.userId??u.user_id??u.id)
   if(!userId)return null
   const pct=u.similarityPercent!==undefined?Math.round(Number(u.similarityPercent)||0)
     :(u.similarityScore!==undefined?Math.round(Number(u.similarityScore)*100):0)
   return {
     userId,
     nickname:cleanText(u.nickname??u.username)||('同学 #'+userId),
     similarityPercent:Math.max(0,Math.min(100,pct))
   }
 }).filter(Boolean).slice(0,3)

 const sd=src.storyDraft??src.story_draft
 const storyDraft=sd&&typeof sd==='object'&&(cleanText(sd.title)||Array.isArray(sd.postIds))
   ?{title:cleanText(sd.title)||'拾光故事集草稿',count:Array.isArray(sd.postIds)?sd.postIds.length:(Array.isArray(sd.posts)?sd.posts.length:0)}
   :null

 return {reply,posts,similarUsers,scenerySpots:[],storyDraft}
}

let miniSeq=0
function nextMiniId(){
 miniSeq+=1
 return 'm_'+Date.now()+'_'+miniSeq
}

Component({
 data:{
   ready:false,compact:false,dock:false,x:0,y:0,mode:'auto',pose:'wave',quiet:false,line:'',menu:false,
   actions:modes,labels:['自由活动','招手','看书','跑步','拍照','睡觉'],
   links:['时光归档','校园足迹','回忆录','年度报告','拾光日历','我的徽章','时光放映机'],
   miniChat:false,
   miniQuickPrompts:MINI_QUICK_PROMPTS,
   miniMessages:[MINI_WELCOME],
   miniInput:'',
   miniSending:false,
   miniError:'',
   miniScrollInto:''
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
   remind(line){
     if(this.data.quiet||this.data.menu||this.data.miniChat||this.lastTip===line)return
     this.lastTip=line
     this.setData({line})
     clearTimeout(this.reminderTimer)
     this.reminderTimer=setTimeout(()=>this.setData({line:''}),4800)
   },
   grow(stats){
     if(!stats)return
     const xp=stats.experience||0,steps=[30,80,200,500]
     const icon=['','🌱','🌼','🌟','👑'][steps.filter(n=>xp>=n).length]
     const next=steps.find(n=>xp<n)
     this.setData({growth:{icon,xp,level:stats.level,remaining:next?next-xp:0}})
   },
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
       if(this.data.mode!=='auto'||this.data.menu||this.data.miniChat||this.drag||this.data.line)return
       const options=modes.slice(1).filter(x=>x!==this.data.pose)
       this.setData({pose:options[Math.floor(Math.random()*options.length)]})
     },18000)
     this.chatter=setInterval(()=>{
       const pool=lines[this.data.pose]
       if(!pool||this.data.quiet||this.data.menu||this.data.miniChat||this.drag)return
       this.setData({line:pool[Math.floor(Math.random()*pool.length)]})
       this.fade=setTimeout(()=>this.setData({line:''}),4800)
     },55000)
   },
   stop(){
     clearTimeout(this.reminderTimer)
     clearTimeout(this.restore)
     clearTimeout(this.tapHintTimer)
     clearInterval(this.activity)
     clearInterval(this.chatter)
     clearTimeout(this.fade)
     this.drag=null
   },
   scrolling(){
     if(this.drag||this.data.menu||this.data.miniChat)return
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
   options(){this.setData({menu:!this.data.menu,miniChat:false,line:''})},
   pick(e){
     const mode=e.currentTarget.dataset.mode
     this.setData({mode,pose:mode==='auto'?'wave':mode,menu:false,line:''})
     this.save()
   },
   reset(){this.anchor=null;this.layout();this.save();this.options()},
   mute(e){this.setData({quiet:e.detail.value,line:''});this.save()},

   // 双击小拾打开/收起页面内迷你 AI 聊天框；单击轻触弹出气泡提示
   tapCamera(){
     if(this.moved)return
     const now=Date.now()
     if(this.lastTapAt&&now-this.lastTapAt<=380){
       this.lastTapAt=0
       clearTimeout(this.tapHintTimer)
       this.toggleMiniChat()
       return
     }
     this.lastTapAt=now
     clearTimeout(this.tapHintTimer)
     this.tapHintTimer=setTimeout(()=>{
       this.lastTapAt=0
       if(this.data.miniChat||this.data.menu)return
       this.setData({line:'双击我可以打开小聊天框随时提问哦 ✨'})
       clearTimeout(this.fade)
       this.fade=setTimeout(()=>this.setData({line:''}),3600)
     },390)
   },

   historyStorageKey(){
     try{
       const services=getServices()
       const me=services&&services.auth&&typeof services.auth.getUser==='function'?services.auth.getUser():null
       return me&&me.id?'pal.history.'+me.id:''
     }catch(_){return ''}
   },

   loadMiniHistory(){
     const hKey=this.historyStorageKey()
     if(!hKey)return [MINI_WELCOME]
     try{
       const old=wx.getStorageSync(hKey)
       if(Array.isArray(old)&&old.length){
         return [MINI_WELCOME].concat(old.slice(-20).map((m,i)=>({
           id:m.id||('hist_'+i),
           role:m.role==='user'?'user':'assistant',
           content:m.content||'',
           posts:[],
           similarUsers:[],
           scenerySpots:[],
           storyDraft:null
         })))
       }
     }catch(_){}
     return [MINI_WELCOME]
   },

   saveMiniHistory(messages){
     const hKey=this.historyStorageKey()
     if(!hKey)return
     try{
       const rows=(messages||[]).filter(m=>m.id!=='welcome').slice(-40).map(({id,role,content,fallbackMode})=>({
         id,role,content,fallbackMode:Boolean(fallbackMode)
       }))
       wx.setStorageSync(hKey,rows)
     }catch(_){}
   },

   toggleMiniChat(){
     if(this.data.miniChat){
       this.closeMiniChat()
       return
     }
     this.openMiniChat()
   },

   openMiniChat(){
     const services=getServices()||{}
     const {auth,router}=services
     if(auth&&typeof auth.isAuthenticated==='function'&&!auth.isAuthenticated()){
       const target=router&&router.ROUTES?router.ROUTES.AGENT_CHAT:''
       if(target&&typeof auth.saveRedirect==='function')auth.saveRedirect(target)
       if(router&&typeof router.openLogin==='function')router.openLogin()
       return
     }
     const msgs=this.loadMiniHistory()
     const last=msgs[msgs.length-1]
     this.setData({
       miniChat:true,
       menu:false,
       line:'',
       miniError:'',
       miniMessages:msgs,
       miniScrollInto:last?'mini-'+last.id:''
     })
   },

   closeMiniChat(){
     this.setData({miniChat:false,miniError:''})
   },

   clearMiniChat(){
     if(this.data.miniSending)return
     const hKey=this.historyStorageKey()
     if(hKey){try{wx.removeStorageSync(hKey)}catch(_){}}
     this.setData({miniMessages:[MINI_WELCOME],miniError:'',miniScrollInto:'mini-welcome'})
   },

   onMiniInput(e){
     this.setData({miniInput:(e.detail&&e.detail.value)||'',miniError:''})
   },

   onMiniPrompt(e){
     const p=e.currentTarget&&e.currentTarget.dataset&&e.currentTarget.dataset.prompt
     if(!p||this.data.miniSending)return
     this.sendMiniMessage(p)
   },

   onMiniSend(){
     return this.sendMiniMessage(this.data.miniInput)
   },

   sendMiniMessage(rawText){
     const text=cleanText(rawText)
     if(!text||this.data.miniSending)return Promise.resolve()
     const services=getServices()||{}
     const {http,scenery}=services
     if(!http||typeof http.request!=='function'){
       this.setData({miniError:'拾光助手服务尚未就绪'})
       return Promise.resolve()
     }
     const userMsg={id:nextMiniId(),role:'user',content:text}
     const history=this.data.miniMessages
       .filter(m=>m.id!=='welcome')
       .slice(-6)
       .map(m=>({role:m.role==='assistant'?'assistant':'user',content:cleanText(m.content)}))
       .filter(m=>m.content)
     const nextList=this.data.miniMessages.concat([userMsg])
     this.setData({
       miniMessages:nextList,
       miniInput:'',
       miniSending:true,
       miniError:'',
       miniScrollInto:'mini-'+userMsg.id
     })

     const askChat=()=>http.request({
       path:'/agent/chat',
       method:'POST',
       data:{message:text,history},
       authRequired:true,
       timeout:30000
     }).then(normalizeMiniReply)

     const task=(isSceneryQuery(text)&&scenery&&typeof scenery.recommendSeasonSpots==='function')
       ?scenery.recommendSeasonSpots(Object.assign(parseCampusMonth(text),{question:text}))
         .then(res=>({
           reply:cleanText(res&&res.reply)||'已为你推荐当季深大风物点位：',
           posts:[],
           similarUsers:[],
           scenerySpots:Array.isArray(res&&res.spots)?res.spots.slice(0,3):[],
           storyDraft:null
         }))
         .catch(askChat)
       :askChat()

     return task.then(res=>{
       const aiMsg={
         id:nextMiniId(),
         role:'assistant',
         content:res.reply,
         posts:res.posts||[],
         similarUsers:res.similarUsers||[],
         scenerySpots:res.scenerySpots||[],
         storyDraft:res.storyDraft||null
       }
       const updated=this.data.miniMessages.concat([aiMsg])
       this.setData({
         miniMessages:updated,
         miniScrollInto:'mini-'+aiMsg.id
       })
       this.saveMiniHistory(updated)
     }).catch(err=>{
       this.setData({
         miniMessages:this.data.miniMessages.slice(0,-1),
         miniInput:this.data.miniInput||text,
         miniError:(err&&err.message)||'小拾暂时繁忙，请稍后再试'
       })
     }).finally(()=>{
       this.setData({miniSending:false})
     })
   },

   expandFullChat(){
     this.setData({miniChat:false})
     this.open(-1)
   },

   onMiniOpenPost(e){
     const id=e.currentTarget&&e.currentTarget.dataset&&e.currentTarget.dataset.id
     const {router}=getServices()||{}
     if(id&&router&&typeof router.openDetail==='function'){
       this.setData({miniChat:false})
       router.openDetail(id)
     }
   },

   onMiniOpenUser(e){
     const uid=e.currentTarget&&e.currentTarget.dataset&&e.currentTarget.dataset.userid
     const {router}=getServices()||{}
     if(uid&&router&&typeof router.openUserProfile==='function'){
       this.setData({miniChat:false})
       router.openUserProfile(uid)
     }
   },

   onMiniOpenSpot(e){
     const sid=e.currentTarget&&e.currentTarget.dataset&&e.currentTarget.dataset.spotid
     const {router}=getServices()||{}
     if(sid&&router&&typeof router.openScenerySpot==='function'){
       this.setData({miniChat:false})
       router.openScenerySpot(sid)
     }
   },

   chat(){if(!this.moved)this.open(-1)},
   shortcut(e){this.open(Number(e.currentTarget.dataset.index))},
   open(index){
     if(this.navigating)return
     const {auth,router}=getServices()
     const {AGENT_CHAT,TIMELINE,STORIES,ANNUAL_REPORT}=router.ROUTES
     const view=['calendar','badges','film'][index-4]
     const target=view?TIMELINE+'?view='+view:[TIMELINE,TIMELINE+'?view=footprint',STORIES,ANNUAL_REPORT][index]||AGENT_CHAT
     this.setData({menu:false,miniChat:false,line:''})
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
