const { getServices } = require('../../../app');
const request = (path, options = {}) => getServices().http.request({ path, method: options.method || 'GET', data: options.data, authRequired: true });
const id = (value) => encodeURIComponent(String(value));
module.exports = {
  listCircles: () => request('/circles'),
  getCircle: (circleId) => request(`/circles/${id(circleId)}`),
  createCircle: (data) => request('/circles', { method: 'POST', data }),
  updateCircle: (circleId, data) => request(`/circles/${id(circleId)}`, { method: 'PUT', data }),
  joinCircle: (circleId) => request(`/circles/${id(circleId)}/members`, { method: 'POST' }),
  leaveCircle: (circleId) => request(`/circles/${id(circleId)}/members/me`, { method: 'DELETE' }),
  pinPost: (circleId, postId, pinned) => request(`/circles/${id(circleId)}/posts/${id(postId)}/pin`, { method: 'PUT', data: { pinned } }),
  removePost: (circleId, postId) => request(`/circles/${id(circleId)}/posts/${id(postId)}`, { method: 'DELETE' }),
  submitReport: (targetType, targetId, reason) => request('/reports', { method: 'POST', data: { targetType, targetId: String(targetId), reason } }),
  listCircleReports: (circleId, params = {}) => request(`/circles/${id(circleId)}/reports`, { data: params }),
  handleCircleReport: (circleId, reportId, action, note = '') => request(`/circles/${id(circleId)}/reports/${id(reportId)}`, { method: 'PATCH', data: { action, note } }),
  listTopics: () => request('/topics'),
  getTopic: (tagId) => request(`/topics/${id(tagId)}`),
  listBuddies: () => request('/buddies'),
  getBuddy: (buddyId) => request(`/buddies/${id(buddyId)}`),
  createBuddy: (data) => request('/buddies', { method: 'POST', data }),
  signupBuddy: (buddyId, message) => request(`/buddies/${id(buddyId)}/signups`, { method: 'POST', data: { message } }),
  listBuddyMessages: (buddyId, page) => request(`/buddies/${id(buddyId)}/messages`, { data: { page, pageSize: 20 } }),
  postBuddyMessage: (buddyId, content) => request(`/buddies/${id(buddyId)}/messages`, { method: 'POST', data: { content } }),
  openBuddyDirect: (buddyId) => request(`/buddies/${id(buddyId)}/direct`, { method: 'POST' }),
  openBuddyGroup: (buddyId) => request(`/buddies/${id(buddyId)}/group`, { method: 'POST' }),
  listSimilarUsers: () => request('/social/similar-users'),
  getDualTimeline: (userId) => request(`/social/dual-timeline/${id(userId)}`)
};
