<script setup>
import { nextTick, ref, watch } from 'vue'
import { askAgent, getAgentDailyBrief } from '../api/admin.js'

const props = defineProps({ open: { type: Boolean, default: false } })
const emit = defineEmits(['close'])
const brief = ref(null)
const question = ref('')
const answer = ref('')
const error = ref('')
const loading = ref(false)
const input = ref(null)

function briefText(value) {
  if (!value) return ''
  if (typeof value === 'string') return value
  return value.summary || value.brief || value.content || JSON.stringify(value, null, 2)
}

async function loadBrief() {
  loading.value = true; error.value = ''
  try { brief.value = await getAgentDailyBrief() }
  catch (err) { error.value = err.message }
  finally { loading.value = false }
}

async function submit() {
  const text = question.value.trim()
  if (!text) return
  loading.value = true; error.value = ''; answer.value = ''
  try {
    const result = await askAgent(text)
    answer.value = briefText(result)
  } catch (err) { error.value = err.message }
  finally { loading.value = false }
}

watch(() => props.open, async (open) => {
  if (!open) return
  if (!brief.value) await loadBrief()
  await nextTick(); input.value?.focus()
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="drawer-layer" @click.self="emit('close')">
      <aside class="agent-drawer" role="dialog" aria-modal="true" aria-label="AI 运营助手">
        <header><div><span class="eyebrow">Moment Sync Copilot</span><h2>✨ AI 运营助手</h2><p>查看今日运营摘要，或用自然语言查询治理数据。</p></div><button class="drawer-close" type="button" aria-label="关闭" @click="emit('close')">×</button></header>
        <section class="agent-brief"><div class="agent-brief__heading"><h3>今日运营手账</h3><button class="text-button" type="button" :disabled="loading" @click="loadBrief">刷新</button></div><p v-if="loading && !brief">正在整理今日数据…</p><pre v-else-if="brief">{{ briefText(brief) }}</pre><p v-else class="muted-copy">后端日报接口就绪后，这里会展示活跃、举报与校园风物摘要。</p></section>
        <form class="agent-query" @submit.prevent="submit"><label for="agent-question">问问运营助手</label><textarea id="agent-question" ref="input" v-model="question" rows="4" placeholder="例如：今天举报最多的是哪类内容？" /><button class="primary-button" type="submit" :disabled="loading || !question.trim()">{{ loading ? '分析中…' : '发送问题' }}</button></form>
        <p v-if="error" class="notice notice--danger" role="alert">{{ error }}</p>
        <div v-if="answer" class="agent-answer"><strong>助手建议</strong><p>{{ answer }}</p></div>
      </aside>
    </div>
  </Teleport>
</template>
