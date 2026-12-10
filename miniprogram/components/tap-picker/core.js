// 可点击选择弹层的纯函数核心。零 wx 依赖，便于单测。
// 生成器统一输出 [{value, label, selected}]；change 事件值与微信原生 picker 保持一致：
// selector -> 索引字符串；date -> YYYY-MM-DD；time -> HH:mm。

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function toStr(value) {
  return value === null || value === undefined ? '' : String(value);
}

// 生成 selector 选项；value 为索引（数字或字符串）。
function buildSelectorOptions(range, rangeKey, value) {
  if (!Array.isArray(range)) return [];
  var index = Number(value);
  if (!isFinite(index) || index < 0 || index >= range.length) index = -1;
  return range.map(function (item, idx) {
    var label = '';
    if (item !== null && typeof item === 'object') {
      label = toStr(rangeKey ? item[rangeKey] : (item.label !== undefined ? item.label : item.name));
    } else {
      label = toStr(item);
    }
    return { index: idx, value: String(idx), label: label, selected: idx === index };
  });
}

function dateParts(value) {
  var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toStr(value));
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function daysInMonth(year, month) {
  if (month < 1 || month > 12) return 0;
  return new Date(year, month, 0).getDate();
}

function todayStr() {
  var now = new Date();
  return now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
}

// 生成 [start, end] 内的日期选项（含端点）。start/end 缺省时各回退一年。
// 选项过多时按步长抽样，保证列表可滚动且点击命中即可选中。
function buildDateOptions(value, start, end, today) {
  var base = today || todayStr();
  var parsed = dateParts(value);
  var baseParts = dateParts(base) || { year: new Date().getFullYear(), month: new Date().getMonth() + 1, day: new Date().getDate() };
  var anchorMs = new Date(baseParts.year, baseParts.month - 1, baseParts.day).getTime();
  var centerMs = parsed ? new Date(parsed.year, parsed.month - 1, parsed.day).getTime() : anchorMs;
  var startMs = dateParts(start)
    ? new Date(dateParts(start).year, dateParts(start).month - 1, dateParts(start).day).getTime()
    : centerMs - 365 * 24 * 3600 * 1000;
  var endMs = dateParts(end)
    ? new Date(dateParts(end).year, dateParts(end).month - 1, dateParts(end).day).getTime()
    : centerMs + 365 * 24 * 3600 * 1000;
  if (startMs > endMs) {
    var t = startMs; startMs = endMs; endMs = t;
  }
  // 仅当传入了合法当前值时，才扩展区间以容纳它来回显选中态；
  // 空值场景严格保留 start/end 约束（如胶囊开启不能含今天）。
  if (parsed) {
    if (centerMs < startMs) startMs = centerMs;
    if (centerMs > endMs) endMs = centerMs;
  }

  var totalDays = Math.floor((endMs - startMs) / (24 * 3600 * 1000)) + 1;
  var step = totalDays > 400 ? Math.ceil(totalDays / 400) : 1;
  var options = [];
  var selectedValue = dateParts(value) ? value : '';
  for (var offset = 0; offset < totalDays; offset += step) {
    var d = new Date(startMs + offset * 24 * 3600 * 1000);
    var text = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    options.push({ value: text, label: text, selected: text === selectedValue });
  }
  return options;
}

// 生成 time 选项（00:00 起，默认每 5 分钟一档，共 288 项；可配置 step）。
function buildTimeOptions(value, step) {
  var minutes = Number(step) > 0 ? Number(step) : 5;
  var selected = toStr(value);
  var options = [];
  for (var h = 0; h < 24; h++) {
    for (var m = 0; m < 60; m += minutes) {
      var text = pad2(h) + ':' + pad2(m);
      options.push({ value: text, label: text, selected: text === selected });
    }
  }
  // 若当前值不在步长档位上，补一项以免选中态丢失。
  if (selected && !options.some(function (o) { return o.value === selected; })) {
    options.push({ value: selected, label: selected, selected: true });
  }
  return options;
}

function buildOptions(mode, range, rangeKey, value, start, end, step, today) {
  if (mode === 'date') return buildDateOptions(value, start, end, today);
  if (mode === 'time') return buildTimeOptions(value, step);
  return buildSelectorOptions(range, rangeKey, value);
}

module.exports = {
  pad2: pad2,
  toStr: toStr,
  buildSelectorOptions: buildSelectorOptions,
  buildDateOptions: buildDateOptions,
  buildTimeOptions: buildTimeOptions,
  buildOptions: buildOptions,
  dateParts: dateParts,
  daysInMonth: daysInMonth,
  todayStr: todayStr
};
