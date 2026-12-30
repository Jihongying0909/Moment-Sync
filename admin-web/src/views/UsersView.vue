<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { getUsers, updateUserStatus } from '../api/admin.js'
import { mediaSrc } from '../api/media.js'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackState from '../components/FeedbackState.vue'
import PaginationBar from '../components/PaginationBar.vue'
import PostDetailModal from '../components/PostDetailModal.vue'
import StatusBadge from '../components/StatusBadge.vue'
import UserDetailModal from '../components/UserDetailModal.vue'

const query = reactive({ keyword: '', status: '', page: 1, pageSize: 10 })
const result = ref({ items: [], total: 0, page: 1, pageSize: 10 })
const loading = ref(false)
const error = ref('')
const actionError = ref('')
const toast = ref('')
const pendingUser = ref(null)
const updating = ref(false)
const viewingUserId = ref('')
const viewingPostId = ref('')

async function load(page = query.page) {
  loading.value = true; error.value = ''; query.page = page
  try { result.value = await getUsers(query) } catch (err) { error.value = err.message } finally { loading.value = false }
}
function search() { load(1) }

function openUserModal(id) {
  viewingPostId.value = ''
  viewingUserId.value = String(id)
}
function openPostModal(id) {
  viewingUserId.value = ''
  viewingPostId.value = String(id)
}

const dialogConfig = computed(() => {
  if (!pendingUser.value) return { open: false, title: '', message: '', confirmText: '确认', tone: 'danger' }
  const u = pendingUser.value
  const enabling = u.status === 'DISABLED'
  const label = u.nickname || u.username || `ID ${u.id}`
  return enabling
    ? {
        open: true,
        title: '确认恢复账号',
        message: `恢复启用用户“${label}”后，该账号可重新登录小程序与网页端参与互动。`,
        confirmText: '确认恢复',
        tone: 'primary',
      }
    : {
        open: true,
        title: '确认禁用账号',
        message: `禁用用户“${label}”后，该账号将被立即限制登录与发布内容，操作会写入管理员审计日志。`,
        confirmText: '确认禁用',
        tone: 'danger',
      }
})

async function confirmToggle() {
  if (!pendingUser.value) return
  const user = pendingUser.value
  const next = user.status === 'DISABLED' ? 'ACTIVE' : 'DISABLED'
  updating.value = true; actionError.value = ''; toast.value = ''
  try {
    await updateUserStatus(user.id, next)
    toast.value = next === 'ACTIVE' ? `已恢复用户“${user.nickname || user.username}”` : `已禁用用户“${user.nickname || user.username}”`
    pendingUser.value = null
    await load()
  } catch (err) {
    actionError.value = err.message
    pendingUser.value = null
  } finally {
    updating.value = false
  }
}

onMounted(() => load())
</script>

<template>
  <section>
    <div class="section-heading"><div><h2>用户管理</h2><p>查看平台注册用户完整资料、社区活跃情况及账号治理状态</p></div></div>
    <p v-if="toast" class="notice notice--success">{{ toast }}</p>
    <p v-if="actionError" class="notice notice--danger" role="alert">{{ actionError }}</p>
    <form class="filter-bar" @submit.prevent="search">
      <input v-model="query.keyword" placeholder="搜索账号或昵称" />
      <select v-model="query.status" @change="search">
        <option value="">全部状态</option>
        <option value="ACTIVE">正常</option>
        <option value="DISABLED">已禁用</option>
      </select>
      <button class="primary-button" type="submit" :disabled="loading">查询</button>
    </form>
    <FeedbackState v-if="error" title="用户列表加载失败" :description="error" action-label="重新加载" @action="load()" />
    <div v-else class="table-card">
      <div class="table-scroll">
        <table>
          <thead><tr><th>用户</th><th>账号</th><th>角色</th><th>状态</th><th>注册时间</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-if="loading"><td colspan="6" class="table-message">正在加载用户数据…</td></tr>
            <tr v-else-if="!result.items.length"><td colspan="6" class="table-message">暂无用户数据</td></tr>
            <tr v-for="user in result.items" :key="user.id">
              <td>
                <button type="button" class="admin-user-cell admin-cell-btn" @click="openUserModal(user.id)">
                  <span class="admin-avatar-mini">
                    <img v-if="user.avatarUrl" :src="mediaSrc(user.avatarUrl)" alt="" @error="$event.target.style.display='none'" />
                    <span>{{ (user.nickname || user.username || '友').slice(0, 1) }}</span>
                  </span>
                  <span class="admin-user-meta">
                    <strong>{{ user.nickname || '未设置昵称' }}</strong>
                    <small>拾光号 {{ user.id }}<template v-if="user.bio"> · {{ user.bio }}</template></small>
                  </span>
                </button>
              </td>
              <td>@{{ user.username || '—' }}</td>
              <td><StatusBadge :value="user.role" /></td>
              <td><StatusBadge :value="user.status" /></td>
              <td>{{ user.createdAt || '—' }}</td>
              <td class="actions">
                <button class="table-link" type="button" @click="openUserModal(user.id)">查看详情</button>
                <button class="table-link" :class="{ 'table-link--danger': user.status !== 'DISABLED' }" type="button" @click="pendingUser = user">
                  {{ user.status === 'DISABLED' ? '恢复启用' : '禁用账号' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationBar :page="query.page" :page-size="query.pageSize" :total="result.total" :busy="loading" @change="load" />
    </div>

    <UserDetailModal
      :user-id="viewingUserId"
      @close="viewingUserId = ''"
      @changed="load()"
      @open-post="openPostModal"
    />
    <PostDetailModal
      :post-id="viewingPostId"
      @close="viewingPostId = ''"
      @changed="load()"
      @open-user="openUserModal"
    />
    <ConfirmDialog
      :open="dialogConfig.open"
      :title="dialogConfig.title"
      :message="dialogConfig.message"
      :confirm-text="dialogConfig.confirmText"
      :tone="dialogConfig.tone"
      :busy="updating"
      @cancel="pendingUser = null"
      @confirm="confirmToggle"
    />
  </section>
</template>
