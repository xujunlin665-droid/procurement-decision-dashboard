(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./case-data.js'));
  else root.ProcurementCost = factory(root.ProcurementCaseData);
})(globalThis, function (caseData) {
  'use strict';

  const { rows } = caseData;

  const shouldCostLabels = Object.freeze([
    '直接材料', '直接人工', '制造费用（含正常质量成本）', '包装及交付', '商业费用及其他服务'
  ]);

  const qfdData = Object.freeze({
    features: Object.freeze(['电池性能', '配置', '电池架', '连接线', '托盘', '电缆', '安装', '交付', '质保']),
    requirements: Object.freeze(['负载功率', '备电时长', '交付要求', '质保要求', '电气安全', '结构安全', '防漏液', '安装维护', '成本控制']),
    matrix: Object.freeze([
      [9, 9, 0, 3, 0, 3, 1, 0, 0],
      [9, 9, 0, 1, 0, 1, 1, 0, 0],
      [3, 3, 3, 3, 1, 3, 3, 9, 0],
      [3, 1, 1, 1, 1, 1, 3, 0, 9],
      [3, 3, 1, 9, 0, 9, 9, 0, 1],
      [1, 3, 9, 0, 1, 0, 9, 0, 1],
      [3, 0, 1, 0, 9, 0, 3, 0, 1],
      [1, 3, 9, 3, 3, 3, 9, 1, 3],
      [9, 9, 9, 9, 3, 3, 3, 3, 3]
    ].map(Object.freeze))
  });

  const configFields = Object.freeze([
    'configuration', 'sets', 'batteries_per_set', 'demand_kw_per_set', 'source'
  ]);
  const benchmarkFields = Object.freeze([
    'line_id', 'benchmark_amount', 'currency', 'tax_basis', 'scope_match', 'evidence'
  ]);
  const maximumMoney = Number.MAX_SAFE_INTEGER / 100;

  function numeric(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function inRange(value, min, max) {
    return value !== null && value >= min && value <= max;
  }

  function roundMoney(value) {
    const cents = Math.abs(value) * 100;
    const floatingPointNoise = Math.min(1e-6, 2 * Number.EPSILON * cents);
    return Math.sign(value) * Math.round(cents + floatingPointNoise) / 100 || 0;
  }

  function costStructure() {
    let cumulative = 0;
    const sortedRows = [...rows].sort((left, right) => right.amount - left.amount).map((row) => {
      cumulative += row.amount;
      return { ...row, share: row.amount / caseData.baseline, cumulativeShare: cumulative / caseData.baseline };
    });
    return {
      rows: sortedRows,
      total: cumulative,
      difference: caseData.baseline - cumulative,
      batteryShare: caseData.batteryAmount / caseData.baseline,
      batteryAndAccessoryShare: (caseData.batteryAmount + rows[1].amount) / caseData.baseline
    };
  }

  function leadScenario(change, threshold = caseData.leadThreshold, transmission = caseData.leadTransmission) {
    const rate = numeric(change);
    const deadband = numeric(threshold);
    const share = numeric(transmission);
    if (!inRange(rate, -1, maximumMoney / caseData.batteryAmount - 2)
      || !inRange(deadband, 0, 1) || !inRange(share, 0, 1)) return null;

    const batteryAdjustmentRate = Math.sign(rate) * Math.max(Math.abs(rate) - deadband, 0) * share || 0;
    const adjustment = roundMoney(caseData.batteryAmount * batteryAdjustmentRate);
    return {
      change: rate,
      threshold: deadband,
      transmission: share,
      batteryAdjustmentRate,
      adjustment,
      adjustedBatteryAmount: roundMoney(caseData.batteryAmount + adjustment),
      adjustedTotal: roundMoney(caseData.baseline + adjustment),
      contractImpact: adjustment / caseData.baseline
    };
  }

  function leadScenarios(changes, threshold, transmission) {
    return changes.map((change) => leadScenario(change, threshold, transmission));
  }

  function savingsScenario(batteryDiscount, accessoryDiscount) {
    const batteryRate = numeric(batteryDiscount);
    const accessoryRate = numeric(accessoryDiscount);
    if (!inRange(batteryRate, 0, 1) || !inRange(accessoryRate, 0, 1)) return null;

    const batterySaving = roundMoney(caseData.batteryAmount * batteryRate);
    const accessorySaving = roundMoney(caseData.accessorySavingsBasis * accessoryRate);
    const saving = roundMoney(batterySaving + accessorySaving);
    return {
      batterySaving,
      accessorySaving,
      saving,
      adjustedTotal: roundMoney(caseData.baseline - saving),
      savingRate: saving / caseData.baseline
    };
  }

  function shouldCost(markup, target, costs = []) {
    const markupRate = numeric(markup);
    const targetRate = numeric(target);
    const validMarkup = inRange(markupRate, 0, 1);
    const validTarget = inRange(targetRate, 0, caseData.batteryAmount / caseData.baseline);
    const components = Array.isArray(costs) ? Array.from(costs, numeric) : [];
    const validComponents = components.length === shouldCostLabels.length
      && components.every((amount) => inRange(amount, 0, maximumMoney));
    const forward = validMarkup && validComponents
      ? components.reduce((sum, amount) => sum + amount, 0) * (1 + markupRate) * (1 + caseData.vatRate)
      : null;

    return {
      reverseCost: validMarkup ? roundMoney(caseData.unitPrice / (1 + caseData.vatRate) / (1 + markupRate)) : null,
      targetQuote: validTarget ? roundMoney(caseData.unitPrice - caseData.baseline * targetRate / caseData.quantity) : null,
      forwardQuote: inRange(forward, 0, maximumMoney) ? roundMoney(forward) : null
    };
  }

  function qfdImportance(weights, matrix) {
    if (!Array.isArray(weights) || !Array.isArray(matrix) || !matrix.every(Array.isArray)) return null;
    const scoresAllowed = [0, 1, 3, 9];
    const numericWeights = Array.from(weights, numeric);
    const relations = Array.from(matrix, (row) => Array.from(row, numeric));
    if (numericWeights.length !== qfdData.requirements.length
      || !numericWeights.every((weight) => inRange(weight, 0, 10))
      || relations.length !== qfdData.requirements.length
      || !relations.every((row) => row.length === qfdData.features.length
        && row.every((score) => scoresAllowed.includes(score)))) return null;

    const scores = qfdData.features.map((_, column) => relations.reduce(
      (score, row, index) => score + numericWeights[index] * row[column], 0
    ));
    const total = scores.reduce((sum, score) => sum + score, 0);
    return { scores, shares: scores.map((score) => total ? score / total : 0), total };
  }

  function quantityScenario(quantity) {
    const count = numeric(quantity);
    if (!Number.isSafeInteger(count) || !inRange(count, 0, caseData.quantity)) return null;
    const perBattery = caseData.unitPrice + (rows[1].amount + rows[3].amount) / caseData.quantity;
    return { quantity: count, perBattery, saving: roundMoney(count * perBattery) };
  }

  function fieldText(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function validateConfigurations(records) {
    const errors = [];
    const warnings = [];
    const configurations = [];
    const names = new Set();
    if (!records.length) errors.push('至少需要一条配置记录。');

    records.forEach((record, index) => {
      const row = `记录 ${index + 1}`;
      const configuration = fieldText(record.configuration);
      const sets = numeric(record.sets);
      const batteriesPerSet = numeric(record.batteries_per_set);
      const demandKwPerSet = numeric(record.demand_kw_per_set);
      const source = fieldText(record.source);
      const rowErrors = [];

      if (!configuration) rowErrors.push('缺少配置名称');
      else if (names.has(configuration.toLocaleLowerCase('zh-CN'))) rowErrors.push(`配置名称重复（${configuration}）`);
      else names.add(configuration.toLocaleLowerCase('zh-CN'));
      if (!Number.isSafeInteger(sets) || sets < 1 || sets > caseData.quantity) rowErrors.push('UPS 套数须为合同范围内的正整数');
      if (!Number.isSafeInteger(batteriesPerSet) || batteriesPerSet < 1 || batteriesPerSet > caseData.quantity) rowErrors.push('每套电池数量须为合同范围内的正整数');
      if (demandKwPerSet === null || demandKwPerSet <= 0) rowErrors.push('每套需求容量须为正数，单位 kW');
      if (!source) rowErrors.push('缺少配置来源');

      if (rowErrors.length) {
        errors.push(`${row}：${rowErrors.join('；')}。`);
        return;
      }

      const lineQuantity = sets * batteriesPerSet;
      const batteryCostPerSet = batteriesPerSet * caseData.unitPrice;
      const costPerKw = batteryCostPerSet / demandKwPerSet;
      if (lineQuantity > caseData.quantity || costPerKw > maximumMoney) {
        errors.push(`${row}：电池数量超出合同范围，或单位需求容量成本超出计算范围。`);
        return;
      }

      configurations.push({
        configuration, sets, batteriesPerSet, demandKwPerSet, source, lineQuantity,
        unitPrice: caseData.unitPrice,
        batteryCostPerSet,
        batteryCostPerKw: roundMoney(costPerKw),
        lineBatteryCost: lineQuantity * caseData.unitPrice
      });
    });

    const totalQuantity = configurations.reduce((total, row) => total + row.lineQuantity, 0);
    if (totalQuantity > caseData.quantity) {
      errors.push(`配置合计为 ${totalQuantity} 只，超过合同的 ${caseData.quantity} 只。`);
    } else if (totalQuantity > 0 && totalQuantity < caseData.quantity) {
      warnings.push(`配置仅覆盖 ${totalQuantity} / ${caseData.quantity} 只，未覆盖部分保持待补。`);
    }
    if (configurations.length) warnings.push('配置参数来自导入文件，需核对图纸、备电工况和配置边界后比较。');
    const totalDemandKw = configurations.reduce((total, row) => total + row.demandKwPerSet * row.sets, 0);
    const combinedCostPerKw = !errors.length && totalDemandKw > 0
      ? roundMoney((totalQuantity * caseData.unitPrice) / totalDemandKw)
      : null;
    return { rows: configurations, errors, warnings, totalQuantity, totalDemandKw, combinedCostPerKw, coverage: totalQuantity / caseData.quantity };
  }

  function maintenanceScenario(planId, units, annualDiscountRate) {
    const maintenance = caseData.maintenance;
    const plan = maintenance?.plans.find(candidate => candidate.id === planId);
    const count = numeric(units);
    const discount = numeric(annualDiscountRate);
    if (!plan || !Number.isSafeInteger(count) || !inRange(count, 1, maintenance.maxUnits)
      || !inRange(discount, 0, 1)) return null;

    const rows = plan.years.map(([year, unitAmount]) => {
      const gross = roundMoney(unitAmount * count);
      return { year, unitAmount, gross, presentValue: roundMoney(gross / ((1 + discount) ** year)) };
    });
    const nominal = roundMoney(rows.reduce((sum, row) => sum + row.gross, 0));
    const presentValue = roundMoney(rows.reduce((sum, row) => sum + row.presentValue, 0));
    return { units: count, rows, nominal, presentValue, subtotal: roundMoney(caseData.baseline + presentValue) };
  }

  function backupReview(config, derating = 0) {
    if (!config || typeof config !== 'object') return null;
    const required = numeric(config.needWatts);
    const design = numeric(config.designWatts);
    const datasheet = numeric(config.datasheetWatts);
    const reduction = numeric(derating);
    if (![required, design, datasheet].every(value => value !== null && value > 0)
      || !inRange(reduction, 0, 1)) return null;

    const effectiveWatts = datasheet * (1 - reduction);
    return {
      required,
      design,
      datasheet,
      effectiveWatts,
      designMargin: (design - required) / required,
      datasheetMargin: (datasheet - required) / required,
      effectiveMargin: (effectiveWatts - required) / required,
      difference: design - datasheet,
      meetsDemand: effectiveWatts >= required
    };
  }

  function validateBenchmark(records, reviewed = false) {
    const errors = [];
    const warnings = [];
    const byId = new Map(rows.map((row) => [row.id, row]));
    const amounts = new Map();
    const seen = new Set();

    records.forEach((record, index) => {
      const row = `记录 ${index + 1}`;
      const id = fieldText(record.line_id);
      const amount = numeric(record.benchmark_amount);
      const currency = fieldText(record.currency).toUpperCase();
      const taxBasis = fieldText(record.tax_basis).toLowerCase();
      const scopeMatch = fieldText(record.scope_match).toLowerCase();
      const evidence = fieldText(record.evidence);
      const rowErrors = [];

      if (!byId.has(id)) rowErrors.push('成本项目 ID 无效');
      if (seen.has(id)) rowErrors.push(`项目重复（${id}）`);
      seen.add(id);
      if (!inRange(amount, 0, maximumMoney / rows.length)
        || (typeof record.benchmark_amount === 'string' && !/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(record.benchmark_amount.trim()))
        || (typeof record.benchmark_amount === 'number' && roundMoney(amount) !== amount)) {
        rowErrors.push('基准金额须为非负数且最多两位小数');
      }
      if (currency !== 'CNY') rowErrors.push('币种须为 CNY');
      if (taxBasis !== 'gross') rowErrors.push('须使用含税口径 gross');
      if (scopeMatch !== 'yes') rowErrors.push('须确认同规格、同数量、同供货范围与可比价格时点（yes）');
      if (!evidence) rowErrors.push('缺少可追溯基准凭证');

      if (rowErrors.length) {
        errors.push(`${row}：${rowErrors.join('；')}。`);
        return;
      }
      amounts.set(id, { amount, evidence });
    });

    const missing = rows.filter((row) => !amounts.has(row.id));
    if (missing.length) errors.push(`缺少有效基准项目：${missing.map((row) => row.id).join('、')}。`);
    if (reviewed !== true) warnings.push('请核对各行凭证和可比范围，再确认启用成本差异瀑布图。');

    const ready = errors.length === 0 && reviewed === true;
    if (!ready) {
      return { ready, errors, warnings, rows: [], baseTotal: caseData.baseline, benchmarkTotal: null, difference: null };
    }

    let runningCents = caseData.baseline * 100;
    const waterfall = rows.map((row) => {
      const { amount, evidence } = amounts.get(row.id);
      const start = runningCents / 100;
      const deltaCents = Math.round(amount * 100) - row.amount * 100;
      runningCents += deltaCents;
      return {
        id: row.id, label: row.label, baseAmount: row.amount, benchmarkAmount: amount,
        delta: deltaCents / 100, start, end: runningCents / 100, evidence
      };
    });
    return {
      ready, errors, warnings, rows: waterfall, baseTotal: caseData.baseline,
      benchmarkTotal: runningCents / 100,
      difference: (runningCents - caseData.baseline * 100) / 100
    };
  }

  return Object.freeze({
    caseData, costStructure, backupReview, maintenanceScenario, leadScenario, leadScenarios, savingsScenario, shouldCost, shouldCostLabels,
    qfdData, qfdImportance, quantityScenario, configFields, validateConfigurations, benchmarkFields, validateBenchmark
  });
});
