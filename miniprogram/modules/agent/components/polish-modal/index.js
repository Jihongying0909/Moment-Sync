const agentClient = require('../../services/client');

Component({
  properties: {
    visible: {
      type: Boolean,
      value: false,
      observer(next) {
        if (next) {
          this.requestPolish();
        }
      }
    },
    title: { type: String, value: '' },
    content: { type: String, value: '' },
    mood: { type: String, value: '' },
    campusLocation: { type: String, value: '' },
    tagIds: { type: Array, value: [] }
  },

  data: {
    loading: false,
    error: '',
    result: null
  },

  methods: {
    requestPolish() {
      const self = this;
      this.setData({ loading: true, error: '', result: null });
      return agentClient.polish({
        title: this.data.title,
        content: this.data.content,
        mood: this.data.mood,
        campusLocation: this.data.campusLocation,
        tagIds: this.data.tagIds
      }).then((result) => {
        self.setData({ result });
      }).catch((err) => {
        self.setData({ error: (err && err.message) || '润色服务暂不可用，你可以继续直接发布' });
      }).finally(() => {
        self.setData({ loading: false });
      });
    },

    onRetry() {
      return this.requestPolish();
    },

    onClose() {
      this.triggerEvent('close', {});
    },

    // 只有用户显式点击「采用并回填」时才将建议传回发布页表单
    onApply() {
      if (!this.data.result) return;
      this.triggerEvent('apply', this.data.result);
    },

    noop() {}
  }
});
