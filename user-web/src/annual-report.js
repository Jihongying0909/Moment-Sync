import {ref,computed,onMounted} from 'vue'
import {api} from './api.js'

const MOOD_COLORS=['#4f7754','#e2956b','#6c97a8','#d8b25c','#b98290','#84a772','#8a7ea8']
const PERIOD_ICONS={morning:'☼',afternoon:'❀',sunset:'✦',night:'☾'}
const SEASON_META={'春':{icon:'🌱',tone:'#e6f2e1'},'夏':{icon:'🌿',tone:'#e0efe7'},'秋':{icon:'🍂',tone:'#f6ebd8'},'冬':{icon:'❄️',tone:'#e8eef3'}}

export const AnnualReport={
 emits:['film'],
 setup(){
  const year=ref(new Date().getFullYear()),loadedYear=ref(''),report=ref(null),busy=ref(false),error=ref(''),hoverMonth=ref(null)
  async function load(){
   busy.value=true;error.value=''
   try{
    const y=year.value
    report.value=await api('/memories/annual-report?year='+y)
    loadedYear.value=y
   }catch(e){error.value=e.message}
   finally{busy.value=false}
  }
  onMounted(load)

  const monthlySeries=computed(()=>{
   const raw=report.value?.monthlyCounts
   const base=Array.from({length:12},(_,i)=>{
    const found=Array.isArray(raw)?raw.find(x=>Number(x.month)===i+1):null
    return {month:i+1,label:(i+1)+'月',count:Number(found?.count||0)}
   })
   if(base.every(x=>x.count===0)&&Number(report.value?.postCount)>0){
    const m=Math.min(12,Math.max(1,Number(report.value?.mostActiveMonth)||12))
    base[m-1].count=Number(report.value.postCount)
   }
   const max=Math.max(1,...base.map(x=>x.count))
   return base.map((x,idx)=>({
    ...x,
    pct:Math.round(x.count/max*100),
    isPeak:x.count>0&&x.count===max,
    x:24+idx*42,
    y:126-Math.round((x.count/max)*92)
   }))
  })

  const areaPath=computed(()=>{
   const pts=monthlySeries.value
   if(!pts.length)return {line:'',fill:''}
   const line='M '+pts.map(p=>`${p.x} ${p.y}`).join(' L ')
   const fill=`${line} L ${pts[pts.length-1].x} 130 L ${pts[0].x} 130 Z`
   return {line,fill}
  })

  const moodSegments=computed(()=>{
   const list=(report.value?.moodDistribution||[]).filter(x=>Number(x.count)>0)
   const total=list.reduce((s,x)=>s+Number(x.count),0)
   if(!total)return {total:0,top:'平静',items:[]}
   const circ=2*Math.PI*54
   let offset=0
   const items=list.map((x,i)=>{
    const count=Number(x.count)
    const ratio=count/total
    const len=ratio*circ
    const seg={
     mood:x.mood||'日常',
     count,
     pct:Math.round(ratio*100),
     color:MOOD_COLORS[i%MOOD_COLORS.length],
     dash:`${Math.max(2,len-2.5)} ${circ}`,
     offset:-offset
    }
    offset+=len
    return seg
   })
   return {total,top:items[0]?.mood||'平静',items}
  })

  const timeRows=computed(()=>{
   const raw=report.value?.timePeriods
   const fallback=[
    {key:'morning',label:'清晨早八',range:'05:00-11:00',count:0},
    {key:'afternoon',label:'午后暖阳',range:'11:00-17:00',count:0},
    {key:'sunset',label:'日落晚风',range:'17:00-20:00',count:0},
    {key:'night',label:'星夜挑灯',range:'20:00-05:00',count:0}
   ]
   const list=Array.isArray(raw)&&raw.length?raw:fallback
   const max=Math.max(1,...list.map(x=>Number(x.count||0)))
   let peak=list[0]
   for(const item of list){if(Number(item.count||0)>Number(peak?.count||0))peak=item}
   return {
    peak:Number(peak?.count||0)>0?peak.label:'校园日常',
    items:list.map(x=>({
     ...x,
     icon:PERIOD_ICONS[x.key]||'☼',
     count:Number(x.count||0),
     pct:Math.round(Number(x.count||0)/max*100)
    }))
   }
  })

  const seasonCards=computed(()=>{
   const raw=report.value?.seasonCounts
   const base=['春','夏','秋','冬'].map(s=>{
    const hit=Array.isArray(raw)?raw.find(x=>x.season===s):null
    return {
     season:s,
     label:hit?.label||(s+'季拾光'),
     count:Number(hit?.count||0),
     icon:SEASON_META[s].icon,
     tone:SEASON_META[s].tone
    }
   })
   const max=Math.max(1,...base.map(x=>x.count))
   return base.map(x=>({...x,pct:Math.round(x.count/max*100)}))
  })

  const interactionParts=computed(()=>{
   const ir=report.value?.interactionsReceived||{}
   const parts=[
    {key:'likes',label:'共鸣点赞',icon:'♥',count:Number(ir.likes||0),color:'#557d58'},
    {key:'comments',label:'温暖评论',icon:'💬',count:Number(ir.comments||0),color:'#e09769'},
    {key:'favorites',label:'珍藏收录',icon:'★',count:Number(ir.favorites||0),color:'#6f97a6'},
    {key:'ratings',label:'星级评分',icon:'✦',count:Number(ir.ratings||0),color:'#cfa954'}
   ]
   const sum=Math.max(1,parts.reduce((s,p)=>s+p.count,0))
   return parts.map(p=>({...p,pct:Math.max(p.count>0?8:0,Math.round(p.count/sum*100))}))
  })

  const monthHeatmap=computed(()=>{
   const dates=new Set(report.value?.activeDates||[])
   const y=Number(loadedYear.value||year.value)||new Date().getFullYear()
   return Array.from({length:12},(_,m)=>{
    const mm=String(m+1).padStart(2,'0')
    const daysInMonth=new Date(y,m+1,0).getDate()
    const cells=[]
    let active=0
    for(let d=1;d<=daysInMonth;d++){
     const key=`${y}-${mm}-${String(d).padStart(2,'0')}`
     const hit=dates.has(key)
     if(hit)active++
     cells.push({day:d,hit,key})
    }
    return {month:m+1,label:(m+1)+'月',active,cells}
   })
  })

  const persona=computed(()=>{
   const r=report.value
   if(!r)return {title:'荔园拾光记录者',desc:'把深大的晨昏四季，装订成一册会发光的校园手账'}
   const topTag=r.topTags?.[0]?.name||''
   if(topTag.includes('摄影')||Number(r.imageCount)>=8)return {title:'荔园追光摄影师',desc:'偏爱用镜头捕捉文山湖晚霞与林荫光影，每一帧都是深大的浪漫注脚'}
   if(topTag.includes('学习')||topTag.includes('期末')||Number(r.focusMinutes)>=90)return {title:'书院沉浸共学家',desc:'在图书馆灯火与同频打卡中稳步前行，让自律也有了并肩的温度'}
   if(topTag.includes('猫')||topTag.includes('萌宠'))return {title:'荔园猫猫巡游官',desc:'熟记斋区与汇文楼每一只校宠的营业角落，把温柔分给毛茸茸的日常'}
   if(Number(r.stampCount)>=4)return {title:'双校区风物漫游家',desc:'足迹横跨粤海与丽湖，把深大地标一枚枚盖进专属集章册'}
   return {title:'温柔日常手账家',desc:'认真收藏校园里微小而确切的闪光时刻，让平凡日子也有回响'}
  })

  function rankMax(arr){
   if(!Array.isArray(arr)||!arr.length)return 1
   return Math.max(1,...arr.map(v=>Number(v.count||0)))
  }

  return{year,loadedYear,report,busy,error,hoverMonth,load,monthlySeries,areaPath,moodSegments,timeRows,seasonCards,interactionParts,monthHeatmap,persona,rankMax}
 },
 template:`<section class="paper annual-notebook annual-rich">
  <header class="annual-top-bar">
    <div>
      <span class="eyebrow">A YEAR IN SZU MOMENTS · 年度记忆可视化手账</span>
      <h2>{{loadedYear||year}}，这一年的深大拾光</h2>
    </div>
    <form class="annual-year-form" @submit.prevent="load">
      <input type="number" min="2000" max="2099" v-model="year" aria-label="报告年份">
      <button type="submit" :disabled="busy">{{busy?'生成中…':'翻阅年度报告'}}</button>
    </form>
  </header>

  <p v-if="error" class="error">{{error}}</p>

  <template v-if="report">
    <div class="annual-hero-banner">
      <div class="annual-persona-copy">
        <div class="persona-chip-row">
          <span class="persona-badge">✦ 年度记忆画像 · {{persona.title}}</span>
          <span v-if="report.mostActiveMonth" class="persona-sub-pill">高光月份 · {{report.mostActiveMonth}} 月</span>
        </div>
        <h3>{{persona.desc}}</h3>
        <p>这一年你累计书写了 <strong>{{report.totalWords||0}}</strong> 字校园手账，定格 <strong>{{report.imageCount||0}}</strong> 帧影像瞬间，点亮 <strong>{{report.stampCount||0}}</strong> 枚深大风物印章，并在同频打卡中共创了 <strong>{{report.focusMinutes||0}}</strong> 分钟专注时光。</p>
      </div>
      <div class="annual-hero-cta">
        <button v-if="!busy&&!error" type="button" class="primary annual-film-btn" @click="$emit('film',loadedYear)">▷ 放映这一年的照片</button>
        <small>{{report.activeDays||0}} 个闪闪发光的记录日</small>
      </div>
    </div>

    <div class="annual-kpi-grid">
      <article class="annual-kpi-card">
        <span class="kpi-icon">▤</span>
        <div><strong>{{report.postCount||0}}</strong><span>条校园印记</span></div>
        <small>含 {{report.imageCount||0}} 图 · {{report.videoCount||0}} 视频</small>
      </article>
      <article class="annual-kpi-card">
        <span class="kpi-icon">☼</span>
        <div><strong>{{report.activeDays||0}}</strong><span>个记录的日子</span></div>
        <small>{{report.mostActiveMonth?(report.mostActiveMonth+' 月创作最丰盛'):'等待写下新故事'}}</small>
      </article>
      <article class="annual-kpi-card">
        <span class="kpi-icon">✎</span>
        <div><strong>{{report.totalWords||0}}</strong><span>累计书写字数</span></div>
        <small>平均每篇 {{report.postCount?Math.round((report.totalWords||0)/report.postCount):0}} 字</small>
      </article>
      <article class="annual-kpi-card">
        <span class="kpi-icon">♥</span>
        <div><strong>{{report.interactionsReceived?.total||0}}</strong><span>次收获温暖回响</span></div>
        <small>赞 {{report.interactionsReceived?.likes||0}} · 评 {{report.interactionsReceived?.comments||0}} · 藏 {{report.interactionsReceived?.favorites||0}}</small>
      </article>
      <article class="annual-kpi-card">
        <span class="kpi-icon">❀</span>
        <div><strong>{{report.stampCount||0}}</strong><span>枚风物集章</span></div>
        <small>粤海 & 丽湖双校区打卡</small>
      </article>
      <article class="annual-kpi-card">
        <span class="kpi-icon">⏱</span>
        <div><strong>{{report.focusMinutes||0}}</strong><span>共学专注分钟</span></div>
        <small>参与结伴打卡 {{report.checkinCount||0}} 次</small>
      </article>
    </div>

    <div class="annual-viz-duo">
      <section class="annual-viz-card monthly-trend-card">
        <div class="viz-card-head">
          <div>
            <span class="viz-eyebrow">MONTHLY RHYTHM · 12 个月创作轨迹</span>
            <h3>月度印记趋势图</h3>
          </div>
          <span v-if="report.mostActiveMonth" class="viz-peak-pill">★ {{report.mostActiveMonth}} 月最活跃</span>
        </div>
        <svg class="monthly-line-svg" viewBox="0 0 510 140" aria-hidden="true">
          <defs>
            <linearGradient id="annualAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#5d845e" stop-opacity="0.34"/>
              <stop offset="100%" stop-color="#5d845e" stop-opacity="0.02"/>
            </linearGradient>
          </defs>
          <line x1="16" y1="34" x2="496" y2="34" stroke="#e2e5d7" stroke-dasharray="3 3"/>
          <line x1="16" y1="82" x2="496" y2="82" stroke="#e2e5d7" stroke-dasharray="3 3"/>
          <line x1="16" y1="130" x2="496" y2="130" stroke="#cfd6c2"/>
          <path :d="areaPath.fill" fill="url(#annualAreaGrad)"/>
          <path :d="areaPath.line" fill="none" stroke="#486b49" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
          <g v-for="m in monthlySeries" :key="m.month">
            <circle :cx="m.x" :cy="m.y" :r="m.isPeak?5.2:(m.count>0?3.6:2.4)" :fill="m.isPeak?'#d88254':(m.count>0?'#486b49':'#c6ccb8')" stroke="#fffef9" stroke-width="1.6"/>
            <text v-if="m.count>0" :x="m.x" :y="Math.max(15,m.y-9)" text-anchor="middle" class="svg-count-label">{{m.count}}</text>
          </g>
        </svg>
        <div class="monthly-bars-strip">
          <div v-for="m in monthlySeries" :key="m.month" class="m-bar-col" :class="{peak:m.isPeak,active:m.count>0}">
            <div class="m-bar-track"><i :style="{height:Math.max(m.count>0?16:5,m.pct)+'%'}"></i></div>
            <small>{{m.label}}</small>
          </div>
        </div>
      </section>

      <section class="annual-viz-card mood-spectrum-card">
        <div class="viz-card-head">
          <div>
            <span class="viz-eyebrow">MOOD SPECTRUM · 情绪色彩光谱</span>
            <h3>这一年的心情分布</h3>
          </div>
          <span class="viz-peak-pill">主旋律 · {{moodSegments.top}}</span>
        </div>
        <div v-if="moodSegments.items.length" class="mood-donut-layout">
          <div class="mood-donut-wrap">
            <svg viewBox="0 0 140 140" class="mood-donut-svg" role="img" aria-label="年度心情环形图">
              <circle cx="70" cy="70" r="54" fill="none" stroke="#eceadd" stroke-width="16"/>
              <circle v-for="seg in moodSegments.items" :key="seg.mood" cx="70" cy="70" r="54" fill="none" :stroke="seg.color" stroke-width="16" stroke-linecap="butt" :stroke-dasharray="seg.dash" :stroke-dashoffset="seg.offset" transform="rotate(-90 70 70)"/>
            </svg>
            <div class="mood-donut-center">
              <strong>{{moodSegments.top}}</strong>
              <small>{{moodSegments.total}} 次心情注脚</small>
            </div>
          </div>
          <div class="mood-legend-list">
            <div v-for="seg in moodSegments.items" :key="seg.mood" class="mood-legend-row">
              <span class="mood-dot" :style="{background:seg.color}"></span>
              <span class="mood-name">{{seg.mood}}</span>
              <div class="mood-mini-bar"><i :style="{width:Math.max(8,seg.pct)+'%',background:seg.color}"></i></div>
              <small>{{seg.pct}}% ({{seg.count}})</small>
            </div>
          </div>
        </div>
        <p v-else class="muted">记录印记时选一个心情标签，这里会绽放属于你的情绪光谱。</p>
      </section>
    </div>

    <div class="annual-rhythm-grid">
      <section class="annual-viz-card">
        <div class="viz-card-head">
          <div>
            <span class="viz-eyebrow">CREATION CLOCK · 灵感时刻表</span>
            <h3>偏爱的记录时段</h3>
          </div>
          <small class="viz-note">偏爱「{{timeRows.peak}}」</small>
        </div>
        <div class="period-meter-list">
          <div v-for="p in timeRows.items" :key="p.key" class="period-meter-row">
            <span class="p-icon">{{p.icon}}</span>
            <div class="p-copy">
              <div class="p-line"><strong>{{p.label}}</strong><small>{{p.range}} · {{p.count}} 篇</small></div>
              <div class="p-track"><i :style="{width:Math.max(p.count>0?12:4,p.pct)+'%'}"></i></div>
            </div>
          </div>
        </div>
      </section>

      <section class="annual-viz-card">
        <div class="viz-card-head">
          <div>
            <span class="viz-eyebrow">FOUR SEASONS · 四季拾光象限</span>
            <h3>春夏秋冬的荔园</h3>
          </div>
        </div>
        <div class="season-quad-grid">
          <article v-for="s in seasonCards" :key="s.season" class="season-quad-item" :style="{background:s.tone}">
            <div class="s-head"><span>{{s.icon}} {{s.label}}</span><strong>{{s.count}} 篇</strong></div>
            <div class="s-bar"><i :style="{width:Math.max(s.count>0?14:5,s.pct)+'%'}"></i></div>
          </article>
        </div>
      </section>

      <section class="annual-viz-card">
        <div class="viz-card-head">
          <div>
            <span class="viz-eyebrow">WARM ECHOES · 社区共鸣构成</span>
            <h3>收到的同频回响</h3>
          </div>
          <small class="viz-note">共 {{report.interactionsReceived?.total||0}} 次</small>
        </div>
        <div class="echo-stack-bar" aria-hidden="true">
          <i v-for="p in interactionParts" :key="p.key" :style="{width:Math.max(6,p.pct)+'%',background:p.color}" :title="p.label+' '+p.count"></i>
        </div>
        <div class="echo-pill-grid">
          <div v-for="p in interactionParts" :key="p.key" class="echo-pill-item">
            <span :style="{color:p.color}">{{p.icon}} {{p.label}}</span>
            <strong>{{p.count}}</strong>
          </div>
        </div>
      </section>
    </div>

    <section class="annual-viz-card annual-heatmap-card">
      <div class="viz-card-head">
        <div>
          <span class="viz-eyebrow">ANNUAL FOOTPRINT MATRIX · 365 天拾光热力图谱</span>
          <h3>全年记忆点亮日历</h3>
        </div>
        <span class="heatmap-legend"><i></i> 未记录 <i class="lit"></i> 有印记落笔（共点亮 {{report.activeDays||0}} 天）</span>
      </div>
      <div class="month-heatmap-grid">
        <div v-for="m in monthHeatmap" :key="m.month" class="mh-col">
          <div class="mh-head"><strong>{{m.label}}</strong><small v-if="m.active">{{m.active}}天</small></div>
          <div class="mh-dots">
            <i v-for="c in m.cells" :key="c.key" :class="{lit:c.hit}" :title="c.key+(c.hit?' · 已记录印记':'')"></i>
          </div>
        </div>
      </div>
    </section>

    <div class="annual-rank-grid">
      <section class="annual-viz-card">
        <div class="viz-card-head">
          <div>
            <span class="viz-eyebrow">TOP THEMES · 记忆关键词</span>
            <h3>常写的校园主题</h3>
          </div>
        </div>
        <p v-if="!report.topTags?.length" class="muted">等你写下更多故事</p>
        <div v-for="(v,i) in report.topTags" :key="v.id||i" class="rank-capsule-row">
          <span class="rank-num" :class="'top-'+(i+1)">#{{i+1}}</span>
          <span class="rank-label">{{v.name||v.tagName||v.tag}}</span>
          <div class="rank-bar-track"><i :style="{width:Math.max(10,Math.round(v.count/rankMax(report.topTags)*100))+'%'}"></i></div>
          <strong class="rank-count">{{v.count}} 篇</strong>
        </div>
      </section>

      <section class="annual-viz-card">
        <div class="viz-card-head">
          <div>
            <span class="viz-eyebrow">CAMPUS FOOTPRINTS · 偏爱角落</span>
            <h3>走过的深大地点</h3>
          </div>
        </div>
        <p v-if="!report.topLocations?.length" class="muted">在发布印记时标注校园地点，点亮你的专属地图</p>
        <div v-for="(v,i) in report.topLocations" :key="v.location||i" class="rank-capsule-row loc">
          <span class="rank-num" :class="'top-'+(i+1)">📍</span>
          <span class="rank-label">{{v.location}}</span>
          <div class="rank-bar-track"><i :style="{width:Math.max(10,Math.round(v.count/rankMax(report.topLocations)*100))+'%'}"></i></div>
          <strong class="rank-count">{{v.count}} 次</strong>
        </div>
      </section>
    </div>

    <div v-if="report.highlightPost||report.similarBuddy||report.galleryPhotos?.length" class="annual-showcase-grid">
      <section v-if="report.highlightPost||report.galleryPhotos?.length" class="annual-viz-card annual-highlight-card">
        <div class="viz-card-head">
          <div>
            <span class="viz-eyebrow">HIGHLIGHT MOMENT & FILMSTRIP · 年度高光时刻</span>
            <h3>最受共鸣的一页手账</h3>
          </div>
        </div>
        <div v-if="report.highlightPost" class="highlight-post-box">
          <img v-if="report.highlightPost.imageUrl" :src="$feedPreview(report.highlightPost.imageUrl)" alt="">
          <div class="hp-body">
            <strong>{{report.highlightPost.title||'年度高光印记'}}</strong>
            <p>{{report.highlightPost.excerpt||'这一页记录收获了大家最多的温暖驻足。'}}</p>
            <div class="hp-meta">
              <span>♥ {{report.highlightPost.likeCount||0}} 点赞</span>
              <span>💬 {{report.highlightPost.commentCount||0}} 评论</span>
              <small>{{String(report.highlightPost.createdAt||'').slice(0,10)}}</small>
            </div>
          </div>
        </div>
        <div v-if="report.galleryPhotos?.length" class="annual-polaroid-strip">
          <figure v-for="g in report.galleryPhotos" :key="g.postId" class="mini-polaroid">
            <img :src="$feedPreview(g.imageUrl)" :alt="g.title||''" loading="lazy">
            <figcaption>{{g.campusLocation||g.title||g.date}}</figcaption>
          </figure>
        </div>
      </section>

      <section v-if="report.similarBuddy" class="annual-viz-card annual-buddy-card">
        <span class="viz-eyebrow">SOULMATE FREQUENCY · 年度同频伙伴</span>
        <h3>与你最同频的深大同学</h3>
        <div class="annual-buddy-body">
          <div class="ab-avatar">
            <img v-if="report.similarBuddy.avatarUrl" :src="$mediaSrc(report.similarBuddy.avatarUrl)" alt="">
            <span v-else>{{(report.similarBuddy.nickname||'光').slice(0,1)}}</span>
          </div>
          <strong>{{report.similarBuddy.nickname}}</strong>
          <div class="ab-match-pill">✦ 年度同频契合度 {{report.similarBuddy.similarityPercent}}%</div>
          <p class="muted">你们在相似的校园角落与兴趣话题里留下了许多平行的温柔印记。</p>
          <button type="button" class="ab-profile-btn" @click="$person(report.similarBuddy.id)">查看 Ta 的扉页 →</button>
        </div>
      </section>
    </div>
  </template>
 </section>`
}
