const social = require('../../services/client');
const { getServices } = require('../../../../app');

const REPORT_REASONS = ['广告或引流', '不友善或骚扰', '虚假信息', '不适宜内容', '其他原因'];

Page({
    openPerson: require('../../../../services/open-person'),

  data: { id: '', detail: null, reports: [], reportStatus: 'PENDING', loading: true, reportsLoading: false, error: '' },
  onLoad(options) { this.setData({ id: String(options.id || '') }); this.load(); },
  onPullDownRefresh() { this.load().finally(() => wx.stopPullDownRefresh()); },
  load() {
    this.setData({ loading: true, error: '' });
    return social.getCircle(this.data.id)
      .then((detail) => {
        const normalized = { ...detail, posts: Array.isArray(detail.posts) ? detail.posts : [] };
        this.setData({ detail: normalized });
        if (normalized.canManage) return this.loadReports();
        return null;
      })
      .catch((error) => this.setData({ error: error.message }))
      .finally(() => this.setData({ loading: false }));
  },
  loadReports() {
    this.setData({ reportsLoading: true });
    return social.listCircleReports(this.data.id, { status: this.data.reportStatus, page: 1, pageSize: 20 })
      .then((data) => this.setData({ reports: Array.isArray(data) ? data : (data.items || []) }))
      .catch((error) => wx.showToast({ title: error.message, icon: 'none' }))
      .finally(() => this.setData({ reportsLoading: false }));
  },
  changeReportStatus(event) { this.setData({ reportStatus: event.currentTarget.dataset.status }, () => this.loadReports()); },
  toggleMember() {
    const detail = this.data.detail;
    const action = detail.joined ? social.leaveCircle : social.joinCircle;
    action(this.data.id).then(() => this.load()).catch((error) => wx.showToast({ title: error.message, icon: 'none' }));
  },
  openManage() { getServices().router.openCircleEditor(this.data.id); },
  openPost(event) { getServices().router.openDetail(event.currentTarget.dataset.id); },
  togglePin(event) {
    const { id: postId, pinned } = event.currentTarget.dataset;
    social.pinPost(this.data.id, postId, !pinned)
      .then(() => { wx.showToast({ title: pinned ? '已取消置顶' : '已置顶' }); return this.load(); })
      .catch((error) => wx.showToast({ title: error.message, icon: 'none' }));
  },
  removePost(event) {
    const postId = event.currentTarget.dataset.id;
    wx.showModal({ title: '移出圈子', content: '只会将该印记移出本圈，不会删除作者的原始印记。', confirmColor: '#8c3b28', success: ({ confirm }) => {
      if (!confirm) return;
      social.removePost(this.data.id, postId).then(() => { wx.showToast({ title: '已移出圈子' }); this.load(); }).catch((error) => wx.showToast({ title: error.message, icon: 'none' }));
    } });
  },
  reportPost(event) {
    const postId = event.currentTarget.dataset.id;
    wx.showActionSheet({ itemList: REPORT_REASONS, success: ({ tapIndex }) => {
      social.submitReport('POST', postId, REPORT_REASONS[tapIndex])
        .then(() => wx.showToast({ title: '举报已提交' }))
        .catch((error) => wx.showToast({ title: error.message, icon: 'none' }));
    } });
  },
  handleReport(event) {
    const { id: reportId, action } = event.currentTarget.dataset;
    const content = action === 'REMOVE_POST' ? '确认将相关印记移出圈子？' : '确认驳回这条举报？';
    wx.showModal({ title: '处理圈内举报', content, success: ({ confirm }) => {
      if (!confirm) return;
      social.handleCircleReport(this.data.id, reportId, action)
        .then(() => { wx.showToast({ title: '举报已处理' }); return Promise.all([this.load(), this.loadReports()]); })
        .catch((error) => wx.showToast({ title: error.message, icon: 'none' }));
    } });
  }
});
