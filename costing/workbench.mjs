import { materials, pools, steps, measures, defaults, compute, ranked, parameters, readParameters, setPath } from "./model.mjs";
import { sources, assumptions, markets } from "./sources.mjs";
import { donut, pareto, waterfall, sensitivity } from "./charts.mjs";

const { escape: esc, formatNumber: number, percent, metric, downloadCsv } = window.DashboardUI;
const $ = id => document.getElementById(id);
const money = value => number(value, 2);
const unit = value => money(value) + " 元／只";
const text = (id, value) => { $(id).textContent = value; };
const write = (id, html) => { $(id).innerHTML = html; };
const reference = defaults();
const referenceCost = compute(reference);
let state = defaults();
let draft = structuredClone(state);
let result = compute(state);
let selection = null;
let stepIndex = 0;
let edition = "公开演示 · 合成案例";

function table(headers, rows) {
  const wrap = (tag, cells) => cells.map(cell => "<" + tag + ">" + cell + "</" + tag + ">").join("");
  return '<div class="wc-wrap"><table class="wc-table"><thead><tr>' + wrap("th", headers) +
    "</tr></thead><tbody>" + rows.map(row => "<tr>" + wrap("td", row) + "</tr>").join("") + "</tbody></table></div>";
}

function field(label, path, value, kind = "number") {
  const attr = ' data-field="' + path + '"';
  let control;
  if (kind === "method") {
    control = '<select' + attr + '><option value="straight"' + (value === "straight" ? " selected" : "") +
      '>年限平均法</option><option value="sumYears"' + (value === "sumYears" ? " selected" : "") + '>年数总和法</option></select>';
  } else if (kind === "check") {
    control = '<input type="checkbox"' + attr + (value ? " checked" : "") + ">";
  } else {
    const shown = kind === "percent" ? Number((100 * value).toPrecision(12)) : value;
    control = '<input type="number" inputmode="decimal" step="any"' + attr +
      ' data-kind="' + kind + '" value="' + esc(shown) + '">';
  }
  return '<label class="wc-field"><span>' + esc(label) + "</span>" + control + "</label>";
}
function fields(items) {
  return '<div class="wc-fields">' + items.map(item => field(...item)).join("") + "</div>";
}
function dataCell(key) {
  return '<span data-value="' + key + '">—</span>';
}

function renderEditors() {
  write("batch-control", fields([["采购批量（只）", "batch", state.batch]]));
  write("bom-inputs", table(["材料", "净用量", "采购单价", "价内增值税 %", "有效利用率 %", "不含税成本／只"],
    materials.map(([id, label, u, pu]) => {
      const path = "bom." + id + ".";
      const row = state.bom[id];
      return [esc(label) + '<br><small>' + esc(u + " · " + pu) + "</small>",
        field(label + "净用量（" + u + "）", path + "quantity", row.quantity),
        field(label + "采购价（" + pu + "）", path + "price", row.price),
        field(label + "价内增值税百分比", path + "vat", row.vat, "percent"),
        field(label + "有效利用率百分比", path + "yieldRate", row.yieldRate, "percent"), dataCell("bom-" + id)];
    })));
  write("labor-inputs", fields([["综合人工费率（元/h）", "laborRate", state.laborRate],
    ...steps.map(([label], index) => [label + "（h）", "hours." + index, state.hours[index]])]));
  const asset = state.asset;
  write("asset-inputs", fields([["设备原值（元）","asset.original",asset.original],
    ["净残值率 %","asset.salvage",asset.salvage,"percent"],["使用年限","asset.life",asset.life],
    ["折旧方法","asset.method",asset.method,"method"],["核算年度","asset.year",asset.year],
    ["正常年产量（只）","asset.normalVolume",asset.normalVolume],["当前年合格产量（只）","volume",state.volume]]));
  write("abc-inputs", table(["成本池", "标准动因／只", "年度预算（元）", "年度动因覆盖值（0＝自动）", "单只耗用", "实际年度动因", "元／只"],
    pools.map(([id, label, behavior, driver]) => {
      const row = state.abc[id];
      const path = "abc." + id + ".";
      return [esc(label) + "<br><small>" + esc(behavior + " · " + driver) + "</small>",
        field(label + "标准动因", path + "basis", row.basis),
        id === "depreciation" ? dataCell("depreciation-budget") : field(label + "年度预算", path + "annual", row.annual),
        field(label + "年度动因覆盖值，0为自动", path + "manualTotal", row.manualTotal),
        field(label + "单只动因耗用", path + "use", row.use), dataCell("driver-" + id), dataCell("abc-" + id)];
    })));
  write("price-inputs", fields([["期间费用率 %", "pricing.expense", state.pricing.expense, "percent"],
    ["目标利润率 %", "pricing.profit", state.pricing.profit, "percent"],
    ["消费税率 %", "pricing.consumption", state.pricing.consumption, "percent"],
    ["增值税率 %", "pricing.vat", state.pricing.vat, "percent"],
    ["其他费用率 %", "pricing.other", state.pricing.other, "percent"],
    ["目标含税采购价（元／只）", "pricing.target", state.pricing.target]]));
  const o = state.optimization;
  write("opt-inputs", fields([["目标铅利用率 %", "optimization.leadYield", o.leadYield, "percent"],
    ["目标用电（kWh／只）", "optimization.kwh", o.kwh], ["电价（元/kWh）", "optimization.tariff", o.tariff],
    ["目标年产量（只）", "optimization.targetVolume", o.targetVolume], ["ABS降幅 %", "optimization.absDiscount", o.absDiscount, "percent"]]));
  write("opt-results", table(["启用", "措施", "实施条件", "质量约束", "单项节约／只", "采购批量节约"],
    measures.map(([id, label, condition, quality]) => [field("启用" + label, "optimization." + id, o[id], "check"),
      esc(label), esc(condition), esc(quality.replace(",", "、")), dataCell("opt-" + id), dataCell("batch-" + id)])));
  write("contract-inputs", fields([["合同基期铅指数（元／吨）", "contract.leadIndex", state.contract.leadIndex],
    ["基期电池含税采购价（元／只）", "contract.batteryPrice", state.contract.batteryPrice]]));
}

function renderStep() {
  const [label, cost, driver] = steps[stepIndex];
  write("flow", steps.map(([name], index) => '<li><button class="btn" type="button" data-step="' + index +
    '" aria-pressed="' + (index === stepIndex) + '"><span>' + (index + 1) + " →</span>" + esc(name) + "</button></li>").join(""));
  write("step-info", "<strong>" + esc(label) + "</strong><p>对应成本 " + esc(cost) +
    " ｜ 动因证据 " + esc(driver) + " ｜ 模型直接人工 " + unit(result.labor[stepIndex].amount) +
    " ｜ 工序级制造费用 未分配</p>");
}

function renderBreakdown() {
  const section = selection === null ? null : result.groups[selection];
  const rows = section ? section.rows : result.groups;
  const label = section ? section.label : "生产成本";
  const buttons = ["总览", ...result.groups.map(group => group.label)];
  write("drill", buttons.map((name, index) => '<button class="btn" data-select="' + (index - 1) +
    '" aria-pressed="' + (index - 1 === (selection ?? -1)) + '">' + name + "</button>").join(""));
  write("donut", donut(rows, label, selection === null));
  write("cost-table", table(["构成", "元／只", "占本层", "累计", "计算公式"], ranked(rows).map(row =>
    [esc(row.label), money(row.amount), percent(row.share), percent(row.cumulative), esc(row.formula)])));
}

function renderStatic() {
  write("specs", [metric("额定电压","12 V"), metric("10小时率容量","155 Ah"),
    metric("近似重量","47 kg"),metric("15分钟放电","630 W/cell")].join(""));
  write("source-table", table(["来源", "日期", "引用数据", "适用限制"], sources.map(([title,date,value,limit,url]) =>
    ['<a rel="noopener" href="' + url + '">' + esc(title) + "</a>",esc(date),esc(value),esc(limit)])));
  write("assumptions", "<ul>" + assumptions.map(line => "<li>" + esc(line) + "</li>").join("") + "</ul>");
  write("market", table(["公开采购品名", "规格", "数量", "采购单价", "比价口径"], markets.map(([name,spec,count,price,note,source]) =>
    [esc(name),esc(spec),number(count),unit(price),'<a rel="noopener" href="' + sources[source][4] + '">' + esc(note) + "</a>"])));
}

const priceRows = () => [...result.waterfall.slice(0, -1).map(row => [row.label, money(row.amount)]),
  ["不含增值税出厂价", "<strong>" + money(result.exVat) + "</strong>"],
  ["销项增值税", money(result.vat)],
  ["含增值税出厂价", "<strong>" + money(result.inclusive) + "</strong>"]];

function renderReport() {
  write("report", "<h1>SPG12-630W 产品制造成本报告</h1><p>" + esc(edition) +
    " ｜ 年合格产量 " + number(state.volume) + " 只 ｜ 对比采购批量 " + number(state.batch) +
    " 只</p><p>12 V · 155 Ah（10小时率）· 约47 kg · 15分钟630 W/cell（25 ℃，1.67 V/cell）</p>" +
    "<h2>成本拆解</h2>" + table(["分类","元／只","占比"], ranked(result.groups).map(row =>
      [esc(row.label),money(row.amount),percent(row.share)])) +
    table(["材料","净用量","有效利用率","未税金额／只"],result.bom.map(row =>
      [esc(row.label),number(row.quantity,3)+" "+row.unit,percent(row.yieldRate),money(row.amount)])) +
    "<p>直接人工 " + number(result.hours,3) + " h × " + money(state.laborRate) + " 元/h。生产成本 " + unit(result.production) +
    "。</p><h2>生产工艺与ABC</h2><p>" + steps.map(([name]) => esc(name)).join(" → ") +
    "。成本池分配至单只，工序级制造费用未分配。</p>" +
    table(["成本池","年度预算","年度动因","单位分配"],result.abc.map(row =>
      [esc(row.label),money(row.annual),number(row.total,2),money(row.amount)])) +
    "<h2>出厂价格推算</h2><p>不含增值税出厂价＝生产成本 ÷（1−价内费率合计）。含增值税价＝不含增值税出厂价 ×（1＋增值税率）。</p>" +
    table(["组成","元／只"],priceRows()) + waterfall(result.waterfall,result.inclusive) +
    "<p>目标含税采购价对应目标生产成本 " + unit(result.targetProduction) + "。异规格政府采购参考为12 V／100 Ah、810元／只。</p>" +
    "<h2>成本优化</h2>" + table(["措施","启用","单项改善／只","批量改善"],measures.map(([id,label]) =>
      [esc(label),state.optimization[id] ? "是" : "否",money(result.measures[id].saving),money(result.measures[id].batchSaving)])) +
    "<p>组合改善 " + unit(result.optimized.saving) + "。合同±6%免调，超额部分传导50%，当前合同单只调差 " +
    unit(result.contract.adjustment) + "。</p><h2>来源及适用限制</h2><ol>" +
    sources.map(([title,date,value,limit,url]) => '<li><a href="' + url + '">' + esc(title) +
      "</a> · " + esc(date + " · " + value + "。 " + limit) + "</li>").join("") +
    "</ol><p>工程参数与A4报告均来自当前有效输入，所有汇总在展示前保留完整精度。</p>");
}

function renderResults() {
  const r = result;
  text("edition", edition);
  write("metrics", [metric("生产成本／只",unit(r.production)), metric("含增值税出厂价／只",unit(r.inclusive)),
    metric("材料占生产成本",percent(r.production ? r.material / r.production : 0)),
    metric("采购规模",number(state.batch) + " 只", "模型含税货值 ¥" + money(r.inclusive * state.batch))].join(""));
  renderBreakdown();
  renderStep();
  const values = {};
  for (const row of r.bom) values["bom-" + row.id] = money(row.amount);
  for (const row of r.abc) {
    values["abc-" + row.id] = money(row.amount);
    values["driver-" + row.id] = number(row.total, 2);
  }
  values["depreciation-budget"] = money(r.annualDepreciation);
  for (const [id] of measures) {
    values["opt-" + id] = unit(r.measures[id].saving);
    values["batch-" + id] = money(r.measures[id].batchSaving) + " 元";
  }
  for (const element of document.querySelectorAll("[data-value]")) element.textContent = values[element.dataset.value];
  write("pareto", pareto(ranked(r.bom)));
  write("material-change", table(["材料", "变化（元／只）"], [...r.bom.map((row,index) =>
    [esc(row.label),money(row.amount-referenceCost.bom[index].amount)]),
    ["<strong>材料合计变化</strong>", "<strong>" + money(r.material-referenceCost.material) + "</strong>"]]));
  let cumulative = 0;
  write("schedule", table(["折旧年度","年度折旧","累计折旧"], r.schedule.map(row => {
    cumulative += row.amount;
    return [esc(row.label),money(row.amount),money(cumulative)];
  })));
  write("abc-summary", '<p class="wc-callout">人工 ' + unit(r.directLabor) + " ｜ 制造费用 " + unit(r.overhead) +
    " ｜ 固定制造费用年度预算 " + money(r.fixedBudget) + " 元 ｜ 工序级未分配 " + unit(r.unallocated) + "</p>");
  write("price-metrics", [metric("不含增值税出厂价",unit(r.exVat)),metric("含增值税出厂价",unit(r.inclusive)),
    metric("目标生产成本",unit(r.targetProduction),"目标含税采购价反推"),
    metric("与目标生产成本差额", unit(r.production - r.targetProduction),"正数表示当前超目标")].join(""));
  write("waterfall", waterfall(r.waterfall,r.inclusive));
  write("price-table", table(["价格组成","元／只"],priceRows()));
  write("opt-metrics",[metric("组合单只节约",unit(r.optimized.saving)),metric("组合批量节约",money(r.optimized.batchSaving)+" 元"),
    metric("优化后生产成本",unit(r.optimized.production)),metric("优化后含税出厂价",unit(r.optimized.inclusive))].join(""));
  write("sensitivity", [
    ["铅价（元／吨）",r.sensitivity.lead,value => number(value)],
    ["产能利用率",r.sensitivity.volume,value => percent(value,0)],
    ["目标利润率",r.sensitivity.profit,value => percent(value,0)]
  ].map(([label,rows,formatter]) => '<div class="wc-chart-card"><h3>' + label + "</h3>" +
    sensitivity(rows,formatter) + "<details><summary>情景明细</summary>" +
    table([label,"生产成本","含税出厂价"], rows.map(row =>
      [formatter(row.driver),money(row.production),money(row.inclusive)])) + "</details></div>").join(""));
  const c = r.contract;
  write("contract-metrics",[metric("铅指数变动",percent(c.change)),metric("合同调差率",percent(c.rate)),
    metric("合同调差",unit(c.adjustment),"批量调差 ¥" + money(c.batchAdjustment)),metric("调整后含税采购价",unit(c.price))].join(""));
}

function showError(message) {
  text("error",message);
  $("error").hidden = !message;
}
function update(event) {
  const el = event.target;
  const path = el.dataset.field;
  if (!path) return;
  const value = el.type === "checkbox" ? el.checked : el.tagName === "SELECT" ? el.value : el.valueAsNumber;
  setPath(draft,path,el.dataset.kind === "percent" ? value / 100 : value);
  try {
    const next = compute(draft);
    for (const invalid of document.querySelectorAll('[aria-invalid="true"]')) invalid.removeAttribute("aria-invalid");
    state = structuredClone(draft);
    result = next;
    showError("");
    renderResults();
    text("feedback","已重新计算成本与图表。");
  } catch (error) {
    el.setAttribute("aria-invalid","true");
    showError(error.message + " 当前显示最近一次有效的结果。");
  }
}

function replace(next, label) {
  result = compute(next);
  state = next;
  draft = structuredClone(state);
  edition = label;
  showError("");
  renderEditors();
  renderResults();
  text("feedback",label);
}
$("content").addEventListener("input",update);
$("content").addEventListener("click",event => {
  const target = event.target.closest("[data-select],[data-step],[data-drill]");
  if (!target) return;
  if (target.dataset.step !== undefined) {
    stepIndex = Number(target.dataset.step);
    renderStep();
    document.querySelector('[data-step="' + stepIndex + '"]').focus();
    return;
  }
  const id = Number(target.dataset.select ?? target.dataset.drill);
  selection = id < 0 ? null : id;
  renderBreakdown();
  document.querySelector('[data-select="' + id + '"]').focus();
});
$("donut").addEventListener("keydown", event => {
  if (["Enter"," "].includes(event.key) && event.target.hasAttribute("data-drill")) {
    event.preventDefault();
    event.target.dispatchEvent(new MouseEvent("click",{bubbles:true}));
  }
});

$("import-file").addEventListener("change",async event => {
  const picker = event.target;
  const file = picker.files[0];
  if (!file) return;
  try {
    if (file.size > 250000) throw new Error("参数文件请控制在250 KB以内。");
    const raw = (await file.text()).replace(/^\uFEFF/,"");
    if (/\.csv$/i.test(file.name)) {
      const {headers,records} = window.DashboardCsv.parse(raw);
      if (headers.join(",") !== "path,value") throw new Error("请使用 path,value 参数CSV格式。");
      replace(readParameters(records.map(row => [row.path,row.value]),true),"本地导入 · 课程案例");
    } else if (/\.json$/i.test(file.name)) {
      const object = JSON.parse(raw);
      if (!object || Array.isArray(object) || object.schema !== 1) throw new Error("参数JSON需要 schema: 1。");
      replace(readParameters(parameters(object)),"本地导入 · 课程案例");
    } else throw new Error("请选择JSON或CSV参数文件。");
  } catch (error) {
    showError(error.message);
  } finally {
    picker.value = "";
  }
});
$("reset").addEventListener("click",() => replace(defaults(),"公开演示 · 合成案例"));
$("json").addEventListener("click",() => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:"application/json"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "costing-parameters.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
});
$("params-csv").addEventListener("click",() => downloadCsv("costing-parameters.csv",["path","value"],
  parameters(state).map(([path,value]) => ({path,value}))));
$("results-csv").addEventListener("click",() => {
  const records = [["BOM",result.bom],["直接人工",result.labor],["ABC",result.abc],["出厂价",result.waterfall],
    ["汇总",[{label:"生产成本",amount:result.production},{label:"不含增值税出厂价",amount:result.exVat},
      {label:"含增值税出厂价",amount:result.inclusive},{label:"目标生产成本",amount:result.targetProduction}]],
    ["降本",measures.map(([id,label])=>({label,amount:result.measures[id].saving}))],
    ["合同",[{label:"合同调差",amount:result.contract.adjustment}]]].flatMap(([category,rows]) =>
      rows.map(row => ({category,item:row.label,amount:row.amount,formula:row.formula ?? ""})));
  downloadCsv("costing-results.csv",["category","item","amount","formula"],records);
});
window.addEventListener("beforeprint",renderReport);
$("print").addEventListener("click",() => { renderReport(); window.print(); });
renderStatic();
renderEditors();
renderResults();
renderReport();
