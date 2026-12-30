<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { deletePost, getCircles, getPosts, updatePostStatus } from '../api/admin.js'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackState from '../components/FeedbackState.vue'
import PaginationBar from '../components/PaginationBar.vue'
import PostDetailModal from '../components/PostDetailModal.vue'
import StatusBadge from '../components/StatusBadge.vue'
import UserDetailModal from '../components/UserDetailModal.vue'

const query = reactive({ keyword: '', visibility: '', status: '', circleId: '', page: 1, pageSize: 10 })
const circles = ref([])
const result = ref({ items: [], total: 0, page: 1, pageSize: 10 })
const loading = ref(false)
const error = ref('')
const actionError = ref('')
const pendingAction = ref(null)
const updating = ref(false)
const toast = ref('')
const viewingPostId = ref('')
const viewingUserId = ref('')

async function load(page = query.page) {
  loading.value = true; error.value = ''; query.page = page
  try { result.value = await getPosts(query) } catch (err) { error.value = err.message } finally { loading.value = false }
}
function search() { load(1) }
function resetFilters() {
  query.keyword = ''
  query.visibility = ''
  query.circleId = ''
  query.status = ''
  load(1)
}

function openPostModal(id) {
  viewingUserId.value = ''
  viewingPostId.value = String(id)
}
function openUserModal(id) {
  viewingPostId.value = ''
  viewingUserId.value = String(id)
}

function askOffline(post) {
  pendingAction.value = { mode: 'offline', post }
}
function askRemove(post) {
  pendingAction.value = { mode: 'delete', post }
}

const dialogConfig = computed(() => {
  if (!pendingAction.value) return { open: false, title: '', message: '', confirmText: '确认' }
  const titleText = pendingAction.value.post?.title || '该印记'
  if (pendingAction.value.mode === 'delete') {
    return {
      open: true,
      title: '确认删除印记',
      message: `删除“${titleText}”后，该内容将从平台永久移除并写入管理员审计日志，是否确认删除？`,
      confirmText: '确认删除',
    }
  }
  return {
    open: true,
    title: '确认下架内容',
    message: `下架“${titleText}”后，小程序与网页端将无法继续公开访问。`,
    confirmText: '确认下架',
  }
})

async function executeConfirmed() {
  if (!pendingAction.value) return
  const { mode, post } = pendingAction.value
  updating.value = true; actionError.value = ''; toast.value = ''
  try {
    if (mode === 'delete') {
      await deletePost(post.id)
      toast.value = '内容已永久删除'
    } else {
      await updatePostStatus(post.id, 'OFFLINE')
      toast.value = '内容已下架'
    }
    pendingAction.value = null
    await load()
  } catch (err) {
    actionError.value = err.message
    pendingAction.value = null
  } finally {
    updating.value = false
  }
}

async function restore(post) {
  actionError.value = ''; toast.value = ''
  try { await updatePostStatus(post.id, 'PUBLISHED'); toast.value = '内容已恢复上架'; await load() }
  catch (err) { actionError.value = err.message }
}

onMounted(async () => {
  try { const data = await getCircles(); circles.value = data.items || data || [] } catch {}
  await load()
})
</script>

<template>
  <section>
    <div class="section-heading"><div><h2>内容管理</h2><p>按标题、正文或作者检索印记，原地弹框查看多图详情并处理下架或删除</p></div></div>
    <p v-if="toast" class="notice notice--success">{{ toast }}</p>
    <p v-if="actionError" class="notice notice--danger" role="alert">{{ actionError }}</p>
    <form class="filter-bar" @submit.prevent="search">
      <input v-model.trim="query.keyword" placeholder="搜索印记标题、正文内容或发布者昵称" />
      <select v-model="query.visibility" @change="search">
        <option value="">全部可见范围</option>
        <option value="PUBLIC">公开</option>
        <option value="CONNECTIONS">好友可见</option>
        <option value="PRIVATE">私密</option>
      </select>
      <select v-model="query.circleId" @change="search">
        <option value="">全部所属圈子</option>
        <option v-for="circle in circles" :key="circle.id" :value="circle.id">{{ circle.name }}</option>
      </select>
      <select v-model="query.status" @change="search">
        <option value="">全部状态</option>
        <option value="PUBLISHED">已发布</option>
        <option value="OFFLINE">已下架</option>
      </select>
      <button class="primary-button" type="submit" :disabled="loading">查询</button>
      <button v-if="query.keyword || query.visibility || query.circleId || query.status" class="secondary-button" type="button" @click="resetFilters">重置</button>
    </form>
    <FeedbackState v-if="error" title="内容列表加载失败" :description="error" action-label="重新加载" @action="load()" />
    <div v-else class="table-card">
      <div class="table-scroll">
        <table>
          <thead><tr><th>印记</th><th>发布者</th><th>可见范围</th><th>状态</th><th>发布时间</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-if="loading"><td colspan="6" class="table-message">正在加载内容数据…</td></tr>
            <tr v-else-if="!result.items.length"><td colspan="6" class="table-message">暂无符合条件的内容</td></tr>
            <tr v-for="post in result.items" :key="post.id">
              <td class="post-cell">
                <button type="button" class="admin-title-link admin-cell-btn" @click="openPostModal(post.id)">
                  <strong>{{ post.title || '无标题印记' }}</strong>
                </button>
                <small>ID {{ post.id }}</small>
              </td>
              <td>
                <button v-if="post.author?.id" type="button" class="table-link" @click="openUserModal(post.author.id)">
                  {{ post.author.nickname || post.author.id }}
                </button>
                <span v-else>{{ post.author?.nickname || '—' }}</span>
              </td>
              <td><StatusBadge :value="post.visibility" /></td>
              <td><StatusBadge :value="post.status" /></td>
              <td>{{ post.createdAt || '—' }}</td>
              <td class="actions">
                <button class="table-link" type="button" @click="openPostModal(post.id)">详情</button>
                <button v-if="post.status === 'PUBLISHED'" class="table-link table-link--danger" type="button" @click="askOffline(post)">下架</button>
                <button v-else-if="post.status === 'OFFLINE'" class="table-link" type="button" @click="restore(post)">恢复</button>
                <button class="table-link table-link--danger" type="button" @click="askRemove(post)">删除</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationBar :page="query.page" :page-size="query.pageSize" :total="result.total" :busy="loading" @change="load" />
    </div>

    <PostDetailModal
      :post-id="viewingPostId"
      @close="viewingPostId = ''"
      @changed="load()"
      @open-user="openUserModal"
    />
    <UserDetailModal
      :user-id="viewingUserId"
      @close="viewingUserId = ''"
      @changed="load()"
      @open-post="openPostModal"
    />
    <ConfirmDialog
      :open="dialogConfig.open"
      :title="dialogConfig.title"
      :message="dialogConfig.message"
      :confirm-text="dialogConfig.confirmText"
      :busy="updating"
      @cancel="pendingAction = null"
      @confirm="executeConfirmed"
    />
  </section>
</template>
