<script setup>
import { computed, onMounted, ref } from 'vue'
import { getDashboard, getStatistics } from '../api/admin.js'
import ChartPanel from '../components/ChartPanel.vue'
import FeedbackState from '../components/FeedbackState.vue'
import StatCard from '../components/StatCard.vue'
const data = ref(null), loading = ref(true), error = ref('')
const refreshedAt=ref('')
const colors = ['#407460','#ce8349','#c67370','#5d8ca1','#9b8aa7','#c79662']
const base = { color: colors, textStyle:{fontFamily:'PingFang SC,Microsoft YaHei',color:'#4d5146'}, tooltip:{trigger:'axis'}, grid:{left:42,right:20,top:28,bottom:34}, xAxis:{axisLine:{lineStyle:{color:'#9aa08f'}}}, yAxis:{axisLine:{show:false},splitLine:{lineStyle:{type:'dashed',color:'#d8decf'}}} }
const lineOption = computed(() => ({...base,legend:{top:0,right:4,icon:'circle'},grid:{...base.grid,top:48},xAxis:{...base.xAxis,axisLabel:{hideOverlap:true},type:'category',data:data.value?.trend?.map(x=>String(x.date).slice(-5))||[]},yAxis:{...base.yAxis,type:'value'},series:[{name:'发布',type:'line',smooth:true,data:data.value?.trend?.map(x=>x.posts)||[],areaStyle:{opacity:.12}},{name:'互动',type:'line',smooth:true,data:data.value?.trend?.map(x=>x.interactions)||[]}]}))
const pie = (key) => computed(() => ({color:colors,tooltip:{trigger:'item',confine:true},legend:{bottom:0,type:'scroll'},series:[{type:'pie',center:['50%','43%'],radius:['40%','63%'],avoidLabelOverlap:true,itemStyle:{borderColor:'#fffdf6',borderWidth:3},label:{color:'#4d5146'},data:(data.value?.[key]||[]).map(x=>({name:x.name,value:x.value}))}]}))
const bar = (key) => computed(() => ({...base,grid:{...base.grid,left:96},xAxis:{...base.xAxis,type:'value',minInterval:1},yAxis:{...base.yAxis,type:'category',axisLabel:{width:86,overflow:'truncate'},data:(data.value?.[key]||[]).map(x=>x.name)},series:[{type:'bar',barMaxWidth:22,data:(data.value?.[key]||[]).map(x=>x.value),itemStyle:{borderRadius:[0,8,8,0]}}]}))
const mediaOption=pie('mediaDistribution'), moodOption=pie('moodDistribution'), topicOption=bar('popularTopics'), circleOption=bar('activeCircles'), reportOption=bar('reportStats')
async function load(){loading.value=true;error.value='';try{const [dashboard,stats]=await Promise.all([getDashboard(),getStatistics()]);data.value={...stats,...dashboard};refreshedAt.value=new Date().toLocaleTimeString('zh-CN',{hour12:false})}catch(e){error.value=e.message}finally{loading.value=false}}
onMounted(load)
</script>
<template><section><div class="section-heading"><div><span class="eyebrow">Moment Sync / 今日手账</span><h2>平台数据概览</h2><p>查看发布、互动与审核进度<span v-if="refreshedAt"> · 更新于 {{refreshedAt}}</span></p></div><button class="secondary-button" :disabled="loading" @click="load">{{loading?'更新中…':'刷新数据'}}</button></div><nav class="quick-audit" aria-label="管理快捷入口">
<RouterLink to="/reports">待处理举报 {{data?.pendingReportCount??'—'}}　›</RouterLink>
<RouterLink to="/scenery">维护校园风物　›</RouterLink>
<RouterLink to="/security">敏感词与操作日志　›</RouterLink>
</nav><div v-if="loading" class="stat-grid stat-grid--four" aria-busy="true"><StatCard v-for="i in 4" :key="i" label="正在整理" value="—" /></div><FeedbackState v-else-if="error" title="数据大屏加载失败" :description="error" action-label="重新加载" @action="load"/><template v-else><div class="stat-grid stat-grid--four"><StatCard label="用户总数" :value="data.userCount||0"/><StatCard label="今日活跃" :value="data.activeToday||0" tone="green"/><StatCard label="印记总数" :value="data.postCount||0" tone="violet"/><RouterLink class="review-link" to="/reports" aria-label="打开举报审核"><StatCard label="待处理举报 ↗" :value="data.pendingReportCount||0" :tone="data.pendingReportCount?'amber':'green'"/></RouterLink></div><div class="dashboard-grid"><ChartPanel class="chart-panel--wide" title="近 7 日发布与互动" subtitle="记录校园内容热度的变化" :option="lineOption"/><ChartPanel title="媒体类型" subtitle="图文与视频占比" :option="mediaOption"/><ChartPanel title="热门话题与标签" subtitle="近期讨论焦点" :option="topicOption"/><ChartPanel title="圈子活跃榜" subtitle="按互动量排序" :option="circleOption"/><ChartPanel title="全站心情分布" subtitle="校园情绪切片" :option="moodOption"/><ChartPanel title="举报处理统计" subtitle="治理工作闭环" :option="reportOption"/></div></template></section></template>

<style scoped>
.quick-audit{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:20px}
.quick-audit a{padding:9px 15px;color:#355843;background:#eff4e9;border:1px solid #d4dfce;border-radius:12px;font-size:14px;text-decoration:none}
.quick-audit a:hover,.quick-audit a:focus-visible{color:#fff;background:#406451}
</style>