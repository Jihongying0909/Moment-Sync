<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getUserDetail, updateUserStatus } from '../api/admin.js'
import { mediaSrc } from '../api/media.js'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackState from '../components/FeedbackState.vue'
import StatusBadge from '../components/StatusBadge.vue'

const route = useRoute()
const router = useRouter()
const user = ref(null)
const loading = ref(true)
const error = ref('')
const actionError = ref('')
const toast = ref('')
const confirmOpen = ref(false)
const updating = ref(false)

async function load() {
  loading.value = true; error.value = ''
  try {
    user.value = await getUserDetail(String(route.params.id))
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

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
  updating.value = true; actionError.value = ''; toast.value = ''
  try {
    await updateUserStatus(user.value.id, next)
    confirmOpen.value = false
    toast.value = next === 'ACTIVE' ? '该用户账号已恢复正常状态' : '该用户账号已被禁用'
    await load()
  } catch (err) {
    actionError.value = err.message
    confirmOpen.value = false
  } finally {
    updating.value = false
  }
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/users')
}

onMounted(load)
</script>

<template>
  <section>
    <div class="detail-nav-row">
      <button class="back-button" type="button" @click="goBack">← 返回用户列表</button>
      <RouterLink v-if="user" class="table-link" :to="`/comments?authorId=${user.id}&authorName=${encodeURIComponent(user.nickname || user.username || '')}`">
        在评论治理中查看 TA 的全部评论 →
      </RouterLink>
    </div>

    <p v-if="toast" class="notice notice--success">{{ toast }}</p>
    <p v-if="actionError" class="notice notice--danger" role="alert">{{ actionError }}</p>

    <FeedbackState v-if="loading" title="正在加载用户详细档案…" />
    <FeedbackState v-else-if="error" title="用户详情加载失败" :description="error" action-label="重新加载" @action="load" />

    <template v-else-if="user">
      <article class="content-card detail-card user-profile-card">
        <div class="user-hero-row">
          <div class="user-hero-avatar">
            <img v-if="user.avatarUrl" :src="mediaSrc(user.avatarUrl)" alt="" @error="$event.target.style.display='none'" />
            <span>{{ (user.nickname || user.username || '友').slice(0, 1) }}</span>
          </div>
          <div class="user-hero-main">
            <span class="eyebrow">USER PROFILE · 拾光号 {{ user.id }}</span>
            <div class="user-hero-title">
              <h2>{{ user.nickname || '未设置昵称' }}</h2>
              <StatusBadge :value="user.role" />
              <StatusBadge :value="user.status" />
            </div>
            <p class="user-bio-text">{{ user.bio || '该同学暂未填写个人简介。' }}</p>
            <div v-if="user.interestTags?.length" class="tag-list user-tags">
              <span v-for="tag in user.interestTags" :key="tag.id"># {{ tag.name }}</span>
            </div>
          </div>
          <div v-if="user.role !== 'ADMIN'" class="user-hero-actions">
            <button
              :class="user.status === 'DISABLED' ? 'primary-button' : 'danger-button'"
              type="button"
              :disabled="updating"
              @click="confirmOpen = true"
            >
              {{ user.status === 'DISABLED' ? '恢复启用账号' : '禁用该账号' }}
            </button>
          </div>
        </div>

        <dl class="detail-meta">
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
      </article>

      <div class="user-activity-grid">
        <section class="content-card user-activity-panel">
          <header class="panel-subhead">
            <h3>近期发布的印记（{{ user.recentPosts?.length || 0 }}）</h3>
          </header>
          <p v-if="!user.recentPosts?.length" class="muted-copy">该用户暂未发布校园印记。</p>
          <div v-else class="user-record-list">
            <article v-for="p in user.recentPosts" :key="p.id" class="user-record-item">
              <img v-if="p.imageUrl" class="user-record-thumb" :src="mediaSrc(p.imageUrl)" alt="" />
              <div class="user-record-body">
                <RouterLink class="admin-title-link" :to="`/posts/${p.id}`">
                  <strong>{{ p.title || '无标题印记' }}</strong>
                </RouterLink>
                <small>{{ p.createdAt }}<template v-if="p.campusLocation"> · 📍 {{ p.campusLocation }}</template></small>
              </div>
              <div class="user-record-badges">
                <StatusBadge :value="p.visibility" />
                <StatusBadge :value="p.status" />
                <RouterLink class="table-link" :to="`/posts/${p.id}`">查看详情</RouterLink>
              </div>
            </article>
          </div>
        </section>

        <section class="content-card user-activity-panel">
          <header class="panel-subhead">
            <h3>近期发表的评论（{{ user.recentComments?.length || 0 }}）</h3>
            <RouterLink v-if="user.recentComments?.length" class="table-link" :to="`/comments?authorId=${user.id}&authorName=${encodeURIComponent(user.nickname || user.username || '')}`">
              全部评论 →
            </RouterLink>
          </header>
          <p v-if="!user.recentComments?.length" class="muted-copy">该用户暂无公开评论记录。</p>
          <div v-else class="user-record-list">
            <article v-for="c in user.recentComments" :key="c.id" class="user-record-item">
              <div class="user-record-body">
                <p class="user-comment-quote">{{ c.content || '[图片评论]' }}</p>
                <small>
                  评论于印记：
                  <RouterLink class="table-link" :to="`/posts/${c.postId}`">{{ c.postTitle || ('印记 #' + c.postId) }}</RouterLink>
                  · {{ c.createdAt }}
                </small>
              </div>
              <RouterLink class="table-link" :to="`/posts/${c.postId}`">查看原帖</RouterLink>
            </article>
          </div>
        </section>
      </div>
    </template>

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
  </section>
</template>
