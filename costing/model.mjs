export const materials = [
  ["lead", "铅当量", "kg", "元／吨"], ["acid", "浓硫酸", "kg", "元／吨"],
  ["water", "去离子水", "kg", "元／kg"], ["abs", "ABS成型壳体", "kg", "元／kg"],
  ["agm", "AGM隔板", "kg", "元／kg"], ["terminal", "金属端子", "kg", "元／kg"],
  ["additives", "添加剂", "份", "元／份"], ["seals", "安全阀及密封组件", "套", "元／套"],
  ["packaging", "包装材料", "套", "元／套"]
];

export const steps = [
  ["铅粉及板栅制造", "铅料、设备折旧、维修", "领退料、设备工时"],
  ["和膏涂板", "铅膏、添加剂、直接人工", "铅膏投料、涂板工时"],
  ["固化干燥", "能源、设备占用", "固化批次、电表用量"],
  ["极板处理", "直接人工、耗材", "合格极板片数、人工工时"],
  ["极群组装", "AGM隔板、直接人工", "极群数量、装配工时"],
  ["铸焊密封", "端子、ABS壳体、密封组件", "焊接工时、气密一次通过率"],
  ["注酸化成", "硫酸、去离子水、能源、环保", "化成电耗、注液量、处理量"],
  ["检测包装", "质量检测、外包装", "检测批次、合格品数量"]
];

export const pools = [
  ["depreciation", "设备折旧", "固定", "机时"],
  ["maintenance", "固定维修", "固定", "机时"],
  ["fixedEnvironment", "固定环保", "固定", "折合只"],
  ["indirectLabor", "间接人工", "固定", "折合只"],
  ["energy", "能源", "变动", "kWh"],
  ["quality", "质量检测", "变动", "检测次数"],
  ["supplies", "辅助耗材", "变动", "折合只"],
  ["variableEnvironment", "变动环保", "变动", "处理当量"]
];

export const measures = [
  ["yield", "提高铅料有效利用率", "建立领退料与回收台账", "容量、高倍率性能和极板一致性"],
  ["energy", "降低单位耗电量", "按化成批次计量，核对实际电价", "容量,化成一次通过率与酸雾治理"],
  ["volume", "提高年度合格产量", "核实瓶颈工位和设备余量", "良率、交付能力与环保设施负荷"],
  ["abs", "降低ABS结构件成本", "确认供应商替代件或加工报价", "阻燃、气密、耐酸和尺寸"]
];

const bom = (quantity, price, vat = 0, yieldRate = 1) => ({ quantity, price, vat, yieldRate });
const pool = (annual, basis, use = basis) => ({ annual, basis, use, manualTotal: 0 });

export function defaults() {
  return {
    schema: 1,
    volume: 100000,
    batch: 1000,
    bom: {
      lead: bom(33, 16175, 0.13, 0.98), acid: bom(3.2, 1827, 0.13), water: bom(6.3, 0.2),
      abs: bom(3, 13), agm: bom(1.2, 32), terminal: bom(0.3, 75), additives: bom(1, 8),
      seals: bom(1, 6), packaging: bom(1, 12)
    },
    hours: [0.15, 0.16, 0.10, 0.11, 0.23, 0.17, 0.16, 0.12],
    laborRate: 35,
    asset: { original: 20000000, salvage: 0.05, life: 10, normalVolume: 100000, method: "straight", year: 1 },
    abc: {
      depreciation: pool(0, 1), maintenance: pool(400000, 1), fixedEnvironment: pool(500000, 1),
      indirectLabor: pool(200000, 1), energy: pool(1200000, 15), quality: pool(500000, 1),
      supplies: pool(400000, 1), variableEnvironment: pool(400000, 1)
    },
    pricing: { expense: 0.10, profit: 0.12, consumption: 0.04, other: 0, vat: 0.13, target: 1100 },
    optimization: { yield: false, energy: false, volume: false, abs: false, leadYield: 0.995, kwh: 13.5,
      tariff: 0.8, targetVolume: 125000, absDiscount: 0.10 },
    contract: { leadIndex: 16175, batteryPrice: 1100 }
  };
}

const sum = values => values.reduce((total, value) => total + value, 0);
const rates = ["expense", "profit", "consumption", "other"];
const ratio = (part, total) => total ? part / total : 0;
const valid = (n, min, max = 1e12) => Number.isFinite(n) && n >= min && n <= max;
const integer = (n, min, max = 1e9) => Number.isInteger(n) && valid(n, min, max);
function need(condition, message) {
  if (!condition) throw new RangeError(message);
}

export function validate(x) {
  need(integer(x.volume, 1) && integer(x.batch, 1), "合格产量和采购批量须为正整数。");
  need(valid(x.laborRate, 0) && x.hours.length === steps.length && x.hours.every(h => valid(h, 0, 24))
    && sum(x.hours) > 0, "人工费率须非负，各工序工时须在0至24小时之间，且总工时须大于0。");
  for (const [id, label] of materials) {
    const { quantity, price, vat, yieldRate } = x.bom[id];
    need(valid(quantity, 0) && valid(price, 0) && valid(vat, 0, 1) && yieldRate > 0
      && valid(yieldRate, 0, 1), label + "用量和价格须非负，税率须在0至100%，利用率须大于0且不超过100%。");
  }
  const a = x.asset;
  need(valid(a.original, 0) && valid(a.salvage, 0, 1) && integer(a.life, 1, 100)
    && integer(a.year, 1, a.life) && integer(a.normalVolume, 1)
    && ["straight", "sumYears"].includes(a.method), "检查折旧原值、残值率、年限、选择年度及正常产量。");
  for (const [id, label] of pools) {
    const { annual, basis, use, manualTotal } = x.abc[id];
    need(valid(annual, 0) && basis > 0 && valid(basis, 0) && valid(use, 0)
      && valid(manualTotal, 0), label + "成本池须非负，标准动因须大于0，单只耗用及年度覆盖动因须非负。");
  }
  const p = x.pricing;
  need([...rates, "vat"].every(key => valid(p[key], 0, 0.999999))
    && sum([...rates, "vat"].map(key => p[key])) < 1 && valid(p.target, 0),
  "税率及费用率须非负，税率、费用率与利润率之和须小于100%。");
  const o = x.optimization;
  need(o.leadYield > 0 && valid(o.leadYield, 0, 1) && valid(o.kwh, 0) && valid(o.tariff, 0)
    && integer(o.targetVolume, 1) && valid(o.absDiscount, 0, 1), "检查降本目标、单位用电、电价及目标产量。");
  need(x.contract.leadIndex > 0 && valid(x.contract.leadIndex, 0)
    && valid(x.contract.batteryPrice, 0), "合同基期铅价须为正数，基期采购价须非负。");
  return x;
}

export function depreciation(asset) {
  const base = asset.original * (1 - asset.salvage);
  return Array.from({ length: asset.life }, (_, index) => {
    const amount = asset.method === "straight"
      ? base / asset.life : base * (asset.life - index) / (asset.life * (asset.life + 1) / 2);
    return { label: "第" + (index + 1) + "年", amount };
  });
}

export function contractAdjustment(base, current, batteryPrice, batch) {
  const change = (current - base) / base;
  const excess = Math.max(0, Math.abs(change) - 0.06);
  const rate = excess > Number.EPSILON ? Math.sign(change) * excess * 0.5 : 0;
  return { change, rate, adjustment: batteryPrice * rate, price: batteryPrice * (1 + rate),
    batchAdjustment: batteryPrice * rate * batch };
}

const priceLabels = { expense: "期间费用", profit: "目标利润", consumption: "消费税", other: "其他适用费用" };

function calculate(input) {
  const bomRows = materials.map(([id, label, unit, priceUnit]) => {
    const row = input.bom[id];
    const divisor = (priceUnit === "元／吨" ? 1000 : 1) * (1 + row.vat);
    const unitNet = row.price / divisor;
    const purchased = row.quantity / row.yieldRate;
    return { id, label, unit, priceUnit, ...row, purchased, unitNet, amount: purchased * unitNet,
      formula: row.quantity + " ÷ " + row.yieldRate + " × " + row.price + " ÷ " + divisor };
  });

  const labor = steps.map(([label], index) => ({
    label, hours: input.hours[index], amount: input.hours[index] * input.laborRate,
    formula: input.hours[index] + " h × " + input.laborRate + " 元/h"
  }));

  const schedule = depreciation(input.asset);
  const annualDepreciation = schedule[input.asset.year - 1].amount;
  const abc = pools.map(([id, label, behavior, driver]) => {
    const row = input.abc[id];
    const annual = id === "depreciation" ? annualDepreciation : row.annual;
    const volume = behavior === "固定" ? input.volume : input.asset.normalVolume;
    const total = row.manualTotal || row.basis * volume;
    const rate = annual / total;
    return { id, label, behavior, driver, annual, total, rate, use: row.use, amount: rate * row.use,
      formula: annual + " ÷ " + total + " × " + row.use };
  });

  const group = (label, rows, formula) => ({ label, rows, amount: sum(rows.map(row => row.amount)), formula });
  const groups = [
    group("直接材料", bomRows, "Σ 材料净用量 ÷ 有效利用率 × 不含增值税单价"),
    group("直接人工", labor, "Σ 工序工时 × 综合人工费率"),
    group("制造费用", abc, "Σ 年度成本池 ÷ 年度动因总量 × 单只动因耗用")
  ];
  const [material, directLabor, overhead] = groups.map(group => group.amount);
  const production = material + directLabor + overhead;
  const unallocated = sum(abc.map(row => row.amount));
  const denominator = 1 - sum(rates.map(key => input.pricing[key]));
  const exVat = production / denominator;
  const vat = exVat * input.pricing.vat;
  const inclusive = exVat + vat;
  const targetProduction = input.pricing.target / (1 + input.pricing.vat) * denominator;
  const waterfall = [{ label: "生产成本", amount: production },
    ...rates.map(key => ({ key, label: priceLabels[key], amount: exVat * input.pricing[key] })),
    { label: "销项增值税", amount: vat }];
  return { bom: bomRows, labor, hours: sum(input.hours), abc, schedule, annualDepreciation, groups, material,
    directLabor, overhead, unallocated, production, exVat, vat, inclusive, targetProduction, waterfall,
    fixedBudget: sum(abc.filter(row => row.behavior === "固定").map(row => row.annual)),
    contract: contractAdjustment(input.contract.leadIndex, input.bom.lead.price, input.contract.batteryPrice, input.batch) };
}

function updateVolume(x, volume) {
  // Existing manual denominators are scaled only in scenario comparisons.
  for (const [id, , behavior] of pools) {
    if (behavior === "固定" && x.abc[id].manualTotal) x.abc[id].manualTotal *= volume / x.volume;
  }
  x.volume = volume;
}

export function compute(input) {
  validate(input);
  const base = calculate(input);
  function compare(enabled) {
    const x = structuredClone(input);
    const o = x.optimization;
    if (enabled.includes("yield")) x.bom.lead.yieldRate = Math.max(x.bom.lead.yieldRate, o.leadYield);
    if (enabled.includes("energy")) {
      // Use the measured tariff for the incremental kWh saving, preserving the base ABC allocation.
      const energy = base.abc.find(row => row.id === "energy");
      const saving = Math.min(energy.amount, Math.max(0, energy.use - o.kwh) * o.tariff);
      x.abc.energy.annual = (energy.amount - saving) / (energy.use || 1) * energy.total;
    }
    if (enabled.includes("volume")) updateVolume(x, Math.max(x.volume, o.targetVolume));
    if (enabled.includes("abs")) x.bom.abs.price *= 1 - o.absDiscount;
    const result = calculate(x);
    const saving = base.production - result.production;
    return { production: result.production, inclusive: result.inclusive, saving, batchSaving: saving * input.batch };
  }
  const sensitivity = {
    lead: [0.8, 0.9, 1, 1.1, 1.2].map(multiplier => {
      const x = structuredClone(input);
      x.bom.lead.price *= multiplier;
      return { driver: x.bom.lead.price, ...calculate(x) };
    }),
    volume: [0.8, 0.9, 1, 1.1, 1.25].map(multiplier => {
      const x = structuredClone(input);
      updateVolume(x, Math.max(1, Math.round(x.volume * multiplier)));
      return { driver: x.volume / x.asset.normalVolume, ...calculate(x) };
    }),
    profit: [-0.04, -0.02, 0, 0.02, 0.04].map(delta => {
      const x = structuredClone(input);
      x.pricing.profit += delta;
      if (!(x.pricing.profit >= 0 && sum([...rates, "vat"].map(key => x.pricing[key])) < 1)) return null;
      return { driver: x.pricing.profit, ...calculate(x) };
    }).filter(Boolean)
  };
  const chosen = measures.map(([id]) => id).filter(id => input.optimization[id]);
  return { ...base, sensitivity, optimized: compare(chosen),
    measures: Object.fromEntries(measures.map(([id]) => [id, compare([id])])) };
}

export function ranked(rows, total = sum(rows.map(row => row.amount))) {
  let cumulative = 0;
  return [...rows].sort((a, b) => b.amount - a.amount).map(row => {
    cumulative += row.amount;
    return { ...row, share: ratio(row.amount, total), cumulative: ratio(cumulative, total) };
  });
}

export function parameters(object, path = "") {
  return Object.entries(object).flatMap(([key, value]) => {
    const field = path ? path + "." + key : key;
    return value !== null && typeof value === "object" ? parameters(value, field) : [[field, value]];
  });
}

export function setPath(object, field, value) {
  const keys = field.split(".");
  const key = keys.pop();
  const parent = keys.reduce((node, part) => node[part], object);
  parent[key] = value;
}

export function readParameters(records, fromCsv = false) {
  const result = defaults();
  const fields = new Map(parameters(result));
  const seen = new Set();
  for (const [field, value] of records) {
    if (!fields.has(field) || seen.has(field)) throw new Error("参数路径未知或重复：" + field);
    const expected = fields.get(field);
    let parsed = value;
    if (fromCsv) {
      if (typeof expected === "number") parsed = value.trim() ? Number(value) : NaN;
      if (typeof expected === "boolean") parsed = value === "true" ? true : value === "false" ? false : value;
    }
    if (typeof parsed !== typeof expected || (field === "schema" && parsed !== 1)) {
      throw new Error("参数类型或版本有误：" + field);
    }
    setPath(result, field, parsed);
    seen.add(field);
  }
  return validate(result);
}
