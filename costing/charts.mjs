const colors = ["#147e72", "#3479a7", "#be7628", "#7674ac", "#696b71", "#568f62", "#a75564", "#377689", "#6e8f9e"];
const palette = index => colors[index % colors.length];
const { escape: esc, formatNumber: number, percent } = window.DashboardUI;
const total = rows => rows.reduce((sum, row) => sum + row.amount, 0);
const svg = (width, height, label, contents) => '<svg class="wc-svg" role="img" aria-label="' +
  esc(label) + '" viewBox="0 0 ' + width + ' ' + height + '">' + contents + '</svg>';
const tx = (x, y, value, anchor = "start") => '<text x="' + x + '" y="' + y +
  '" text-anchor="' + anchor + '">' + esc(value) + '</text>';
const rect = (x, y, w, h, fill) => '<rect x="' + x + '" y="' + y + '" width="' + w +
  '" height="' + h + '" rx="2" fill="' + fill + '"/>';

export function donut(rows, label, selectable) {
  const aggregate = total(rows);
  let offset = 0;
  const segments = rows.map((item, index) => {
    const span = aggregate ? 100 * item.amount / aggregate : 0;
    const title = item.label + " · " + number(item.amount, 2) + " 元";
    const action = selectable && span > 0 ? ' data-drill="' + index + '" tabindex="0" role="button" aria-label="' +
      esc(title) + '"' : "";
    const markup = '<circle cx="170" cy="132" r="91" fill="none" stroke="' + palette(index) +
      '" stroke-width="32" pathLength="100" stroke-dasharray="' + span + ' ' + (100 - span) +
      '" stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 170 132)"' + action +
      '><title>' + esc(title) + '</title></circle>';
    offset += span;
    return markup;
  }).join("");
  return svg(340, 264, label, '<circle cx="170" cy="132" r="91" fill="none" stroke="#e1ebe9" stroke-width="32"/>' +
    segments + tx(170, 124, label, "middle") + tx(170, 149, number(aggregate, 2) + " 元／只", "middle"));
}

export function pareto(rows) {
  const max = rows[0]?.amount || 1;
  const width = 470;
  const left = 124;
  const span = 255;
  const points = [];
  let markup = tx(left, 17, "金额（元）") + tx(460, 17, "累计占比", "end");
  rows.forEach((row, index) => {
    const y = 34 + 27 * index;
    const w = span * row.amount / max;
    points.push((left + row.cumulative * span) + "," + (y + 7));
    markup += tx(5, y + 11, row.label) + rect(left, y, w, 14, "#28877c") +
      tx(462, y + 11, percent(row.cumulative, 1), "end");
  });
  markup += '<polyline points="' + points.join(" ") + '" stroke="#b46823" stroke-width="2" fill="none"/>';
  return svg(width, 42 + rows.length * 27, "材料成本条形与累计占比折线", markup);
}

export function waterfall(rows, inclusive) {
  const width = 510;
  const top = 27;
  const bottom = 206;
  const scale = (bottom - top) / (inclusive || 1);
  const short = ["生产成本", "期间费用", "目标利润", "消费税", "其他费用", "增值税", "含税价"];
  const items = [...rows, { label: "含税价", amount: inclusive }];
  let before = 0;
  let markup = '<path class="wc-grid" d="M 12 ' + bottom + ' H 500"/>';
  items.forEach((row, index) => {
    const final = index === items.length - 1;
    const running = final ? inclusive : before + row.amount;
    const x = 14 + 71 * index;
    const y = bottom - scale * running;
    markup += rect(x, y, 55, Math.max(1, row.amount * scale), final ? "#183945" : palette(index)) +
      tx(x + 27, Math.max(15, y - 5), number(row.amount, 2), "middle") +
      tx(x + 27, 226, short[index], "middle");
    if (!final) markup += '<path class="wc-grid" d="M ' + (x + 55) + ' ' + y + ' h 16"/>';
    before = running;
  });
  return svg(width, 238, "生产成本至含增值税出厂价瀑布图，单位元每只", markup);
}

export function sensitivity(rows, format) {
  const width = 350;
  const min = Math.min(...rows.map(row => row.inclusive));
  const max = Math.max(...rows.map(row => row.inclusive));
  const points = rows.map((row, index) => ({ x: 30 + 290 * index / Math.max(rows.length - 1, 1),
    y: 105 - (row.inclusive - min) / (max - min || 1) * 75, row }));
  return svg(width, 132, "敏感性情景的含增值税出厂价", '<path class="wc-grid" d="M 15 108 H 335"/>' +
    '<polyline fill="none" stroke="#18877a" stroke-width="2" points="' +
    points.map(({x,y}) => x + "," + y).join(" ") + '"/>' +
    points.map(({x,y,row}) => '<circle cx="' + x + '" cy="' + y + '" r="3.5" fill="#18877a"/>' +
      tx(x, y - 7, number(row.inclusive, 0), "middle") + tx(x, 125, format(row.driver), "middle")).join(""));
}
