(function (root, factory) {
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.SupplierModel = model;
})(globalThis, function () {
  'use strict';

  const gates = [
    { key: 'gate_qualification', name: '企业资质', evidence: '核对营业执照、适用许可及有效期。' },
    { key: 'gate_specification', name: '技术参数符合性', evidence: '逐项核对强制技术规格、偏差表及验证证据。' },
    { key: 'gate_certification', name: '产品认证', evidence: '核验适用产品认证、覆盖型号与有效期。' },
    { key: 'gate_capacity', name: '产能与交付能力', evidence: '核验产能、已排订单、项目交付计划及资源。' },
    { key: 'gate_quality', name: '关键质量要求', evidence: '审查关键安全试验、进场验收标准和整改闭环。' }
  ];

  const metrics = {
    bid_cny: {
      name: '同口径含税报价', min: 0.01, max: 1e12, unit: '元',
      method: '100 × 可评分集合的最低报价 ÷ 本供应商报价。最低报价得 100 分；至少需要两家。',
      evidence: '签章报价和商务澄清。统一数量、配置、税费、运费、安装、质保范围及商定测算时点。'
    },
    firm_price_pct: {
      name: '固定价格覆盖率', min: 0, max: 100, unit: '%', anchors: [0, 100],
      evidence: '报价有效期及调价条款。统一交付观察期，计算固定价金额 ÷ 同口径总报价 × 100。'
    },
    desirable_spec_pct: {
      name: '优选技术条款符合率', min: 0, max: 100, unit: '%', anchors: [60, 100],
      evidence: '同一份优选技术清单。有证据支持的符合项 ÷ 适用优选项 × 100。'
    },
    first_pass_pct: {
      name: '首检合格率', min: 0, max: 100, unit: '%', anchors: [95, 100],
      evidence: '近 12 个月同类产品验收台账。首次验收通过批次 ÷ 首次验收总批次 × 100。'
    },
    traceable_pct: {
      name: '质量可追溯率', min: 0, max: 100, unit: '%', anchors: [80, 100],
      evidence: '同一抽检方案下，具备原材料、生产及测试批次齐全追溯记录的样品数 ÷ 抽检数 × 100。'
    },
    lead_days: {
      name: '承诺交付周期', min: 1, max: 3650, unit: '天', anchors: [90, 30],
      evidence: '书面排产及交付承诺。从下达订单到统一指定交付点的自然日。'
    },
    on_time_pct: {
      name: '历史准时交付率', min: 0, max: 100, unit: '%', anchors: [75, 100],
      evidence: '近 12 个月同类订单记录。按原承诺日完整交付的订单数 ÷ 应交订单数 × 100。'
    },
    response_hours: {
      name: '故障首响承诺', min: 0.1, max: 720, unit: '小时', anchors: [24, 2],
      evidence: '售后 SLA 与服务承诺。按同一故障等级核对受理至首次响应的小时数。'
    },
    sla_close_pct: {
      name: '工单按时闭环率', min: 0, max: 100, unit: '%', anchors: [70, 100],
      evidence: '近 12 个月同类工单。按 SLA 到期前闭环数 ÷ 当期到期工单数 × 100。'
    }
  };

  const dimensions = [
    { key: 'price', name: '价格竞争力', short: '价格', keys: ['bid_cny', 'firm_price_pct'], ratios: [4, 1] },
    { key: 'quality', name: '技术与质量', short: '技术质量', keys: ['desirable_spec_pct', 'first_pass_pct', 'traceable_pct'], ratios: [2, 2, 1] },
    { key: 'delivery', name: '交付能力', short: '交付', keys: ['lead_days', 'on_time_pct'], ratios: [2, 3] },
    { key: 'service', name: '履约与服务', short: '履约服务', keys: ['response_hours', 'sla_close_pct'], ratios: [3, 2] }
  ];

  const groups = [
    { key: 'overall', name: '一级维度', names: dimensions.map(dimension => dimension.name), ratios: [4, 3, 2, 1] },
    ...dimensions.map(dimension => ({
      key: dimension.key, name: dimension.name,
      names: dimension.keys.map(key => metrics[key].name), ratios: dimension.ratios
    }))
  ];
  const headers = [
    'supplier_id', 'supplier_name', 'data_origin', 'comparison_scope', 'evidence_ref',
    ...gates.map(gate => gate.key), ...Object.keys(metrics)
  ];
  const gateValues = ['PASS', 'FAIL', 'PENDING'];
  const randomIndex = { 1: 0, 2: 0, 3: 0.58, 4: 0.90 };
  const threshold = 0.10;

  function defaultComparisons() {
    return Object.fromEntries(groups.map(group => {
      const entries = [];
      group.ratios.forEach((ratio, row) => {
        for (let column = row + 1; column < group.ratios.length; column++) {
          entries.push([row + ':' + column, ratio / group.ratios[column]]);
        }
      });
      return [group.key, Object.fromEntries(entries)];
    }));
  }

  function parseRatio(value) {
    if (typeof value === 'number') return value;
    const text = String(value ?? '').trim();
    const parts = text.match(/^(\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*(\d+(?:\.\d+)?|\.\d+))?$/);
    return parts ? Number(parts[1]) / (parts[2] ? Number(parts[2]) : 1) : NaN;
  }

  function judgmentMatrix(size, comparisons) {
    if (!Object.hasOwn(randomIndex, size)) throw new Error('仅支持 1 至 4 阶判断矩阵。');
    const matrix = Array.from({ length: size }, () => Array(size).fill(1));
    for (let row = 0; row < size; row++) {
      for (let column = row + 1; column < size; column++) {
        const ratio = parseRatio(comparisons?.[row + ':' + column]);
        if (!Number.isFinite(ratio) || ratio < 1 / 9 || ratio > 9) {
          throw new Error('第 ' + (row + 1) + ' 行、第 ' + (column + 1) + ' 列的比较值应在 1/9 至 9 之间。');
        }
        matrix[row][column] = ratio;
        matrix[column][row] = 1 / ratio;
      }
    }
    return matrix;
  }

  const sum = values => values.reduce((total, value) => total + value, 0);
  const dot = (left, right) => sum(left.map((value, index) => value * right[index]));

  function ahp(matrix) {
    const size = matrix.length;
    if (!Object.hasOwn(randomIndex, size)) throw new Error('仅支持 1 至 4 阶判断矩阵。');
    for (const [rowIndex, row] of matrix.entries()) {
      if (row.length !== size || row.some(value => !Number.isFinite(value) || value <= 0)) {
        throw new Error('判断矩阵应为正数方阵。');
      }
      if (row.some((value, columnIndex) => Math.abs(value * matrix[columnIndex]?.[rowIndex] - 1) > 1e-9)) {
        throw new Error('判断矩阵应满足互反性。');
      }
    }
    let weights = Array(size).fill(1 / size);
    for (let iteration = 0; iteration < 1000; iteration++) {
      const product = matrix.map(row => dot(row, weights));
      const total = sum(product);
      const next = product.map(weight => weight / total);
      const converged = Math.max(...next.map((weight, index) => Math.abs(weight - weights[index]))) < 1e-13;
      weights = next;
      if (converged) break;
      if (iteration === 999) throw new Error('主特征向量迭代未收敛。');
    }
    const lambda = sum(matrix.map((row, index) => dot(row, weights) / weights[index])) / size;
    const ci = size > 1 ? Math.max(0, (lambda - size) / (size - 1)) : 0;
    const ri = randomIndex[size];
    const cr = ri ? ci / ri : null;
    return { weights, lambda, ci, ri, cr, accepted: cr === null || cr < threshold };
  }

  function weightModel(comparisons = defaultComparisons()) {
    const checks = Object.fromEntries(groups.map(group => {
      try {
        const matrix = judgmentMatrix(group.names.length, comparisons[group.key]);
        return [group.key, { ...ahp(matrix), matrix }];
      } catch (error) {
        return [group.key, { accepted: false, error: error.message }];
      }
    }));
    const valid = groups.every(group => checks[group.key].accepted);
    const primary = checks.overall.weights ?? [];
    const local = Object.fromEntries(dimensions.map(dimension => [dimension.key, checks[dimension.key].weights ?? []]));
    const global = Object.fromEntries(dimensions.flatMap((dimension, dimensionIndex) =>
      dimension.keys.map((key, metricIndex) => [key, (primary[dimensionIndex] ?? NaN) * (local[dimension.key][metricIndex] ?? NaN)])
    ));
    return { checks, valid, primary, local, global };
  }

  function cell(record, key) {
    return String(record[key] ?? '').trim();
  }

  function numberCell(raw) {
    return /^\+?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw) ? Number(raw) : NaN;
  }

  function validateDataset(dataset) {
    const errors = [];
    const warnings = [];
    const suppliedHeaders = new Set(dataset.headers);
    for (const header of headers) {
      if (!suppliedHeaders.has(header)) errors.push('缺少字段 ' + header + '。');
    }
    for (const header of suppliedHeaders) {
      if (!headers.includes(header)) errors.push('无法识别字段 ' + header + '，请使用本模块的 CSV 模板。');
    }
    const records = dataset.records;
    if (!records.length) errors.push('CSV 需要至少一条供应商记录。');
    if (records.length > 500) errors.push('每个评价批次最多 500 条记录。');
    if (errors.length) return { errors, warnings, rows: [] };

    const ids = new Set();
    const origins = new Set();
    const scopes = new Set();
    const rows = records.map((record, index) => {
      const line = '第 ' + (index + 2) + ' 行';
      const row = Object.fromEntries(headers.map(key => [key, cell(record, key)]));
      const rowLabel = line + (row.supplier_id ? '（' + row.supplier_id + '）' : '');
      for (const key of ['supplier_id', 'supplier_name', 'data_origin', 'comparison_scope']) {
        if (!row[key]) errors.push(rowLabel + ' 缺少 ' + key + '。');
      }
      if (row.supplier_id && ids.has(row.supplier_id.toLowerCase())) errors.push(rowLabel + ' 的供应商编号重复。');
      ids.add(row.supplier_id.toLowerCase());
      if (row.supplier_id.length > 60 || row.supplier_name.length > 60 || row.comparison_scope.length > 200 || row.evidence_ref.length > 240) {
        errors.push(rowLabel + ' 标识、范围或证据索引过长。');
      }
      row.data_origin = row.data_origin.toUpperCase();
      if (!['DEMO', 'IMPORTED'].includes(row.data_origin)) errors.push(rowLabel + ' 的 data_origin 必须为 DEMO 或 IMPORTED。');
      origins.add(row.data_origin);
      scopes.add(row.comparison_scope);
      if (!row.evidence_ref) warnings.push(rowLabel + ' 缺少证据索引，综合评分暂停。');
      for (const { key, name } of gates) {
        const value = row[key].toUpperCase();
        if (!value || value === 'PENDING') warnings.push(rowLabel + ' 的' + name + '待核实。');
        if (value && !gateValues.includes(value)) errors.push(rowLabel + ' 的 ' + key + ' 必须为 PASS、FAIL 或 PENDING。');
        row[key] = value || 'PENDING';
      }
      for (const [key, metric] of Object.entries(metrics)) {
        const raw = row[key];
        const number = numberCell(raw);
        if (!raw) {
          warnings.push(rowLabel + ' 缺少' + metric.name + '。');
          row[key] = null;
        } else if (!Number.isFinite(number) || number < metric.min || number > metric.max) {
          errors.push(rowLabel + ' 的 ' + key + ' 应为 ' + metric.min + ' 至 ' + metric.max + ' 的数字，输入单位为' + metric.unit + '。');
          row[key] = null;
        } else {
          row[key] = number;
        }
      }
      return row;
    });
    if (origins.size > 1) errors.push('一个 CSV 只能包含一种 data_origin。');
    if (scopes.size > 1) errors.push('一个 CSV 只能包含同一份 comparison_scope。');
    if (rows.length === 1) warnings.push('当前仅有一家候选，无法计算相对报价得分。');
    return { errors, warnings, rows: errors.length ? [] : rows, origin: rows[0]?.data_origin, scope: rows[0]?.comparison_scope };
  }

  function admission(row) {
    const failed = gates.filter(gate => row[gate.key] === 'FAIL').map(gate => gate.name);
    const pending = gates.filter(gate => !['PASS', 'FAIL'].includes(row[gate.key])).map(gate => gate.name);
    return { state: failed.length ? '不通过' : pending.length ? '待核实' : '通过', failed, pending };
  }

  function metricScore(key, value, benchmark) {
    const rule = metrics[key];
    if (!rule || !Number.isFinite(value) || value < rule.min || value > rule.max) return null;
    if (key === 'bid_cny') return Number.isFinite(benchmark) && benchmark > 0 ? Math.min(100, 100 * benchmark / value) : null;
    const [zero, hundred] = rule.anchors;
    return Math.min(100, Math.max(0, 100 * (value - zero) / (hundred - zero)));
  }

  function evaluate(rows, weights = weightModel()) {
    const review = rows.map(row => {
      const gate = admission(row);
      const missing = Object.entries(metrics).filter(([key, metric]) =>
        !Number.isFinite(row[key]) || row[key] < metric.min || row[key] > metric.max
      ).map(([, metric]) => metric.name);
      if (!row.evidence_ref) missing.unshift('证据索引');
      const eligible = gate.state === '通过' && missing.length === 0;
      return { row, gate, missing, eligible };
    });
    const comparable = review.filter(item => item.eligible);
    const scopes = new Set(comparable.map(item => item.row.comparison_scope));
    const origins = new Set(comparable.map(item => item.row.data_origin));
    const benchmark = comparable.length >= 2 && scopes.size === 1 && origins.size === 1
      ? Math.min(...comparable.map(item => item.row.bid_cny)) : null;
    const scored = !weights.valid || benchmark === null ? [] : comparable.map(item => {
      const metricScores = Object.fromEntries(Object.keys(metrics).map(key => [key, metricScore(key, item.row[key], benchmark)]));
      const dimensionScores = dimensions.map(dimension => dot(dimension.keys.map(key => metricScores[key]), weights.local[dimension.key]));
      return { id: item.row.supplier_id, name: item.row.supplier_name, metricScores, dimensionScores, total: dot(dimensionScores, weights.primary) };
    });
    return { review, comparableCount: comparable.length, benchmark, scored: rank(scored) };
  }

  function rank(scored) {
    const sorted = scored.slice().sort((first, second) => second.total - first.total || first.id.localeCompare(second.id));
    return sorted.map((candidate, index) => {
      let tied = index;
      while (tied > 0 && Math.abs(sorted[tied - 1].total - candidate.total) < 1e-8) tied--;
      return { ...candidate, rank: tied + 1 };
    });
  }

  function sensitivityWeights(weights, index, target) {
    if (index < 0 || index >= weights.length || !Number.isInteger(index) || !Number.isFinite(target) || target < 0 || target > 1) {
      throw new Error('情景权重应在 0% 至 100% 之间。');
    }
    const remainder = sum(weights.filter((_, weightIndex) => weightIndex !== index));
    if (remainder <= 0) throw new Error('其余维度权重无法按比例分配。');
    return weights.map((weight, weightIndex) => weightIndex === index ? target : weight * (1 - target) / remainder);
  }

  function sensitivity(scored, weights, index, target) {
    const adjusted = sensitivityWeights(weights, index, target);
    return { weights: adjusted, scored: rank(scored.map(item => ({ ...item, total: dot(item.dimensionScores, adjusted) }))) };
  }

  function demoDataset() {
    const examples = [
      ['DE-A', 28500000, 95, 85, 98.2, 93, 52, 91, 6, 87],
      ['DE-B', 29900000, 83, 96, 99.6, 98, 57, 98, 4, 94],
      ['DE-C', 31500000, 90, 91, 97.8, 96, 39, 94, 3, 96],
      ['DE-D', 26300000, 80, 81, 96.5, 90, 33, 86, 12, 78],
      ['DE-E', 27700000, 88, 88, null, 96, 48, 93, 7, 91]
    ];
    const records = examples.map(([id, ...values]) => ({
      supplier_id: id,
      supplier_name: '模拟供应商 ' + id.slice(-1),
      data_origin: 'DEMO',
      comparison_scope: '虚构 UPS 电池包 · 同配置、同税费、同交付范围',
      evidence_ref: 'SYNTHETIC/' + id,
      ...Object.fromEntries(gates.map(({ key }) => [key, 'PASS'])),
      ...Object.fromEntries(Object.keys(metrics).map((key, index) => [key, values[index]])),
      ...(id === 'DE-D' ? { gate_certification: 'FAIL' } : {}),
      ...(id === 'DE-E' ? { gate_capacity: 'PENDING' } : {})
    }));
    return { headers: headers.slice(), records };
  }

  return { gates, metrics, dimensions, groups, headers, threshold, defaultComparisons, parseRatio, judgmentMatrix, ahp, weightModel,
    validateDataset, admission, metricScore, evaluate, sensitivityWeights, sensitivity, demoDataset };
});
