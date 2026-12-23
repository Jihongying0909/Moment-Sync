<script setup>
import { onMounted, ref } from 'vue'
import { getReportAiSuggestion, getReports, resolveReport } from '../api/admin.js'
import { mediaSrc } from '../api/media.js'
import FeedbackState from '../components/FeedbackState.vue'

function targetImages(row){const list=[];if(Array.isArray(row?.targetImageUrls))list.push(...row.targetImageUrls);if(Array.isArray(row?.imageUrls))list.push(...row.imageUrls);if(Array.isArray(row?.images))list.push(...row.images);if(row?.targetImageUrl)list.push(row.targetImageUrl);if(row?.imageUrl)list.push(row.imageUrl);return [...new Set(list.filter(Boolean))]}

const rows=ref([]),status=ref('PENDING'),error=ref(''),loading=ref(false)
const suggesting=ref(''),actionError=ref('')
async function load(){loading.value=true;error.value='';try{const d=await getReports({status:status.value});rows.value=d.items||d||[]}catch(e){error.value=e.message}finally{loading.value=false}}
async function act(row,action){if(!confirm(`确认${action==='REJECT'?'驳回':'处理'}该举报？`))return;try{await resolveReport(row.id,action);await load()}catch(e){actionError.value=e.message}}
async function suggest(row){suggesting.value=String(row.id);actionError.value='';try{const data=await getReportAiSuggestion(row.id);row.aiSuggestion=data?.suggestion||data?.recommendation||data?.content||JSON.stringify(data);row.aiRisk=data?.riskLevel||data?.risk||''}catch(e){actionError.value=`AI 建议暂不可用：${e.message}`}finally{suggesting.value=''}}
onMounted(load)
</script>
<template>
  <section>
    <div class="section-heading"><div><h2>举报审核工作台</h2><p>查看被举报原文，并完成下架、删评或驳回闭环</p></div><select v-model="status" class="paper-select" @change="load"><option value="PENDING">待处理</option><option value="RESOLVED">已处理</option><option value="REJECTED">已驳回</option></select></div>
    <p v-if="actionError" class="notice notice--warning">{{actionError}}</p>
    <FeedbackState v-if="error" title="举报加载失败" :description="error" action-label="重试" @action="load"/>
    <div v-else class="report-list">
      <article v-for="row in rows" :key="row.id" class="content-card report-card">
        <div><span class="status-badge status-badge--danger">{{row.reason||'内容举报'}}</span><h3>{{row.targetTitle||row.targetType||'被举报内容'}}</h3><blockquote>{{row.targetContent||row.description||(targetImages(row).length?'[图片评论]':'暂无内容摘要')}}</blockquote><div v-if="targetImages(row).length" class="comment-thumbs"><a v-for="(url,idx) in targetImages(row)" :key="idx" :href="mediaSrc(url)" target="_blank" rel="noopener"><img class="postcard-thumb comment-thumb" :src="mediaSrc(url)" alt="被举报图片" /></a></div><p>举报人：{{row.reporterNickname||'匿名'}} · {{row.createdAt||''}}</p><div v-if="row.aiSuggestion" class="ai-suggestion"><strong>AI 建议 <span v-if="row.aiRisk">· {{row.aiRisk}}</span></strong><p>{{row.aiSuggestion}}</p></div></div>
        <div class="report-card__actions"><button class="secondary-button" :disabled="suggesting===String(row.id)" @click="suggest(row)">{{suggesting===String(row.id)?'分析中…':'✨ AI 处理建议'}}</button><template v-if="row.status==='PENDING'||status==='PENDING'"><button class="danger-button" @click="act(row,row.targetType==='COMMENT'?'DELETE_COMMENT':'OFFLINE')">确认违规</button><button class="secondary-button" @click="act(row,'REJECT')">驳回</button></template></div>
      </article>
      <div v-if="!loading&&!rows.length" class="table-message">当前没有待处理举报，治理手账很干净。</div>
    </div>
  </section>
</template>
