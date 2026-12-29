// 首页爱心与详情页同频点赞共用 RESONATE。
var HEART_OUTLINE = '/assets/icon-heart-outline.png';
var HEART_FILLED = '/assets/icon-heart-filled.png';
var BUBBLE = '/assets/icon-bubble.png';

function text(value) {
  return typeof value === 'string' ? value.trim() : (typeof value === 'number' ? String(value) : '');
}

function idOf(value) {
  var str = text(value);
  return /^[1-9]\d*$/.test(str) ? str : '';
}

Component({
  properties: {
    post: {
      type: Object,
      value: {},
      observer: function (post) {
        this.setData({
          coverImages: this.deriveCovers(post),
          avatarInitial: this.deriveAvatarInitial(post),
          liked: this.deriveLiked(post),
          commentPreviews: this.deriveCommentPreviews(post),
          heartOutline: HEART_OUTLINE,
          heartFilled: HEART_FILLED,
          bubbleIcon: BUBBLE
        });
      }
    },
    showExcerpt: { type: Boolean, value: true }
  },
  data: {
    coverImages: [],
    avatarInitial: '光',
    liked: false,
    commentPreviews: [],
    heartOutline: HEART_OUTLINE,
    heartFilled: HEART_FILLED,
    bubbleIcon: BUBBLE
  },
  methods: {
    openPerson(event) { return require('../../../../services/open-person')(event); },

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
    // 当前用户是否点赞：首页列表由 PostViews.reactions 返回，兼容 RESONATE 字段。
    deriveLiked: function (post) {
      var source = post || {};
      var reactions = Array.isArray(source.reactions) ? source.reactions : [];
      if (reactions.indexOf('RESONATE') !== -1) return true;
      return source.liked === true;
    },
    // 浅灰留言框：取最新两条留言；作者黄标只标记印记作者本人的留言。
    // 数据结构由页面层注入 post.commentPreviews（已归一化），组件只做兜底裁剪。
    deriveCommentPreviews: function (post) {
      var source = post || {};
      var list = Array.isArray(source.commentPreviews) ? source.commentPreviews : [];
      var authorId = source.author && idOf(source.author.id);
      return list.slice(0, 2).map(function (item) {
        var entry = item || {};
        var author = entry.author || {};
        return {
          id: idOf(entry.id),
          author: author,
          content: text(entry.content),
          isAuthor: !!(authorId && idOf(author.id) === authorId)
        };
      }).filter(function (item) { return item.content; });
    },
    open: function () {
      var post = this.data.post || {};
      if (!post.id) return;
      this.triggerEvent('open', { id: String(post.id) });
    },
    // 两个图标点击：catchtap 阻止冒泡，分别抛给页面处理点赞与跳详情留言。
    onAct: function (event) {
      var post = this.data.post || {};
      if (!post.id) return;
      var action = (event.currentTarget.dataset || {}).action;
      if (action === 'like') {
        this.triggerEvent('like', { id: String(post.id), active: this.data.liked });
      } else if (action === 'comment') {
        this.triggerEvent('comment', { id: String(post.id) });
      }
    },
    // 页面点赞成功后回写点亮态；失败时保持原状。
    setLiked: function (liked) {
      this.setData({ liked: !!liked });
    }
  }
});
