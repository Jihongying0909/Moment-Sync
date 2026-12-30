import {ref,computed,watch,nextTick,onMounted,onUnmounted} from 'vue'
import {api,items} from './api.js'
import {mergeRows} from './people.js'
import {UserCard} from './user-card.js'
import {PostDetail} from './post-detail.js'
import {PostActions} from './post-actions.js'
import {echoes} from './echoes.js'

export const BUDDY_SCENES=[
  {key:'',label:'全部场景',badge:'✨ 同频结伴',hint:'记录每一次结伴同行与专注打卡',photos:['/uploads/scenery/buddy-photo-01.webp','/uploads/scenery/buddy-photo-05.webp','/uploads/scenery/buddy-photo-09.webp']},
  {key:'READING',label:'📖 阅读摘录',badge:'📖 阅读摘录',color:'scene-reading',hint:'摘录今天读到最触动的一句话，或记录读完的章节与页码…',photos:['/uploads/scenery/buddy-photo-01.webp','/uploads/scenery/buddy-photo-02.webp','/uploads/scenery/buddy-photo-03.webp','/uploads/scenery/buddy-photo-04.webp']},
  {key:'STUDY',label:'📚 自习备考',badge:'📚 自习备考',color:'scene-study',hint:'记录今天在图书馆刷完的章节、背完的单词或复习心得…',photos:['/uploads/scenery/buddy-photo-05.webp','/uploads/scenery/buddy-photo-06.webp','/uploads/scenery/buddy-photo-07.webp','/uploads/scenery/buddy-photo-08.webp']},
  {key:'SPORTS',label:'🏃 运动活力',badge:'🏃 运动活力',color:'scene-sports',hint:'晒出今晚的跑道晚霞、配速里程或球场运动瞬间…',photos:['/uploads/scenery/buddy-photo-09.webp','/uploads/scenery/buddy-photo-10.webp']},
  {key:'PHOTO',label:'📷 寻景手账',badge:'📷 寻景手账',color:'scene-photo',hint:'分享今天在校园捕捉到的花期机位、速写涂鸦或手账拼贴…',photos:['/uploads/scenery/buddy-photo-11.webp','/uploads/scenery/buddy-photo-12.webp']},
  {key:'SKILL',label:'💡 竞赛技能',badge:'💡 竞赛技能',color:'scene-skill',hint:'记录今日刷题进度、大创原型推进或英语口语对练收获…',photos:['/uploads/scenery/buddy-photo-13.webp','/uploads/scenery/buddy-photo-14.webp']},
  {key:'LIFE',label:'🍵 生活习惯',badge:'🍵 生活习惯',color:'scene-life',hint:'记录早睡早起早餐打卡、每日八杯水或食堂暖心美食…',photos:['/uploads/scenery/buddy-photo-15.webp','/uploads/scenery/buddy-photo-16.webp']}
]

export const PACT_TEMPLATES=[
  {category:'READING',title:'《乡土中国》& 人文社科 7 天共读摘录局',campusLocation:'粤海汇典楼三楼阅读区',targetDays:7,dailyMinutes:45,maxMembers:6,coverUrl:'/uploads/scenery/buddy-photo-01.webp',description:'每天抽出 45 分钟安静读完一章好书，拍下书页与手写书摘便签互相分享启发！'},
  {category:'STUDY',title:'期末早八图书馆沉浸自习 & 番茄钟打卡小队',campusLocation:'汇智楼 / 启明楼靠窗自习区',targetDays:14,dailyMinutes:90,maxMembers:6,coverUrl:'/uploads/scenery/buddy-photo-05.webp',description:'告别拖延症！早上 8:30 前入座拍桌面打卡，每天至少完成 2 个番茄钟专注复习。'},
  {category:'STUDY',title:'六级 / 考研每日 150 词 + 真题精读打卡',campusLocation:'双校区线上 + 图书馆联机',targetDays:21,dailyMinutes:40,maxMembers:8,coverUrl:'/uploads/scenery/buddy-photo-06.webp',description:'每天晒出单词本或平板背词完成截图，互相抽查高频核心词汇，坚持到底！'},
  {category:'SPORTS',title:'元平田径场晚风夜跑 3km 连续打卡局',campusLocation:'粤海元平田径运动场',targetDays:7,dailyMinutes:30,maxMembers:6,coverUrl:'/uploads/scenery/buddy-photo-09.webp',description:'晚自习后 20:30 田径场四号道集合慢跑三公里，吹晚风看晚霞，跑完拉伸不伤膝～'},
  {category:'PHOTO',title:'深大冬日花信 & 校园水彩手账每日一拍',campusLocation:'杜鹃山落羽杉 / 守忠楼紫荆道',targetDays:7,dailyMinutes:35,maxMembers:5,coverUrl:'/uploads/scenery/buddy-photo-11.webp',description:'用镜头或速写本记录十二月深大的落羽杉、三角梅和紫荆花，期末也要保留浪漫感知力！'},
  {category:'SKILL',title:'算法每日两题 & 大创项目共创冲刺室',campusLocation:'致信楼研讨间 / 线上同步',targetDays:10,dailyMinutes:60,maxMembers:5,coverUrl:'/uploads/scenery/buddy-photo-13.webp',description:'每天打卡两道 LeetCode 或推进一个功能模块，周末线下咖啡馆复盘代码思路。'},
  {category:'LIFE',title:'早八元气早餐 & 戒熬夜健康作息 7 日契约',campusLocation:'听山餐厅 / 伐木餐厅',targetDays:7,dailyMinutes:20,maxMembers:6,coverUrl:'/uploads/scenery/buddy-photo-15.webp',description:'早上 8:30 前晒出热腾腾的食堂早餐，晚上 23:30 前放下手机互道晚安！'}
]

export function normalizeSceneKey(raw){
  if(!raw)return 'STUDY'
  const s=String(raw).trim(),u=s.toUpperCase()
  if(u.includes('READ')||s.includes('阅读')||s.includes('读书')||s.includes('书摘'))return 'READING'
  if(u.includes('STUDY')||s.includes('自习')||s.includes('学习')||s.includes('考研')||s.includes('背词')||s.includes('期末'))return 'STUDY'
  if(u.includes('SPORT')||u.includes('RUN')||s.includes('运动')||s.includes('夜跑')||s.includes('跑步')||s.includes('球'))return 'SPORTS'
  if(u.includes('PHOTO')||s.includes('约拍')||s.includes('摄影')||s.includes('寻景')||s.includes('手账')||s.includes('速写'))return 'PHOTO'
  if(u.includes('SKILL')||u.includes('CODE')||s.includes('竞赛')||s.includes('算法')||s.includes('口语')||s.includes('大创')||s.includes('比赛'))return 'SKILL'
  if(u.includes('LIFE')||u.includes('FOOD')||u.includes('EVENT')||s.includes('生活')||s.includes('早起')||s.includes('探店')||s.includes('习惯')||s.includes('弹唱'))return 'LIFE'
  return 'STUDY'
}

export function sceneMeta(raw){
  const key=normalizeSceneKey(raw)
  return BUDDY_SCENES.find(x=>x.key===key)||BUDDY_SCENES[2]
}

export function formatClock(seconds){
  const s=Math.max(0,Math.floor(Number(seconds)||0))
  const m=Math.floor(s/60),rem=s%60
  return String(m).padStart(2,'0')+':'+String(rem).padStart(2,'0')
}

export const SocialHub={
  components:{UserCard,PostDetail,PostActions},
  props:['user'],
  emits:['chat','direct','publish'],
  setup(props,{emit}){
    const tab=ref('buddies')
    const navTabs=[
      ['buddies','结伴打卡','🔥 共学与习惯契约'],
      ['circles','兴趣圈子','◎ 同好角落'],
      ['topics','校园话题','# 热门共创'],
      ['similar','同频推荐','✦ 灵魂室友']
    ]
    const sceneFilter=ref('')
    const keyword=ref('')
    const list=ref([])
    const pulse=ref(null)
    const detail=ref(null)
    const entries=ref([])
    const buddyMessages=ref([])
    const dialogText=ref('')
    const signupNote=ref('')
    const busy=ref(false)
    const checkinBusy=ref(false)
    const error=ref('')
    const notice=ref('')
    const pageNo=ref(1)
    const hasMore=ref(false)
    const editing=ref(false)
    const createKind=ref('buddies')
    const form=ref({})
    const coverFile=ref(null)
    const userCard=ref(null)
    const reader=ref(null)
    const dualModal=ref(null)
    const reports=ref([])
    const showReports=ref(false)
    const showAllTodos=ref(false)
    const editorBox=ref(null)

    const displayPulse=computed(()=>{
      const buddyRows=tab.value==='buddies'?list.value:[]
      const fallbackTodos=buddyRows.filter(r=>r.joined).slice().sort((a,b)=>Number(Boolean(a.checkedInToday))-Number(Boolean(b.checkedInToday)))
      if(pulse.value){
        const myTodos=Array.isArray(pulse.value.myTodos)?pulse.value.myTodos:fallbackTodos
        const myJoinedCount=pulse.value.myJoinedCount??myTodos.length
        const myCheckedTodayCount=pulse.value.myCheckedTodayCount??myTodos.filter(x=>x.checkedInToday).length
        const myPendingTodayCount=pulse.value.myPendingTodayCount??Math.max(0,myJoinedCount-myCheckedTodayCount)
        return {...pulse.value,myTodos,myJoinedCount,myCheckedTodayCount,myPendingTodayCount}
      }
      const myCheckedTodayCount=fallbackTodos.filter(x=>x.checkedInToday).length
      return {
        activeRooms:buddyRows.length,
        totalParticipants:buddyRows.reduce((s,r)=>s+(Number(r.memberCount)||1),0),
        totalCheckins:buddyRows.reduce((s,r)=>s+(Number(r.checkinCount)||0),0),
        todayCheckins:buddyRows.reduce((s,r)=>s+(Number(r.todayCheckinCount)||0),0),
        totalFocusMinutes:buddyRows.reduce((s,r)=>s+(Number(r.totalFocusMinutes)||0),0),
        myJoinedCount:fallbackTodos.length,
        myCheckedTodayCount,
        myPendingTodayCount:Math.max(0,fallbackTodos.length-myCheckedTodayCount),
        myTodos:fallbackTodos,
        spotlights:buddyRows.filter(r=>!r.joined).slice(0,3)
      }
    })

    // Pomodoro Focus Timer State
    const pomoPreset=ref(25)
    const pomoLeft=ref(25*60)
    const pomoRunning=ref(false)
    const pomoDone=ref(false)
    let pomoTick=null

    // Daily Check-in Composer State
    const checkinForm=ref({content:'',focusMinutes:45,imageUrl:'',syncToPost:true})
    const checkinFile=ref(null)
    const checkinPreview=ref('')

    let reqSerial=0

    function stopPomo(){
      pomoRunning.value=false
      if(pomoTick){clearInterval(pomoTick);pomoTick=null}
    }
    function closeDetail(){
      stopPomo()
      detail.value=null
    }
    function coverFor(item){
      return item?.coverUrl||sceneMeta(item?.category).photos[0]||'/uploads/scenery/buddy-photo-01.webp'
    }
    function selectPomoPreset(mins){
      stopPomo()
      pomoPreset.value=mins
      pomoLeft.value=mins*60
      pomoDone.value=false
      checkinForm.value.focusMinutes=mins
    }
    function togglePomo(){
      if(pomoRunning.value){stopPomo();return}
      if(pomoLeft.value<=0)pomoLeft.value=pomoPreset.value*60
      pomoDone.value=false
      pomoRunning.value=true
      pomoTick=setInterval(()=>{
        if(pomoLeft.value>1){
          pomoLeft.value--
        }else{
          completePomo()
        }
      },1000)
    }
    function resetPomo(){
      stopPomo()
      pomoLeft.value=pomoPreset.value*60
      pomoDone.value=false
    }
    function completePomo(){
      stopPomo()
      pomoLeft.value=0
      pomoDone.value=true
      checkinForm.value.focusMinutes=pomoPreset.value
      if(!checkinForm.value.content){
        const meta=sceneMeta(detail.value?.category)
        checkinForm.value.content='完成 '+pomoPreset.value+' 分钟同频番茄专注打卡！'+meta.badge+'继续加油～'
      }
      notice.value='🍅 恭喜完成 '+pomoPreset.value+' 分钟专注！已自动带入下方今日打卡表单。'
      if(typeof window!=='undefined'){
        window.dispatchEvent(new CustomEvent('pal-reminder',{detail:'太棒啦！刚完成一轮同频番茄专注，快晒张照片打卡留念吧！'}))
      }
    }
    const pomoProgress=computed(()=>{
      const total=Math.max(1,pomoPreset.value*60)
      return Math.min(100,Math.max(0,Math.round(((total-pomoLeft.value)/total)*100)))
    })

    onUnmounted(()=>{stopPomo()})

    async function loadPulse(){
      try{
        pulse.value=await api('/buddies/pulse')
      }catch(_){}
    }

    async function act(fn){
      busy.value=true;error.value=''
      try{await fn()}catch(e){error.value=e.message||'请求失败'}finally{busy.value=false}
    }

    async function load(append=false){
      append=append===true
      const serial=++reqSerial
      await act(async()=>{
        if(!append){detail.value=null;entries.value=[]}
        const next=append?pageNo.value+1:1
        const paths={buddies:'/buddies',circles:'/circles',topics:'/topics',similar:'/social/similar-users'}
        const q=new URLSearchParams({page:String(next),pageSize:'20'})
        if(tab.value==='buddies'){
          if(sceneFilter.value)q.set('category',sceneFilter.value)
          if(keyword.value.trim())q.set('keyword',keyword.value.trim())
        }else if(['circles','topics'].includes(tab.value)&&keyword.value.trim()){
          q.set('keyword',keyword.value.trim())
        }
        const r=await api(paths[tab.value]+'?'+q)
        if(serial!==reqSerial)return
        const rows=items(r)
        pageNo.value=next
        list.value=tab.value==='similar'?mergeRows(append?list.value:[],rows):append?[...list.value,...rows]:rows
        hasMore.value=Boolean(r?.hasMore||r?.total>pageNo.value*20)
      })
    }

    function switchTab(next){
      if(tab.value===next&&list.value.length)return
      tab.value=next
      editing.value=false
      keyword.value=''
      list.value=[]
      load()
    }

    function pickScene(key){
      sceneFilter.value=key
      if(tab.value!=='buddies')tab.value='buddies'
      list.value=[]
      load()
    }

    function updatePerson({detail:ev}){
      if(!ev)return
      const row=list.value.find(r=>String(r.userId||r.id)===String(ev.id))
      if(row&&typeof ev.following==='boolean')row.followed=ev.following
    }
    function onExternalCreate(ev){
      openCreate(ev?.detail==='circles'?'circles':'buddies')
    }
    onMounted(()=>{
      loadPulse()
      load()
      if(typeof window!=='undefined'){
        window.addEventListener('person-change',updatePerson)
        window.addEventListener('social-create',onExternalCreate)
      }
    })
    onUnmounted(()=>{
      if(typeof window!=='undefined'){
        window.removeEventListener('person-change',updatePerson)
        window.removeEventListener('social-create',onExternalCreate)
      }
    })

    function scenePresetsFor(cat){
      return sceneMeta(cat).photos
    }

    async function openItem(r,forceTab=''){
      if(forceTab&&tab.value!==forceTab)tab.value=forceTab
      entries.value=[];showReports.value=false;stopPomo();pomoDone.value=false
      const active=forceTab||tab.value
      await act(async()=>{
        if(active==='buddies'){
          const d=await api('/buddies/'+r.id)
          detail.value={...r,...d}
          buddyMessages.value=items(await api('/buddies/'+r.id+'/messages'))
          const mins=Number(detail.value.dailyMinutes)||25
          pomoPreset.value=[15,25,45,60].includes(mins)?mins:25
          pomoLeft.value=pomoPreset.value*60
          const presets=scenePresetsFor(detail.value.category)
          checkinFile.value=null
          checkinPreview.value=''
          checkinForm.value={
            content:'',
            focusMinutes:Number(detail.value.dailyMinutes)||45,
            imageUrl:presets[0]||'',
            syncToPost:true
          }
          signupNote.value=''
        }else if(active==='circles'){
          const d=await api('/circles/'+r.id)
          detail.value={...r,...d}
          entries.value=items(d?.posts||d?.feed||d)
        }else if(active==='topics'){
          const d=await api('/topics/'+r.id)
          detail.value={...r,...d}
          entries.value=items(d?.posts||d?.feed||d)
        }
      })
    }

    function openCreate(kind='buddies'){
      createKind.value=kind
      coverFile.value=null
      if(kind==='circles'){
        form.value={name:'',description:'',category:'阅读共学',coverUrl:'/uploads/scenery/buddy-photo-02.webp'}
      }else{
        const preset=PACT_TEMPLATES[0]
        form.value={
          title:'',
          category:sceneFilter.value||'READING',
          campusLocation:'粤海汇典楼图书馆',
          targetDays:7,
          dailyMinutes:45,
          maxMembers:6,
          eventTime:'',
          coverUrl:sceneMeta(sceneFilter.value||'READING').photos[0]||preset.coverUrl,
          description:'',
          createGroupChat:true,
          groupChatName:''
        }
      }
      editing.value=true
      nextTick(()=>{editorBox.value?.scrollIntoView?.({behavior:'smooth',block:'nearest'})})
    }

    function applyTemplate(tpl){
      form.value={
        ...form.value,
        category:tpl.category,
        title:tpl.title,
        campusLocation:tpl.campusLocation,
        targetDays:tpl.targetDays,
        dailyMinutes:tpl.dailyMinutes,
        maxMembers:tpl.maxMembers,
        coverUrl:tpl.coverUrl,
        description:tpl.description
      }
    }

    function onPickCreateCategory(cat){
      form.value.category=cat
      const pics=sceneMeta(cat).photos
      if(pics.length)form.value.coverUrl=pics[0]
    }

    async function uploadFileIfAny(file){
      if(!file)return null
      const fd=new FormData()
      fd.append('file',file)
      fd.append('purpose','POST')
      const res=await api('/files/images',{method:'POST',data:fd})
      return typeof res==='string'?res:(res?.url||res?.imageUrl||null)
    }

    function handleCoverInput(ev){
      const f=ev.target?.files?.[0]
      if(f)coverFile.value=f
    }

    function handleCheckinFile(ev){
      const f=ev.target?.files?.[0]
      if(!f)return
      checkinFile.value=f
      if(typeof URL!=='undefined'&&URL.createObjectURL){
        checkinPreview.value=URL.createObjectURL(f)
      }
    }

    function pickCheckinPreset(url){
      checkinFile.value=null
      checkinPreview.value=''
      checkinForm.value.imageUrl=url
    }

    async function saveCreate(){
      if(busy.value)return
      await act(async()=>{
        const uploaded=await uploadFileIfAny(coverFile.value)
        if(createKind.value==='circles'){
          const payload={
            name:form.value.name,
            description:form.value.description||'',
            category:form.value.category||'兴趣',
            coverUrl:uploaded||form.value.coverUrl||null
          }
          await api('/circles',{method:'POST',data:payload})
          notice.value='新兴趣圈子已创建！'
          editing.value=false
          tab.value='circles'
          await load()
        }else{
          const payload={
            title:form.value.title,
            description:form.value.description||'',
            category:form.value.category||'STUDY',
            campusLocation:form.value.campusLocation||'',
            maxMembers:Number(form.value.maxMembers)||4,
            targetDays:Number(form.value.targetDays)||7,
            dailyMinutes:Number(form.value.dailyMinutes)||45,
            coverUrl:uploaded||form.value.coverUrl||null,
            createGroupChat:Boolean(form.value.createGroupChat),
            ...(form.value.createGroupChat&&form.value.groupChatName?.trim()?{groupChatName:form.value.groupChatName.trim()}:{}),
            ...(form.value.eventTime?{eventTime:form.value.eventTime.replace('T',' ').slice(0,16)}:{})
          }
          const created=await api('/buddies',{method:'POST',data:payload})
          notice.value=created?.hasGroupChat
            ?'🎉 结伴打卡挑战与专属打卡群聊已同步创建！快完成第一条打卡或进群打个招呼吧～'
            :'🎉 结伴打卡挑战已发布！快完成你的第一条打卡吧～'
          editing.value=false
          tab.value='buddies'
          await Promise.all([loadPulse(),load()])
          if(created?.id)await openItem({id:created.id},'buddies')
        }
      })
    }

    function askConfirm(msg){
      return typeof window!=='undefined'&&typeof window.confirm==='function'?window.confirm(msg):true
    }

    async function signupCurrent(){
      if(!detail.value||busy.value)return
      await act(async()=>{
        await api('/buddies/'+detail.value.id+'/signups',{method:'POST',data:{message:signupNote.value.trim()||'一起坚持打卡！'}})
        notice.value='🎉 已成功加入结伴小队！现在可以开启番茄专注或发布今日图文打卡啦。'
        await Promise.all([openItem({id:detail.value.id},'buddies'),loadPulse(),load()])
      })
    }

    async function leaveBuddyItem(item,fromModal=false){
      if(!item?.id||busy.value)return
      if(!askConfirm('确定退出「'+(item.title||'该结伴打卡')+'」吗？退出后将不再收到今日待办提醒。'))return
      await act(async()=>{
        await api('/buddies/'+item.id+'/signups/me',{method:'DELETE'})
        notice.value='已退出该结伴打卡项目'
        if(fromModal&&detail.value?.id===item.id){
          await Promise.all([openItem({id:item.id},'buddies'),loadPulse(),load()])
        }else{
          await Promise.all([loadPulse(),load()])
        }
      })
    }

    async function closeCurrentBuddy(){
      if(!detail.value?.id||busy.value)return
      if(!askConfirm('你是发起人，确定结束并关闭「'+detail.value.title+'」打卡项目吗？'))return
      const id=detail.value.id
      await act(async()=>{
        await api('/buddies/'+id,{method:'DELETE'})
        closeDetail()
        notice.value='结伴打卡项目已结束并关闭'
        await Promise.all([loadPulse(),load()])
      })
    }

    async function quickJoinCircle(r){
      if(!r?.id||busy.value)return
      await act(async()=>{
        await api('/circles/'+r.id+'/members',{method:'POST'})
        notice.value='🎉 已加入圈子「'+r.name+'」'
        await load()
      })
    }

    async function leaveCircleItem(r,fromModal=false){
      if(!r?.id||busy.value)return
      if(!askConfirm('确定退出圈子「'+(r.name||'该兴趣圈子')+'」吗？'))return
      await act(async()=>{
        await api('/circles/'+r.id+'/members/me',{method:'DELETE'})
        notice.value='已退出圈子「'+(r.name||'')+'」'
        if(fromModal&&detail.value?.id===r.id){
          await Promise.all([openItem({id:r.id},'circles'),load()])
        }else{
          await load()
        }
      })
    }

    async function dissolveCurrentCircle(){
      if(!detail.value?.id||busy.value)return
      if(!askConfirm('你是圈主，确定解散圈子「'+detail.value.name+'」吗？圈内原有印记仍会保留在个人扉页。'))return
      const id=detail.value.id
      await act(async()=>{
        await api('/circles/'+id,{method:'DELETE'})
        detail.value=null
        notice.value='圈子已解散'
        await load()
      })
    }

    async function submitCheckin(){
      if(!detail.value||checkinBusy.value)return
      if(!checkinForm.value.content.trim()){
        error.value='请写下一句今日打卡心得或读书摘录'
        return
      }
      checkinBusy.value=true;error.value=''
      try{
        const uploaded=await uploadFileIfAny(checkinFile.value)
        const imageUrl=uploaded||checkinForm.value.imageUrl||null
        const res=await api('/buddies/'+detail.value.id+'/checkins',{
          method:'POST',
          data:{
            content:checkinForm.value.content.trim(),
            focusMinutes:Number(checkinForm.value.focusMinutes)||25,
            imageUrl,
            syncToPost:Boolean(checkinForm.value.syncToPost)
          }
        })
        notice.value='✨ 今日打卡成功！当前已连续打卡 '+(res?.streakDays||1)+' 天'+(res?.postId?'，并已同步点亮校园印记！':'！')
        checkinForm.value.content=''
        checkinFile.value=null
        checkinPreview.value=''
        if(typeof window!=='undefined'){
          window.dispatchEvent(new CustomEvent('pal-reminder',{detail:'打卡成功 +1！坚持结伴学习的你今天也在闪闪发光～'}))
        }
        await Promise.all([openItem({id:detail.value.id},'buddies'),loadPulse(),load()])
      }catch(e){
        error.value=e.message||'打卡提交失败'
      }finally{
        checkinBusy.value=false
      }
    }

    async function sendBuddyMessage(){
      if(!detail.value||!dialogText.value.trim()||busy.value)return
      const text=dialogText.value.trim()
      await act(async()=>{
        await api('/buddies/'+detail.value.id+'/messages',{method:'POST',data:{content:text}})
        dialogText.value=''
        buddyMessages.value=items(await api('/buddies/'+detail.value.id+'/messages'))
      })
    }

    async function openBuddyChat(group=false){
      if(!detail.value||busy.value)return
      await act(async()=>{
        const c=await api('/buddies/'+detail.value.id+(group?'/group':'/direct'),{method:'POST'})
        detail.value=null
        emit('chat',c.id?c:{id:c.conversationId})
      })
    }

    async function circleAction(path,method='POST',data){
      if(!detail.value)return
      await act(async()=>{
        await api(path,{method,data})
        notice.value='圈子状态已同步'
        await Promise.all([openItem({id:detail.value.id},'circles'),load()])
      })
    }

    async function loadCircleReports(){
      if(!detail.value)return
      await act(async()=>{
        reports.value=items(await api('/circles/'+detail.value.id+'/reports'))
        showReports.value=true
      })
    }

    async function handleReport(r,action){
      if(!detail.value)return
      await act(async()=>{
        await api('/circles/'+detail.value.id+'/reports/'+r.id,{method:'PATCH',data:{action,note:'圈内处理'}})
        await loadCircleReports()
      })
    }

    async function toggleFollow(r){
      const uid=String(r.userId||r.id)
      await act(async()=>{
        await api('/users/'+uid+'/follow',{method:r.followed?'DELETE':'POST'})
        r.followed=!r.followed
        notice.value=r.followed?'已关注同频同学':'已取消关注'
      })
    }

    async function openDualTimeline(r){
      const uid=String(r.userId||r.id)
      await act(async()=>{
        const data=await api('/social/dual-timeline/'+uid+'?page=1&pageSize=20')
        const otherName=data?.otherUser?.nickname||r.nickname||'同频好友'
        dualModal.value={
          otherId:uid,
          otherName,
          avatarUrl:r.avatarUrl,
          similarityPercent:data?.similarityPercent??r.similarityPercent??0,
          common:data?.common||r.common||{},
          rows:echoes(data?.events||[],uid,otherName)
        }
      })
    }

    async function openPostById(postId){
      if(!postId)return
      await act(async()=>{
        reader.value=await api('/posts/'+postId)
      })
    }

    function teamProgressPercent(item){
      const target=Math.max(1,(Number(item.memberCount||item.signupCount||1))*(Number(item.targetDays)||7))
      const done=Number(item.checkinCount)||0
      return Math.min(100,Math.round((done/target)*100))
    }

    function commonChips(common){
      if(!common)return []
      const out=[]
      for(const t of (common.TAG||[]).slice(0,3))out.push({icon:'🏷',text:t})
      for(const c of (common.CIRCLE||[]).slice(0,2))out.push({icon:'◎',text:c})
      for(const loc of (common.LOCATION||[]).slice(0,2))out.push({icon:'📍',text:loc})
      return out.slice(0,5)
    }

    return{
      BUDDY_SCENES,PACT_TEMPLATES,sceneMeta,formatClock,
      tab,navTabs,sceneFilter,keyword,list,pulse,detail,entries,buddyMessages,dialogText,signupNote,
      busy,checkinBusy,error,notice,pageNo,hasMore,editing,createKind,form,userCard,reader,dualModal,
      reports,showReports,showAllTodos,editorBox,displayPulse,
      pomoPreset,pomoLeft,pomoRunning,pomoDone,pomoProgress,stopPomo,closeDetail,coverFor,selectPomoPreset,togglePomo,resetPomo,completePomo,
      checkinForm,checkinPreview,scenePresetsFor,handleCoverInput,handleCheckinFile,pickCheckinPreset,
      load,switchTab,pickScene,openItem,openCreate,applyTemplate,onPickCreateCategory,saveCreate,
      signupCurrent,leaveBuddyItem,closeCurrentBuddy,quickJoinCircle,leaveCircleItem,dissolveCurrentCircle,
      submitCheckin,sendBuddyMessage,openBuddyChat,circleAction,loadCircleReports,handleReport,
      toggleFollow,openDualTimeline,openPostById,teamProgressPercent,commonChips,emit
    }
  },
  template:`<section class="social-hub" :data-social-tab="tab">
  <section class="paper hub-pulse">
    <div class="pulse-top">
      <div>
        <span class="eyebrow">CAMPUS CO-LEARNING &amp; MY CHECK-IN REMINDERS · 我的打卡待办与全校共学看板</span>
        <h2>把一个人的自律，变成一群人的<mark>图文共学手账</mark></h2>
        <p class="muted">这里同步展示你已加入的今日打卡待办提醒与全校实时共学热度，点击任一待办即可开启番茄钟专注并晒图打卡。</p>
      </div>
      <div class="pulse-cta">
        <button class="primary" @click="openCreate('buddies')">＋ 发起结伴打卡项目</button>
        <button @click="openCreate('circles')">＋ 创建兴趣圈子</button>
      </div>
    </div>

    <div class="my-todo-panel">
      <div class="my-todo-head">
        <div class="my-todo-title">
          <strong>📋 我的今日打卡待办</strong>
          <span v-if="displayPulse.myJoinedCount>0&&displayPulse.myPendingTodayCount>0" class="todo-summary-badge pending">
            ⏰ 还有 {{displayPulse.myPendingTodayCount}} 项待打卡 · 今日已完成 {{displayPulse.myCheckedTodayCount}} / {{displayPulse.myJoinedCount}}
          </span>
          <span v-else-if="displayPulse.myJoinedCount>0" class="todo-summary-badge all-done">
            🎉 今日 {{displayPulse.myJoinedCount}} 项打卡待办已全部完成！
          </span>
          <span v-else class="todo-summary-badge">暂未加入结伴打卡项目</span>
        </div>
        <small class="muted" v-if="displayPulse.myJoinedCount>0">未打卡项目已置顶提醒，点击卡片即可打卡</small>
      </div>

      <div v-if="displayPulse.myTodos&&displayPulse.myTodos.length" class="my-todo-grid">
        <button
          type="button"
          class="todo-item-card"
          :class="t.checkedInToday?'is-done':'is-pending'"
          v-for="t in (showAllTodos?displayPulse.myTodos:displayPulse.myTodos.slice(0,4))"
          :key="'todo-'+t.id"
          @click="openItem(t,'buddies')"
        >
          <img :src="$mediaSrc(coverFor(t))" alt="" loading="lazy">
          <div class="todo-item-body">
            <div class="todo-item-badges">
              <span class="scene-pill" :class="sceneMeta(t.category).color">{{sceneMeta(t.category).badge}}</span>
              <span class="todo-state-pill" :class="t.checkedInToday?'done':'pending'">
                {{t.checkedInToday?'✓ 今日已打卡':'⏰ 今日待打卡'}}
              </span>
            </div>
            <strong>{{t.title}}</strong>
            <small>
              🎯 每日 {{t.dailyMinutes||45}} 分钟
              <template v-if="t.myStreakDays>0"> · 🔥 已连续 {{t.myStreakDays}} 天</template>
              <template v-else> · 📍 {{t.campusLocation||'双校区同步'}}</template>
            </small>
          </div>
          <span class="todo-go-cta">{{t.checkedInToday?'查看':'去打卡 →'}}</span>
        </button>
      </div>
      <div v-if="displayPulse.myTodos&&displayPulse.myTodos.length>4" class="todo-more-row">
        <button type="button" class="link todo-more-btn" @click="showAllTodos=!showAllTodos">
          {{showAllTodos?'收起部分打卡待办 ⌃':('展开全部 '+displayPulse.myTodos.length+' 项我的打卡（待打卡 '+displayPulse.myPendingTodayCount+' · 已打卡 '+displayPulse.myCheckedTodayCount+'）⌄')}}
        </button>
      </div>
      <div v-else class="my-todo-empty">
        <span>还没有加入每日打卡契约？从下方挑选一个阅读、自习或运动计划加入，这里会每天提醒你按时打卡～</span>
      </div>
    </div>

    <div class="campus-pulse-panel">
      <div class="campus-pulse-head">
        <strong>🌐 全校同频共学热度 &amp; 热门新局推荐</strong>
        <small class="muted">今日全校已新增 {{displayPulse.todayCheckins||0}} 次图文打卡</small>
      </div>
      <div class="pulse-stats">
        <div class="pulse-stat"><strong>{{displayPulse.activeRooms||0}}</strong><small>全校进行中打卡局</small></div>
        <div class="pulse-stat"><strong>{{displayPulse.totalParticipants||0}}</strong><small>全校结伴同行人次</small></div>
        <div class="pulse-stat"><strong>{{displayPulse.totalCheckins||0}}</strong><small>全校累计图文打卡</small></div>
        <div class="pulse-stat"><strong>{{displayPulse.totalFocusMinutes||0}}</strong><small>全校共创专注(分钟)</small></div>
      </div>
      <div class="pulse-spotlights" v-if="displayPulse.spotlights&&displayPulse.spotlights.length">
        <button type="button" class="pulse-mini" v-for="s in displayPulse.spotlights" :key="s.id" @click="openItem(s,'buddies')">
          <img :src="$mediaSrc(coverFor(s))" alt="" loading="lazy">
          <div class="pulse-mini-body">
            <span class="scene-pill" :class="sceneMeta(s.category).color">{{sceneMeta(s.category).badge}}</span>
            <strong>{{s.title}}</strong>
            <small>🔥 全校热推 · {{s.checkinCount||0}} 次打卡 · {{s.memberCount}}/{{s.maxMembers}} 人同行</small>
          </div>
        </button>
      </div>
    </div>
  </section>

  <div class="section-bar hub-nav-bar">
    <div class="tabs hub-main-tabs">
      <button v-for="t in navTabs" :key="t[0]" :aria-pressed="tab===t[0]" :class="{primary:tab===t[0]}" @click="switchTab(t[0])">
        <strong>{{t[1]}}</strong><small>{{t[2]}}</small>
      </button>
    </div>
    <div class="hub-search-row">
      <form v-if="tab!=='similar'" class="hub-search" @submit.prevent="load(false)">
        <input v-model="keyword" :placeholder="tab==='buddies'?'搜阅读书名、图书馆、夜跑…':tab==='circles'?'搜索兴趣圈子…':'搜索校园话题…'">
        <button type="submit" :disabled="busy">查找</button>
      </form>
      <button v-if="tab==='topics'" class="primary" @click="emit('publish',{})">＋ 参与话题写印记</button>
      <button :disabled="busy" @click="loadPulse();load(false)">{{busy?'同步中…':'刷新广场'}}</button>
    </div>
  </div>

  <div class="scene-strip" v-if="tab==='buddies'">
    <button v-for="sc in BUDDY_SCENES" :key="sc.key" type="button" :class="{active:sceneFilter===sc.key}" @click="pickScene(sc.key)">
      {{sc.label}}
    </button>
  </div>

  <p v-if="error" class="error paper" role="alert">{{error}} <button @click="load(false)">重试</button></p>
  <p v-if="notice" class="notice" role="status">{{notice}}</p>

  <form v-if="editing" ref="editorBox" class="paper editor pact-editor" @submit.prevent="saveCreate">
    <div class="pact-editor-head">
      <div>
        <span class="eyebrow">{{createKind==='circles'?'CREATE INTEREST CIRCLE':'START A CHECK-IN PACT'}}</span>
        <h2>{{createKind==='circles'?'创建新的同频兴趣圈子':'发起结伴打卡 · 共学与习惯挑战'}}</h2>
      </div>
      <button type="button" @click="editing=false">收起 ×</button>
    </div>

    <div v-if="createKind==='buddies'" class="pact-tpl-box">
      <small>✨ 一键套用深大热门结伴灵感模板：</small>
      <div class="pact-tpl-chips">
        <button type="button" v-for="(tpl,idx) in PACT_TEMPLATES" :key="idx" @click="applyTemplate(tpl)">
          {{sceneMeta(tpl.category).badge}} · {{tpl.title.slice(0,12)}}…
        </button>
      </div>
    </div>

    <template v-if="createKind==='buddies'">
      <div class="pact-scene-pick">
        <span class="field-caption">选择结伴打卡场景</span>
        <div class="scene-strip">
          <button type="button" v-for="sc in BUDDY_SCENES.slice(1)" :key="sc.key" :class="{active:form.category===sc.key}" @click="onPickCreateCategory(sc.key)">{{sc.label}}</button>
        </div>
      </div>
      <div class="pact-grid-2">
        <label>打卡计划标题<input v-model.trim="form.title" required maxlength="100" placeholder="例如：《乡土中国》7天共读手账书摘局"></label>
        <label>相约地点 / 线上打卡方式<input v-model.trim="form.campusLocation" maxlength="100" placeholder="例如：粤海汇典楼三楼 / 双校区线上打卡"></label>
      </div>
      <div class="pact-grid-3">
        <label>挑战周期（目标天数）<input type="number" min="1" max="365" v-model.number="form.targetDays"></label>
        <label>每日建议专注（分钟）<input type="number" min="5" max="720" v-model.number="form.dailyMinutes"></label>
        <label>小队人数上限（2–50人）<input type="number" min="2" max="50" v-model.number="form.maxMembers"></label>
      </div>
      <div class="pact-grid-2">
        <label>首次集合时间（选填，长期每日打卡可不填）<input type="datetime-local" v-model="form.eventTime"></label>
        <div class="pact-group-option" :class="{enabled:form.createGroupChat}">
          <label class="group-opt-check">
            <input type="checkbox" v-model="form.createGroupChat">
            <span>
              <strong>💬 同时创建专属打卡群聊（可选）</strong>
              <small>报名同行的同学自动加入该打卡群，方便每日互相提醒监督</small>
            </span>
          </label>
          <input v-if="form.createGroupChat" class="group-opt-input" v-model.trim="form.groupChatName" maxlength="100" :placeholder="'群聊名称（选填，默认：【打卡群】'+(form.title||'同频打卡小队')+'）'">
        </div>
      </div>
    </template>

    <template v-else>
      <div class="pact-grid-2">
        <label>圈子名称<input v-model.trim="form.name" required maxlength="30" placeholder="例如：深大读书与书摘手账社"></label>
        <label>圈子分类<input v-model.trim="form.category" maxlength="20" placeholder="阅读 / 学习 / 摄影 / 运动 / 萌宠"></label>
      </div>
    </template>

    <div class="pact-cover-picker">
      <span class="field-caption">选择手账场景封面图（或上传自定义实拍图）</span>
      <div class="preset-thumbs">
        <button type="button" v-for="u in (createKind==='buddies'?sceneMeta(form.category).photos:['/uploads/scenery/buddy-photo-02.webp','/uploads/scenery/buddy-photo-05.webp','/uploads/scenery/buddy-photo-11.webp','/uploads/scenery/buddy-photo-14.webp'])" :key="u" :class="{picked:!coverFile&&form.coverUrl===u}" @click="coverFile=null;form.coverUrl=u">
          <img :src="$mediaSrc(u)" alt="">
        </button>
        <label class="upload-thumb-tile">
          <span>{{coverFile?'✓ 已选图片':'＋ 上传封面'}}</span>
          <input type="file" accept="image/*" @change="handleCoverInput">
        </label>
      </div>
    </div>

    <label>计划说明与每日打卡约定<textarea rows="3" v-model="form.description" maxlength="500" placeholder="写清每日打卡内容、共读书目或复习目标，吸引同频伙伴加入…"></textarea></label>
    <div class="pact-form-actions">
      <button class="hub-btn primary" type="submit" :disabled="busy">{{busy?'发布中…':(createKind==='circles'?'确认创建圈子':'发布结伴打卡计划')}}</button>
      <button class="hub-btn" type="button" @click="editing=false">取消</button>
    </div>
  </form>

  <p v-if="busy&&!list.length" class="paper empty">正在翻阅同频广场手账…</p>
  <div v-else-if="!list.length&&!editing" class="paper empty">
    <p>当前分类下还没有打卡记录，来做第一位发起人吧！</p>
    <div style="margin-top:16px">
      <button v-if="tab==='buddies'" class="primary" @click="openCreate('buddies')">＋ 立即创建结伴打卡项目</button>
      <button v-else-if="tab==='circles'" class="primary" @click="openCreate('circles')">＋ 立即创建兴趣圈子</button>
    </div>
  </div>

  <div v-else-if="tab==='buddies'" class="hub-cards buddy-grid">
    <article class="paper pact-card" v-for="r in list" :key="r.id">
      <div class="pact-cover-wrap" @click="openItem(r,'buddies')">
        <img :src="$mediaSrc(coverFor(r))" alt="" loading="lazy">
        <span class="scene-pill" :class="sceneMeta(r.category).color">{{sceneMeta(r.category).badge}}</span>
        <span class="pact-status-tag" :class="{done:r.checkedInToday}">
          {{r.checkedInToday?'✓ 今日已打卡':(r.todayCheckinCount>0?'🔥 今日 '+r.todayCheckinCount+' 人已打卡':'招募中 '+r.memberCount+'/'+r.maxMembers+' 人')}}
        </span>
      </div>
      <div class="pact-body">
        <div class="pact-meta-line">
          <span v-if="r.campusLocation">📍 {{r.campusLocation}}</span>
          <span>🎯 {{r.targetDays||7}} 天目标 · 每日 {{r.dailyMinutes||45}} 分钟</span>
        </div>
        <h2 @click="openItem(r,'buddies')">{{r.title}}</h2>
        <p class="pact-desc">{{r.description||'和同频伙伴一起坚持每日图文打卡，互相督促共同成长。'}}</p>

        <div class="pact-progress-box">
          <div class="pact-progress-labels">
            <span>小队累计打卡 <strong>{{r.checkinCount||0}}</strong> 次 · 共专注 <strong>{{r.totalFocusMinutes||0}}</strong> 分钟</span>
            <span>{{teamProgressPercent(r)}}%</span>
          </div>
          <div class="pact-bar"><i :style="{width:teamProgressPercent(r)+'%'}"></i></div>
        </div>

        <div class="pact-partners-row">
          <div class="avatar-stack">
            <button type="button" class="mini-avatar" v-for="p in (r.participants||[])" :key="p.userId" :title="p.nickname+(p.checkedInToday?' · 今日已打卡':'')" @click.stop="userCard=String(p.userId)">
              <span>{{(p.nickname||'同').slice(0,1)}}</span>
              <img v-if="p.avatarUrl" :src="$mediaSrc(p.avatarUrl)" alt="" @error="$event.target.hidden=true">
              <em v-if="p.checkedInToday" class="checked-dot" title="今日已打卡">✓</em>
            </button>
          </div>
          <small class="muted">{{r.memberCount}}/{{r.maxMembers}} 位伙伴同行</small>
        </div>

        <div class="pact-photo-strip" v-if="r.recentCheckinPhotos&&r.recentCheckinPhotos.length" @click="openItem(r,'buddies')">
          <img v-for="(ph,idx) in r.recentCheckinPhotos" :key="idx" :src="$mediaSrc(ph)" alt="打卡实拍" loading="lazy">
          <span class="photo-strip-more">最新打卡实拍 →</span>
        </div>

        <footer>
          <small class="muted">发起人：{{r.ownerNickname||('拾光号 '+r.userId)}}<template v-if="r.hasGroupChat"> · 💬 含打卡群</template></small>
          <div class="card-foot-btns">
            <button v-if="r.joined&&String(r.userId)!==String(user?.id)" type="button" class="hub-btn danger-ghost sm" :disabled="busy" @click.stop="leaveBuddyItem(r,false)">退出打卡</button>
            <button type="button" class="hub-btn primary sm" @click="openItem(r,'buddies')">{{r.joined?(r.checkedInToday?'查看打卡室':'📸 去打卡'):'查看 & 报名'}}</button>
          </div>
        </footer>
      </div>
    </article>
  </div>

  <div v-else-if="tab==='circles'" class="hub-cards circle-grid">
    <article class="paper circle-rich-card" v-for="r in list" :key="r.id">
      <div class="circle-banner" @click="openItem(r,'circles')">
        <img v-if="r.coverUrl" :src="$mediaSrc(r.coverUrl)" alt="" loading="lazy">
        <div v-else class="circle-banner-fallback">{{(r.name||'圈').slice(0,2)}}</div>
        <span class="scene-pill">{{r.category||'校园同好'}}</span>
        <span class="pact-status-tag" :class="{done:r.joined}">{{r.joined?'✓ 已加入':'开放加入'}}</span>
      </div>
      <div class="pact-body">
        <h2 @click="openItem(r,'circles')">{{r.name}}</h2>
        <p class="pact-desc">{{r.description||'汇集同频校园记忆与日常分享的兴趣角落。'}}</p>
        <div class="pact-partners-row">
          <div class="avatar-stack">
            <button type="button" class="mini-avatar" v-for="m in (r.memberAvatars||[])" :key="m.id" :title="m.nickname" @click.stop="userCard=String(m.id)">
              <span>{{(m.nickname||'友').slice(0,1)}}</span>
              <img v-if="m.avatarUrl" :src="$mediaSrc(m.avatarUrl)" alt="" @error="$event.target.hidden=true">
            </button>
          </div>
          <small class="muted">{{r.memberCount||0}} 位成员 · {{r.postCount||0}} 篇圈内印记</small>
        </div>
        <div class="circle-photo-trio" v-if="r.recentPhotos&&r.recentPhotos.length" @click="openItem(r,'circles')">
          <img v-for="(ph,idx) in r.recentPhotos" :key="idx" :src="$mediaSrc(ph)" alt="圈内印记缩略图" loading="lazy">
        </div>
        <footer>
          <small class="muted">圈主：{{r.ownerNickname||'深大同学'}}</small>
          <div class="card-foot-btns">
            <button v-if="!r.joined" type="button" class="hub-btn sm" :disabled="busy" @click.stop="quickJoinCircle(r)">＋ 加入圈子</button>
            <button v-else-if="r.memberRole!=='OWNER'&&String(r.ownerId)!==String(user?.id)" type="button" class="hub-btn danger-ghost sm" :disabled="busy" @click.stop="leaveCircleItem(r,false)">退出圈子</button>
            <button type="button" class="hub-btn primary sm" @click="openItem(r,'circles')">翻开手账 →</button>
          </div>
        </footer>
      </div>
    </article>
  </div>

  <div v-else-if="tab==='topics'" class="hub-cards topic-grid">
    <article class="paper topic-rich-card" v-for="r in list" :key="r.id" @click="openItem(r,'topics')">
      <div class="topic-head">
        <div>
          <span class="topic-hash"># {{r.name}}</span>
          <p class="muted">{{r.description||'参与校园话题共创，记录此刻同频瞬间。'}}</p>
        </div>
        <span class="hub-heat-badge">🔥 {{r.postCount||0}} 篇印记 · {{r.participantCount||0}} 人参与</span>
      </div>
      <div class="topic-mosaic" v-if="r.previewPhotos&&r.previewPhotos.length" :data-count="r.previewPhotos.length">
        <img v-for="(ph,idx) in r.previewPhotos" :key="idx" :src="$mediaSrc(ph)" alt="话题热门实拍" loading="lazy">
      </div>
      <div class="pact-partners-row">
        <div class="avatar-stack" v-if="r.recentAuthors&&r.recentAuthors.length">
          <button type="button" class="mini-avatar" v-for="a in r.recentAuthors" :key="a.id" :title="a.nickname" @click.stop="userCard=String(a.id)">
            <span>{{(a.nickname||'友').slice(0,1)}}</span>
            <img v-if="a.avatarUrl" :src="$mediaSrc(a.avatarUrl)" alt="" @error="$event.target.hidden=true">
          </button>
        </div>
        <span class="topic-enter">查看话题图文墙 →</span>
      </div>
    </article>
  </div>

  <div v-else-if="tab==='similar'" class="hub-cards similar-grid">
    <article class="paper peer-card" v-for="r in list" :key="r.userId||r.id">
      <div class="peer-top">
        <button type="button" class="peer-avatar-btn" @click="userCard=String(r.userId||r.id)">
          <span class="peer-avatar">
            <span>{{(r.nickname||'同').slice(0,1)}}</span>
            <img v-if="r.avatarUrl" :src="$mediaSrc(r.avatarUrl)" alt="" @error="$event.target.hidden=true">
          </span>
        </button>
        <div class="peer-title">
          <div class="peer-name-row">
            <strong @click="userCard=String(r.userId||r.id)">{{r.nickname||'校园同学'}}</strong>
            <span v-if="r.friend" class="relation-tag">互为好友</span>
            <span v-else-if="r.mutual" class="relation-tag">互相关注</span>
          </div>
          <p class="muted">{{r.bio||'热爱记录深大四季光影与图书馆日常。'}}</p>
        </div>
        <div class="match-ring" :title="'综合兴趣标签、圈子、地点与互动同频度 '+r.similarityPercent+'%'">
          <strong>{{r.similarityPercent||0}}%</strong>
          <small>同频度</small>
        </div>
      </div>

      <div class="peer-commons" v-if="commonChips(r.common).length">
        <span class="common-chip" v-for="(c,idx) in commonChips(r.common)" :key="idx">{{c.icon}} {{c.text}}</span>
      </div>

      <div class="peer-photos" v-if="r.recentPhotos&&r.recentPhotos.length" @click="userCard=String(r.userId||r.id)">
        <img v-for="(ph,idx) in r.recentPhotos" :key="idx" :src="$mediaSrc(ph)" alt="TA的近期校园印记" loading="lazy">
      </div>

      <footer class="peer-actions-bar">
        <div class="peer-ghost-actions">
          <button type="button" class="peer-chip-btn" @click="userCard=String(r.userId||r.id)">○ 查看扉页</button>
          <button type="button" class="peer-chip-btn" :disabled="busy" @click="emit('direct',{id:r.userId||r.id,nickname:r.nickname,avatarUrl:r.avatarUrl})">✉ {{r.friend?'发消息':'私聊'}}</button>
          <button v-if="r.friend||r.mutual" type="button" class="peer-chip-btn" @click="openDualTimeline(r)">✦ 双人时光线</button>
        </div>
        <button type="button" class="peer-follow-btn" :class="{followed:r.followed}" :disabled="busy" @click="toggleFollow(r)">{{r.followed?'✓ 已关注':'＋ 关注同频'}}</button>
      </footer>
    </article>
  </div>

  <button class="next-leaf" v-if="hasMore" :disabled="busy" @click="load(true)">{{busy?'正在加载…':'再翻一页'}}<span aria-hidden="true">⌄</span></button>

  <div v-if="detail&&tab==='buddies'" class="overlay" @click.self="closeDetail" @keydown.esc="closeDetail">
    <section class="paper detail pact-room-modal" role="dialog" aria-modal="true" aria-label="结伴打卡室">
      <button type="button" class="close room-close-btn" @click.stop="closeDetail" aria-label="关闭">×</button>

      <div class="room-hero">
        <img class="room-hero-img" :src="$mediaSrc(coverFor(detail))" alt="">
        <div class="room-hero-info">
          <div class="room-badges">
            <span class="scene-pill" :class="sceneMeta(detail.category).color">{{sceneMeta(detail.category).badge}}</span>
            <span class="room-chip">📍 {{detail.campusLocation||'双校区同步'}}</span>
            <span class="room-chip">🎯 {{detail.targetDays||7}} 天目标 · 每日 {{detail.dailyMinutes||45}} 分钟</span>
            <span class="room-chip">👥 {{detail.signupCount}}/{{detail.capacity}} 人</span>
          </div>
          <h2>{{detail.title}}</h2>
          <p class="room-desc">{{detail.description}}</p>
          <div class="room-owner-bar">
            <button type="button" class="person-link room-owner-link" @click="userCard=String(detail.userId)">
              <img v-if="detail.ownerAvatar" :src="$mediaSrc(detail.ownerAvatar)" alt="">
              <span v-else class="initial">{{(detail.ownerNickname||'发').slice(0,1)}}</span>
              <span>发起人：<strong>{{detail.ownerNickname||('拾光号 '+detail.userId)}}</strong></span>
            </button>
            <div class="room-chat-btns">
              <template v-if="String(detail.userId)===String(user?.id)">
                <button type="button" class="hub-btn primary" :disabled="busy" @click="openBuddyChat(true)">💬 {{detail.hasGroupChat?'进入打卡群聊':'创建打卡群聊'}}</button>
                <button type="button" class="hub-btn danger-ghost" :disabled="busy" @click="closeCurrentBuddy">结束打卡</button>
              </template>
              <template v-else>
                <button v-if="detail.joined&&detail.hasGroupChat" type="button" class="hub-btn primary" :disabled="busy" @click="openBuddyChat(true)">💬 进入打卡群聊</button>
                <button type="button" class="hub-btn" :disabled="busy" @click="openBuddyChat(false)">✉ 私聊发起人</button>
                <button v-if="detail.joined" type="button" class="hub-btn danger-ghost" :disabled="busy" @click="leaveBuddyItem(detail,true)">退出打卡</button>
              </template>
            </div>
          </div>
        </div>
      </div>

      <div v-if="!detail.joined" class="room-join-banner">
        <div class="join-banner-fields">
          <strong>加入这个结伴打卡局，和同频伙伴一起记录每日进步</strong>
          <input v-model.trim="signupNote" maxlength="120" placeholder="写一句结伴小目标（选填，例如：每天早上九点前准时打卡！）">
        </div>
        <button type="button" class="hub-btn primary" :disabled="busy||detail.signupCount>=detail.capacity" @click="signupCurrent">
          {{detail.signupCount>=detail.capacity?'名额已满':'＋ 立即报名结伴'}}
        </button>
      </div>

      <div v-else class="room-workspace">
        <section class="room-panel pomo-box">
          <div class="panel-head">
            <h3>🍅 同频番茄专注钟</h3>
            <span class="streak-pill">🔥 连续 {{detail.myStreakDays||0}} 天 · 累计 {{detail.myFocusMinutes||0}} 分钟</span>
          </div>
          <div class="pomo-presets">
            <button type="button" v-for="m in [15,25,45,60]" :key="m" :class="{active:pomoPreset===m}" @click="selectPomoPreset(m)">{{m}} 分钟</button>
          </div>
          <div class="pomo-dial" :class="{running:pomoRunning,done:pomoDone}">
            <strong>{{formatClock(pomoLeft)}}</strong>
            <small>{{pomoDone?'专注达成！已同步至右侧打卡时长':(pomoRunning?'沉浸专注计时中…':'准备就绪，选好时长即可开始')}}</small>
            <div class="pomo-mini-bar"><i :style="{width:pomoProgress+'%'}"></i></div>
          </div>
          <div class="pomo-actions">
            <button type="button" class="hub-btn primary" @click="togglePomo">{{pomoRunning?'⏸ 暂停':'▶ 开始专注'}}</button>
            <button type="button" class="hub-btn" @click="resetPomo">↺ 重置</button>
            <button type="button" class="hub-btn warm" @click="completePomo" title="一键完成当前番茄钟并带入打卡时长">⚡ 完成带入</button>
          </div>
        </section>

        <form class="room-panel checkin-composer" @submit.prevent="submitCheckin">
          <div class="panel-head">
            <h3>📸 {{detail.checkedInToday?'今日已打卡 · 补充新记录':'发布今日图文打卡'}}</h3>
            <label class="mins-inline"><span>专注时长</span><input type="number" min="1" max="720" v-model.number="checkinForm.focusMinutes"><span>分钟</span></label>
          </div>
          <textarea class="checkin-textarea" rows="3" v-model="checkinForm.content" required maxlength="300" :placeholder="sceneMeta(detail.category).hint"></textarea>
          <div class="checkin-photo-pick">
            <span class="pick-caption">选择场景配图或上传今日实拍：</span>
            <div class="preset-thumbs">
              <button type="button" v-for="u in scenePresetsFor(detail.category)" :key="u" :class="{picked:!checkinPreview&&checkinForm.imageUrl===u}" @click="pickCheckinPreset(u)">
                <img :src="$mediaSrc(u)" alt="">
              </button>
              <img v-if="checkinPreview" class="custom-upload-thumb" :src="checkinPreview" alt="本地上传预览">
              <label class="upload-thumb-tile">
                <span>{{checkinPreview?'↻ 更换实拍':'＋ 上传实拍'}}</span>
                <input type="file" accept="image/*" @change="handleCheckinFile">
              </label>
            </div>
          </div>
          <div class="checkin-submit-bar">
            <label class="sync-check"><input type="checkbox" v-model="checkinForm.syncToPost"><span>同步生成公开校园印记（点亮拾光日历）</span></label>
            <button type="submit" class="hub-btn primary" :disabled="checkinBusy">{{checkinBusy?'提交中…':'✓ 提交今日打卡'}}</button>
          </div>
        </form>
      </div>

      <section class="room-section">
        <div class="room-sec-head">
          <h3>🏆 伙伴连续打卡进度榜</h3>
          <small class="muted">小队累计打卡 {{detail.checkinCount||0}} / {{detail.targetTotalCheckins||detail.targetDays||7}} 次 · 共专注 {{detail.totalFocusMinutes||0}} 分钟</small>
        </div>
        <div class="leader-list">
          <div class="leader-row" v-for="(p,idx) in (detail.leaderboard||[])" :key="p.userId">
            <span class="leader-rank">#{{idx+1}}</span>
            <button type="button" class="person-link" @click="userCard=String(p.userId)">
              <img v-if="p.avatarUrl" :src="$mediaSrc(p.avatarUrl)" alt="">
              <span v-else class="initial">{{(p.nickname||'同').slice(0,1)}}</span>
              <strong>{{p.nickname}}</strong>
              <small v-if="p.role==='OWNER'" class="role-badge">发起人</small>
            </button>
            <div class="leader-badges">
              <span v-if="p.checkedInToday" class="today-ok">✓ 今日已打卡</span>
              <span v-if="p.streakDays>0" class="streak-tag">🔥 连续 {{p.streakDays}} 天</span>
              <small class="muted">累计 {{p.checkinCount}} 次 · {{p.focusMinutes}} 分钟</small>
            </div>
          </div>
        </div>
      </section>

      <section class="room-section">
        <div class="room-sec-head">
          <h3>🖼 小队图文打卡动态墙（{{detail.checkins?.length||0}}）</h3>
        </div>
        <p v-if="!detail.checkins||!detail.checkins.length" class="muted">还没有人晒出第一张打卡照，快来抢沙发吧！</p>
        <div v-else class="checkin-wall">
          <article class="checkin-note" v-for="c in detail.checkins" :key="c.id">
            <img v-if="c.imageUrl" class="checkin-photo" :src="$mediaSrc(c.imageUrl)" alt="打卡照片" loading="lazy">
            <div class="checkin-note-body">
              <div class="checkin-note-top">
                <button type="button" class="person-link" @click="userCard=String(c.userId)">
                  <img v-if="c.avatarUrl" :src="$mediaSrc(c.avatarUrl)" alt="">
                  <span v-else class="initial">{{(c.nickname||'同').slice(0,1)}}</span>
                  {{c.nickname}}
                </button>
                <span class="focus-tag">⏱ {{c.focusMinutes}} 分钟</span>
              </div>
              <p>{{c.content}}</p>
              <div class="checkin-note-foot">
                <small class="muted">{{String(c.checkinDate||c.createdAt||'').slice(0,10)}}</small>
                <button v-if="c.postId" type="button" class="link" @click="openPostById(c.postId)">查看同步印记 ↗</button>
              </div>
            </div>
          </article>
        </div>
      </section>

      <section class="room-section">
        <div class="room-sec-head"><h3>💬 结伴交流留言板</h3></div>
        <article class="comment buddy-msg-row" v-for="m in buddyMessages" :key="m.id">
          <div class="buddy-msg-head">
            <button type="button" class="person-link" @click="userCard=String(m.userId)">
              <img v-if="m.avatarUrl" :src="$mediaSrc(m.avatarUrl)" alt="">
              <span v-else class="initial">{{(m.nickname||'同').slice(0,1)}}</span>
              {{m.nickname||('拾光号 '+m.userId)}}
            </button>
            <small class="muted">{{String(m.createdAt||'').replace('T',' ').slice(0,16)}}</small>
          </div>
          <p>{{m.content}}</p>
        </article>
        <form class="compose room-msg-compose" @submit.prevent="sendBuddyMessage">
          <input v-model.trim="dialogText" required maxlength="200" placeholder="和结伴小伙伴们打个招呼、约好明天几点见…">
          <button type="submit" class="hub-btn primary" :disabled="busy">发送留言</button>
        </form>
      </section>
    </section>
  </div>

  <div v-else-if="detail&&['circles','topics'].includes(tab)" class="overlay" @click.self="detail=null" @keydown.esc="detail=null">
    <section class="paper detail circle-detail-modal" role="dialog" aria-modal="true" aria-label="同频详情">
      <button type="button" class="close room-close-btn" @click.stop="detail=null" aria-label="关闭">×</button>
      <span class="eyebrow">{{tab==='circles'?(detail.category||'同频兴趣圈子'):'CAMPUS TOPIC · 校园同频话题'}}</span>
      <h2>{{tab==='topics'?'# '+detail.name:(detail.name||detail.title)}}</h2>
      <img v-if="detail.coverUrl" class="detail-banner-img" :src="$mediaSrc(detail.coverUrl)" alt="封面">
      <p class="room-desc">{{detail.description}}</p>

      <details v-if="tab==='circles'&&detail.canManage" class="circle-tools">
        <summary>✎ 编辑圈子资料</summary>
        <form class="editor" @submit.prevent="circleAction('/circles/'+detail.id,'PUT',{name:detail.name,description:detail.description,category:detail.category,coverUrl:detail.coverUrl})">
          <label>圈子名称<input v-model.trim="detail.name" required maxlength="30"></label>
          <label>圈子简介<textarea v-model="detail.description" maxlength="300"></textarea></label>
          <button type="submit" class="hub-btn primary" :disabled="busy">保存圈子资料</button>
        </form>
      </details>

      <div class="circle-action-bar" v-if="tab==='circles'">
        <button v-if="!detail.joined" type="button" class="hub-btn primary" :disabled="busy" @click="circleAction('/circles/'+detail.id+'/members')">＋ 加入圈子</button>
        <button v-if="detail.joined" type="button" class="hub-btn primary" @click="emit('publish',{circleId:detail.id});detail=null">✎ 在圈内写印记</button>
        <button v-if="detail.canManage" type="button" class="hub-btn" @click="loadCircleReports">圈内举报审核</button>
        <button v-if="detail.joined&&detail.memberRole!=='OWNER'" type="button" class="hub-btn danger-ghost" :disabled="busy" @click="leaveCircleItem(detail,true)">退出圈子</button>
        <button v-if="detail.joined&&detail.memberRole==='OWNER'" type="button" class="hub-btn danger-ghost" :disabled="busy" @click="dissolveCurrentCircle">解散圈子</button>
      </div>

      <section v-if="tab==='circles'&&showReports&&detail.canManage">
        <h3>圈内举报</h3>
        <p v-if="!reports.length" class="muted">暂时没有待处理的举报。</p>
        <article v-for="r in reports" :key="r.id" class="comment">
          <strong>{{r.targetTitle}}</strong>
          <p>{{r.reason}} · {{r.status}}</p>
          <div v-if="r.status==='PENDING'" class="tabs">
            <button @click="handleReport(r,'REJECT')" :disabled="busy">驳回</button>
            <button @click="handleReport(r,r.targetType==='POST'?'REMOVE_POST':'DELETE_COMMENT')" :disabled="busy">{{r.targetType==='POST'?'移出印记':'删除评论'}}</button>
          </div>
        </article>
      </section>

      <h3>收录图文印记（{{entries.length}}）</h3>
      <p v-if="!entries.length" class="muted">暂时还没有印记，快来写下第一篇吧！</p>
      <article v-for="e in entries" :key="e.id" class="comment rich-entry-item">
        <img v-if="e.coverUrl" class="rich-entry-thumb" :src="$mediaSrc(e.coverUrl)" alt="" @click="openPostById(e.id)">
        <div class="rich-entry-main">
          <div class="rich-entry-head">
            <h3 @click="openPostById(e.id)">{{e.pinned?'📌 ':''}}{{e.title||'校园印记'}}</h3>
            <div class="tabs">
              <button @click="openPostById(e.id)">翻开印记</button>
              <button v-if="tab==='circles'&&detail.canManage" :disabled="busy" @click="circleAction('/circles/'+detail.id+'/posts/'+e.id+'/pin','PUT',{pinned:!e.pinned})">{{e.pinned?'取消置顶':'圈内置顶'}}</button>
              <button v-if="tab==='circles'&&detail.canManage" :disabled="busy" @click="circleAction('/circles/'+detail.id+'/posts/'+e.id,'DELETE')">移出圈子</button>
            </div>
          </div>
          <button v-if="e.author?.id" class="person-link" @click="userCard=String(e.author.id)">
            <img v-if="e.author.avatarUrl" :src="$mediaSrc(e.author.avatarUrl)" alt="">
            <span v-else class="initial">{{(e.author.nickname||'友').slice(0,1)}}</span>
            {{e.author.nickname}}
          </button>
          <p>{{e.content}}</p>
          <details class="entry-replies"><summary>互动与评论</summary><post-actions :post-id="String(e.id)"/></details>
        </div>
      </article>
    </section>
  </div>

  <div v-if="dualModal" class="overlay" @click.self="dualModal=null" @keydown.esc="dualModal=null">
    <section class="paper detail" role="dialog" aria-modal="true" aria-label="双人同频时光线">
      <button type="button" class="close" style="z-index:5" @click.stop="dualModal=null" aria-label="关闭">×</button>
      <span class="eyebrow">DUAL TIMELINE · 双人同频回忆线</span>
      <h2>我与 {{dualModal.otherName}} 的同频回响（{{dualModal.similarityPercent}}% 同频）</h2>
      <div class="peer-commons" v-if="commonChips(dualModal.common).length">
        <span class="common-chip" v-for="(c,idx) in commonChips(dualModal.common)" :key="idx">{{c.icon}} {{c.text}}</span>
      </div>
      <p v-if="!dualModal.rows.length" class="muted">你们还没有公开互动记录，去给对方的印记点个共鸣吧！</p>
      <div v-else class="dual-list">
        <div class="dual-item" v-for="row in dualModal.rows" :key="row.key">
          <strong v-if="row.month" class="dual-month">{{row.month}}</strong>
          <div class="dual-card">
            <small class="muted">{{row.time}} · {{row.who}}</small>
            <strong>{{row.title}}</strong>
            <div class="peer-commons"><span class="common-chip" v-for="a in row.actions" :key="a">{{a}}</span></div>
            <button v-if="row.postId" class="link" @click="openPostById(row.postId)">翻开印记 ↗</button>
          </div>
        </div>
      </div>
    </section>
  </div>

  <user-card v-if="userCard" :id="userCard" :user="user" @close="userCard=null" @direct="emit('direct',$event)"/>
  <post-detail v-if="reader" :post="reader" :user="user" @close="reader=null" @updated="reader=null;load(false)" @direct="emit('direct',$event)"/>
</section>`
}
