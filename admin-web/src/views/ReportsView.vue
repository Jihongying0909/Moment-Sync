<script setup>
import { computed, onMounted, ref } from 'vue'
import { getReportAiSuggestion, getReports, resolveReport } from '../api/admin.js'
import { mediaSrc } from '../api/media.js'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackState from '../components/FeedbackState.vue'
import PostDetailModal from '../components/PostDetailModal.vue'
import UserDetailModal from '../components/UserDetailModal.vue'

function targetImages(row){const list=[];if(Array.isArray(row?.targetImageUrls))list.push(...row.targetImageUrls);if(Array.isArray(row?.imageUrls))list.push(...row.imageUrls);if(Array.isArray(row?.images))list.push(...row.images);if(row?.targetImageUrl)list.push(row.targetImageUrl);if(row?.imageUrl)list.push(row.imageUrl);return [...new Set(list.filter(Boolean))]}

const rows=ref([]),status=ref('PENDING'),error=ref(''),loading=ref(false)
const suggesting=ref(''),actionError=ref(''),toast=ref(''),pendingReport=ref(null),acting=ref(false)
const viewingPostId=ref(''),viewingUserId=ref('')

function openPostModal(id){viewingUserId.value='';viewingPostId.value=String(id)}
function openUserModal(id){viewingPostId.value='';viewingUserId.value=String(id)}

async function load(){loading.value=true;error.value='';try{const d=await getReports({status:status.value});rows.value=d.items||d||[]}catch(e){error.value=e.message}finally{loading.value=false}}
function askAct(row,action){pendingReport.value={row,action}}

const dialogConfig=computed(()=>{
  if(!pendingReport.value)return {open:false,title:'',message:'',confirmText:'确认',tone:'danger'}
  const {row,action}=pendingReport.value
  const label=row?.targetTitle||row?.targetContent?.slice(0,24)||'该被举报内容'
  if(action==='REJECT'){
    return {
      open:true,
      title:'确认驳回举报',
      message:`驳回针对“${label}”的举报后，原内容将继续保持正常展示。`,
      confirmText:'确认驳回',
      tone:'primary'
    }
  }
  return {
    open:true,
    title:action==='DELETE_COMMENT'?'确认删除违规评论':'确认下架违规内容',
    message:`确认“${label}”存在违规并立即执行${action==='DELETE_COMMENT'?'评论删除':'内容下架'}？操作将记录到管理员审计日志。`,
    confirmText:action==='DELETE_COMMENT'?'确认删除':'确认下架',
    tone:'danger'
  }
})

async function executeConfirmed(){
  if(!pendingReport.value)return
  const {row,action}=pendingReport.value
  acting.value=true;actionError.value='';toast.value=''
  try{
    await resolveReport(row.id,action)
    toast.value=action==='REJECT'?'举报已驳回':'违规举报已处置完成'
    pendingReport.value=null
    await load()
  }catch(e){
    actionError.value=e.message
    pendingReport.value=null
  }finally{
    acting.value=false
  }
}

async function suggest(row){suggesting.value=String(row.id);actionError.value='';try{const data=await getReportAiSuggestion(row.id);row.aiSuggestion=data?.suggestion||data?.recommendation||data?.content||JSON.stringify(data);row.aiRisk=data?.riskLevel||data?.risk||''}catch(e){actionError.value=`AI 建议暂不可用：${e.message}`}finally{suggesting.value=''}}
onMounted(load)
</script>
<template>
  <section>
    <div class="section-heading"><div><h2>举报审核工作台</h2><p>查看被举报原文，并完成下架、删评或驳回闭环</p></div><select v-model="status" class="paper-select" @change="load"><option value="PENDING">待处理</option><option value="RESOLVED">已处理</option><option value="REJECTED">已驳回</option></select></div>
    <p v-if="toast" class="notice notice--success">{{toast}}</p>
    <p v-if="actionError" class="notice notice--warning">{{actionError}}</p>
    <FeedbackState v-if="error" title="举报加载失败" :description="error" action-label="重试" @action="load"/>
    <div v-else class="report-list">
      <article v-for="row in rows" :key="row.id" class="content-card report-card">
        <div>
          <span class="status-badge status-badge--danger">{{row.reason||'内容举报'}}</span>
          <h3>{{row.targetTitle||row.targetType||'被举报内容'}}</h3>
          <blockquote>{{row.targetContent||row.description||(targetImages(row).length?'[图片评论]':'暂无内容摘要')}}</blockquote>
          <div v-if="targetImages(row).length" class="comment-thumbs"><a v-for="(url,idx) in targetImages(row)" :key="idx" :href="mediaSrc(url)" target="_blank" rel="noopener"><img class="postcard-thumb comment-thumb" :src="mediaSrc(url)" alt="被举报图片" /></a></div>
          <p>
            举报人：{{row.reporterNickname||'匿名'}} · {{row.createdAt||''}}
            <button v-if="row.targetType==='POST'&&row.targetId" type="button" class="table-link" style="margin-left:10px" @click="openPostModal(row.targetId)">
              查看原印记详情
            </button>
          </p>
          <div v-if="row.aiSuggestion" class="ai-suggestion"><strong>AI 建议 <span v-if="row.aiRisk">· {{row.aiRisk}}</span></strong><p>{{row.aiSuggestion}}</p></div>
        </div>
        <div class="report-card__actions">
          <button class="secondary-button" type="button" :disabled="suggesting===String(row.id)" @click="suggest(row)">{{suggesting===String(row.id)?'分析中…':'✨ AI 处理建议'}}</button>
          <template v-if="row.status==='PENDING'||status==='PENDING'">
            <button class="danger-button" type="button" @click="askAct(row,row.targetType==='COMMENT'?'DELETE_COMMENT':'OFFLINE')">确认违规</button>
            <button class="secondary-button" type="button" @click="askAct(row,'REJECT')">驳回</button>
          </template>
        </div>
      </article>
      <div v-if="!loading&&!rows.length" class="table-message">当前没有待处理举报，治理手账很干净。</div>
    </div>

    <PostDetailModal
      :post-id="viewingPostId"
      @close="viewingPostId = ''"
      @changed="load"
      @open-user="openUserModal"
    />
    <UserDetailModal
      :user-id="viewingUserId"
      @close="viewingUserId = ''"
      @changed="load"
      @open-post="openPostModal"
    />
    <ConfirmDialog
      :open="dialogConfig.open"
      :title="dialogConfig.title"
      :message="dialogConfig.message"
      :confirm-text="dialogConfig.confirmText"
      :tone="dialogConfig.tone"
      :busy="acting"
      @cancel="pendingReport=null"
      @confirm="executeConfirmed"
    />
  </section>
</template>
