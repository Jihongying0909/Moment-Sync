<script setup>
import { onMounted, reactive, ref } from 'vue'
import { deleteComment, getComments } from '../api/admin.js'
import { mediaSrc } from '../api/media.js'
import FeedbackState from '../components/FeedbackState.vue'
const rows=ref([]),loading=ref(false),error=ref(''),filters=reactive({keyword:'',page:1,pageSize:20})
function commentImages(row){const list=[];if(Array.isArray(row?.imageUrls))list.push(...row.imageUrls);if(Array.isArray(row?.images))list.push(...row.images);if(row?.imageUrl)list.push(row.imageUrl);return [...new Set(list.filter(Boolean))]}
async function load(){loading.value=true;error.value='';try{const d=await getComments(filters);rows.value=d.items||d||[]}catch(e){error.value=e.message}finally{loading.value=false}}
async function remove(row){if(!confirm('确认删除这条评论？操作会写入审计日志。'))return;await deleteComment(row.id);load()}
onMounted(load)
</script>
<template><section><div class="section-heading"><div><h2>评论治理</h2><p>检索并处理违规留言，保留每次管理操作的审计痕迹</p></div></div><form class="filter-bar" @submit.prevent="load"><input v-model.trim="filters.keyword" placeholder="搜索评论、作者或印记"/><button class="primary-button">查询</button></form><FeedbackState v-if="error" title="评论加载失败" :description="error" action-label="重试" @action="load"/><div v-else class="table-card"><div class="table-scroll"><table><thead><tr><th>评论内容</th><th>作者</th><th>所属印记</th><th>发布时间</th><th>操作</th></tr></thead><tbody><tr v-for="row in rows" :key="row.id"><td class="post-cell"><p v-if="row.content">{{row.content}}</p><p v-else-if="commentImages(row).length" class="muted">[图片评论]</p><p v-else class="muted">—</p><div v-if="commentImages(row).length" class="comment-thumbs"><a v-for="(url,idx) in commentImages(row)" :key="idx" :href="mediaSrc(url)" target="_blank" rel="noopener"><img class="postcard-thumb comment-thumb" :src="mediaSrc(url)" alt="评论图片" /></a></div></td><td>{{row.author?.nickname||row.authorName||'—'}}</td><td>{{row.postTitle||row.postId||'—'}}</td><td>{{row.createdAt||'—'}}</td><td><button class="table-link table-link--danger" @click="remove(row)">删除</button></td></tr><tr v-if="!loading&&!rows.length"><td colspan="5" class="table-message">暂时没有匹配的评论</td></tr></tbody></table></div></div></section></template>
