<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import {
  createTopic,
  getAdminBuddies,
  getAdminBuddyDetail,
  getCircleDetail,
  getCircles,
  getTopicDetail,
  getTopics,
  updateAdminBuddyStatus,
  updateCircleStatus,
  updateTopic,
  updateTopicStatus,
} from '../api/admin.js'
import { mediaSrc } from '../api/media.js'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackState from '../components/FeedbackState.vue'
import PostDetailModal from '../components/PostDetailModal.vue'
import StatusBadge from '../components/StatusBadge.vue'
import UserDetailModal from '../components/UserDetailModal.vue'

const tab = ref('circles')
const circles = ref([])
const topics = ref([])
const buddies = ref([])
const error = ref('')
const loading = ref(false)
const toast = ref('')

const filters = reactive({ keyword: '', status: '' })

const topicOpen = ref(false)
const topicId = ref('')
const saving = ref(false)
const topicForm = reactive({ name: '', description: '' })

const pendingToggle = ref(null)
const acting = ref(false)

// In-page scrollable detail modals for Circle / Topic / Buddy Check-in
const circleModal = ref(null)
const topicModal = ref(null)
const buddyModal = ref(null)
const detailLoading = ref(false)

const viewingPostId = ref('')
const viewingUserId = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const query = {
      keyword: filters.keyword || undefined,
      status: filters.status || undefined,
      page: 1,
      pageSize: 50,
    }
    if (tab.value === 'circles') {
      const c = await getCircles(query)
      circles.value = c.items || c || []
    } else if (tab.value === 'topics') {
      const t = await getTopics(query)
      topics.value = t.items || t || []
    } else {
      const b = await getAdminBuddies(query)
      buddies.value = b.items || b || []
    }
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

function switchTab(next) {
  tab.value = next
  filters.keyword = ''
  filters.status = ''
  load()
}

function resetFilters() {
  filters.keyword = ''
  filters.status = ''
  load()
}

const currentRows = computed(() => {
  if (tab.value === 'circles') return circles.value
  if (tab.value === 'topics') return topics.value
  return buddies.value
})

async function openCircleDetail(row) {
  detailLoading.value = true
  circleModal.value = { circle: row, members: [], posts: [] }
  try {
    circleModal.value = await getCircleDetail(row.id)
  } catch (e) {
    error.value = e.message
    circleModal.value = null
  } finally {
    detailLoading.value = false
  }
}

async function openTopicDetail(row) {
  detailLoading.value = true
  topicModal.value = { topic: row, posts: [] }
  try {
    topicModal.value = await getTopicDetail(row.id)
  } catch (e) {
    error.value = e.message
    topicModal.value = null
  } finally {
    detailLoading.value = false
  }
}

async function openBuddyDetail(row) {
  detailLoading.value = true
  buddyModal.value = { buddy: row, members: [], checkins: [] }
  try {
    buddyModal.value = await getAdminBuddyDetail(row.id)
  } catch (e) {
    error.value = e.message
    buddyModal.value = null
  } finally {
    detailLoading.value = false
  }
}

function openPostModal(id) {
  viewingUserId.value = ''
  viewingPostId.value = String(id)
}
function openUserModal(id) {
  viewingPostId.value = ''
  viewingUserId.value = String(id)
}

function askToggleCircle(row) {
  if (row.status === 'DISABLED') { executeToggle('circle', row); return }
  pendingToggle.value = { kind: 'circle', row }
}
function askToggleTopic(row) {
  if (row.status === 'DISABLED') { executeToggle('topic', row); return }
  pendingToggle.value = { kind: 'topic', row }
}
function askToggleBuddy(row) {
  if (row.status === 'CLOSED') { executeToggle('buddy', row); return }
  pendingToggle.value = { kind: 'buddy', row }
}

async function executeToggle(kind, row) {
  acting.value = true
  error.value = ''
  try {
    if (kind === 'circle') {
      const next = row.status === 'DISABLED' ? 'ACTIVE' : 'DISABLED'
      await updateCircleStatus(row.id, next)
      toast.value = next === 'DISABLED' ? '圈子已暂停' : '圈子已恢复'
      if (circleModal.value?.circle?.id === String(row.id)) circleModal.value = await getCircleDetail(row.id)
    } else if (kind === 'topic') {
      const next = row.status === 'DISABLED' ? 'ACTIVE' : 'DISABLED'
      await updateTopicStatus(row.id, next)
      toast.value = next === 'DISABLED' ? '话题已停用' : '话题已启用'
      if (topicModal.value?.topic?.id === String(row.id)) topicModal.value = await getTopicDetail(row.id)
    } else {
      const next = row.status === 'CLOSED' ? 'OPEN' : 'CLOSED'
      await updateAdminBuddyStatus(row.id, next)
      toast.value = next === 'CLOSED' ? '结伴打卡项目已关闭' : '结伴打卡项目已重新开放'
      if (buddyModal.value?.buddy?.id === String(row.id)) buddyModal.value = await getAdminBuddyDetail(row.id)
    }
    pendingToggle.value = null
    await load()
  } catch (e) {
    error.value = e.message
    pendingToggle.value = null
  } finally {
    acting.value = false
  }
}

const dialogConfig = computed(() => {
  if (!pendingToggle.value) return { open: false, title: '', message: '', confirmText: '确认' }
  const { kind, row } = pendingToggle.value
  const name = row?.name || row?.title || ''
  if (kind === 'circle') {
    return {
      open: true,
      title: '确认暂停圈子',
      message: `暂停圈子“${name}”后，前台用户将暂时无法进入该圈子或关联新印记。`,
      confirmText: '确认暂停',
    }
  }
  if (kind === 'buddy') {
    return {
      open: true,
      title: '确认关闭结伴打卡',
      message: `关闭结伴打卡“${name}”后，同频广场将停止该项目的招募与新打卡。`,
      confirmText: '确认关闭',
    }
  }
  return {
    open: true,
    title: '确认停用话题',
    message: `停用话题“${name}”后，新发布的印记将无法继续选择该话题标签。`,
    confirmText: '确认停用',
  }
})

function openTopic(row = null) {
  topicId.value = row ? String(row.id) : ''
  topicForm.name = row?.name || row?.title || ''
  topicForm.description = row?.description || ''
  topicOpen.value = true
}
function closeTopic() {
  topicOpen.value = false
  topicId.value = ''
  topicForm.name = ''
  topicForm.description = ''
}
async function saveTopic() {
  saving.value = true
  try {
    const body = { name: topicForm.name.trim(), description: topicForm.description.trim() }
    if (topicId.value) await updateTopic(topicId.value, body)
    else await createTopic(body)
    toast.value = topicId.value ? '话题已更新' : '话题已创建'
    closeTopic()
    await load()
  } catch (e) {
    error.value = e.message
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <section>
    <div class="section-heading">
      <div>
        <h2>话题、圈子与打卡治理</h2>
        <p>同频圈子（长期兴趣社群）· 公开话题（全站 #标签聚合）· 结伴打卡（周期共学小队契约）</p>
      </div>
      <div class="heading-actions">
        <button v-if="tab === 'topics'" class="primary-button" type="button" @click="openTopic()">新增话题</button>
        <button class="secondary-button" type="button" @click="load">刷新</button>
      </div>
    </div>

    <p v-if="toast" class="notice notice--success">{{ toast }}</p>

    <div class="paper-tabs">
      <button type="button" :class="{ active: tab === 'circles' }" @click="switchTab('circles')">同频圈子</button>
      <button type="button" :class="{ active: tab === 'topics' }" @click="switchTab('topics')">公开话题</button>
      <button type="button" :class="{ active: tab === 'buddies' }" @click="switchTab('buddies')">结伴打卡</button>
    </div>

    <form class="filter-bar" @submit.prevent="load">
      <input
        v-model.trim="filters.keyword"
        :placeholder="
          tab === 'circles'
            ? '搜索圈子名称、简介或圈主昵称'
            : tab === 'topics'
              ? '搜索话题名称或话题简介'
              : '搜索打卡项目标题、地点或发起人昵称'
        "
      />
      <select v-model="filters.status" @change="load">
        <option value="">全部状态</option>
        <template v-if="tab === 'buddies'">
          <option value="OPEN">进行中</option>
          <option value="CLOSED">已关闭</option>
        </template>
        <template v-else>
          <option value="ACTIVE">正常启用</option>
          <option value="DISABLED">已暂停 / 停用</option>
        </template>
      </select>
      <button class="primary-button" type="submit" :disabled="loading">查询</button>
      <button v-if="filters.keyword || filters.status" class="secondary-button" type="button" @click="resetFilters">重置</button>
    </form>

    <FeedbackState v-if="error" title="社区数据加载失败" :description="error" action-label="重试" @action="load" />
    <div v-else class="card-grid">
      <article v-for="row in currentRows" :key="row.id" class="content-card community-card">
        <div class="community-card-top">
          <span class="eyebrow">
            {{ tab === 'circles' ? `CIRCLE · ${row.category || '兴趣圈子'}` : tab === 'topics' ? 'TOPIC · 公开话题' : `CHECK-IN · ${row.category || '结伴打卡'}` }}
          </span>
          <StatusBadge :value="row.status || 'ACTIVE'" />
        </div>
        <h3>{{ tab === 'topics' ? `# ${row.name || row.title}` : (row.name || row.title) }}</h3>
        <p>{{ row.description || '暂无简介' }}</p>

        <div class="community-card__meta">
          <template v-if="tab === 'circles'">
            <span>{{ row.memberCount ?? 0 }} 位成员 · {{ row.postCount ?? 0 }} 篇印记</span>
            <span>圈主：{{ row.ownerNickname || '—' }}</span>
          </template>
          <template v-else-if="tab === 'topics'">
            <span>{{ row.postCount ?? 0 }} 篇印记 · {{ row.participantCount ?? 0 }} 人参与</span>
            <span>ID {{ row.id }}</span>
          </template>
          <template v-else>
            <span>{{ row.memberCount }}/{{ row.maxMembers }} 人 · {{ row.checkinCount ?? 0 }} 次打卡</span>
            <span>发起人：{{ row.ownerNickname || '—' }}</span>
          </template>
        </div>

        <div class="community-actions">
          <template v-if="tab === 'circles'">
            <button class="secondary-button modal-compact-btn" type="button" @click="openCircleDetail(row)">查看详情</button>
            <button
              :class="[row.status === 'DISABLED' ? 'primary-button' : 'danger-button', 'modal-compact-btn']"
              type="button"
              @click="askToggleCircle(row)"
            >
              {{ row.status === 'DISABLED' ? '恢复圈子' : '暂停圈子' }}
            </button>
          </template>
          <template v-else-if="tab === 'topics'">
            <button class="secondary-button modal-compact-btn" type="button" @click="openTopicDetail(row)">查看详情</button>
            <button class="secondary-button modal-compact-btn" type="button" @click="openTopic(row)">编辑</button>
            <button
              :class="[row.status === 'DISABLED' ? 'primary-button' : 'danger-button', 'modal-compact-btn']"
              type="button"
              @click="askToggleTopic(row)"
            >
              {{ row.status === 'DISABLED' ? '启用' : '停用' }}
            </button>
          </template>
          <template v-else>
            <button class="secondary-button modal-compact-btn" type="button" @click="openBuddyDetail(row)">打卡详情</button>
            <button
              :class="[row.status === 'CLOSED' ? 'primary-button' : 'danger-button', 'modal-compact-btn']"
              type="button"
              @click="askToggleBuddy(row)"
            >
              {{ row.status === 'CLOSED' ? '重新开放' : '关闭项目' }}
            </button>
          </template>
        </div>
      </article>
      <div v-if="!loading && !currentRows.length" class="table-message" style="grid-column: 1 / -1">暂无符合条件的数据</div>
    </div>

    <!-- 1. 圈子详情弹框 -->
    <Teleport to="body">
      <div v-if="circleModal" class="dialog-layer detail-modal-layer" @click.self="circleModal = null" @keydown.esc="circleModal = null">
        <section class="dialog detail-modal-card detail-modal-card--wide" role="dialog" aria-modal="true" aria-label="圈子详情">
          <header class="detail-modal-head">
            <div>
              <span class="eyebrow">CIRCLE DETAIL · 圈子 ID {{ circleModal.circle?.id }}</span>
              <h2>{{ circleModal.circle?.name }}</h2>
            </div>
            <div class="detail-modal-head-right">
              <StatusBadge :value="circleModal.circle?.status || 'ACTIVE'" />
              <button type="button" class="drawer-close" aria-label="关闭" @click="circleModal = null">×</button>
            </div>
          </header>
          <div class="detail-modal-body">
            <FeedbackState v-if="detailLoading" title="正在加载圈子详情…" />
            <template v-else>
              <dl class="detail-meta compact-meta">
                <div><dt>所属分类</dt><dd>{{ circleModal.circle?.category || '校园同好' }}</dd></div>
                <div>
                  <dt>圈主</dt>
                  <dd>
                    <button v-if="circleModal.circle?.ownerId" type="button" class="table-link" @click="openUserModal(circleModal.circle.ownerId)">
                      {{ circleModal.circle?.ownerNickname || ('用户 #' + circleModal.circle.ownerId) }}
                    </button>
                    <span v-else>{{ circleModal.circle?.ownerNickname || '—' }}</span>
                  </dd>
                </div>
                <div><dt>成员人数</dt><dd>{{ circleModal.circle?.memberCount ?? 0 }} 人</dd></div>
                <div><dt>圈内印记</dt><dd>{{ circleModal.circle?.postCount ?? 0 }} 篇</dd></div>
                <div><dt>创建时间</dt><dd>{{ circleModal.circle?.createdAt || '—' }}</dd></div>
              </dl>
              <div class="detail-prose-box"><p class="detail-content">{{ circleModal.circle?.description || '暂无圈子简介' }}</p></div>

              <section class="modal-sub-section">
                <div class="panel-subhead"><h3>圈子成员（{{ circleModal.members?.length || 0 }}）</h3></div>
                <div class="member-chip-list">
                  <button
                    v-for="m in circleModal.members"
                    :key="m.userId"
                    type="button"
                    class="member-chip-btn"
                    @click="openUserModal(m.userId)"
                  >
                    <span class="admin-avatar-mini" style="width:26px;height:26px;font-size:12px;border-radius:50%">
                      <img v-if="m.avatarUrl" :src="mediaSrc(m.avatarUrl)" alt="" @error="$event.target.style.display='none'" />
                      <span>{{ (m.nickname || '友').slice(0, 1) }}</span>
                    </span>
                    <strong>{{ m.nickname }}</strong>
                    <small v-if="m.role === 'OWNER'">圈主</small>
                  </button>
                </div>
              </section>

              <section class="modal-sub-section">
                <div class="panel-subhead"><h3>圈内近期印记（{{ circleModal.posts?.length || 0 }}）</h3></div>
                <p v-if="!circleModal.posts?.length" class="muted-copy">该圈子内暂无印记。</p>
                <div v-else class="user-record-list">
                  <article v-for="p in circleModal.posts" :key="p.id" class="user-record-item">
                    <img v-if="p.imageUrl" class="user-record-thumb" :src="mediaSrc(p.imageUrl)" alt="" />
                    <div class="user-record-body">
                      <button type="button" class="modal-inline-title" @click="openPostModal(p.id)">
                        <strong>{{ p.pinned ? '📌 ' : '' }}{{ p.title || '无标题印记' }}</strong>
                      </button>
                      <small>{{ p.authorNickname }} · {{ p.createdAt }}</small>
                    </div>
                    <div class="user-record-badges">
                      <StatusBadge :value="p.status" />
                      <button type="button" class="table-link" @click="openPostModal(p.id)">查看印记</button>
                    </div>
                  </article>
                </div>
              </section>
            </template>
          </div>
          <footer class="detail-modal-foot">
            <div class="detail-modal-left-actions">
              <button
                v-if="circleModal.circle"
                :class="[circleModal.circle.status === 'DISABLED' ? 'primary-button' : 'danger-button', 'modal-compact-btn']"
                type="button"
                @click="askToggleCircle(circleModal.circle)"
              >
                {{ circleModal.circle.status === 'DISABLED' ? '恢复圈子' : '暂停圈子' }}
              </button>
            </div>
            <button class="secondary-button modal-compact-btn" type="button" @click="circleModal = null">关闭</button>
          </footer>
        </section>
      </div>
    </Teleport>

    <!-- 2. 话题详情弹框 -->
    <Teleport to="body">
      <div v-if="topicModal" class="dialog-layer detail-modal-layer" @click.self="topicModal = null" @keydown.esc="topicModal = null">
        <section class="dialog detail-modal-card detail-modal-card--wide" role="dialog" aria-modal="true" aria-label="话题详情">
          <header class="detail-modal-head">
            <div>
              <span class="eyebrow">TOPIC DETAIL · 话题 ID {{ topicModal.topic?.id }}</span>
              <h2># {{ topicModal.topic?.name }}</h2>
            </div>
            <div class="detail-modal-head-right">
              <StatusBadge :value="topicModal.topic?.status || 'ACTIVE'" />
              <button type="button" class="drawer-close" aria-label="关闭" @click="topicModal = null">×</button>
            </div>
          </header>
          <div class="detail-modal-body">
            <FeedbackState v-if="detailLoading" title="正在加载话题详情…" />
            <template v-else>
              <dl class="detail-meta compact-meta">
                <div><dt>关联印记数</dt><dd>{{ topicModal.topic?.postCount ?? 0 }} 篇</dd></div>
                <div><dt>参与同学数</dt><dd>{{ topicModal.topic?.participantCount ?? 0 }} 人</dd></div>
              </dl>
              <div class="detail-prose-box"><p class="detail-content">{{ topicModal.topic?.description || '暂无话题说明' }}</p></div>

              <section class="modal-sub-section">
                <div class="panel-subhead"><h3>带该话题标签的印记（{{ topicModal.posts?.length || 0 }}）</h3></div>
                <p v-if="!topicModal.posts?.length" class="muted-copy">该话题下暂无印记。</p>
                <div v-else class="user-record-list">
                  <article v-for="p in topicModal.posts" :key="p.id" class="user-record-item">
                    <img v-if="p.imageUrl" class="user-record-thumb" :src="mediaSrc(p.imageUrl)" alt="" />
                    <div class="user-record-body">
                      <button type="button" class="modal-inline-title" @click="openPostModal(p.id)">
                        <strong>{{ p.title || '无标题印记' }}</strong>
                      </button>
                      <small>{{ p.authorNickname }} · {{ p.createdAt }}</small>
                    </div>
                    <div class="user-record-badges">
                      <StatusBadge :value="p.status" />
                      <button type="button" class="table-link" @click="openPostModal(p.id)">查看印记</button>
                    </div>
                  </article>
                </div>
              </section>
            </template>
          </div>
          <footer class="detail-modal-foot">
            <div class="detail-modal-left-actions">
              <button v-if="topicModal.topic" class="secondary-button modal-compact-btn" type="button" @click="openTopic(topicModal.topic)">编辑话题</button>
              <button
                v-if="topicModal.topic"
                :class="[topicModal.topic.status === 'DISABLED' ? 'primary-button' : 'danger-button', 'modal-compact-btn']"
                type="button"
                @click="askToggleTopic(topicModal.topic)"
              >
                {{ topicModal.topic.status === 'DISABLED' ? '启用话题' : '停用话题' }}
              </button>
            </div>
            <button class="secondary-button modal-compact-btn" type="button" @click="topicModal = null">关闭</button>
          </footer>
        </section>
      </div>
    </Teleport>

    <!-- 3. 结伴打卡详情弹框 -->
    <Teleport to="body">
      <div v-if="buddyModal" class="dialog-layer detail-modal-layer" @click.self="buddyModal = null" @keydown.esc="buddyModal = null">
        <section class="dialog detail-modal-card detail-modal-card--wide" role="dialog" aria-modal="true" aria-label="结伴打卡详情">
          <header class="detail-modal-head">
            <div>
              <span class="eyebrow">CHECK-IN PACT · 打卡项目 ID {{ buddyModal.buddy?.id }}</span>
              <h2>{{ buddyModal.buddy?.title }}</h2>
            </div>
            <div class="detail-modal-head-right">
              <StatusBadge :value="buddyModal.buddy?.status || 'OPEN'" />
              <button type="button" class="drawer-close" aria-label="关闭" @click="buddyModal = null">×</button>
            </div>
          </header>
          <div class="detail-modal-body">
            <FeedbackState v-if="detailLoading" title="正在加载结伴打卡详情…" />
            <template v-else>
              <dl class="detail-meta compact-meta">
                <div>
                  <dt>发起人</dt>
                  <dd>
                    <button v-if="buddyModal.buddy?.ownerId" type="button" class="table-link" @click="openUserModal(buddyModal.buddy.ownerId)">
                      {{ buddyModal.buddy?.ownerNickname || ('用户 #' + buddyModal.buddy.ownerId) }}
                    </button>
                  </dd>
                </div>
                <div><dt>相约地点</dt><dd>{{ buddyModal.buddy?.campusLocation || '双校区同步' }}</dd></div>
                <div><dt>打卡目标</dt><dd>{{ buddyModal.buddy?.targetDays || 7 }} 天 · 每日 {{ buddyModal.buddy?.dailyMinutes || 45 }} 分钟</dd></div>
                <div><dt>同行人数</dt><dd>{{ buddyModal.buddy?.memberCount }} / {{ buddyModal.buddy?.maxMembers }} 人</dd></div>
                <div><dt>累计打卡</dt><dd>{{ buddyModal.buddy?.checkinCount || 0 }} 次（{{ buddyModal.buddy?.totalFocusMinutes || 0 }} 分钟）</dd></div>
              </dl>
              <div class="detail-prose-box"><p class="detail-content">{{ buddyModal.buddy?.description || '暂无说明' }}</p></div>

              <section class="modal-sub-section">
                <div class="panel-subhead"><h3>小队同行成员（{{ buddyModal.members?.length || 0 }}）</h3></div>
                <div class="member-chip-list">
                  <button
                    v-for="m in buddyModal.members"
                    :key="m.userId"
                    type="button"
                    class="member-chip-btn"
                    @click="openUserModal(m.userId)"
                  >
                    <span class="admin-avatar-mini" style="width:26px;height:26px;font-size:12px;border-radius:50%">
                      <img v-if="m.avatarUrl" :src="mediaSrc(m.avatarUrl)" alt="" @error="$event.target.style.display='none'" />
                      <span>{{ (m.nickname || '友').slice(0, 1) }}</span>
                    </span>
                    <strong>{{ m.nickname }}</strong>
                    <small v-if="m.role === 'OWNER'">发起人</small>
                  </button>
                </div>
              </section>

              <section class="modal-sub-section">
                <div class="panel-subhead"><h3>近期图文打卡记录（{{ buddyModal.checkins?.length || 0 }}）</h3></div>
                <p v-if="!buddyModal.checkins?.length" class="muted-copy">该项目暂无图文打卡记录。</p>
                <div v-else class="user-record-list">
                  <article v-for="c in buddyModal.checkins" :key="c.id" class="user-record-item">
                    <img v-if="c.imageUrl" class="user-record-thumb" :src="mediaSrc(c.imageUrl)" alt="" />
                    <div class="user-record-body">
                      <p class="user-comment-quote">{{ c.content }}</p>
                      <small>{{ c.nickname }} · {{ c.checkinDate }} · 专注 {{ c.focusMinutes }} 分钟</small>
                    </div>
                    <button v-if="c.postId" type="button" class="table-link" @click="openPostModal(c.postId)">查看同步印记</button>
                  </article>
                </div>
              </section>
            </template>
          </div>
          <footer class="detail-modal-foot">
            <div class="detail-modal-left-actions">
              <button
                v-if="buddyModal.buddy"
                :class="[buddyModal.buddy.status === 'CLOSED' ? 'primary-button' : 'danger-button', 'modal-compact-btn']"
                type="button"
                @click="askToggleBuddy(buddyModal.buddy)"
              >
                {{ buddyModal.buddy.status === 'CLOSED' ? '重新开放' : '关闭打卡项目' }}
              </button>
            </div>
            <button class="secondary-button modal-compact-btn" type="button" @click="buddyModal = null">关闭</button>
          </footer>
        </section>
      </div>
    </Teleport>

    <!-- 话题编辑弹框 -->
    <Teleport to="body">
      <div v-if="topicOpen" class="dialog-layer">
        <form class="dialog topic-editor" @submit.prevent="saveTopic">
          <h2>{{ topicId ? '编辑话题' : '新增话题' }}</h2>
          <label>话题名称<input v-model="topicForm.name" maxlength="30" required /></label>
          <label>话题简介<textarea v-model="topicForm.description" maxlength="255" rows="4" /></label>
          <div class="dialog__actions">
            <button class="secondary-button modal-compact-btn" type="button" @click="closeTopic">取消</button>
            <button class="primary-button modal-compact-btn" :disabled="saving || !topicForm.name.trim()">{{ saving ? '保存中…' : '保存' }}</button>
          </div>
        </form>
      </div>
    </Teleport>

    <!-- 嵌套查看印记详情与用户详情弹框（叠在社区详情之上，无需跳页） -->
    <PostDetailModal
      :post-id="viewingPostId"
      @close="viewingPostId = ''"
      @changed="load"
      @open-user="openUserModal"
    />
    <UserDetailModal
      :user-id="viewingUserId"
      @close="viewingUserId = ''"
      @changed="load"
      @open-post="openPostModal"
    />

    <ConfirmDialog
      :open="dialogConfig.open"
      :title="dialogConfig.title"
      :message="dialogConfig.message"
      :confirm-text="dialogConfig.confirmText"
      :busy="acting"
      @cancel="pendingToggle = null"
      @confirm="executeToggle(pendingToggle.kind, pendingToggle.row)"
    />
  </section>
</template>
