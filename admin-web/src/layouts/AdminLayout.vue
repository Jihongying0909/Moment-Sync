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
        <RouterLink to="/" exact-active-class="is-active" @click="closeMobile"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 3h7v7H3z M14 3h7v11h-7z M3 14h7v7H3z M14 18h7v3h-7z"/></svg>数据概览</RouterLink>
        <RouterLink to="/users" active-class="is-active" @click="closeMobile"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 21v-2a6 6 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M16 4q6 3 0 6 M17 14q5 1 4 7"/></svg>用户管理</RouterLink>
        <RouterLink to="/posts" active-class="is-active" @click="closeMobile"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3"/></svg>内容管理</RouterLink>
        <RouterLink to="/comments" active-class="is-active" @click="closeMobile"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 4h16v13H9l-5 4z M8 9h8 M8 13h5"/></svg>评论治理</RouterLink>
        <RouterLink to="/communities" active-class="is-active" @click="closeMobile"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M14 9a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M22 15a6 6 0 1 1-12 0 6 6 0 0 1 12 0"/></svg>话题与圈子</RouterLink>
        <RouterLink to="/scenery" active-class="is-active" @click="closeMobile"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 4h18v16H3z M3 17l6-7 5 6 3-3 4 4 M17 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0"/></svg>校园风物库</RouterLink>
        <RouterLink to="/reports" active-class="is-active" @click="closeMobile"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3l10 18H2z M12 10v4 M12 17v.2"/></svg>举报审核</RouterLink>
        <RouterLink to="/security" active-class="is-active" @click="closeMobile"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2l8 4v6q0 6-8 10-8-4-8-10V6z M8 12l3 3 5-6"/></svg>敏感词与日志</RouterLink>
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
