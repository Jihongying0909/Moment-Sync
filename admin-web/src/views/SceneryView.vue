<script setup>
import { mediaSrc } from '../api/media.js'
import { computed, onMounted, reactive, ref } from 'vue'
import { createScenerySpot, deleteScenerySpot, getSceneryPostcards, getScenerySpots, updateSceneryPostcardStatus, updateScenerySpot } from '../api/admin.js'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackState from '../components/FeedbackState.vue'

const tab = ref('spots')
const spots = ref([])
const postcards = ref([])
const loading = ref(false)
const error = ref('')
const toast = ref('')
const editorOpen = ref(false)
const saving = ref(false)
const editingId = ref('')
const pendingAction = ref(null)
const acting = ref(false)
const filter = reactive({ campus: '', status: '', keyword: '' })
const form = reactive(emptySpot())

function emptySpot() { return { name: '', campus: 'YUEHAI', category: 'FLORA', bloomMonths: [], photoTip: '', mapX: 50, mapY: 50, coverUrl: '', status: 'ACTIVE' } }
function itemsOf(data) { return Array.isArray(data) ? data : data?.items || [] }
function copyForm(source = emptySpot()) { Object.assign(form, emptySpot(), source, { bloomMonths: Array.isArray(source.bloomMonths) ? source.bloomMonths.map(Number) : [] }) }
function closeEditor() { editorOpen.value = false; editingId.value = ''; copyForm() }
function openCreate() { editingId.value = ''; copyForm(); editorOpen.value = true }
function openEdit(row) { editingId.value = String(row.id); copyForm(row); editorOpen.value = true }
const coordinateError = computed(() => Number(form.mapX) < 0 || Number(form.mapX) > 100 || Number(form.mapY) < 0 || Number(form.mapY) > 100)

async function load() {
  loading.value = true; error.value = ''
  try {
    if (tab.value === 'spots') spots.value = itemsOf(await getScenerySpots(filter))
    else postcards.value = itemsOf(await getSceneryPostcards({ status: filter.status }))
  } catch (err) { error.value = err.message }
  finally { loading.value = false }
}
async function save() {
  if (!form.name.trim() || coordinateError.value) return
  saving.value = true; error.value = ''; toast.value = ''
  const payload = { ...form, name: form.name.trim(), photoTip: form.photoTip.trim(), mapX: Number(form.mapX), mapY: Number(form.mapY), bloomMonths: [...form.bloomMonths].map(Number).sort((a,b)=>a-b) }
  try { if (editingId.value) await updateScenerySpot(editingId.value, payload); else await createScenerySpot(payload); toast.value = editingId.value ? '风物点位已更新' : '风物点位已新增'; closeEditor(); await load() }
  catch (err) { error.value = err.message }
  finally { saving.value = false }
}

function askRemoveSpot(row) {
  pendingAction.value = { type: 'delete-spot', row }
}
async function moderate(row, status) {
  if (status === 'OFFLINE') {
    pendingAction.value = { type: 'offline-postcard', row }
    return
  }
  try { await updateSceneryPostcardStatus(row.id, status); toast.value = '明信片已通过'; await load() }
  catch (err) { error.value = err.message }
}

const dialogConfig = computed(() => {
  if (!pendingAction.value) return { open: false, title: '', message: '', confirmText: '确认' }
  if (pendingAction.value.type === 'delete-spot') {
    return {
      open: true,
      title: '确认删除风物点位',
      message: `删除风物点位“${pendingAction.value.row?.name || ''}”后，风物地图与集章册将不再公开展示该点位。`,
      confirmText: '确认删除',
    }
  }
  return {
    open: true,
    title: '确认下架明信片',
    message: `下架“${pendingAction.value.row?.spotName || '该实拍明信片'}”后，该明信片将无法继续在风物墙公开展示。`,
    confirmText: '确认下架',
  }
})

async function executeConfirmed() {
  if (!pendingAction.value) return
  acting.value = true; error.value = ''; toast.value = ''
  try {
    if (pendingAction.value.type === 'delete-spot') {
      await deleteScenerySpot(pendingAction.value.row.id)
      toast.value = '风物点位已删除'
    } else {
      await updateSceneryPostcardStatus(pendingAction.value.row.id, 'OFFLINE')
      toast.value = '明信片已下架'
    }
    pendingAction.value = null
    await load()
  } catch (err) {
    error.value = err.message
    pendingAction.value = null
  } finally {
    acting.value = false
  }
}

function switchTab(value) { tab.value = value; filter.status = ''; load() }
onMounted(load)
</script>

<template>
  <section>
    <div class="section-heading"><div><h2>校园风物库</h2><p>维护双校区点位、赏期坐标与用户实拍明信片。</p></div><button v-if="tab==='spots'" class="primary-button" type="button" @click="openCreate">新增风物</button></div>
    <p v-if="toast" class="notice notice--success">{{ toast }}</p>
    <div class="paper-tabs"><button :class="{active:tab==='spots'}" @click="switchTab('spots')">风物点位</button><button :class="{active:tab==='postcards'}" @click="switchTab('postcards')">明信片审核</button></div>
    <form class="filter-bar" @submit.prevent="load"><input v-if="tab==='spots'" v-model="filter.keyword" placeholder="搜索点位名称" /><select v-if="tab==='spots'" v-model="filter.campus"><option value="">全部校区</option><option value="YUEHAI">粤海校区</option><option value="LIHU">丽湖校区</option></select><select v-model="filter.status"><option value="">全部状态</option><template v-if="tab==='spots'"><option value="ACTIVE">启用</option><option value="DISABLED">停用</option></template><template v-else><option value="PENDING">待审核</option><option value="APPROVED">已通过</option><option value="OFFLINE">已下架</option></template></select><button class="secondary-button" type="submit">查询</button></form>
    <FeedbackState v-if="error" title="校园风物数据加载失败" :description="error" action-label="重试" @action="load" />
    <div v-else class="table-card"><div class="table-scroll"><table v-if="tab==='spots'"><thead><tr><th>风物点位</th><th>校区 / 分类</th><th>赏期</th><th>地图坐标</th><th>状态</th><th>操作</th></tr></thead><tbody><tr v-if="loading"><td colspan="6" class="table-message">正在翻阅校园风物手账…</td></tr><tr v-else-if="!spots.length"><td colspan="6" class="table-message">暂无风物点位</td></tr><tr v-for="row in spots" :key="row.id"><td class="scenery-name"><img v-if="row.coverUrl" :src="mediaSrc(row.coverUrl)" alt="" /><div><strong>{{row.name}}</strong><small>{{row.photoTip||'暂无拍摄贴士'}}</small></div></td><td>{{row.campus==='LIHU'?'丽湖':'粤海'}} · {{row.category}}</td><td>{{(row.bloomMonths||[]).join('、')||'全年'}}</td><td>{{row.mapX}}, {{row.mapY}}</td><td>{{row.status==='DISABLED'?'停用':'启用'}}</td><td class="actions"><button class="table-link" type="button" @click="openEdit(row)">编辑</button><button class="table-link table-link--danger" type="button" @click="askRemoveSpot(row)">删除</button></td></tr></tbody></table>
      <table v-else><thead><tr><th>明信片</th><th>风物</th><th>发布者</th><th>状态</th><th>操作</th></tr></thead><tbody><tr v-if="loading"><td colspan="5" class="table-message">正在加载明信片…</td></tr><tr v-else-if="!postcards.length"><td colspan="5" class="table-message">暂无待审核明信片</td></tr><tr v-for="row in postcards" :key="row.id"><td><img class="postcard-thumb" :src="mediaSrc(row.imageUrl)" alt="明信片预览" /></td><td>{{row.spotName||'—'}}</td><td>{{row.authorNickname||row.userNickname||'—'}}</td><td>{{row.status||'PENDING'}}</td><td class="actions"><button class="table-link" type="button" @click="moderate(row,'APPROVED')">通过</button><button class="table-link table-link--danger" type="button" @click="moderate(row,'OFFLINE')">下架</button></td></tr></tbody></table></div></div>

    <Teleport to="body"><div v-if="editorOpen" class="dialog-layer"><form class="dialog scenery-editor" @submit.prevent="save"><header><div><span class="eyebrow">Scenery spot</span><h2>{{editingId?'编辑风物':'新增风物'}}</h2></div><button type="button" class="drawer-close" @click="closeEditor">×</button></header><div class="form-grid"><label>点位名称<input v-model="form.name" maxlength="60" required /></label><label>校区<select v-model="form.campus"><option value="YUEHAI">粤海校区</option><option value="LIHU">丽湖校区</option></select></label><label>分类<select v-model="form.category"><option value="FLORA">四季花木</option><option value="ARCHITECTURE">校园建筑</option><option value="LIFESTYLE">校园生活</option></select></label><label>状态<select v-model="form.status"><option value="ACTIVE">启用</option><option value="DISABLED">停用</option></select></label><label>地图 X（0–100）<input v-model.number="form.mapX" type="number" min="0" max="100" step="0.1" /></label><label>地图 Y（0–100）<input v-model.number="form.mapY" type="number" min="0" max="100" step="0.1" /></label><label class="form-grid__wide">封面地址<input v-model="form.coverUrl" placeholder="/uploads/scenery/..." /></label><label class="form-grid__wide">拍摄贴士<textarea v-model="form.photoTip" rows="3" maxlength="300" /></label></div><fieldset class="month-picker"><legend>赏期月份</legend><label v-for="month in 12" :key="month"><input v-model="form.bloomMonths" type="checkbox" :value="month" />{{month}}月</label></fieldset><p v-if="coordinateError" class="form-error">地图坐标必须在 0–100 之间。</p><div class="dialog__actions"><button class="secondary-button" type="button" @click="closeEditor">取消</button><button class="primary-button" :disabled="saving||coordinateError||!form.name.trim()">{{saving?'保存中…':'保存'}}</button></div></form></div></Teleport>
    <ConfirmDialog
      :open="dialogConfig.open"
      :title="dialogConfig.title"
      :message="dialogConfig.message"
      :confirm-text="dialogConfig.confirmText"
      :busy="acting"
      @cancel="pendingAction = null"
      @confirm="executeConfirmed"
    />
  </section>
</template>
