<script setup>
import { computed, ref, watch } from 'vue'
import { getUserDetail, updateUserStatus } from '../api/admin.js'
import { mediaSrc } from '../api/media.js'
import ConfirmDialog from './ConfirmDialog.vue'
import FeedbackState from './FeedbackState.vue'
import StatusBadge from './StatusBadge.vue'

const props = defineProps({
  userId: { type: String, default: '' },
})
const emit = defineEmits(['close', 'changed', 'openPost'])

const user = ref(null)
const loading = ref(false)
const error = ref('')
const actionError = ref('')
const toast = ref('')
const confirmOpen = ref(false)
const updating = ref(false)

async function load() {
  if (!props.userId) return
  loading.value = true
  error.value = ''
  actionError.value = ''
  try {
    user.value = await getUserDetail(props.userId)
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

watch(
  () => props.userId,
  (id) => {
    toast.value = ''
    actionError.value = ''
    confirmOpen.value = false
    if (id) load()
    else user.value = null
  },
  { immediate: true }
)

const dialogConfig = computed(() => {
  if (!user.value) return { title: '', message: '', confirmText: '确认', tone: 'danger' }
  const enabling = user.value.status === 'DISABLED'
  const label = user.value.nickname || user.value.username || `ID ${user.value.id}`
  return enabling
    ? {
        title: '确认恢复账号',
        message: `恢复启用用户“${label}”后，该账号可重新登录小程序与网页端使用全部功能。`,
        confirmText: '确认恢复',
        tone: 'primary',
      }
    : {
        title: '确认禁用账号',
        message: `禁用用户“${label}”后，该账号将无法继续登录或发布新内容，并记录至管理员审计日志。`,
        confirmText: '确认禁用',
        tone: 'danger',
      }
})

async function confirmToggle() {
  if (!user.value) return
  const next = user.value.status === 'DISABLED' ? 'ACTIVE' : 'DISABLED'
  updating.value = true
  actionError.value = ''
  toast.value = ''
  try {
    await updateUserStatus(user.value.id, next)
    confirmOpen.value = false
    toast.value = next === 'ACTIVE' ? '该用户账号已恢复正常状态' : '该用户账号已被禁用'
    emit('changed')
    await load()
  } catch (err) {
    actionError.value = err.message
    confirmOpen.value = false
  } finally {
    updating.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="userId"
      class="dialog-layer detail-modal-layer"
      role="presentation"
      @click.self="!updating && emit('close')"
      @keydown.esc="!updating && emit('close')"
    >
      <section class="dialog detail-modal-card detail-modal-card--wide" role="dialog" aria-modal="true" aria-label="用户信息详情弹框">
        <header class="detail-modal-head">
          <div>
            <span class="eyebrow">USER PROFILE · 拾光号 {{ userId }}</span>
            <h2>{{ user?.nickname || '用户信息详情' }}</h2>
          </div>
          <div class="detail-modal-head-right">
            <template v-if="user">
              <StatusBadge :value="user.role" />
              <StatusBadge :value="user.status" />
            </template>
            <button type="button" class="drawer-close" aria-label="关闭" @click="emit('close')">×</button>
          </div>
        </header>

        <div class="detail-modal-body">
          <p v-if="toast" class="notice notice--success">{{ toast }}</p>
          <p v-if="actionError" class="notice notice--danger" role="alert">{{ actionError }}</p>

          <FeedbackState v-if="loading" title="正在加载用户详细档案…" />
          <FeedbackState v-else-if="error" title="用户详情加载失败" :description="error" action-label="重试" @action="load" />

          <template v-else-if="user">
            <div class="user-hero-row" style="margin-bottom: 14px">
              <div class="user-hero-avatar">
                <img v-if="user.avatarUrl" :src="mediaSrc(user.avatarUrl)" alt="" @error="$event.target.style.display='none'" />
                <span>{{ (user.nickname || user.username || '友').slice(0, 1) }}</span>
              </div>
              <div class="user-hero-main">
                <p class="user-bio-text">{{ user.bio || '该同学暂未填写个人简介。' }}</p>
                <div v-if="user.interestTags?.length" class="tag-list user-tags">
                  <span v-for="tag in user.interestTags" :key="tag.id"># {{ tag.name }}</span>
                </div>
              </div>
            </div>

            <dl class="detail-meta compact-meta">
              <div><dt>登录账号</dt><dd>@{{ user.username || '—' }}</dd></div>
              <div><dt>用户 ID（拾光号）</dt><dd>{{ user.id }}</dd></div>
              <div><dt>注册时间</dt><dd>{{ user.createdAt || '—' }}</dd></div>
              <div><dt>最近资料更新</dt><dd>{{ user.updatedAt || user.createdAt || '—' }}</dd></div>
            </dl>

            <div class="user-stat-grid">
              <div class="user-mini-stat"><span>发布校园印记</span><strong>{{ user.stats?.postCount ?? 0 }}</strong></div>
              <div class="user-mini-stat"><span>发表互动评论</span><strong>{{ user.stats?.commentCount ?? 0 }}</strong></div>
              <div class="user-mini-stat"><span>校园互加好友</span><strong>{{ user.stats?.friendCount ?? 0 }}</strong></div>
              <div class="user-mini-stat"><span>关注 / 粉丝</span><strong>{{ user.stats?.followingCount ?? 0 }} / {{ user.stats?.followerCount ?? 0 }}</strong></div>
              <div class="user-mini-stat"><span>加入兴趣圈子</span><strong>{{ user.stats?.circleCount ?? 0 }}</strong></div>
              <div class="user-mini-stat"><span>点亮风物印章</span><strong>{{ user.stats?.stampCount ?? 0 }}</strong></div>
            </div>

            <section class="modal-sub-section">
              <div class="panel-subhead">
                <h3>近期发布的印记（{{ user.recentPosts?.length || 0 }}）</h3>
              </div>
              <p v-if="!user.recentPosts?.length" class="muted-copy">该用户暂未发布校园印记。</p>
              <div v-else class="user-record-list">
                <article v-for="p in user.recentPosts" :key="p.id" class="user-record-item">
                  <img v-if="p.imageUrl" class="user-record-thumb" :src="mediaSrc(p.imageUrl)" alt="" />
                  <div class="user-record-body">
                    <button type="button" class="modal-inline-title" @click="emit('openPost', String(p.id))">
                      <strong>{{ p.title || '无标题印记' }}</strong>
                    </button>
                    <small>{{ p.createdAt }}<template v-if="p.campusLocation"> · 📍 {{ p.campusLocation }}</template></small>
                  </div>
                  <div class="user-record-badges">
                    <StatusBadge :value="p.visibility" />
                    <StatusBadge :value="p.status" />
                    <button type="button" class="table-link" @click="emit('openPost', String(p.id))">查看印记</button>
                  </div>
                </article>
              </div>
            </section>

            <section class="modal-sub-section">
              <div class="panel-subhead">
                <h3>近期发表的评论（{{ user.recentComments?.length || 0 }}）</h3>
              </div>
              <p v-if="!user.recentComments?.length" class="muted-copy">该用户暂无公开评论记录。</p>
              <div v-else class="user-record-list">
                <article v-for="c in user.recentComments" :key="c.id" class="user-record-item">
                  <div class="user-record-body">
                    <p class="user-comment-quote">{{ c.content || '[图片评论]' }}</p>
                    <small>
                      所属印记：
                      <button type="button" class="table-link" @click="emit('openPost', String(c.postId))">
                        {{ c.postTitle || ('印记 #' + c.postId) }}
                      </button>
                      · {{ c.createdAt }}
                    </small>
                  </div>
                  <button type="button" class="table-link" @click="emit('openPost', String(c.postId))">查看原帖</button>
                </article>
              </div>
            </section>
          </template>
        </div>

        <footer class="detail-modal-foot">
          <div class="detail-modal-left-actions">
            <button
              v-if="user && user.role !== 'ADMIN'"
              :class="user.status === 'DISABLED' ? 'primary-button' : 'danger-button'"
              type="button"
              :disabled="updating"
              @click="confirmOpen = true"
            >
              {{ user.status === 'DISABLED' ? '恢复启用账号' : '禁用该账号' }}
            </button>
          </div>
          <button class="secondary-button" type="button" @click="emit('close')">关闭</button>
        </footer>
      </section>
    </div>
  </Teleport>

  <ConfirmDialog
    :open="confirmOpen"
    :title="dialogConfig.title"
    :message="dialogConfig.message"
    :confirm-text="dialogConfig.confirmText"
    :tone="dialogConfig.tone"
    :busy="updating"
    @cancel="confirmOpen = false"
    @confirm="confirmToggle"
  />
</template>
