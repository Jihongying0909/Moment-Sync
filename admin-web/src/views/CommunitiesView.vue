<script setup>
import { onMounted, ref } from 'vue'
import { getCircles, getTopics, updateCircleStatus } from '../api/admin.js'
import FeedbackState from '../components/FeedbackState.vue'
const tab=ref('circles'),circles=ref([]),topics=ref([]),error=ref(''),loading=ref(false)
async function load(){loading.value=true;error.value='';try{const [c,t]=await Promise.all([getCircles(),getTopics()]);circles.value=c.items||c||[];topics.value=t.items||t||[]}catch(e){error.value=e.message}finally{loading.value=false}}
async function toggle(row){await updateCircleStatus(row.id,row.status==='DISABLED'?'ACTIVE':'DISABLED');load()}
onMounted(load)
</script>
<template><section><div class="section-heading"><div><h2>话题与圈子</h2><p>维护校园兴趣空间、公开话题与圈主治理状态</p></div><button class="secondary-button" @click="load">刷新</button></div><div class="paper-tabs"><button :class="{active:tab==='circles'}" @click="tab='circles'">同频圈子</button><button :class="{active:tab==='topics'}" @click="tab='topics'">公开话题</button></div><FeedbackState v-if="error" title="社区数据加载失败" :description="error" action-label="重试" @action="load"/><div v-else class="card-grid"><article v-for="row in (tab==='circles'?circles:topics)" :key="row.id" class="content-card community-card"><span class="eyebrow">{{tab==='circles'?'Circle':'Topic'}}</span><h3>{{row.name||row.title}}</h3><p>{{row.description||'暂无简介'}}</p><div class="community-card__meta"><span>{{row.memberCount??row.postCount??0}} {{tab==='circles'?'位成员':'条印记'}}</span><span>{{row.ownerNickname||row.status||'正常'}}</span></div><button v-if="tab==='circles'" class="secondary-button" @click="toggle(row)">{{row.status==='DISABLED'?'恢复圈子':'暂停圈子'}}</button></article><div v-if="!loading&&!(tab==='circles'?circles:topics).length" class="table-message">暂无数据</div></div></section></template>
