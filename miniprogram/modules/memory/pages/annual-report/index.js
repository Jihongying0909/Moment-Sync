const memoryApi = require('../../services/client');

Page({
  data: {
    year: String(new Date().getFullYear()),
    years: [],
    currentSlide: 0,
    totalSlides: 4,
    report: null,
    loading: false,
    error: ''
  },

  onLoad(options) {
    const nowYear = new Date().getFullYear();
    const years = [String(nowYear), String(nowYear - 1), String(nowYear - 2)];
    const requestedYear = options && options.year ? String(options.year) : String(nowYear);
    if (!years.includes(requestedYear)) years.unshift(requestedYear);
    this.setData({ year: requestedYear, years });
    this.loadReport(requestedYear);
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadReport(this.data.year)).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  onSelectYear(event) {
    const year = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.year;
    if (!year || year === this.data.year) return;
    this.setData({ year, currentSlide: 0 });
    this.loadReport(year);
  },

  loadReport(year) {
    this.setData({ loading: true, error: '' });
    return memoryApi.getAnnualReport(year)
      .then((report) => {
        this.setData({ report });
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '加载年度拾光报告失败，请稍后重试' });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  onRetry() {
    return this.loadReport(this.data.year);
  },

  onSlideChange(event) {
    const current = event.detail && typeof event.detail.current === 'number' ? event.detail.current : 0;
    this.setData({ currentSlide: current });
  },

  onPrevSlide() {
    if (this.data.currentSlide > 0) {
      this.setData({ currentSlide: this.data.currentSlide - 1 });
    }
  },

  onNextSlide() {
    if (this.data.currentSlide < this.data.totalSlides - 1) {
      this.setData({ currentSlide: this.data.currentSlide + 1 });
    }
  },

  onOpenHighlight() {
    const post = this.data.report && this.data.report.highlightPost;
    if (!post || !post.id) return;
    Promise.resolve(memoryApi.openPost(post.id)).catch(() => {});
  },

  onOpenBuddy() {
    const buddy = this.data.report && this.data.report.similarBuddy;
    if (!buddy || !buddy.userId) return;
    Promise.resolve(memoryApi.openUserProfile(buddy.userId)).catch(() => {});
  }
});
