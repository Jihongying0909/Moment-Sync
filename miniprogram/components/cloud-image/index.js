const images = require('../../services/cloud-images');
Component({
  properties: {
    src: { type: String, value: '', observer: 'loadImage' },
    preview: { type: Boolean, value: false },
    mode: { type: String, value: 'scaleToFill' }
  },
  data: { local: '', error: false },
  methods: {
    loadImage(url) {
      const n = this.loadId = (this.loadId || 0) + 1;
      this.setData({ local: '', error: false });
      if (!url) return;
      images.resolve(url, this.properties.preview === true).then(local => {
        if (n === this.loadId) this.setData({ local });
      }).catch(() => { if (n === this.loadId) this.failed(); });
    },
    retry() {
      images.invalidate(this.properties.src, this.properties.preview === true);
      this.loadImage(this.properties.src);
    },
    loaded() { this.triggerEvent('loaded'); },
    failed() { this.setData({ error: true }); this.triggerEvent('failed'); }
  }
});
