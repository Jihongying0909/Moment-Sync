// 通用「点击即选中」选择弹层：替代原生 picker 的滚轮交互。
// 对外 change 事件的 detail.value 与原生 picker 完全一致：
// selector -> 索引字符串；date -> YYYY-MM-DD；time -> HH:mm。
const core = require('./core');

Component({
  properties: {
    mode: { type: String, value: 'selector' },
    range: { type: Array, value: [] },
    rangeKey: { type: String, value: '' },
    value: { type: null, value: '' },
    start: { type: String, value: '' },
    end: { type: String, value: '' },
    step: { type: Number, value: 5 },
    disabled: { type: Boolean, value: false },
    title: { type: String, value: '请选择' }
  },

  data: {
    visible: false,
    options: [],
    selectedIndex: 0
  },

  methods: {
    onTrigger() {
      if (this.data.disabled) return;
      const options = core.buildOptions(
        this.data.mode,
        this.data.range,
        this.data.rangeKey,
        this.data.value,
        this.data.start,
        this.data.end,
        this.data.step
      );
      let selectedIndex = 0;
      for (let i = 0; i < options.length; i++) {
        if (options[i].selected) { selectedIndex = i; break; }
      }
      this.setData({ visible: true, options: options, selectedIndex: selectedIndex });
    },

    onClose() {
      this.setData({ visible: false });
    },

    onPick(event) {
      const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {};
      const index = Number(dataset.index);
      const options = this.data.options || [];
      if (!Number.isInteger(index) || index < 0 || index >= options.length) return;
      const chosen = options[index];
      this.setData({ visible: false, selectedIndex: index });
      this.triggerEvent('change', { value: chosen.value }, {});
    },

    noop() {}
  }
});
