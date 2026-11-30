(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RoughSet = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const attributes = Object.freeze({
    price_band: Object.freeze({ label: '同口径价格', values: Object.freeze({ low: '低', medium: '中', high: '高' }) }),
    quality_band: Object.freeze({ label: '技术与质量', values: Object.freeze({ low: '低', medium: '中', high: '高' }) }),
    delivery_band: Object.freeze({ label: '交付保障', values: Object.freeze({ delayed: '有延迟风险', normal: '常规', ready: '有保障' }) }),
    service_band: Object.freeze({ label: '履约服务', values: Object.freeze({ low: '低', medium: '中', high: '高' }) }),
  });
  const decisions = Object.freeze({ preferred: '优先合作', review: '条件复核', restricted: '限制合作' });
  const allAttributes = Object.freeze(Object.keys(attributes));
  const headers = Object.freeze(['supplier_id', ...allAttributes, 'decision']);

  const demoRows = Object.freeze([
    ['RS-01', 'low', 'high', 'ready', 'high', 'preferred'],
    ['RS-02', 'low', 'high', 'normal', 'high', 'preferred'],
    ['RS-03', 'medium', 'high', 'ready', 'medium', 'preferred'],
    ['RS-04', 'medium', 'high', 'normal', 'medium', 'preferred'],
    ['RS-05', 'high', 'high', 'ready', 'low', 'review'],
    ['RS-06', 'low', 'medium', 'ready', 'high', 'review'],
    ['RS-07', 'medium', 'medium', 'normal', 'medium', 'review'],
    ['RS-08', 'high', 'medium', 'delayed', 'low', 'review'],
    ['RS-09', 'low', 'low', 'ready', 'high', 'restricted'],
    ['RS-10', 'medium', 'low', 'normal', 'medium', 'restricted'],
    ['RS-11', 'high', 'low', 'normal', 'low', 'restricted'],
    ['RS-12', 'high', 'medium', 'delayed', 'low', 'review'],
    ['RS-13', 'high', 'medium', 'delayed', 'low', 'restricted'],
  ].map((values) => Object.freeze(Object.fromEntries(headers.map((header, index) => [header, values[index]])))));

  function validateDecisionTable(table) {
    const present = new Set(table.headers);
    const missing = headers.filter((header) => !present.has(header));
    const extra = table.headers.filter((header) => !headers.includes(header));
    if (missing.length || extra.length || present.size !== table.headers.length) {
      const problems = [];
      if (missing.length) problems.push(`缺少字段 ${missing.join('、')}`);
      if (extra.length) problems.push(`未知字段 ${extra.join('、')}`);
      if (present.size !== table.headers.length) problems.push('存在重复字段');
      throw new Error(problems.join('；'));
    }
    if (table.records.length === 0) throw new Error('决策表至少需要一条记录。');

    const seenIds = new Set();
    const errors = [];
    let errorCount = 0;
    function recordError(message) {
      errorCount += 1;
      if (errors.length < 8) errors.push(message);
    }

    const rows = table.records.map((record, index) => {
      const line = `数据第 ${index + 1} 条`;
      const row = Object.fromEntries(headers.map((header) => [header, record[header]]));
      const id = row.supplier_id;
      if (!id) recordError(`${line}缺少 supplier_id`);
      else if (typeof id !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} ._()-]{0,63}$/u.test(id)) {
        recordError(`${line}的 supplier_id 格式无效`);
      } else if (seenIds.has(id)) recordError(`${line}的 supplier_id 重复`);
      seenIds.add(id);

      for (const field of [...allAttributes, 'decision']) {
        const choices = field === 'decision' ? decisions : attributes[field].values;
        const value = row[field];
        if (!value) recordError(`${line}缺少 ${field}`);
        else if (typeof value !== 'string' || !Object.hasOwn(choices, value)) {
          recordError(`${line}的 ${field} 无效，可选 ${Object.keys(choices).join(' / ')}`);
        }
      }
      return row;
    });

    if (errorCount) {
      if (errorCount > errors.length) errors.push(`另有 ${errorCount - errors.length} 处错误`);
      throw new Error(errors.join('；'));
    }
    return rows;
  }

  function partition(rows, selectedAttributes) {
    const groups = new Map();
    for (const row of rows) {
      const values = selectedAttributes.map((attribute) => row[attribute]);
      const key = JSON.stringify(values);
      if (!groups.has(key)) groups.set(key, { values, rows: [], decisionCounts: new Map() });
      const group = groups.get(key);
      group.rows.push(row);
      group.decisionCounts.set(row.decision, (group.decisionCounts.get(row.decision) || 0) + 1);
    }
    return [...groups.values()];
  }

  function positiveRegion(groups) {
    return new Set(groups.filter((group) => group.decisionCounts.size === 1)
      .flatMap((group) => group.rows.map((row) => row.supplier_id)));
  }

  function approximations(groups, decision) {
    const result = { lower: [], upper: [], boundary: [], outside: [] };
    for (const group of groups) {
      if (!group.decisionCounts.has(decision)) {
        for (const row of group.rows) result.outside.push(row.supplier_id);
        continue;
      }
      const region = group.decisionCounts.size === 1 ? result.lower : result.boundary;
      for (const row of group.rows) {
        result.upper.push(row.supplier_id);
        region.push(row.supplier_id);
      }
    }
    return result;
  }

  function sameSet(left, right) {
    return left.size === right.size && [...left].every((value) => right.has(value));
  }

  function findReducts(rows, conditionAttributes = allAttributes) {
    const fullPositive = positiveRegion(partition(rows, conditionAttributes));
    let subsets = [[]];
    for (const attribute of conditionAttributes) {
      subsets = subsets.concat(subsets.map((subset) => [...subset, attribute]));
    }
    subsets.sort((left, right) => left.length - right.length);

    const reducts = [];
    for (const subset of subsets) {
      if (reducts.some((reduct) => reduct.every((attribute) => subset.includes(attribute)))) continue;
      if (sameSet(positiveRegion(partition(rows, subset)), fullPositive)) reducts.push(subset);
    }
    const core = conditionAttributes.filter((attribute) => reducts.every((reduct) => reduct.includes(attribute)));
    return { reducts, core, positive: fullPositive };
  }

  function makeRules(rows, groups, selectedAttributes) {
    const decisionTotals = new Map();
    for (const row of rows) decisionTotals.set(row.decision, (decisionTotals.get(row.decision) || 0) + 1);
    return groups.flatMap((group) => [...group.decisionCounts].map(([decision, support]) => ({
      conditions: selectedAttributes.map((attribute, index) => ({ attribute, value: group.values[index] })),
      decision,
      support,
      strength: support / rows.length,
      confidence: support / group.rows.length,
      coverage: support / decisionTotals.get(decision),
      certain: group.decisionCounts.size === 1,
    })));
  }

  return Object.freeze({
    attributes, allAttributes, decisions, headers, demoRows, validateDecisionTable,
    partition, positiveRegion, approximations, findReducts, makeRules,
  });
});
