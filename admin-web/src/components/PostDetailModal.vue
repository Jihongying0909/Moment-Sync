<script setup>
import { computed, ref, watch } from 'vue'
import { deleteComment, deletePost, getComments, getPostDetail, updatePostStatus } from '../api/admin.js'
import { mediaSrc } from '../api/media.js'
import ConfirmDialog from './ConfirmDialog.vue'
import FeedbackState from './FeedbackState.vue'
import StatusBadge from './StatusBadge.vue'

const props = defineProps({
  postId: { type: String, default: '' },
})
const emit = defineEmits(['close', 'changed', 'openUser'])

const post = ref(null)
const comments = ref([])
const loading = ref(false)
const error = ref('')
const actionError = ref('')
const toast = ref('')
const pendingAction = ref(null)
const updating = ref(false)
const lightboxIndex = ref(-1)

function commentImages(row) {
  const list = []
  if (Array.isArray(row?.imageUrls)) list.push(...row.imageUrls)
  if (Array.isArray(row?.images)) list.push(...row.images)
  if (row?.imageUrl) list.push(row.imageUrl)
  return [...new Set(list.filter(Boolean))]
}

const postImages = computed(() => {
  if (!post.value) return []
  if (Array.isArray(post.value.imageUrls) && post.value.imageUrls.length) {
    return post.value.imageUrls
  }
  return post.value.imageUrl ? [post.value.imageUrl] : []
})

const postVideos = computed(() => {
  if (!post.value || !Array.isArray(post.value.media)) return []
  return post.value.media.filter((m) => String(m?.mediaType || '').toUpperCase() === 'VIDEO' && m?.url)
})

const galleryLayoutClass = computed(() => {
  const n = postImages.value.length
  if (n === 1) return 'gallery--single'
  if (n === 2 || n === 4) return 'gallery--duo'
  return 'gallery--trio'
})

function openLightbox(idx) {
  lightboxIndex.value = idx
}
function stepLightbox(delta) {
  const n = postImages.value.length
  if (!n) return
  lightboxIndex.value = (lightboxIndex.value + delta + n) % n
}

async function load() {
  if (!props.postId) return
  loading.value = true
  error.value = ''
  actionError.value = ''
  lightboxIndex.value = -1
  try {
    const [detail, commentPage] = await Promise.all([
      getPostDetail(props.postId),
      getComments({ postId: props.postId, page: 1, pageSize: 50 }).catch(() => ({ items: [] })),
    ])
    post.value = detail
    comments.value = commentPage?.items || commentPage || []
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

watch(
  () => props.postId,
  (id) => {
    toast.value = ''
    actionError.value = ''
    pendingAction.value = null
    lightboxIndex.value = -1
    if (id) load()
    else {
      post.value = null
      comments.value = []
    }
  },
  { immediate: true }
)

const dialogConfig = computed(() => {
  if (!pendingAction.value) return { open: false, title: '', message: '', confirmText: '确认' }
  const mode = pendingAction.value.mode
  if (mode === 'delete-comment') {
    const snippet = (pendingAction.value.comment?.content || '[图片评论]').slice(0, 28)
    return {
      open: true,
      title: '确认删除评论',
      message: `删除评论“${snippet}”后，小程序与网页端将不再显示该评论，并写入管理员审计日志。`,
      confirmText: '确认删除',
    }
  }
  const titleText = post.value?.title || '该印记'
  if (mode === 'delete') {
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
    message: `下架“${titleText}”后，小程序与网页端将无法继续公开访问。`,
    confirmText: '确认下架',
  }
})

async function executeConfirmed() {
  if (!pendingAction.value) return
  const { mode, comment } = pendingAction.value
  updating.value = true
  actionError.value = ''
  toast.value = ''
  try {
    if (mode === 'delete-comment') {
      await deleteComment(comment.id)
      toast.value = '已删除该条评论'
      pendingAction.value = null
      emit('changed')
      await load()
      return
    }
    if (mode === 'delete') {
      await deletePost(post.value.id)
      pendingAction.value = null
      emit('changed')
      emit('close')
      return
    }
    await updatePostStatus(post.value.id, 'OFFLINE')
    toast.value = '内容已下架'
    pendingAction.value = null
    emit('changed')
    await load()
  } catch (err) {
    actionError.value = err.message
    pendingAction.value = null
  } finally {
    updating.value = false
  }
}

async function restore() {
  if (!post.value) return
  updating.value = true
  actionError.value = ''
  toast.value = ''
  try {
    await updatePostStatus(post.value.id, 'PUBLISHED')
    toast.value = '内容已恢复公开上架'
    emit('changed')
    await load()
  } catch (err) {
    actionError.value = err.message
  } finally {
    updating.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="postId"
      class="dialog-layer detail-modal-layer"
      role="presentation"
      @click.self="!updating && lightboxIndex < 0 && emit('close')"
      @keydown.esc="!updating && (lightboxIndex >= 0 ? (lightboxIndex = -1) : emit('close'))"
    >
      <section class="dialog detail-modal-card" role="dialog" aria-modal="true" aria-label="印记详情弹框">
        <header class="detail-modal-head">
          <div>
            <span class="eyebrow">POST DETAIL · 印记 ID {{ postId }}</span>
            <h2>{{ post?.title || '印记详情' }}</h2>
          </div>
          <div class="detail-modal-head-right">
            <template v-if="post">
              <StatusBadge :value="post.visibility" />
              <StatusBadge :value="post.status" />
            </template>
            <button type="button" class="drawer-close" aria-label="关闭" @click="emit('close')">×</button>
          </div>
        </header>

        <div class="detail-modal-body">
          <p v-if="toast" class="notice notice--success">{{ toast }}</p>
          <p v-if="actionError" class="notice notice--danger" role="alert">{{ actionError }}</p>

          <FeedbackState v-if="loading" title="正在加载印记详情…" />
          <FeedbackState v-else-if="error" title="印记详情加载失败" :description="error" action-label="重试" @action="load" />

          <template v-else-if="post">
            <dl class="detail-meta compact-meta">
              <div>
                <dt>发布者</dt>
                <dd>
                  <button
                    v-if="post.author?.id"
                    type="button"
                    class="table-link"
                    @click="emit('openUser', String(post.author.id))"
                  >
                    {{ post.author.nickname || ('用户 #' + post.author.id) }}
                  </button>
                  <span v-else>{{ post.author?.nickname || '—' }}</span>
                </dd>
              </div>
              <div><dt>发布时间</dt><dd>{{ post.createdAt || '—' }}</dd></div>
              <div><dt>心情</dt><dd>{{ post.mood || '未设置' }}</dd></div>
              <div><dt>校园地点</dt><dd>{{ post.campusLocation || '未设置' }}</dd></div>
            </dl>

            <div class="detail-prose-box">
              <p class="detail-content">{{ post.content || '暂无正文内容' }}</p>
              <div v-if="post.tags?.length" class="tag-list" style="margin-top: 12px">
                <span v-for="tag in post.tags" :key="tag.id"># {{ tag.name }}</span>
              </div>
            </div>

            <!-- 多图自适应画廊（1张居中相框 / 2或4张双列 / 3或5+张九宫格，点击放大查看） -->
            <div v-if="postImages.length" class="detail-media-section">
              <div class="detail-media-caption">
                <span>印记配图（共 {{ postImages.length }} 张）</span>
                <small>点击图片可放大查看原图</small>
              </div>
              <div class="detail-media-gallery" :class="galleryLayoutClass">
                <button
                  v-for="(img, idx) in postImages"
                  :key="idx"
                  type="button"
                  class="gallery-photo-tile"
                  @click="openLightbox(idx)"
                >
                  <img :src="mediaSrc(img)" :alt="`印记图片 ${idx + 1}`" loading="lazy" />
                  <span v-if="postImages.length > 1" class="gallery-index-pill">{{ idx + 1 }} / {{ postImages.length }}</span>
                </button>
              </div>
            </div>

            <div v-if="postVideos.length" class="detail-media-section">
              <div class="detail-media-caption"><span>印记视频</span></div>
              <video
                v-for="(v, idx) in postVideos"
                :key="idx"
                class="detail-video-player"
                :src="mediaSrc(v.url)"
                controls
                preload="metadata"
              />
            </div>

            <section class="modal-sub-section">
              <div class="panel-subhead">
                <h3>该印记下的评论（{{ comments.length }}）</h3>
              </div>
              <p v-if="!comments.length" class="muted-copy">该印记下暂无公开评论。</p>
              <div v-else class="user-record-list">
                <article v-for="c in comments" :key="c.id" class="user-record-item">
                  <div class="user-record-body">
                    <div class="modal-comment-meta">
                      <button
                        v-if="c.author?.id"
                        type="button"
                        class="table-link"
                        @click="emit('openUser', String(c.author.id))"
                      >
                        {{ c.author.nickname || ('用户 #' + c.author.id) }}
                      </button>
                      <strong v-else>{{ c.author?.nickname || '匿名同学' }}</strong>
                      <small>{{ c.createdAt }} · ID {{ c.id }}</small>
                    </div>
                    <p v-if="c.content" class="user-comment-quote">{{ c.content }}</p>
                    <p v-else-if="commentImages(c).length" class="muted-copy" style="margin:0">[图片评论]</p>
                    <div v-if="commentImages(c).length" class="comment-thumbs">
                      <a v-for="(url, idx) in commentImages(c)" :key="idx" :href="mediaSrc(url)" target="_blank" rel="noopener">
                        <img class="postcard-thumb comment-thumb" :src="mediaSrc(url)" alt="评论图片" />
                      </a>
                    </div>
                  </div>
                  <button
                    class="table-link table-link--danger"
                    type="button"
                    @click="pendingAction = { mode: 'delete-comment', comment: c }"
                  >
                    删除评论
                  </button>
                </article>
              </div>
            </section>
          </template>
        </div>

        <footer class="detail-modal-foot">
          <div class="detail-modal-left-actions">
            <template v-if="post">
              <button
                v-if="post.status === 'PUBLISHED'"
                class="danger-button modal-compact-btn"
                type="button"
                :disabled="updating"
                @click="pendingAction = { mode: 'offline' }"
              >
                下架内容
              </button>
              <button
                v-else-if="post.status === 'OFFLINE'"
                class="primary-button modal-compact-btn"
                type="button"
                :disabled="updating"
                @click="restore"
              >
                恢复上架
              </button>
              <button
                class="danger-button modal-compact-btn"
                type="button"
                :disabled="updating"
                @click="pendingAction = { mode: 'delete' }"
              >
                删除内容
              </button>
            </template>
          </div>
          <button class="secondary-button modal-compact-btn" type="button" @click="emit('close')">关闭</button>
        </footer>
      </section>
    </div>

    <!-- 原图放大灯箱 -->
    <div
      v-if="lightboxIndex >= 0 && postImages[lightboxIndex]"
      class="admin-lightbox"
      role="dialog"
      aria-label="原图预览"
      @click.self="lightboxIndex = -1"
    >
      <button type="button" class="lightbox-x" aria-label="关闭原图" @click="lightboxIndex = -1">×</button>
      <button v-if="postImages.length > 1" type="button" class="lightbox-arrow prev" aria-label="上一张" @click="stepLightbox(-1)">‹</button>
      <figure class="lightbox-figure">
        <img :src="mediaSrc(postImages[lightboxIndex])" alt="原图预览" />
        <figcaption>{{ lightboxIndex + 1 }} / {{ postImages.length }}</figcaption>
      </figure>
      <button v-if="postImages.length > 1" type="button" class="lightbox-arrow next" aria-label="下一张" @click="stepLightbox(1)">›</button>
    </div>
  </Teleport>

  <ConfirmDialog
    :open="dialogConfig.open"
    :title="dialogConfig.title"
    :message="dialogConfig.message"
    :confirm-text="dialogConfig.confirmText"
    :busy="updating"
    @cancel="pendingAction = null"
    @confirm="executeConfirmed"
  />
</template>
