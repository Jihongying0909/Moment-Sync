<script setup>
import { mediaSrc } from '../api/media.js'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { deletePost, getPostDetail, updatePostStatus } from '../api/admin.js'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackState from '../components/FeedbackState.vue'
import StatusBadge from '../components/StatusBadge.vue'

const route = useRoute()
const router = useRouter()
const post = ref(null)
const loading = ref(true)
const error = ref('')
const actionError = ref('')
const toast = ref('')
const confirmMode = ref('')
const updating = ref(false)

async function load() {
  loading.value = true; error.value = ''
  try { post.value = await getPostDetail(String(route.params.id)) }
  catch (err) { error.value = err.message }
  finally { loading.value = false }
}

const dialogConfig = computed(() => {
  if (!confirmMode.value || !post.value) return { open: false, title: '', message: '', confirmText: '确认' }
  const titleText = post.value.title || '该印记'
  if (confirmMode.value === 'delete') {
    return {
      open: true,
      title: '确认删除印记',
      message: `删除“${titleText}”后，该内容将永久移除并写入管理员审计日志，是否确认删除？`,
      confirmText: '确认删除',
    }
  }
  return {
    open: true,
    title: '确认下架内容',
    message: `下架“${titleText}”后，小程序首页、搜索、详情和评论接口都会立即拒绝公开访问。`,
    confirmText: '确认下架',
  }
})

async function executeConfirmed() {
  if (!post.value || !confirmMode.value) return
  updating.value = true; actionError.value = ''; toast.value = ''
  try {
    if (confirmMode.value === 'delete') {
      await deletePost(post.value.id)
      confirmMode.value = ''
      router.push('/posts')
      return
    }
    await updatePostStatus(post.value.id, 'OFFLINE')
    toast.value = '内容已下架'
    confirmMode.value = ''
    await load()
  } catch (err) {
    actionError.value = err.message
    confirmMode.value = ''
  } finally {
    updating.value = false
  }
}

async function restore() {
  if (!post.value) return
  updating.value = true; actionError.value = ''; toast.value = ''
  try {
    await updatePostStatus(post.value.id, 'PUBLISHED')
    toast.value = '内容已恢复公开上架'
    await load()
  } catch (err) {
    actionError.value = err.message
  } finally {
    updating.value = false
  }
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/posts')
}

onMounted(load)
</script>

<template>
  <section>
    <div class="detail-nav-row">
      <button class="back-button" type="button" @click="goBack">← 返回上一页</button>
      <RouterLink v-if="post" class="table-link" :to="`/comments?postId=${post.id}`">查看该帖全部评论 →</RouterLink>
    </div>
    <p v-if="toast" class="notice notice--success">{{ toast }}</p>
    <p v-if="actionError" class="notice notice--danger" role="alert">{{ actionError }}</p>
    <FeedbackState v-if="loading" title="正在加载印记详情" />
    <FeedbackState v-else-if="error" title="印记详情加载失败" :description="error" action-label="重新加载" @action="load" />
    <article v-else class="content-card detail-card">
      <header>
        <div>
          <span class="eyebrow">印记 ID {{ post.id }}</span>
          <h2>{{ post.title || '无标题印记' }}</h2>
        </div>
        <div class="detail-status">
          <StatusBadge :value="post.visibility" />
          <StatusBadge :value="post.status" />
        </div>
      </header>
      <dl class="detail-meta">
        <div>
          <dt>发布者</dt>
          <dd>
            <RouterLink v-if="post.author?.id" class="table-link" :to="`/users/${post.author.id}`">
              {{ post.author.nickname || ('用户 #' + post.author.id) }}
            </RouterLink>
            <span v-else>{{ post.author?.nickname || '—' }}</span>
          </dd>
        </div>
        <div><dt>发布时间</dt><dd>{{ post.createdAt || '—' }}</dd></div>
        <div><dt>心情</dt><dd>{{ post.mood || '未设置' }}</dd></div>
        <div><dt>地点</dt><dd>{{ post.campusLocation || '未设置' }}</dd></div>
      </dl>
      <img v-if="post.imageUrl" class="detail-image" :src="mediaSrc(post.imageUrl)" alt="印记图片" />
      <div v-if="post.tags?.length" class="tag-list">
        <span v-for="tag in post.tags" :key="tag.id"># {{ tag.name }}</span>
      </div>
      <p class="detail-content">{{ post.content || '暂无正文' }}</p>
      <footer class="detail-footer-actions">
        <button v-if="post.status === 'PUBLISHED'" class="danger-button" type="button" :disabled="updating" @click="confirmMode = 'offline'">下架该内容</button>
        <button v-else-if="post.status === 'OFFLINE'" class="primary-button" type="button" :disabled="updating" @click="restore">恢复上架</button>
        <button class="danger-button" type="button" :disabled="updating" @click="confirmMode = 'delete'">删除该内容</button>
        <RouterLink class="secondary-button" :to="`/comments?postId=${post.id}`">筛选该帖评论</RouterLink>
      </footer>
    </article>
    <ConfirmDialog
      :open="dialogConfig.open"
      :title="dialogConfig.title"
      :message="dialogConfig.message"
      :confirm-text="dialogConfig.confirmText"
      :busy="updating"
      @cancel="confirmMode = ''"
      @confirm="executeConfirmed"
    />
  </section>
</template>
