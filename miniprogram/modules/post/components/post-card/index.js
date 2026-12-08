Component({
  properties: {
    post: {
      type: Object,
      value: {},
      observer: function (post) {
        this.setData({ coverImages: this.deriveCovers(post) });
      }
    },
    showExcerpt: { type: Boolean, value: true }
  },
  data: {
    coverImages: []
  },
  methods: {
    // 首页封面最多展示前三张图片：优先 imageUrls（第二周归一化），兼容 media 与旧单图 imageUrl。
    deriveCovers: function (post) {
      var source = post || {};
      var urls = [];
      if (Array.isArray(source.imageUrls) && source.imageUrls.length) {
        urls = source.imageUrls.slice();
      } else if (Array.isArray(source.media)) {
        urls = source.media.filter(function (item) {
          return item && (item.type === 'IMAGE' || !item.type) && item.url;
        }).map(function (item) { return item.url; });
      } else if (source.imageUrl) {
        urls = [source.imageUrl];
      }
      return urls.filter(Boolean).slice(0, 3);
    },
    open: function () {
      var post = this.data.post || {};
      if (!post.id) return;
      this.triggerEvent('open', { id: String(post.id) });
    }
  }
});
