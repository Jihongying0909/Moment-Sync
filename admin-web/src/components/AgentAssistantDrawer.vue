<script setup>
import { nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { askAgent, getAgentDailyBrief } from '../api/admin.js'

const props = defineProps({ open: { type: Boolean, default: false } })
const emit = defineEmits(['close'])
const router = useRouter()

const TOOL_LABELS = {
  get_dashboard_overview: '大屏数据',
  list_reports: '举报明细',
  search_posts: '印记检索',
  search_comments: '评论检索',
  list_audit_logs: '审计日志',
  list_sensitive_words: '敏感词库',
}

const QUICK_PROMPTS = [
  '近 7 天活跃与发帖趋势如何？',
  '待处理举报有哪些具体内容？',
  '最热门的话题和圈子有哪些？',
  '最近管理员做了哪些操作？',
]

const brief = ref(null)
const briefLoading = ref(false)
const briefError = ref('')

const question = ref('')
const messages = ref([])
const queryLoading = ref(false)
const queryError = ref('')
const input = ref(null)
const logEl = ref(null)

function briefText(value) {
  if (!value) return ''
  if (typeof value === 'string') return value
  return value.summary || value.brief || value.content || JSON.stringify(value, null, 2)
}

function sourceLabel(source) {
  if (source === 'LLM') return 'AI 生成'
  if (source === 'FALLBACK') return '规则兜底'
  return ''
}

function formatTools(tools) {
  if (!Array.isArray(tools) || !tools.length) return ''
  return tools.map((t) => TOOL_LABELS[t] || t).join('、')
}

async function scrollBottom() {
  await nextTick()
  if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight
}

async function loadBrief(force = false) {
  briefLoading.value = true
  briefError.value = ''
  try {
    brief.value = await getAgentDailyBrief(force)
  } catch (err) {
    briefError.value = err.message
  } finally {
    briefLoading.value = false
  }
}

async function submit(preset = '') {
  const text = (preset || question.value).trim()
  if (!text || queryLoading.value) return
  const history = messages.value.slice(-6).map((m) => ({
    role: m.role,
    content: String(m.content || '').slice(0, 900),
  }))
  messages.value.push({ role: 'user', content: text })
  if (!preset) question.value = ''
  queryLoading.value = true
  queryError.value = ''
  await scrollBottom()
  try {
    const result = await askAgent(text, history)
    messages.value.push({
      role: 'assistant',
      content: briefText(result),
      source: result?.source || '',
      toolsUsed: Array.isArray(result?.toolsUsed) ? result.toolsUsed : [],
      links: Array.isArray(result?.links) ? result.links : [],
    })
  } catch (err) {
    queryError.value = err.message
    messages.value.pop()
    if (!preset) question.value = text
  } finally {
    queryLoading.value = false
    await scrollBottom()
  }
}

function clearMessages() {
  messages.value = []
  queryError.value = ''
}

function handleKeydown(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    submit()
  }
}

function navigate(path) {
  if (!path) return
  emit('close')
  router.push(path)
}

watch(() => props.open, async (open) => {
  if (!open) return
  if (!brief.value && !briefLoading.value) loadBrief()
  await nextTick()
  input.value?.focus()
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="drawer-layer" @click.self="emit('close')">
      <aside class="agent-drawer" role="dialog" aria-modal="true" aria-label="AI 运营助手">
        <header>
          <div>
            <span class="eyebrow">Moment Sync Copilot</span>
            <h2>✨ AI 运营助手</h2>
            <p>可自动查询大屏指标、举报明细、帖子/评论与审计日志（只读辅助）。</p>
          </div>
          <button class="drawer-close" type="button" aria-label="关闭" @click="emit('close')">×</button>
        </header>

        <section class="agent-brief">
          <div class="agent-brief__heading">
            <div class="agent-brief__title">
              <h3>今日运营手账</h3>
              <span v-if="brief?.source" class="agent-source-badge" :class="{ 'is-fallback': brief.source === 'FALLBACK' }">
                {{ sourceLabel(brief.source) }}
              </span>
            </div>
            <button class="text-button" type="button" :disabled="briefLoading" @click="loadBrief(true)">
              {{ briefLoading ? '刷新中…' : '刷新' }}
            </button>
          </div>
          <p v-if="briefLoading && !brief" class="muted-copy">正在整理今日数据…</p>
          <p v-else-if="brief" class="agent-brief__text">{{ briefText(brief) }}</p>
          <p v-else class="muted-copy">点击刷新获取今日活跃、举报与校园风物摘要。</p>
          <p v-if="briefError" class="notice notice--danger" role="alert">{{ briefError }}</p>
          <small v-if="brief?.generatedAt" class="agent-brief__meta">更新于 {{ brief.generatedAt }}</small>
        </section>

        <section class="agent-chat">
          <div class="agent-chat__head">
            <h3>运营问答</h3>
            <button v-if="messages.length" class="text-button" type="button" :disabled="queryLoading" @click="clearMessages">清空对话</button>
          </div>

          <div class="agent-quick-list">
            <button
              v-for="item in QUICK_PROMPTS"
              :key="item"
              type="button"
              class="agent-quick-chip"
              :disabled="queryLoading"
              @click="submit(item)"
            >
              {{ item }}
            </button>
          </div>

          <div ref="logEl" class="agent-chat__log" role="log" aria-label="运营助手对话记录">
            <p v-if="!messages.length" class="muted-copy agent-chat__empty">直接提问，助手会自动调用只读工具查询真实数据并给出治理建议。</p>
            <article v-for="(msg, idx) in messages" :key="idx" class="agent-msg" :class="`is-${msg.role}`">
              <div class="agent-msg__meta">
                <strong>{{ msg.role === 'user' ? '管理员' : 'AI 助手' }}</strong>
                <span v-if="msg.role === 'assistant' && msg.source" class="agent-source-badge" :class="{ 'is-fallback': msg.source === 'FALLBACK' }">
                  {{ sourceLabel(msg.source) }}
                </span>
              </div>
              <p class="agent-msg__text">{{ msg.content }}</p>
              <small v-if="msg.toolsUsed?.length" class="agent-msg__tools">已查询：{{ formatTools(msg.toolsUsed) }}</small>
              <div v-if="msg.links?.length" class="agent-msg__links">
                <button
                  v-for="link in msg.links"
                  :key="link.path"
                  type="button"
                  class="agent-link-btn"
                  @click="navigate(link.path)"
                >
                  {{ link.label }} →
                </button>
              </div>
            </article>
            <p v-if="queryLoading" class="muted-copy agent-chat__thinking">正在查询运营数据并整理建议…</p>
          </div>

          <p v-if="queryError" class="notice notice--danger" role="alert">{{ queryError }}</p>

          <form class="agent-query" @submit.prevent="submit()">
            <label for="agent-question">问问运营助手</label>
            <textarea
              id="agent-question"
              ref="input"
              v-model="question"
              rows="3"
              placeholder="例如：待处理举报有哪些具体内容？（Enter 发送，Shift+Enter 换行）"
              @keydown="handleKeydown"
            />
            <button class="primary-button" type="submit" :disabled="queryLoading || !question.trim()">
              {{ queryLoading ? '分析中…' : '发送问题' }}
            </button>
          </form>
        </section>
      </aside>
    </div>
  </Teleport>
</template>
