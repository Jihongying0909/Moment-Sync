<script setup>
import { computed, onMounted, ref } from 'vue'
import { getDashboard, getStatistics } from '../api/admin.js'
import ChartPanel from '../components/ChartPanel.vue'
import FeedbackState from '../components/FeedbackState.vue'
import StatCard from '../components/StatCard.vue'
const data = ref(null), loading = ref(true), error = ref('')
const colors = ['#8eab76','#dfc062','#d48972','#8ba9a6','#9b8aa7','#c79662']
const base = { color: colors, textStyle:{fontFamily:'PingFang SC,Microsoft YaHei',color:'#4d5146'}, tooltip:{trigger:'axis'}, grid:{left:42,right:20,top:28,bottom:34}, xAxis:{axisLine:{lineStyle:{color:'#9aa08f'}}}, yAxis:{axisLine:{show:false},splitLine:{lineStyle:{type:'dashed',color:'#d8decf'}}} }
const lineOption = computed(() => ({...base,xAxis:{...base.xAxis,type:'category',data:data.value?.trend?.map(x=>x.date)||[]},yAxis:{...base.yAxis,type:'value'},series:[{name:'发布',type:'line',smooth:true,data:data.value?.trend?.map(x=>x.posts)||[],areaStyle:{opacity:.12}},{name:'互动',type:'line',smooth:true,data:data.value?.trend?.map(x=>x.interactions)||[]}]}))
const pie = (key) => computed(() => ({color:colors,tooltip:{trigger:'item'},legend:{bottom:0},series:[{type:'pie',radius:['38%','67%'],itemStyle:{borderColor:'#fffdf6',borderWidth:3},label:{color:'#4d5146'},data:(data.value?.[key]||[]).map(x=>({name:x.name,value:x.value}))}]}))
const bar = (key) => computed(() => ({...base,xAxis:{...base.xAxis,type:'value'},yAxis:{...base.yAxis,type:'category',data:(data.value?.[key]||[]).map(x=>x.name)},series:[{type:'bar',data:(data.value?.[key]||[]).map(x=>x.value),itemStyle:{borderRadius:[0,8,8,0]}}]}))
const mediaOption=pie('mediaDistribution'), moodOption=pie('moodDistribution'), topicOption=bar('popularTopics'), circleOption=bar('activeCircles'), reportOption=bar('reportStats')
async function load(){loading.value=true;error.value='';try{const [dashboard,stats]=await Promise.all([getDashboard(),getStatistics()]);data.value={...stats,...dashboard}}catch(e){error.value=e.message}finally{loading.value=false}}
onMounted(load)
</script>
<template><section><div class="section-heading"><div><span class="eyebrow">Moment Sync / 今日手账</span><h2>平台数据概览</h2><p>从真实数据观察校园记录、互动与治理状态</p></div><button class="secondary-button" :disabled="loading" @click="load">刷新数据</button></div><div v-if="loading" class="stat-grid"><StatCard v-for="i in 4" :key="i" label="正在整理" value="—" /></div><FeedbackState v-else-if="error" title="数据大屏加载失败" :description="error" action-label="重新加载" @action="load"/><template v-else><div class="stat-grid stat-grid--four"><StatCard label="用户总数" :value="data.userCount||0"/><StatCard label="今日活跃" :value="data.activeToday||0" tone="green"/><StatCard label="印记总数" :value="data.postCount||0" tone="violet"/><StatCard label="待处理举报" :value="data.pendingReportCount||0" tone="green"/></div><div class="dashboard-grid"><ChartPanel class="chart-panel--wide" title="近 7 日发布与互动" subtitle="记录校园内容热度的变化" :option="lineOption"/><ChartPanel title="媒体类型" subtitle="图文与视频占比" :option="mediaOption"/><ChartPanel title="热门话题与标签" subtitle="近期讨论焦点" :option="topicOption"/><ChartPanel title="圈子活跃榜" subtitle="按互动量排序" :option="circleOption"/><ChartPanel title="全站心情分布" subtitle="校园情绪切片" :option="moodOption"/><ChartPanel title="举报处理统计" subtitle="治理工作闭环" :option="reportOption"/></div></template></section></template>
