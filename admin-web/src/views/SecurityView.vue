<script setup>
import { onMounted, ref } from 'vue'
import { createSensitiveWord, deleteSensitiveWord, getAuditLogs, getSensitiveWords } from '../api/admin.js'
import FeedbackState from '../components/FeedbackState.vue'
const words=ref([]),logs=ref([]),input=ref(''),error=ref('')
async function load(){error.value='';try{const [w,l]=await Promise.all([getSensitiveWords(),getAuditLogs({page:1,pageSize:30})]);words.value=w.items||w||[];logs.value=l.items||l||[]}catch(e){error.value=e.message}}
async function add(){const value=input.value.trim();if(!value)return;await createSensitiveWord(value);input.value='';load()}
async function remove(id){if(confirm('确认移除此敏感词？')){await deleteSensitiveWord(id);load()}}
onMounted(load)
</script>
<template><section><div class="section-heading"><div><h2>敏感词与审计日志</h2><p>规则在线生效，关键治理动作全程留痕</p></div></div><FeedbackState v-if="error" title="安全数据加载失败" :description="error" action-label="重试" @action="load"/><div v-else class="security-grid"><article class="content-card security-panel"><h3>动态敏感词库</h3><form class="filter-bar" @submit.prevent="add"><input v-model="input" maxlength="50" placeholder="输入新的敏感词"/><button class="primary-button">添加</button></form><div class="word-cloud"><button v-for="word in words" :key="word.id" class="word-chip" title="点击删除" @click="remove(word.id)">{{word.word||word.content}} ×</button></div></article><article class="content-card security-panel"><h3>管理员操作日志</h3><div class="audit-list"><div v-for="log in logs" :key="log.id" class="audit-item"><strong>{{log.action||log.operation}}</strong><span>{{log.adminNickname||log.adminUsername||'管理员'}} · {{log.createdAt}}</span><p>{{log.description||log.targetType||''}}</p></div><p v-if="!logs.length" class="muted">暂无审计记录</p></div></article></div></section></template>
