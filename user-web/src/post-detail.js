import {shareTarget} from './share-target.js'
import {ref,onMounted,onUnmounted,computed,nextTick} from 'vue'
import {api} from './api.js'
import {PostActions} from './post-actions.js'
import {PostEditor} from './post-editor.js'
export const PostDetail={components:{PostActions,PostEditor},props:['post','user'],emits:['close','updated','direct'],setup(props,{emit}){
 const target=shareTarget()
 const {rooms:conversations,selected:chosen,pending:sending,fetching,failure,delivered}=target

 const editing=ref(false),sharing=ref(false),relation=ref({}),busy=ref(false),error=ref(''),notice=ref('')
 async function run(fn){if(busy.value)return;busy.value=true;error.value='';try{await fn()}catch(e){error.value=e.message}finally{busy.value=false}}
 const author=()=>String(props.post.author?.id||props.post.authorId||'')
 onMounted(()=>{if(author())api('/users/'+author()+'/profile').then(r=>relation.value=r).catch(()=>{})})
 async function follow(){await run(async()=>{await api('/users/'+author()+'/follow',{method:relation.value.following?'DELETE':'POST'});relation.value.following=!relation.value.following})}
 function shareOptions(){
   if(busy.value||sending.value)return
   sharing.value=!sharing.value
   notice.value=''
   if(sharing.value)return target.list()
   target.clear()
 }
 async function share(){
   if(!sharing.value||busy.value)return
   const result=target.send({messageType:'POST_CARD',refPostId:props.post.id})
   panel.value?.focus({preventScroll:true})
   if(await result){
     sharing.value=false
     notice.value='已分享给 '+delivered.value
   }
   await nextTick()
   if(panel.value && (document.activeElement===panel.value||document.activeElement===document.body)){
     panel.value.querySelector(sharing.value?'.compose button':'.post-reader-tools button')?.focus({preventScroll:true})
   }
 }
 async function remove(){if(confirm('确定删除这条印记？'))await run(async()=>{await api('/posts/'+props.post.id,{method:'DELETE'});emit('updated');emit('close')})}
 async function report(){const reason=prompt('请填写举报原因');if(reason?.trim())await run(async()=>{await api('/reports',{method:'POST',data:{targetType:'POST',targetId:props.post.id,reason:reason.trim()}});notice.value='举报已提交'})}
 const panel=ref(null)
 const origin=typeof document==='undefined'?null:document.activeElement
 function close(){if(!sending.value)emit('close')}
 function keyboard(event){
   const root=panel.value
   if(!root||preview.value?.open||document.fullscreenElement||event.defaultPrevented)return
   const dialogs=document.querySelectorAll('[aria-modal="true"]')
   if(dialogs[dialogs.length-1]!==root)return
   if(event.key==='Escape'){
     event.preventDefault()
     close()
   }else if(event.key==='Tab'){
     const controls=[...root.querySelectorAll('button,input,select,textarea,a[href],[tabindex],video[controls]')]
       .filter(el=>!el.disabled&&el.tabIndex>=0&&!el.closest('[inert]')&&el.getClientRects().length)
     const first=controls[0]||root,last=controls.at(-1)||root
     const active=document.activeElement
     if(!controls.includes(active)||active===(event.shiftKey?first:last)){
       event.preventDefault()
       ;(event.shiftKey?last:first).focus({preventScroll:true})
     }
   }
 }
 onMounted(()=>{
   panel.value.querySelector('.close').focus({preventScroll:true})
   document.addEventListener('keydown',keyboard)
 })
 onUnmounted(()=>{
   document.removeEventListener('keydown',keyboard)
   if(origin?.isConnected)origin.focus({preventScroll:true})
 })
 const index=ref(0),preview=ref(null),broken=ref(false)
 const slides=computed(()=>props.post.media?.length?props.post.media:props.post.imageUrl?[{type:'IMAGE',url:props.post.imageUrl}]:[])
 const current=computed(()=>slides.value[index.value])
 function step(delta){
   const count=slides.value.length
   if(count<2)return
   index.value=(index.value+count+delta)%count
   broken.value=false
 }
 return{close,panel,sending,fetching,failure,delivered,reloadRooms:target.list,chooseRoom:target.choose,slides,current,index,step,broken,preview,author,editing,sharing,conversations,chosen,relation,busy,error,notice,follow,shareOptions,share,remove,report,emit}
},template:`<div class="overlay reader-overlay" @click.self="close"><section ref="panel" tabindex="-1" class="paper detail post-reader" :class="{'reader-split':current&&!editing,'reader-open':!editing}"  role="dialog" aria-modal="true" :aria-label="post.title"><button class="close" :disabled="sending" @click="close" aria-label="关闭印记">×</button><template v-if="editing"><post-editor :post="post" @saved="emit('updated');emit('close')" @cancel="editing=false"/></template><template v-else>
  <section v-if="current" class="reader-gallery" aria-label="印记相册" tabindex="0" @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)">
    <div v-if="broken" class="reader-broken">媒体加载失败 <button @click="broken=false">重试</button></div>
    <video v-else-if="current.type==='VIDEO'" :key="index" :src="$mediaSrc(current.url)" controls preload="metadata" @error="broken=true" @keydown.left.stop @keydown.right.stop></video>
    <button v-else class="reader-zoom" aria-label="放大查看原图" @click="preview.showModal()">
      <img :key="index" :src="$mediaSrc(current.url)" :alt="post.title+' · 第 '+(index+1)+' 张'" @error="broken=true">
    </button>
    <nav v-if="slides.length>1" class="reader-pager" aria-label="切换媒体">
      <button aria-label="上一张" @click="step(-1)">‹</button>
      <span aria-live="polite">{{index+1}} / {{slides.length}}</span>
      <button aria-label="下一张" @click="step(1)">›</button>
    </nav>
    <dialog v-if="current.type!=='VIDEO'" ref="preview" class="reader-full" aria-label="图片预览" @click="preview.close()" @keydown.stop>
      <button aria-label="关闭预览">×</button>
      <img :src="$mediaSrc(current.url)" :alt="post.title">
    </dialog>
  </section>
  <div class="reader-copy">
  <div class="post-reader-author person-link" role="button" tabindex="0" @click="$person(author())" @keydown.enter="$person(author())"><img v-if="post.author?.avatarUrl" :src="$mediaSrc(post.author.avatarUrl)" alt=""><span v-else class="post-reader-initial">{{(post.author?.nickname||'光').slice(0,1)}}</span><div><strong>{{post.author?.nickname||'校园同学'}}</strong><small>{{post.createdAt}} · {{post.campusLocation||'校园时光'}}</small></div><button v-if="post.author?.id!==user?.id" :disabled="busy||sending" @keydown.stop @click.stop="follow">{{relation.following?'已关注':'＋ 关注'}}</button></div><h2>{{post.title}}</h2><div class="post-reader-tags"><span v-if="post.mood">{{post.mood}}</span><span v-for="t in post.tags" :key="t.id"># {{t.name}}</span><span v-if="post.visibility&&post.visibility!=='PUBLIC'">{{post.visibility==='PRIVATE'?'仅自己':'关系可见'}}</span></div><p v-if="post.content" class="prose">{{post.content}}</p><div class="post-reader-tools" :inert="sending"><button :disabled="busy" @click="shareOptions">{{sharing?'取消分享':'↗ 分享'}}</button><button v-if="post.canEdit" @click="editing=true">✎ 编辑</button><button v-if="post.canDelete" :disabled="busy" @click="remove">删除印记</button><template v-if="post.author?.id!==user?.id"><button :disabled="busy" @click="$person(author())">查看资料</button><button :disabled="busy" @click="emit('direct',post.author)">{{relation.friend?'发消息':'✉ 私聊'}}</button><button :disabled="busy" @click="report">举报</button></template></div><form v-if="sharing" class="compose" @submit.prevent="share"><select aria-label="选择收件人" :disabled="busy||sending||fetching" :value="chosen" @change="chooseRoom($event.target.value)"><option value="">{{fetching?'加载中…':conversations.length?'选择好友或群聊':failure?'会话加载失败':'暂无可分享的会话'}}</option><option v-for="c in conversations" :key="c.id" :value="String(c.id)">{{c.label}}</option></select><button class="primary" :disabled="busy||sending||!chosen">{{sending?'发送中…':failure?'重试发送':'发送印记卡片'}}</button></form>
  <p v-if="sharing&&failure" class="error" role="alert">{{failure}} <button v-if="!conversations.length" @click="reloadRooms">重新加载</button></p><p v-if="error" class="error" role="alert">{{error}}</p><p v-if="notice" class="notice" role="status">{{notice}}</p><post-actions :open-comments="true" :post-id="String(post.id)"/></div></template></section></div>`}
