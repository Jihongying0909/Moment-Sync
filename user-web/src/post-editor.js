import {useDraft} from './drafts.js'
import {ref,computed,onMounted,onUnmounted} from 'vue'
import {api,items} from './api.js'

const MOOD_PRESETS=['开心','期待','治愈','平静','充实','温暖','浪漫','专注']

export const PostEditor={
  props:['user','post','capsule','spot','initialDate'],
  emits:['saved','cancel'],
  setup(props,{emit}){
    const suggestion=ref(null)
    const form=ref({
      title:'',
      content:'',
      visibility:'PUBLIC',
      mood:'',
      campusLocation:'',
      tagIds:[],
      media:[],
      eventDate:props.initialDate||new Date().toLocaleDateString('en-CA'),
      circleId:'',
      scenerySpotId:'',
      unlockAt:''
    })
    const tags=ref([]),spots=ref([]),circles=ref([]),busy=ref(false),error=ref(''),files=ref([]),isCapsule=ref(Boolean(props.capsule))
    const lightboxIndex=ref(-1)
    const previewUrls=[]
    const previewCache=new WeakMap()

    function filePreviewUrl(f){
      if(!f||typeof f!=='object')return ''
      if(previewCache.has(f))return previewCache.get(f)
      if(typeof URL!=='undefined'&&typeof URL.createObjectURL==='function'){
        try{
          const u=URL.createObjectURL(f)
          previewCache.set(f,u)
          previewUrls.push(u)
          return u
        }catch{}
      }
      return ''
    }

    onUnmounted(()=>{
      if(typeof URL!=='undefined'&&typeof URL.revokeObjectURL==='function'){
        for(const u of previewUrls){try{URL.revokeObjectURL(u)}catch{}}
      }
    })

    const galleryItems=computed(()=>{
      const out=[]
      const existing=Array.isArray(form.value.media)?form.value.media:[]
      existing.forEach((m,i)=>{
        out.push({
          key:'media-'+i+'-'+(m.url||i),
          source:'existing',
          sourceIndex:i,
          type:m.type==='VIDEO'?'VIDEO':'IMAGE',
          rawUrl:m.url||'',
          isLocal:false,
          label:(m.type==='VIDEO'?'视频 ':'图片 ')+(out.length+1)
        })
      })
      const local=Array.isArray(files.value)?files.value:[]
      local.forEach((f,i)=>{
        const isVideo=String(f?.type||'').startsWith('video/')
        out.push({
          key:'file-'+i+'-'+(f?.name||i),
          source:'local',
          sourceIndex:i,
          type:isVideo?'VIDEO':'IMAGE',
          rawUrl:filePreviewUrl(f),
          isLocal:true,
          label:f?.name||((isVideo?'视频 ':'图片 ')+(out.length+1))
        })
      })
      return out
    })

    const activePreview=computed(()=>lightboxIndex.value>=0&&lightboxIndex.value<galleryItems.value.length?galleryItems.value[lightboxIndex.value]:null)

    function openPreview(idx){
      if(idx>=0&&idx<galleryItems.value.length)lightboxIndex.value=idx
    }
    function closePreview(){
      lightboxIndex.value=-1
    }
    function stepPreview(delta){
      const total=galleryItems.value.length
      if(total<2)return
      lightboxIndex.value=(lightboxIndex.value+total+delta)%total
    }
    function removeGalleryItem(item,idx){
      if(item.source==='existing')form.value.media.splice(item.sourceIndex,1)
      else files.value.splice(item.sourceIndex,1)
      if(lightboxIndex.value===idx)lightboxIndex.value=-1
      else if(lightboxIndex.value>idx)lightboxIndex.value--
    }
    function onPickFiles(event){
      const picked=Array.from(event.target?.files||[])
      if(!picked.length)return
      const remain=Math.max(0,9-(form.value.media.length+files.value.length))
      if(picked.length>remain){
        error.value='最多只能添加 9 项图片或视频，已为你保留前 '+remain+' 项'
      }else{
        error.value=''
      }
      if(remain>0)files.value=files.value.concat(picked.slice(0,remain))
      if(event.target)event.target.value=''
    }
    function toggleTag(id){
      const sid=String(id)
      const cur=Array.isArray(form.value.tagIds)?form.value.tagIds.map(String):[]
      if(cur.includes(sid)){
        form.value.tagIds=cur.filter(x=>x!==sid)
      }else if(cur.length<5){
        form.value.tagIds=[...cur,sid]
      }
    }
    function pickMood(m){
      form.value.mood=form.value.mood===m?'':m
    }
    function onPickSpot(){
      if(!form.value.scenerySpotId||form.value.campusLocation)return
      const found=spots.value.find(s=>String(s.id)===String(form.value.scenerySpotId))
      if(found)form.value.campusLocation=found.locationHint||found.name||''
    }

    onMounted(async()=>{
      if(props.spot){
        if(props.spot.circleId)form.value.circleId=String(props.spot.circleId)
        else{
          form.value.scenerySpotId=String(props.spot.id)
          form.value.campusLocation=props.spot.locationHint||props.spot.name
        }
      }
      if(props.post){
        form.value={
          ...form.value,
          ...props.post,
          tagIds:(props.post.tags||[]).map(t=>String(t.id)),
          media:[...(props.post.media||[])],
          circleId:props.post.circleId?String(props.post.circleId):'',
          scenerySpotId:props.post.scenerySpotId?String(props.post.scenerySpotId):''
        }
      }
      try{
        const results=await Promise.all([api('/tags'),api('/scenery/spots'),api('/circles')])
        tags.value=items(results[0])
        spots.value=items(results[1])
        circles.value=items(results[2])
      }catch(e){error.value=e.message}
    })

    const {ready,status,clear}=useDraft(props,form,files,isCapsule)
    const cache=new WeakMap(),progress=ref('')

    async function save(){
      if(busy.value||!ready.value)return
      busy.value=true;error.value=''
      try{
        if(isCapsule.value){
          if(!form.value.eventDate)throw new Error('请选择胶囊的事件日期')
          if(!form.value.unlockAt)throw new Error('请选择胶囊开启时间')
        }
        if(form.value.media.length+files.value.length>9)throw new Error('最多选择 9 个媒体')
        const media=[...form.value.media]
        for(const f of files.value){
          progress.value='正在上传 '+(media.length-form.value.media.length+1)+' / '+files.value.length
          if(cache.has(f)){media.push(cache.get(f));continue}
          const video=String(f.type||'').startsWith('video/')
          const body=new FormData()
          body.append('file',f)
          body.append('purpose','POST')
          const r=await api(video?'/files/videos':'/files/images',{method:'POST',data:body})
          media.push({type:video?'VIDEO':'IMAGE',url:r.url||r.videoUrl||r.imageUrl||r.mediaUrl||r,sortOrder:media.length})
          cache.set(f,media.at(-1))
        }
        if(media.filter(m=>m.type==='VIDEO').length>1)throw new Error('每条印记最多一段视频')
        const payload={...form.value,media:media.map((m,i)=>({type:m.type,url:m.url,sortOrder:i}))}
        for(const k of ['circleId','scenerySpotId'])if(!payload[k])delete payload[k]
        if(isCapsule.value){
          payload.visibility='PRIVATE'
          payload.unlockAt=payload.unlockAt.replace('T',' ')+(payload.unlockAt.length===16?':00':'')
        }else delete payload.unlockAt
        await api(props.post?'/posts/'+props.post.id:'/posts',{method:props.post?'PUT':'POST',data:payload})
        await clear()
        emit('saved')
      }catch(e){error.value=e.message}
      finally{progress.value='';busy.value=false}
    }

    async function polish(){
      if(busy.value)return
      busy.value=true;error.value=''
      try{
        suggestion.value=await api('/agent/polish',{
          method:'POST',
          data:{
            title:form.value.title,
            content:form.value.content,
            mood:form.value.mood,
            campusLocation:form.value.campusLocation,
            tagIds:form.value.tagIds
          }
        })
      }catch(e){error.value=e.message}
      finally{busy.value=false}
    }

    function apply(){
      const s=suggestion.value
      form.value.title=s.polishedTitle||form.value.title
      form.value.content=s.polishedContent||form.value.content
      if(s.recommendedMood)form.value.mood=s.recommendedMood
      if(s.recommendedTags?.length)form.value.tagIds=s.recommendedTags.slice(0,5).map(t=>String(t.id))
      suggestion.value=null
    }

    return{
      MOOD_PRESETS,
      progress,ready,status,suggestion,polish,apply,form,tags,spots,circles,busy,error,files,isCapsule,save,emit,
      galleryItems,lightboxIndex,activePreview,openPreview,closePreview,stepPreview,removeGalleryItem,onPickFiles,toggleTag,pickMood,onPickSpot
    }
  },
  template:`<form class="paper editor journal-editor" @submit.prevent="save">
  <div class="editor-head">
    <div>
      <span class="eyebrow">{{post?'EDIT CAMPUS MOMENT · 修订校园手账':isCapsule?'TIME CAPSULE · 封存时光信笺':'WRITE TODAY\\'S LIGHT · 写下校园印记'}}</span>
      <h2>{{post?'编辑印记':isCapsule?'写给未来的时光胶囊':'写下今天的印记'}}</h2>
    </div>
    <span class="draft-pill" role="status">{{progress||status||'手账草稿自动守护中'}}</span>
  </div>

  <p v-if="error" class="error" role="alert">{{error}}</p>

  <fieldset class="draft-fields" :disabled="!ready||busy">
    <div class="editor-section">
      <label class="editor-title-field">标题
        <input v-model.trim="form.title" maxlength="100" required placeholder="给这段校园时光起个温暖的标题…">
      </label>
      <label class="editor-body-field">
        <span class="label-row"><span>正文</span><small>{{(form.content||'').length}} / 2000</small></span>
        <textarea v-model="form.content" maxlength="2000" rows="6" required placeholder="记录今天遇到的可爱猫咪、自习室窗外的落日，或是此刻心底的想法…"></textarea>
      </label>
    </div>

    <div class="editor-section editor-meta-box">
      <div class="columns">
        <label>心情
          <input v-model="form.mood" maxlength="20" placeholder="点选下方或自由输入…">
        </label>
        <label>地点
          <input v-model="form.campusLocation" maxlength="80" placeholder="例如：文山湖亲水栈道 / 汇典楼">
        </label>
        <label>{{isCapsule?'事件日期（必填）':'记录日期'}}
          <input type="date" v-model="form.eventDate" :required="isCapsule">
        </label>
      </div>
      <div class="mood-quick-bar">
        <small>快捷心情：</small>
        <button type="button" v-for="m in MOOD_PRESETS" :key="m" class="mood-chip" :class="{picked:form.mood===m}" @click="pickMood(m)">{{m}}</button>
      </div>
    </div>

    <div class="editor-section">
      <div class="label-row">
        <span>印记标签（点选最多五项）</span>
        <small :class="{'limit-hit':form.tagIds.length>=5}">已选 {{form.tagIds.length}} / 5</small>
      </div>
      <div class="tag-pill-grid" role="group" aria-label="印记标签">
        <button
          type="button"
          v-for="t in tags"
          :key="t.id"
          class="tag-chip-btn"
          :class="{picked:form.tagIds.map(String).includes(String(t.id))}"
          :disabled="!form.tagIds.map(String).includes(String(t.id))&&form.tagIds.length>=5"
          @click="toggleTag(t.id)"
        ># {{t.name}}</button>
        <small v-if="!tags.length" class="muted">正在加载校园标签…</small>
      </div>
    </div>

    <div class="columns editor-select-row">
      <label>可见范围
        <select v-model="form.visibility" :disabled="isCapsule">
          <option value="PUBLIC">🌐 公开（全校可见）</option>
          <option value="CONNECTIONS">🤝 关系可见（好友与粉丝）</option>
          <option value="PRIVATE">🔒 仅自己可见</option>
        </select>
      </label>
      <label>所属圈子
        <select v-model="form.circleId">
          <option value="">不关联兴趣圈子</option>
          <option v-for="c in circles" :key="c.id" :value="String(c.id)">{{c.name}}</option>
        </select>
      </label>
      <label>风物打卡
        <select v-model="form.scenerySpotId" :disabled="Boolean(post)" @change="onPickSpot">
          <option value="">不关联风物地点</option>
          <option v-for="s in spots" :key="s.id" :value="String(s.id)">{{s.name}}</option>
        </select>
      </label>
    </div>

    <div class="editor-section media-section">
      <div class="label-row">
        <span>图片或 MP4 视频（点击缩略图可放大预览，最多 9 项、含 1 段视频）</span>
        <small>已添加 {{galleryItems.length}} / 9</small>
      </div>

      <div class="editor-media-grid">
        <article class="editor-media-card" v-for="(item,idx) in galleryItems" :key="item.key">
          <button type="button" class="media-thumb-btn" @click="openPreview(idx)" :aria-label="'放大预览 '+item.label">
            <video v-if="item.type==='VIDEO'" :src="item.isLocal?item.rawUrl:$mediaSrc(item.rawUrl)" muted preload="metadata"></video>
            <img v-else :src="item.isLocal?item.rawUrl:$mediaSrc(item.rawUrl)" :alt="item.label">
            <span class="media-order-badge">{{idx===0?'封面':('#'+(idx+1))}}</span>
            <span v-if="item.type==='VIDEO'" class="media-video-tag">▶ MP4</span>
            <span class="media-zoom-hint">🔍 预览</span>
          </button>
          <button type="button" class="media-remove-btn" @click="removeGalleryItem(item,idx)" :aria-label="'移除 '+item.label" title="移除此项">×</button>
        </article>

        <label v-if="galleryItems.length<9" class="media-upload-tile">
          <input type="file" multiple accept="image/*,video/mp4" @change="onPickFiles">
          <span class="upload-plus">＋</span>
          <strong>添加照片 / 视频</strong>
          <small>支持多选预览 · 还可加 {{9-galleryItems.length}} 项</small>
        </label>
      </div>
    </div>

    <div class="capsule-toggle-card" :class="{active:isCapsule}">
      <label class="capsule-check-line">
        <input type="checkbox" v-model="isCapsule">
        <div>
          <strong>✉ 封存为时光胶囊</strong>
          <small>在到达开启时间前将自动加密封存，届时为你寄出一封跨时空提醒。</small>
        </div>
      </label>
      <label v-if="isCapsule" class="capsule-unlock-field">开启时间（必填）
        <input type="datetime-local" v-model="form.unlockAt" required>
      </label>
    </div>

    <section v-if="suggestion" class="polish-preview">
      <span class="eyebrow">XIAOSHI AI POLISH · 拾光助手润色建议</span>
      <strong>{{suggestion.polishedTitle}}</strong>
      <p>{{suggestion.polishedContent}}</p>
      <small>{{suggestion.summary||suggestion.moderationHint}}</small>
      <div class="tabs">
        <button type="button" class="primary" @click="apply">✓ 采用润色建议</button>
        <button type="button" @click="suggestion=null">保留原文</button>
      </div>
    </section>

    <div class="editor-footer-bar">
      <div class="tabs">
        <button type="button" :disabled="busy||(!form.title&&!form.content)" @click="polish">✧ 请拾光助手润色</button>
        <button type="button" @click="emit('cancel')">{{post?'取消':'返回并保留草稿'}}</button>
      </div>
      <button class="primary save-moment-btn" type="submit" :disabled="busy||form.tagIds.length>5">{{busy?'保存中…':(isCapsule?'封存时光胶囊':'保存印记')}}</button>
    </div>
  </fieldset>
</form>

<teleport to="body">
  <div v-if="activePreview" class="overlay editor-lightbox" role="dialog" aria-modal="true" aria-label="媒体大图预览" @click.self="closePreview" @keydown.esc="closePreview">
    <button type="button" class="lightbox-close" @click="closePreview" aria-label="关闭预览">×</button>
    <button v-if="galleryItems.length>1" type="button" class="lightbox-nav prev" @click.stop="stepPreview(-1)" aria-label="上一张">‹</button>
    <figure class="lightbox-stage">
      <video v-if="activePreview.type==='VIDEO'" :src="activePreview.isLocal?activePreview.rawUrl:$mediaSrc(activePreview.rawUrl)" controls autoplay></video>
      <img v-else :src="activePreview.isLocal?activePreview.rawUrl:$mediaSrc(activePreview.rawUrl)" :alt="activePreview.label">
      <figcaption>{{lightboxIndex+1}} / {{galleryItems.length}} · {{activePreview.label}}</figcaption>
    </figure>
    <button v-if="galleryItems.length>1" type="button" class="lightbox-nav next" @click.stop="stepPreview(1)" aria-label="下一张">›</button>
  </div>
</teleport>`
}
