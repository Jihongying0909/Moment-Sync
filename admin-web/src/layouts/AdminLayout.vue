<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandLogo from '../components/BrandLogo.vue'
import AgentAssistantDrawer from '../components/AgentAssistantDrawer.vue'
import { useAuthStore } from '../stores/auth.js'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const mobileOpen = ref(false)
const agentOpen = ref(false)
const pageTitle = computed(() => route.meta.title || '管理后台')

function logout() {
  auth.logout()
  router.replace({ name: 'login' })
}

function handleExpired() {
  auth.logout()
  router.replace({ name: 'login', query: { reason: 'expired' } })
}

function closeMobile() {
  mobileOpen.value = false
}

onMounted(() => window.addEventListener('admin-session-expired', handleExpired))
onUnmounted(() => window.removeEventListener('admin-session-expired', handleExpired))
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar" :class="{ 'sidebar--open': mobileOpen }">
      <div class="brand">
        <BrandLogo :size="44" />
        <div><strong>拾光同频</strong><span>管理后台</span></div>
      </div>
      <nav class="nav-list" aria-label="后台导航">
        <RouterLink to="/" exact-active-class="is-active" @click="closeMobile">数据概览</RouterLink>
        <RouterLink to="/users" active-class="is-active" @click="closeMobile">用户管理</RouterLink>
        <RouterLink to="/posts" active-class="is-active" @click="closeMobile">内容管理</RouterLink>
        <RouterLink to="/comments" active-class="is-active" @click="closeMobile">评论治理</RouterLink>
        <RouterLink to="/communities" active-class="is-active" @click="closeMobile">话题与圈子</RouterLink>
        <RouterLink to="/scenery" active-class="is-active" @click="closeMobile">校园风物库</RouterLink>
        <RouterLink to="/reports" active-class="is-active" @click="closeMobile">举报审核</RouterLink>
        <RouterLink to="/security" active-class="is-active" @click="closeMobile">敏感词与日志</RouterLink>
      </nav>
      <div class="sidebar__footer">
        <span>{{ auth.profile?.nickname || auth.profile?.username || '管理员' }}</span>
        <button class="text-button" type="button" @click="logout">退出登录</button>
      </div>
    </aside>

    <button v-if="mobileOpen" class="sidebar-backdrop" aria-label="关闭菜单" @click="closeMobile" />

    <main class="main-area">
      <header class="topbar">
        <button class="menu-button" type="button" aria-label="打开菜单" @click="mobileOpen = true">菜单</button>
        <div><p>Moment Sync Admin</p><h1>{{ pageTitle }}</h1></div>
        <div class="topbar__actions"><button class="agent-trigger" type="button" @click="agentOpen = true">✨ AI 运营助手</button><span class="environment-badge">Demo</span></div>
      </header>
      <div class="page-container"><RouterView /></div>
    </main>
    <AgentAssistantDrawer :open="agentOpen" @close="agentOpen = false" />
  </div>
</template>
