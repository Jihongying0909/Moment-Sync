<script setup>
import { onMounted, ref } from 'vue'
import { getReports, resolveReport } from '../api/admin.js'
import FeedbackState from '../components/FeedbackState.vue'
const rows=ref([]),status=ref('PENDING'),error=ref(''),loading=ref(false)
async function load(){loading.value=true;error.value='';try{const d=await getReports({status:status.value});rows.value=d.items||d||[]}catch(e){error.value=e.message}finally{loading.value=false}}
async function act(row,action){if(!confirm(`确认${action==='REJECT'?'驳回':'处理'}该举报？`))return;await resolveReport(row.id,action);load()}
onMounted(load)
</script>
<template><section><div class="section-heading"><div><h2>举报审核工作台</h2><p>查看被举报原文，并完成下架、删评或驳回闭环</p></div><select v-model="status" class="paper-select" @change="load"><option value="PENDING">待处理</option><option value="RESOLVED">已处理</option><option value="REJECTED">已驳回</option></select></div><FeedbackState v-if="error" title="举报加载失败" :description="error" action-label="重试" @action="load"/><div v-else class="report-list"><article v-for="row in rows" :key="row.id" class="content-card report-card"><div><span class="status-badge status-badge--danger">{{row.reason||'内容举报'}}</span><h3>{{row.targetTitle||row.targetType||'被举报内容'}}</h3><blockquote>{{row.targetContent||row.description||'暂无内容摘要'}}</blockquote><p>举报人：{{row.reporterNickname||'匿名'}} · {{row.createdAt||''}}</p></div><div v-if="row.status==='PENDING'||status==='PENDING'" class="report-card__actions"><button class="danger-button" @click="act(row,row.targetType==='COMMENT'?'DELETE_COMMENT':'OFFLINE')">确认违规</button><button class="secondary-button" @click="act(row,'REJECT')">驳回</button></div></article><div v-if="!loading&&!rows.length" class="table-message">当前没有待处理举报，治理手账很干净。</div></div></section></template>
