<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { deleteComment, getComments, getPosts } from '../api/admin.js'
import { mediaSrc } from '../api/media.js'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackState from '../components/FeedbackState.vue'
import PaginationBar from '../components/PaginationBar.vue'
import PostDetailModal from '../components/PostDetailModal.vue'
import UserDetailModal from '../components/UserDetailModal.vue'

const rows = ref([])
const total = ref(0)
const postOptions = ref([])
const loading = ref(false)
const error = ref('')
const actionError = ref('')
const toast = ref('')
const pendingDelete = ref(null)
const deleting = ref(false)
const detailRow = ref(null)
const viewingPostId = ref('')
const viewingUserId = ref('')

const filters = reactive({
  keyword: '',
  postId: '',
  page: 1,
  pageSize: 15,
})

function commentImages(row) {
  const list = []
  if (Array.isArray(row?.imageUrls)) list.push(...row.imageUrls)
  if (Array.isArray(row?.images)) list.push(...row.images)
  if (row?.imageUrl) list.push(row.imageUrl)
  return [...new Set(list.filter(Boolean))]
}

const selectablePosts = computed(() => {
  const map = new Map()
  for (const p of postOptions.value) {
    if (p?.id) map.set(String(p.id), { id: String(p.id), title: p.title || `印记 #${p.id}` })
  }
  for (const r of rows.value) {
    if (r?.postId && !map.has(String(r.postId))) {
      map.set(String(r.postId), { id: String(r.postId), title: r.postTitle || `印记 #${r.postId}` })
    }
  }
  if (filters.postId && !map.has(String(filters.postId))) {
    map.set(String(filters.postId), { id: String(filters.postId), title: `印记 #${filters.postId}` })
  }
  return [...map.values()]
})

const activePostTitle = computed(() => {
  if (!filters.postId) return ''
  const hit = selectablePosts.value.find((p) => String(p.id) === String(filters.postId))
  return hit ? hit.title : `印记 #${filters.postId}`
})

async function load(page = filters.page) {
  loading.value = true; error.value = ''; filters.page = page
  try {
    const params = {
      keyword: filters.keyword || undefined,
      postId: filters.postId || undefined,
      page: filters.page,
      pageSize: filters.pageSize,
    }
    const d = await getComments(params)
    rows.value = d.items || d || []
    total.value = Number(d.total ?? rows.value.length)
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

function search() {
  load(1)
}

function filterByPost(row) {
  if (!row?.postId) return
  filters.postId = String(row.postId)
  load(1)
}

function clearFilters() {
  filters.keyword = ''
  filters.postId = ''
  load(1)
}

function openPostModal(id) {
  detailRow.value = null
  viewingUserId.value = ''
  viewingPostId.value = String(id)
}

function openUserModal(id) {
  detailRow.value = null
  viewingPostId.value = ''
  viewingUserId.value = String(id)
}

function askRemove(row) {
  pendingDelete.value = row
}

async function confirmRemove() {
  if (!pendingDelete.value) return
  const target = pendingDelete.value
  deleting.value = true; actionError.value = ''; toast.value = ''
  try {
    await deleteComment(target.id)
    toast.value = '评论已删除并记入管理员审计日志'
    if (detailRow.value && String(detailRow.value.id) === String(target.id)) {
      detailRow.value = null
    }
    pendingDelete.value = null
    await load()
  } catch (e) {
    actionError.value = e.message
    pendingDelete.value = null
  } finally {
    deleting.value = false
  }
}

onMounted(async () => {
  try {
    const p = await getPosts({ page: 1, pageSize: 100 })
    postOptions.value = p.items || []
  } catch {}
  await load(1)
})
</script>

<template>
  <section>
    <div class="section-heading">
      <div>
        <h2>评论治理</h2>
        <p>按所属印记或关键词检索留言，弹框查看评论与原帖详情并记录治理审计痕迹</p>
      </div>
    </div>

    <p v-if="toast" class="notice notice--success">{{ toast }}</p>
    <p v-if="actionError" class="notice notice--danger" role="alert">{{ actionError }}</p>

    <form class="filter-bar" @submit.prevent="search">
      <input v-model.trim="filters.keyword" placeholder="搜索评论内容、作者或印记标题" />
      <select v-model="filters.postId" aria-label="按所属印记筛选评论" @change="search">
        <option value="">全部所属印记（筛选帖子）</option>
        <option v-for="p in selectablePosts" :key="p.id" :value="p.id">
          #{{ p.id }} · {{ p.title }}
        </option>
      </select>
      <button class="primary-button" type="submit" :disabled="loading">查询</button>
      <button v-if="filters.keyword || filters.postId" class="secondary-button" type="button" @click="clearFilters">
        重置筛选
      </button>
    </form>

    <div v-if="filters.postId" class="active-filter-banner">
      <div class="filter-banner-tags">
        <span class="filter-chip">
          📌 当前筛选帖子：<strong>{{ activePostTitle }}</strong>（ID {{ filters.postId }}）
          <button type="button" class="table-link" style="margin-left:8px" @click="openPostModal(filters.postId)">
            查看该帖详情
          </button>
        </span>
      </div>
      <button class="table-link" type="button" @click="clearFilters">显示全部评论</button>
    </div>

    <FeedbackState v-if="error" title="评论加载失败" :description="error" action-label="重试" @action="load()" />
    <div v-else class="table-card">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>评论内容</th>
              <th>评论者</th>
              <th>所属印记</th>
              <th>发布时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading"><td colspan="5" class="table-message">正在加载评论数据…</td></tr>
            <tr v-else-if="!rows.length"><td colspan="5" class="table-message">暂时没有匹配的评论</td></tr>
            <tr v-for="row in rows" :key="row.id">
              <td class="post-cell">
                <p v-if="row.content">{{ row.content }}</p>
                <p v-else-if="commentImages(row).length" class="muted">[图片评论]</p>
                <p v-else class="muted">—</p>
                <small>评论 ID {{ row.id }}<template v-if="row.parentId"> · 回复评论 #{{ row.parentId }}</template></small>
                <div v-if="commentImages(row).length" class="comment-thumbs">
                  <a v-for="(url, idx) in commentImages(row)" :key="idx" :href="mediaSrc(url)" target="_blank" rel="noopener">
                    <img class="postcard-thumb comment-thumb" :src="mediaSrc(url)" alt="评论图片" />
                  </a>
                </div>
              </td>
              <td>
                <button v-if="row.author?.id" type="button" class="table-link" @click="openUserModal(row.author.id)">
                  {{ row.author.nickname || row.authorName || ('用户 #' + row.author.id) }}
                </button>
                <span v-else>{{ row.author?.nickname || row.authorName || '—' }}</span>
              </td>
              <td class="post-cell">
                <button v-if="row.postId" type="button" class="admin-title-link admin-cell-btn" @click="openPostModal(row.postId)">
                  <strong>{{ row.postTitle || ('印记 #' + row.postId) }}</strong>
                </button>
                <span v-else>{{ row.postTitle || '—' }}</span>
                <small v-if="row.postId">印记 ID {{ row.postId }}</small>
              </td>
              <td>{{ row.createdAt || '—' }}</td>
              <td class="actions">
                <button class="table-link" type="button" @click="detailRow = row">评论详情</button>
                <button v-if="row.postId" class="table-link" type="button" @click="openPostModal(row.postId)">原帖详情</button>
                <button v-if="row.postId && String(filters.postId) !== String(row.postId)" class="table-link" type="button" @click="filterByPost(row)">
                  只看该帖
                </button>
                <button class="table-link table-link--danger" type="button" @click="askRemove(row)">删除</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationBar :page="filters.page" :page-size="filters.pageSize" :total="total" :busy="loading" @change="load" />
    </div>

    <!-- 评论详情可滚动弹框 -->
    <Teleport to="body">
      <div v-if="detailRow" class="dialog-layer detail-modal-layer" role="presentation" @click.self="detailRow = null" @keydown.esc="detailRow = null">
        <section class="dialog detail-modal-card comment-detail-dialog" role="dialog" aria-modal="true" aria-label="评论详情">
          <header class="detail-modal-head">
            <div>
              <span class="eyebrow">COMMENT DETAIL · 评论 ID {{ detailRow.id }}</span>
              <h2>{{ detailRow.parentId ? `二级回复（回复 #${detailRow.parentId}）` : '一级评论详情' }}</h2>
            </div>
            <button type="button" class="drawer-close" aria-label="关闭" @click="detailRow = null">×</button>
          </header>

          <div class="detail-modal-body">
            <dl class="detail-meta compact-meta">
              <div>
                <dt>评论作者</dt>
                <dd>
                  <button v-if="detailRow.author?.id" type="button" class="table-link" @click="openUserModal(detailRow.author.id)">
                    {{ detailRow.author.nickname || ('用户 #' + detailRow.author.id) }}
                  </button>
                  <span v-else>{{ detailRow.author?.nickname || '—' }}</span>
                </dd>
              </div>
              <div><dt>发布时间</dt><dd>{{ detailRow.createdAt || '—' }}</dd></div>
              <div>
                <dt>所属印记</dt>
                <dd>
                  <button v-if="detailRow.postId" type="button" class="table-link" @click="openPostModal(detailRow.postId)">
                    {{ detailRow.postTitle || ('印记 #' + detailRow.postId) }}
                  </button>
                </dd>
              </div>
            </dl>

            <div class="comment-full-box">
              <p>{{ detailRow.content || (commentImages(detailRow).length ? '[纯图片评论]' : '暂无文字内容') }}</p>
              <div v-if="commentImages(detailRow).length" class="comment-detail-images">
                <a v-for="(url, idx) in commentImages(detailRow)" :key="idx" :href="mediaSrc(url)" target="_blank" rel="noopener">
                  <img :src="mediaSrc(url)" alt="评论配图" />
                </a>
              </div>
            </div>
          </div>

          <footer class="detail-modal-foot">
            <div class="detail-modal-left-actions">
              <button class="danger-button" type="button" @click="askRemove(detailRow)">删除此评论</button>
              <button v-if="detailRow.postId" class="secondary-button" type="button" @click="openPostModal(detailRow.postId)">
                查看原帖详情
              </button>
            </div>
            <button class="secondary-button" type="button" @click="detailRow = null">关闭</button>
          </footer>
        </section>
      </div>
    </Teleport>

    <!-- 原帖详情弹框 & 用户详情弹框（原地弹出，不跳转页面） -->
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

    <!-- 统一居中删除确认弹框 -->
    <ConfirmDialog
      :open="Boolean(pendingDelete)"
      title="确认删除评论"
      :message="`删除“${(pendingDelete?.content || '[图片评论]').slice(0, 32)}”后，小程序与网页端将不再显示该评论，并保留管理员审计记录。`"
      confirm-text="确认删除"
      :busy="deleting"
      @cancel="pendingDelete = null"
      @confirm="confirmRemove"
    />
  </section>
</template>
