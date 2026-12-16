Component({
  properties: {
    post: {
      type: Object,
      value: {},
      observer: function (post) {
        this.setData({
          coverImages: this.deriveCovers(post),
          avatarInitial: this.deriveAvatarInitial(post)
        });
      }
    },
    showExcerpt: { type: Boolean, value: true }
  },
  data: {
    coverImages: [],
    avatarInitial: '光'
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
    // 无头像时用昵称首字兜底，WXML 只做展示不调用 JS 方法。
    deriveAvatarInitial: function (post) {
      var source = post || {};
      var author = source.author || {};
      var nickname = typeof author.nickname === 'string' ? author.nickname.trim() : '';
      return nickname ? nickname.charAt(0) : '光';
    },
    open: function () {
      var post = this.data.post || {};
      if (!post.id) return;
      this.triggerEvent('open', { id: String(post.id) });
    }
  }
});
