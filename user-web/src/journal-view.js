import {ref,computed,watch,onUnmounted} from 'vue'
import {byDay,dayOf,monthGrid,localDay,awards} from './journal.js'
import './memory-view.css'

export const JournalView={
 props:['posts','mode','stats','initialYear'],emits:['open','publish'],
 setup(props){
   const today=localDay(new Date()),selected=ref(today)
   const days=computed(()=>byDay(props.posts))
   const month=computed(()=>selected.value.slice(0,7))
   const grid=computed(()=>monthGrid(month.value))
   const recorded=computed(()=>grid.value.filter(d=>days.value.has(d)))
   const badges=computed(()=>awards(props.posts))
   function shift(delta){
     const [y,m]=month.value.split('-').map(Number)
     const prefix=localDay(new Date(y,m-1+delta,1)).slice(0,7)
     selected.value=monthGrid(prefix).find(d=>days.value.has(d))||prefix+'-01'
   }
   watch(()=>props.posts,()=>{
     if(!days.value.has(selected.value)&&!recorded.value.length&&days.value.size)
       selected.value=[...days.value.keys()].sort().pop()
   },{immediate:true})
   const cover=date=>days.value.get(date)?.find(p=>p.imageUrl)?.imageUrl
   const year=ref(props.initialYear||''),broken=ref(new Set()),music=ref(false),soundError=ref(''),screen=ref(null),transition=ref('fade')
   const years=computed(()=>[...new Set([props.initialYear,...props.posts.map(p=>dayOf(p).slice(0,4))].filter(Boolean))].sort().reverse())
   const candidates=computed(()=>props.posts.filter(p=>p.imageUrl&&(!year.value||dayOf(p).startsWith(year.value))).sort((a,b)=>dayOf(a).localeCompare(dayOf(b))))
   const slides=computed(()=>candidates.value.filter(p=>!broken.value.has(p.id)))
   function failed(id){
     if(String(slide.value?.id)!==id)return
     broken.value.add(slide.value.id)
     if(frame.value>=slides.value.length)frame.value=0
     if(slides.value.length<2){playing.value=false;stopSound()}
   }
   let audio,localUrl
   function stopSound(){audio?.pause();music.value=false}
   async function toggleSound(file){
     if(music.value&&!file){stopSound();return}
     if(file){
       stopSound()
       if(localUrl)URL.revokeObjectURL(localUrl)
       localUrl=URL.createObjectURL(file)
       audio=null
     }
     const player=audio ||= new Audio(localUrl||'/afternoon.mp3')
     player.loop=true;player.volume=.24
     soundError.value=''
     try {await player.play();music.value=!player.paused}
     catch {if(audio===player)soundError.value='配乐未能播放，请选择本地音乐'}
   }
   function hidden(){if(document.hidden){playing.value=false;stopSound()}}
   if(typeof document!=='undefined')document.addEventListener('visibilitychange',hidden)
   async function fullscreen(){
     try{
       if(document.fullscreenElement)await document.exitFullscreen()
       else await screen.value.requestFullscreen()
     }catch{soundError.value='此浏览器暂不支持全屏'}
   }
   const frame=ref(0),playing=ref(false),speed=ref(4500)
   const slide=computed(()=>slides.value[frame.value])
   let timer
   function advance(step){
     if(slides.value.length)frame.value=(frame.value+step+slides.value.length)%slides.value.length
   }
   watch([playing,speed],()=>{
     clearInterval(timer)
     if(playing.value)timer=setInterval(()=>{if(!document.hidden)advance(1)},speed.value)
   })
   watch(playing,on=>{if(!on)stopSound()})
   const positionKey=()=> 'reel:'+String(props.posts[0]?.author?.id||props.posts[0]?.authorId||'')+':'+year.value
   watch([()=>props.mode,()=>props.posts,year],()=>{
     playing.value=false;stopSound();broken.value.clear()
     let id
     try{id=sessionStorage.getItem(positionKey())}catch{}
     frame.value=Math.max(0,slides.value.findIndex(p=>String(p.id)===id))
   },{immediate:true})
   watch(slide,p=>{if(p)try{sessionStorage.setItem(positionKey(),String(p.id))}catch{}})
   onUnmounted(()=>{if(typeof document!=='undefined')document.removeEventListener('visibilitychange',hidden);stopSound();if(localUrl)URL.revokeObjectURL(localUrl)})
   onUnmounted(()=>clearInterval(timer))
   return{music,stopSound,toggleSound,soundError,year,years,broken,failed,screen,fullscreen,transition,cover,today,days,selected,month,grid,recorded,shift,badges,slides,slide,frame,playing,speed,advance,dayOf}
 },
 template:`<div class="paper field-log" v-if="stats">
 <div><small>小拾 · {{stats.experience}} 经验</small><strong>{{stats.level}}</strong></div>
 <div><small>写过 {{stats.days}} 天 · 最长 {{stats.longest}} 天</small><strong>连续记录 {{stats.streak}} 天</strong></div>
 <button :disabled="stats.done&&mode!=='calendar'" @click="stats.done?selected=stats.today:$emit('publish',stats.today)">{{stats.done?'今日已记录 ✓':'今日灵感 · '+stats.prompt}}</button>
 </div>
 <section v-if="mode==='film'" class="paper reel" ref="screen" :class="['projection-'+transition]">
 <div class="project-tools">
 <select v-model="year" aria-label="年度回忆电影"><option value="">全部年份</option><option v-for="y in years" :key="y" :value="y">{{y}} 年回忆电影</option></select>
 <select v-model="transition" aria-label="转场"><option value="fade">柔和淡入</option><option value="still">直接切换</option></select>
 <button @click="fullscreen">切换全屏</button>
 <button :aria-pressed="music" @click="toggleSound()" :disabled="!slide">{{music?'♫ 关闭配乐':'♪ 轻音乐'}}</button>
 <label>本地配乐<input type="file" accept="audio/*" @change="$event.target.files[0]&&toggleSound($event.target.files[0])"></label></div>
 <small v-if="soundError" role="status">{{soundError}}</small>
 <button v-if="broken.size" @click="broken.clear()">已跳过 {{broken.size}} 张无法显示的照片 · 重试</button>
 <template v-if="slide">
<div class="cinema-label"><strong>拾光放映室</strong><span>{{playing?'正在放映':'手动翻看'}}　{{frame+1}} / {{slides.length}}</span></div>
 <figure :key="slide.id" tabindex="0" role="button" aria-label="打开当前印记" @keydown.enter.prevent="$event.currentTarget.click()" @keydown.space.prevent="$event.currentTarget.click()"  @click="playing=false;stopSound();$emit('open',slide)">
 <div class="cinema-screen"><img class="cinema-glow" :src="$mediaSrc(slide.imageUrl)" alt="" aria-hidden="true"><img class="cinema-photo" @error="failed($event.target.dataset.post)" :data-post="slide.id" :src="$mediaSrc(slide.imageUrl)" :alt="slide.title"></div>
 <figcaption><small>{{dayOf(slide)}}　{{slide.campusLocation}}</small><h2>{{slide.title}}</h2></figcaption></figure>
 <input class="film-position" aria-label="选择放映画面" type="range" min="0" :max="slides.length-1" :disabled="slides.length<2" v-model.number="frame">
 <div class="reel-bar">
 <button :disabled="slides.length<2" @click="advance(-1)">上一张</button><button class="primary" @click="playing=!playing" :disabled="slides.length<2">{{playing?'暂停':'播放'}}</button>
 <button :disabled="slides.length<2" @click="advance(1)">下一张</button><select aria-label="放映速度" v-model.number="speed"><option value="3000">3 秒</option><option value="4500">4.5 秒</option><option value="7000">7 秒</option></select></div>
 </template><p v-else-if="!broken.size">发布带照片的印记后，就可以在这里放映了。</p></section>
 <section class="paper diary" v-else-if="mode==='calendar'">
 <div><div class="diary-head"><div><small>拾光日历 · 本月记录 {{recorded.length}} 天</small><h2>{{month.slice(0,4)}} 年 {{Number(month.slice(5))}} 月</h2></div>
 <div><button aria-label="上个月" @click="shift(-1)">‹</button><button @click="selected=today">今天</button><button aria-label="下个月" @click="shift(1)">›</button></div></div>
 <div class="diary-grid"><b v-for="d in '一二三四五六日'">{{d}}</b>
 <template v-for="(date,i) in grid" :key="i"><button v-if="date" :aria-label="date+'，'+(days.get(date)?.length||0)+' 条印记'" :aria-pressed="date===selected" :class="{today:date===today}" @click="selected=date">
 <img v-if="cover(date)" :src="$mediaSrc(cover(date))" alt="">
 <span>{{Number(date.slice(-2))}}</span><em v-if="days.has(date)">{{days.get(date).length}}</em></button><i v-else></i></template></div></div>
 <div class="diary-day"><small>这一天的印记</small><h2>{{selected.slice(5).replace('-',' 月 ')}} 日</h2>
 <button class="diary-entry" v-for="p in days.get(selected)" :key="p.id" @click="$emit('open',p)">
 <img v-if="p.imageUrl" :src="$mediaSrc(p.imageUrl)" alt=""><strong>{{p.title}}</strong><small>{{[p.campusLocation,p.mood].filter(Boolean).join(' · ')}}</small></button>
 <p v-if="!days.has(selected)">这一天还没有留下印记。</p>
 <button v-if="selected<=today" @click="$emit('publish',selected)" class="primary">＋ {{selected===today?'写下今天':'补记这一天'}}</button></div>
 </section>
 <section v-else class="paper honors"><small>根据已解锁的个人印记实时统计</small><h2>我的徽章 · {{badges.filter(b=>b[3]>=b[4]).length}} / {{badges.length}}</h2>
 <div><article v-for="[icon,name,note,n,goal] in badges" :class="{earned:n>=goal}"><b aria-hidden="true">{{icon}}</b><h3>{{name}}</h3><small>{{note}} · {{n}} / {{goal}}</small><progress :value="Math.min(n,goal)" :max="goal"></progress><span>{{n>=goal?'已点亮':'还差 '+(goal-n)}}</span></article></div></section>`
}

export const StoryBook={
 props:['story','posts'],emits:['open'],
 setup(props){
   const index=ref(0)
   const current=computed(()=>props.posts[index.value])
   const direction=ref(0)
   const leaves=computed(()=>direction.value ? [current.value,props.posts[index.value+direction.value]] : [current.value])
   let timer
   function finish(){
     clearTimeout(timer)
     if(direction.value)index.value+=direction.value
     direction.value=0
   }
   function resume(){
     clearTimeout(timer);direction.value=0
     let saved
     try{saved=localStorage.getItem('bookmark:'+props.story.id)}catch{}
     index.value=Math.max(0,props.posts.findIndex(p=>String(p.id)===saved))
   }
   watch([()=>props.story.id,()=>props.posts],resume,{immediate:true})
   watch(current,p=>{if(p)try{localStorage.setItem('bookmark:'+props.story.id,String(p.id))}catch{}})

   onUnmounted(()=>clearTimeout(timer))
   function turn(delta){
     if(direction.value || !props.posts[index.value+delta])return
     if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){index.value+=delta;return}
     direction.value=delta
     timer=setTimeout(finish,1300)
   }
   function settled(event){
     if(event.animationName==='leaf-arrive' || event.animationName==='sheet-arrive')finish()
   }
   return {index,current,turn,dayOf,leaves,direction,settled}
 },
 template:`<section class="folio" v-if="current" tabindex="0" aria-label="电子回忆录" @keydown.left.prevent="turn(-1)" @keydown.right.prevent="turn(1)">
 <div class="book-ribbon"><span>{{story.title}}</span><progress :value="index+1" :max="posts.length" aria-label="阅读进度"></progress></div>
 <div class="spread" :class="{forward:direction===1,backward:direction===-1}" @animationend="settled">
 <template v-for="(current,n) in leaves" :key="current.id">
 <div class="photo-leaf" :class="{incoming:n}" :aria-hidden="!!n"><img v-if="current.imageUrl||story.coverUrl" :src="$mediaSrc(current.imageUrl||story.coverUrl)" :alt="current.title"><strong v-else class="book-number">第 {{index+1}} 页</strong><small v-if="current.campusLocation">{{current.campusLocation}}</small></div>
 <div class="text-leaf" :class="{incoming:n}" :aria-hidden="!!n"><small>{{dayOf(current) ? dayOf(current)+' · ' : ''}}{{current.author?.nickname||'校园记忆'}}</small><h3>{{current.title}}</h3><p>{{current.content}}</p><button class="link" :disabled="!!direction" @click="$emit('open',current)">查看原印记 ↗</button></div>
 </template></div><div class="book-controls"><button @click="turn(-1)" :disabled="!!direction || !index">‹ 上一页</button><span aria-live="polite">{{index+1}} / {{posts.length}}</span><button @click="turn(1)" :disabled="!!direction || index>=posts.length-1">下一页 ›</button></div></section>`
}
