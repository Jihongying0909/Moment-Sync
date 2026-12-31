import { request } from './http.js'
import { normalizePage, normalizePost, normalizeStatistics, normalizeUser } from './normalizers.js'

export async function getStatistics() {
  return normalizeStatistics(await request('/admin/statistics'))
}

export async function getUsers(params = {}) {
  const data = await request('/admin/users', { query: params })
  return normalizePage(data, normalizeUser)
}

export async function getUserDetail(id) {
  return request(`/admin/users/${encodeURIComponent(String(id))}`)
}

export async function getPosts(params = {}) {
  const data = await request('/admin/posts', { query: params })
  return normalizePage(data, normalizePost)
}

export async function getPostDetail(id) {
  return normalizePost(await request(`/admin/posts/${encodeURIComponent(String(id))}`))
}

export async function updatePostStatus(id, status) {
  return request(`/admin/posts/${encodeURIComponent(String(id))}/status`, {
    method: 'PATCH',
    body: { status },
  })
}

export const getDashboard = () => request('/admin/dashboard')
export const updateUserStatus = (id, status) => request(`/admin/users/${encodeURIComponent(String(id))}/status`, { method: 'PATCH', body: { status } })
export const deletePost = (id) => request(`/admin/posts/${encodeURIComponent(String(id))}`, { method: 'DELETE' })
export const getComments = (params = {}) => request('/admin/comments', { query: params })
export const deleteComment = (id) => request(`/admin/comments/${encodeURIComponent(String(id))}`, { method: 'DELETE' })
export const getCircles = (params = {}) => request('/admin/circles', { query: params })
export const getCircleDetail = (id) => request(`/admin/circles/${encodeURIComponent(String(id))}`)
export const updateCircleStatus = (id, status) => request(`/admin/circles/${encodeURIComponent(String(id))}/status`, { method: 'PATCH', body: { status } })
export const getTopics = (params = {}) => request('/admin/topics', { query: params })
export const getTopicDetail = (id) => request(`/admin/topics/${encodeURIComponent(String(id))}`)
export const createTopic = (body) => request('/admin/topics', { method: 'POST', body })
export const updateTopic = (id, body) => request(`/admin/topics/${encodeURIComponent(String(id))}`, { method: 'PUT', body })
export const updateTopicStatus = (id, status) => request(`/admin/topics/${encodeURIComponent(String(id))}/status`, { method: 'PATCH', body: { status } })
export const getAdminBuddies = (params = {}) => request('/admin/buddies', { query: params })
export const getAdminBuddyDetail = (id) => request(`/admin/buddies/${encodeURIComponent(String(id))}`)
export const updateAdminBuddyStatus = (id, status) => request(`/admin/buddies/${encodeURIComponent(String(id))}/status`, { method: 'PATCH', body: { status } })
export const getReports = (params = {}) => request('/admin/reports', { query: params })
export const resolveReport = (id, action, note = '') => request(`/admin/reports/${encodeURIComponent(String(id))}`, { method: 'PATCH', body: { action, note } })
export const getReportAiSuggestion = (id) => request(`/admin/reports/${encodeURIComponent(String(id))}/ai-suggest`, { method: 'POST' })
export const getScenerySpots = (params = {}) => request('/admin/scenery/spots', { query: params })
export const createScenerySpot = (body) => request('/admin/scenery/spots', { method: 'POST', body })
export const updateScenerySpot = (id, body) => request(`/admin/scenery/spots/${encodeURIComponent(String(id))}`, { method: 'PUT', body })
export const deleteScenerySpot = (id) => request(`/admin/scenery/spots/${encodeURIComponent(String(id))}`, { method: 'DELETE' })
export const getSceneryPostcards = (params = {}) => request('/admin/scenery/postcards', { query: params })
export const updateSceneryPostcardStatus = (id, status) => request(`/admin/scenery/postcards/${encodeURIComponent(String(id))}/status`, { method: 'PATCH', body: { status } })
export const getAgentDailyBrief = (refresh = false) => request('/admin/agent/daily-brief', refresh ? { query: { refresh: true } } : undefined)
export const askAgent = (question, history = []) => request('/admin/agent/query', { method: 'POST', body: { question, history } })
export const getSensitiveWords = () => request('/admin/sensitive-words')
export const createSensitiveWord = (word) => request('/admin/sensitive-words', { method: 'POST', body: { word } })
export const deleteSensitiveWord = (id) => request(`/admin/sensitive-words/${encodeURIComponent(String(id))}`, { method: 'DELETE' })
export const getAuditLogs = (params = {}) => request('/admin/audit-logs', { query: params })
