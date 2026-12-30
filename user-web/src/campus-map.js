import {drawTrail} from './trail-poster.js'
import {trail} from './journal.js'
import {ref,computed,onMounted,onUnmounted,watch,nextTick} from 'vue'
import {api,items} from './api.js'
import './paper-campus.css'
function walk(spots){
  const candidates=spots.slice().sort((a,b)=>Number(a.stamped)-Number(b.stamped)||Number(b.inSeason)-Number(a.inSeason))
  const stops=candidates.splice(0,1)
  while(candidates.length&&stops.length<4){
    const from=stops[stops.length-1]
    const cost=s=>Math.hypot(s.mapX-from.mapX,s.mapY-from.mapY)+(s.stamped?30:0)-(s.inSeason?8:0)
    candidates.sort((a,b)=>cost(a)-cost(b))
    stops.push(candidates.shift())
  }
  return stops
}
export const CampusMap={props:['records'],emits:['open','read'],setup(props,{emit}){
 const passport=ref(false),night=ref(false)
 const stops=computed(()=>walk(visible.value))
 watch(night,value=>view?.light(value))
 const campus=ref('YUEHAI'),spots=ref([]),selected=ref(null),error=ref(''),mode=ref('3d'),stage=ref(null),projected=ref([]),loading=ref(false)
 const points=computed(()=>props.records?trail(props.records,spots.value):spots.value)
 const visible=computed(()=>points.value.filter(s=>s.campus===campus.value)),collected=computed(()=>visible.value.filter(s=>s.stamped).length)
 const route=computed(()=>visible.value.map(s=>{
   if(mode.value==='flat')return s.mapX+','+s.mapY
   const point=location(s)
   return point?.visible?point.x+','+point.y:null
 }))
 const legs=computed(()=>route.value.slice(1).map((p,i)=>p&&route.value[i]?route.value[i]+' '+p:'').filter(Boolean))
 let view=null,version=0,destroyed=false
 function dispose(){version++;view?.dispose();view=null;projected.value=[]}
 async function mount(){dispose();if(mode.value!=='3d'||!stage.value||!spots.value.length)return;const request=version;loading.value=true;try{const {createPaperCampus}=await import('./paper-campus.js');if(request!==version||destroyed)return;view=createPaperCampus(stage.value,{campus:campus.value,spots:visible.value,landmarks:spots.value.filter(s=>s.campus===campus.value),reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,onProject:p=>projected.value=p,onError:m=>error.value=m});view.light(night.value);if(selected.value)view.focus(selected.value)}catch{if(request===version){mode.value='flat';error.value='当前设备无法开启立体视图，已切换手绘平面地图'}}finally{if(request===version)loading.value=false}}
 function choose(s){selected.value=s;view?.focus(s)}
 const pins=computed(()=>{
   const labels=[],map=new Map()
   for(const p of [...projected.value].sort((a,b)=>Number(b.id===String(selected.value?.id))-Number(a.id===String(selected.value?.id)))){
     const compact=labels.some(q=>Math.abs(p.x-q.x)<76&&Math.abs(p.y-q.y)<36)
     if(p.visible&&!compact)labels.push(p)
     map.set(p.id,{...p,compact})
   }
   return map
 })
 function location(s){return pins.value.get(String(s.id))}
 watch([campus,mode],async()=>{selected.value=null;error.value='';await nextTick();mount()})
 onMounted(async()=>{try{spots.value=items(await api('/scenery/spots'));await nextTick();mount()}catch(e){error.value=e.message}})
 onUnmounted(()=>{destroyed=true;dispose()})
 const campusTotal=computed(()=>spots.value.filter(s=>s.campus===campus.value).length)
 function poster(){
   const canvas=document.createElement('canvas')
   canvas.width=720;canvas.height=1000
   const rows=visible.value.map(s=>({...s,count:s.visits.length}))
   const unvisited=spots.value.filter(s=>s.campus===campus.value&&!rows.some(r=>r.id===s.id))
   drawTrail(canvas.getContext('2d'),campus.value,rows.concat(unvisited.map(s=>({...s,count:0}))))
   const link=document.createElement('a')
   link.href=canvas.toDataURL('image/png');link.download='拾光足迹-'+campus.value+'.png';link.click()
 }
 return{poster,campusTotal,passport,night,stops,legs,campus,visible,collected,selected,error,mode,stage,projected,loading,choose,location,emit,zoom:f=>view?.zoom(f),reset:()=>view?.reset()}
},template:`
<section class="campus-atlas paper"><header class="atlas-heading"><div><span class="eyebrow">A LITTLE CAMPUS, A WORLD OF MEMORIES</span><h2>{{records?'沿着印记重游校园':'把校园，装进一本立体手账'}}</h2><p class="muted">{{records?'按首次记录的日期连接本校区的风物点，点击地点翻阅印记。路线为示意。':'沿着立体楼群、湖岸与山林，寻找属于你的风物邮戳。拖动小岛，换个角度看看校园。'}}</p></div><div class="tabs"><button :class="{primary:campus==='YUEHAI'}" @click="campus='YUEHAI'">粤海校区</button><button :class="{primary:campus==='LIHU'}" @click="campus='LIHU'">丽湖校区</button></div></header>
<div class="atlas-mode">
<button v-if="records" :disabled="!visible.length" @click="poster">足迹海报 · {{visible.length}} / {{campusTotal}}</button>
<button v-if="!records" :aria-expanded="passport" :class="{primary:passport}" @click="passport=!passport">校园护照 · {{collected}}/{{visible.length}}</button>
<button v-if="mode==='3d'" @click="night=!night">{{night?'☀ 切到日景':'☾ 切到夜景'}}</button><button :class="{primary:mode==='3d'}" @click="mode='3d'">立体纸艺</button><button :class="{primary:mode==='flat'}" @click="mode='flat'">手绘平面</button><span class="muted">纸艺树木与建筑为装饰示意，点位沿用校园手绘坐标</span></div><p v-if="error" class="error" role="status">{{error}}</p>
<section v-if="passport&&!records" class="passport-book">
  <h3>{{campus==='LIHU'?'丽湖':'粤海'}} · 校园护照</h3>
  <div><button v-for="spot in visible" :key="spot.id" :title="spot.name" :class="{inked:spot.stamped}" @click="choose(spot)">{{spot.stampLabel||spot.name}}<small>{{spot.stamped?(spot.stampedAt||'已点亮').slice(0,10):'待探索'}}</small></button></div>
  <p>小拾摄影路线 · 优先当季和未打卡地点，仅作游览参考</p>
  <div><button v-for="(s,i) in stops" :key="s.id" @click="choose(s)">{{i+1}}　{{s.name}} ↘</button></div>
</section>
<p v-if="records&&!visible.length&&!error" class="notice">本校区还没有关联风物点的印记。发布时选择风物点，就能留下足迹。</p><div :class="['atlas-layout',{'atlas-layout--3d':mode==='3d'}]"><div v-if="mode==='3d'" class="paper-stage"><div ref="stage" style="width:100%;height:100%"></div><svg v-if="records" class="trail-line" aria-hidden="true"><polyline v-for="leg in legs" :points="leg" vector-effect="non-scaling-stroke"/></svg><div class="stage-label">MOMENT SYNC · MINIATURE CAMPUS<strong>{{campus==='YUEHAI'?'粤海 · 时光岛':'丽湖 · 风物岛'}}</strong></div><div v-if="loading" class="stage-label">正在展开立体手账…</div><template v-for="s in visible" :key="s.id"><button v-if="location(s)?.visible" :class="['projected-pin',{compact:location(s).compact,selected:selected?.id===s.id,stamped:s.stamped,'in-season':s.inSeason}]" :style="{left:location(s).x+'px',top:location(s).y+'px'}" :aria-label="'查看'+s.name" @click="choose(s)">{{selected?.id===s.id?s.name:(s.stampLabel||s.name)}}</button></template><span class="stage-help">拖动旋转 · 滚轮缩放 · 右键平移</span><div class="stage-controls"><button @click="zoom(.85)" aria-label="放大地图">＋</button><button @click="zoom(1.15)" aria-label="缩小地图">－</button><button @click="reset" aria-label="回到全图">全图</button></div></div>
<div v-else class="atlas-map"><img :src="'/uploads/scenery/map-'+(campus==='YUEHAI'?'yuehai':'lihu')+'.jpg'" :alt="campus==='YUEHAI'?'粤海手绘地图':'丽湖手绘地图'"><svg viewBox="0 0 100 100" preserveAspectRatio="none" v-if="records" class="trail-line" aria-hidden="true"><polyline v-for="leg in legs" :points="leg" vector-effect="non-scaling-stroke"/></svg><button v-for="s in visible" :key="s.id" :class="['atlas-pin',{selected:selected?.id===s.id,stamped:s.stamped}]" :style="{left:s.mapX+'%',top:s.mapY+'%'}" :aria-label="'查看'+s.name" @click="choose(s)">{{s.stampLabel||s.name}}</button></div>
<aside class="atlas-notes"><div class="atlas-notes-heading"><span class="eyebrow">{{campus==='YUEHAI'?'YUEHAI':'LIHU'}} / 风物手册</span><p v-if="!records" class="stamp-progress" :style="{'--collected':(visible.length?Math.min(100,100*collected/visible.length):0)+'%'}">已点亮 <strong>{{collected}}</strong> / {{visible.length}} 枚校园日戳</p><p v-else class="stamp-progress">足迹 · {{visible.length}} 处</p></div><div v-if="selected" :key="selected.id" class="atlas-spot-card"><img :src="$mediaSrc(selected.coverUrl)" :alt="selected.name"><div class="atlas-spot-copy"><span class="atlas-spot-stamp">{{selected.stampLabel}}</span><h3>{{selected.name}}</h3><div v-if="records" class="visit-list"><button v-for="p in selected.visits" :key="p.id" @click="emit('read',p)">{{(p.eventDate||p.createdAt).slice(0,10)}} · {{p.title}} ↗</button></div><template v-else><p>{{selected.photoTip||selected.description}}</p><button class="primary" @click="emit('open',selected)">翻开风物墙 →</button></template></div></div><div v-else class="atlas-spot-empty"><span aria-hidden="true">✧</span><p>挑选一枚邮戳<br>翻开校园里的小故事</p></div><div class="atlas-index-heading"><strong>探索地点</strong><span>{{visible.length}} 处风物 · 点击定位</span></div><div class="atlas-index" aria-label="校园风物地点"><button v-for="(s,i) in visible" :key="s.id" :class="{active:selected?.id===s.id}" :aria-pressed="selected?.id===s.id" @click="choose(s)"><span>{{records?i+1:s.stampLabel}}</span><b>{{s.name}}</b><small aria-hidden="true">{{selected?.id===s.id?'●':'↗'}}</small></button></div></aside></div></section>`}
