<script setup>
import * as echarts from 'echarts'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
const props = defineProps({ title: String, subtitle: String, option: { type: Object, required: true } })
const root = ref(null)
let chart
function render() { if (!root.value) return; chart ||= echarts.init(root.value); chart.setOption(props.option, true) }
function resize() { chart?.resize() }
onMounted(() => { render(); window.addEventListener('resize', resize) })
watch(() => props.option, render, { deep: true })
onBeforeUnmount(() => { window.removeEventListener('resize', resize); chart?.dispose() })
</script>
<template><article class="content-card chart-panel"><header><div><h3>{{ title }}</h3><p>{{ subtitle }}</p></div><span class="paper-tape" /></header><div ref="root" class="chart-canvas" role="img" :aria-label="title" /></article></template>
