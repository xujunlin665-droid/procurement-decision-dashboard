(function () {
  'use strict';

  const app = document.getElementById('supplier-app');
  if (!app) return;

  const model = window.SupplierModel;
  const { escape: escapeHtml, formatNumber, percent, metric, downloadCsv } = window.DashboardUI;
  const names = Object.fromEntries(model.dimensions.map(dimension => [dimension.key, dimension.name]));
  const colors = ['#3159dc', '#087c73', '#b05b18', '#8151c5', '#596a20', '#536984'];
  const dash = ['none', '7 3', '3 2', '9 3 2 3', '12 3', '2 3'];
  const gateLabels = { PASS: '通过', FAIL: '不通过', PENDING: '待核实' };
  const resultColumns = ['data_origin', 'comparison_scope', 'supplier_id', 'supplier_name', 'admission', 'missing_fields', 'evidence_ref',
    'price_score', 'quality_score', 'delivery_score', 'service_score', 'total_score', 'rank', 'price_benchmark_cny',
    'price_weight', 'quality_weight', 'delivery_weight', 'service_weight', 'secondary_global_weights'];

  let data = model.validateDataset(model.demoDataset());
  let sourceLabel = '内置模拟数据';
  let inputMessage = { message: '当前已加载 5 条内置模拟记录。', type: 'info', problems: [] };
  let comparisons = model.defaultComparisons();
  let weights = model.weightModel(comparisons);
  let result = model.evaluate(data.rows, weights);
  let selectedDimension = 0;
  let scenarioTarget = weights.primary[0];
  let chosenCandidate = '';
  let chosenRadar = null;
  let importVersion = 0;

  app.innerHTML = `
    <div class="stack">
      <div class="panel">
        <div class="panel-head">
          <div><h2>供应商准入与评分</h2><p class="muted">五项硬性准入条件通过后，才评估综合表现。</p></div>
          <span class="chip" id="supplier-origin">DEMO</span>
        </div>
        <div id="supplier-context"></div>
        <div id="supplier-summary" class="kpi-grid"></div>
        <div id="supplier-result"></div>
      </div>

      <div class="grid-2">
        <div class="panel">
          <div class="panel-head"><h3>供应商评价雷达图</h3></div>
          <p class="muted">各轴为组内加权得分，统一使用 0–100 分刻度。</p>
          <div id="supplier-radar"></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>AHP 指标权重</h3></div>
          <div id="supplier-weight-chart"></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>权重敏感性</h3></div>
        <p class="muted">选中维度取新权重，其余维度按 AHP 基准比例分配剩余权重。组内权重、候选集合与原始指标固定。</p>
        <div class="grid-2" id="supplier-sensitivity-inputs">
          <label class="field" for="supplier-dimension">变动维度
            <select id="supplier-dimension">${model.dimensions.map((item, index) => `<option value="${index}">${item.name}</option>`).join('')}</select>
          </label>
          <label class="field" for="supplier-target"><span>情景权重 <output id="supplier-target-label" for="supplier-target"></output></span>
            <input type="range" id="supplier-target" min="0" max="100" step="0.1">
          </label>
        </div>
        <div id="supplier-sensitivity" aria-live="polite"></div>
      </div>

      <div class="panel">
        <details>
          <summary>准入证据、评分标准与明细</summary>
          <h3>准入条件与核验依据</h3>
          <p class="muted">全部 PASS 才通过，有任一 FAIL 即不通过。PENDING 和空白均待核实。</p>
          ${table(['准入条件', 'CSV 字段', '核验依据'], model.gates.map(gate => [gate.name, `<code>${gate.key}</code>`, gate.evidence]))}
          <h3>二级指标与评分口径</h3>
          <p class="muted">分数 s = clamp[100 × (x − x₀) ÷ (x₁₀₀ − x₀), 0, 100]。报价使用独立相对公式。锚点为演示假设，真实评价前应按同一业务要求校准。历史指标分母为零时对应字段留空。</p>
          <div id="supplier-criteria"></div>
          <h3>评分明细</h3>
          <div id="supplier-detail"></div>
        </details>
      </div>

      <div class="panel">
        <details>
          <summary>判断矩阵与一致性检验</summary>
          <p class="muted">比较值表示行指标相对于列指标的重要程度，可输入 1/3、1 或小数。矩阵自动补齐倒数，主特征向量归一化得到权重。采用 CR &lt; 10% 作为本工作台接受条件，两阶矩阵 RI = 0，CR 不适用。</p>
          <p class="muted">CI = (λmax − n) ÷ (n − 1)，CR = CI ÷ RI。默认值来自演示比例假设。二级全局权重 = 一级权重 × 组内权重；总分 = Σ（二级全局权重 × 二级标准分）。</p>
          <div id="supplier-ahp"></div>
          <button type="button" class="btn" data-supplier-action="reset-weights">恢复默认权重</button>
          <div id="supplier-matrices" class="stack"></div>
          <p class="muted">方法参考 <a href="https://doi.org/10.1504/IJSSCI.2008.017590" target="_blank" rel="noreferrer">Saaty (2008)，Decision making with the analytic hierarchy process</a>。</p>
        </details>
      </div>

      <div class="panel">
        <details>
          <summary>供应商 CSV 数据管理</summary>
          <p class="muted">每次导入替换本模块的当前评价批次。统一 comparison_scope 与 data_origin，使用 UTF-8 CSV。比例字段填 0–100 数字，evidence_ref 请填写可追溯的审核记录索引。文件保留在当前浏览器会话。</p>
          <div class="grid-2">
            <label class="field" for="supplier-file">导入供应商数据
              <input type="file" id="supplier-file" accept=".csv,text/csv">
            </label>
            <div class="actions">
              <button type="button" class="btn" data-supplier-action="template">下载空模板</button>
              <button type="button" class="btn" data-supplier-action="export-input">导出当前数据</button>
              <button type="button" class="btn btn-primary" data-supplier-action="export-result">导出准入与评分结果</button>
              <button type="button" class="btn" data-supplier-action="reset-data">恢复 DEMO</button>
            </div>
          </div>
          <div id="supplier-import" aria-live="polite"></div>
        </details>
      </div>
    </div>`;

  const el = suffix => app.querySelector('#supplier-' + suffix);
  const score = value => formatNumber(value, 2);
  const plain = value => escapeHtml(value);

  function table(headings, rows, minWidth = 0, numeric = []) {
    const numberClass = index => numeric.includes(index) ? ' class="number"' : '';
    return `<div class="scroll" tabindex="0"><table class="table" style="min-width:${minWidth}px">
      <thead><tr>${headings.map((heading, index) => `<th scope="col"${numberClass(index)}>${heading}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row => `<tr>${row.map((cell, index) => index ? `<td${numberClass(index)}>${cell}</td>` : `<th scope="row">${cell}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function renderSummary() {
    const demo = data.origin === 'DEMO';
    el('origin').textContent = demo ? 'DEMO · 模拟数据' : '用户导入 · 未独立核验';
    el('origin').className = demo ? 'chip demo' : 'chip';
    el('context').innerHTML = `<p class="notice">${demo ? '供应商、报价和履约指标均为虚构样例，为独立生成的样本。' : '评价使用用户导入批次及当前权重方案。请核对原始证据、报价范围和观察期间。'}</p>
      <p class="muted" style="margin:.5rem 0;overflow-wrap:anywhere">数据批次 ${plain(sourceLabel)} · 比较范围 ${plain(data.scope)}</p>`;
    const passed = result.review.filter(item => item.gate.state === '通过').length;
    el('summary').innerHTML = [
      metric('候选供应商', formatNumber(data.rows.length) + ' 家', demo ? '独立模拟集合' : '当前导入批次'),
      metric('准入通过', formatNumber(passed) + ' 家', '5 项硬性条件全通过'),
      metric('已完成评分', formatNumber(result.scored.length) + ' 家', '需证据齐全及可比报价'),
      metric('判断矩阵', weights.valid ? '通过' : '待修正', weights.valid ? '5 组可用于评分' : '综合评分已暂停')
    ].join('');
  }

  function renderResult() {
    const indexed = new Map(result.scored.map(item => [item.id, item]));
    const ranks = new Map(result.scored.map((item, index) => [item.id, index]));
    const ordered = result.review.slice().sort((first, second) =>
      (ranks.get(first.row.supplier_id) ?? Infinity) - (ranks.get(second.row.supplier_id) ?? Infinity));
    let rationale = '相对报价基准为本批次符合评分条件的最低含税报价 ' + (result.benchmark === null ? '—' : formatNumber(result.benchmark, 2) + ' 元') + '。';
    if (!weights.valid) rationale = '判断矩阵尚未通过一致性检验或输入校验，综合评分暂停。';
    else if (!result.scored.length) rationale = '相对报价至少需要两家准入通过、证据索引与指标齐全的同口径候选，当前可比集合不足。';
    const rows = ordered.map(item => {
      const { row, gate, missing } = item;
      const scored = indexed.get(row.supplier_id);
      const issue = [
        ...gate.failed.map(name => name + '不通过'),
        ...gate.pending.map(name => name + '待核实'),
        ...(missing.length ? ['缺少' + missing.join('、')] : [])
      ];
      const display = gate.state === '通过' && missing.length ? '通过 · 待补资料' : gate.state;
      return [plain(row.supplier_id + ' · ' + row.supplier_name), plain(display), ...model.dimensions.map((_, index) => scored ? score(scored.dimensionScores[index]) : '—'),
        scored ? `<strong>${score(scored.total)}</strong>` : '—', scored?.rank ?? '—', issue.length ? plain(issue.join('；')) : '—'];
    });
    el('result').innerHTML = `<p class="muted" style="margin:.65rem 0 .4rem">${rationale}</p>` + table([
      '供应商', '准入', ...model.dimensions.map(item => item.short), '综合分', '名次', '核验事项'
    ], rows, 790, [2, 3, 4, 5, 6, 7]);
  }

  function radarChart(candidates) {
    const xy = (axis, level) => {
      const angle = -Math.PI / 2 + Math.PI / 2 * axis;
      return [194 + Math.cos(angle) * level * 84, 116 + Math.sin(angle) * level * 84];
    };
    const outline = values => values.map((value, index) => xy(index, value).join(',')).join(' ');
    const polygons = [0.25, 0.5, 0.75, 1].map(level => `<polygon points="${outline([level, level, level, level])}" fill="none" stroke="#c2cfd8"/>`).join('');
    const axes = model.dimensions.map((_, index) => `<line x1="194" y1="116" x2="${xy(index, 1)[0]}" y2="${xy(index, 1)[1]}" stroke="#c2cfd8"/>`).join('');
    const paths = candidates.map((item, index) => `<polygon data-series="${plain(item.id)}" points="${outline(item.dimensionScores.map(value => value / 100))}" fill="${colors[index]}" fill-opacity=".07" stroke="${colors[index]}" stroke-width="2.4" stroke-dasharray="${dash[index]}"/>`).join('');
    return `<svg viewBox="0 0 388 244" role="img" aria-label="四维供应商得分雷达图，精确数据见上方评分表" style="width:100%;max-height:278px;">
      ${polygons}${axes}${paths}
      <g fill="#40566a" font-size="12" text-anchor="middle">
        <text x="194" y="19">价格竞争力</text><text x="316" y="120">技术与质量</text>
        <text x="194" y="227">交付能力</text><text x="70" y="120">履约与服务</text>
      </g><g fill="#53677a" font-size="9">${[25, 50, 75, 100].map(tick => `<text x="200" y="${120 - tick * .84}">${tick}</text>`).join('')}</g></svg>`;
  }

  function lineKey(item, index) {
    return `<span style="display:inline-flex;align-items:center;gap:.35rem;margin-right:.85rem;color:${colors[index]}"><svg viewBox="0 0 20 7" width="20" height="7" aria-hidden="true"><path d="M0 3.5H20" stroke="currentColor" stroke-width="2" stroke-dasharray="${dash[index]}"/></svg>${plain(item.id)}</span>`;
  }

  function renderRadar() {
    if (!result.scored.length) {
      el('radar').innerHTML = '<p class="notice">当本批次产生综合评分后显示雷达图。</p>';
      return;
    }
    const hasSelection = chosenRadar && chosenRadar.every(id => !id || result.scored.some(item => item.id === id));
    if (!hasSelection) chosenRadar = result.scored.slice(0, 3).map(item => item.id);
    const viewed = chosenRadar.map(id => result.scored.find(item => item.id === id));
    el('radar').innerHTML = `<div class="radar-controls"><fieldset style="min-inline-size:0;border:0;margin:0;padding:0">
      <legend class="muted">比较供应商（最多三家）</legend>
      ${[0, 1, 2].map(index => `<select style="max-width:100%;margin:3px" aria-label="雷达图供应商 ${index + 1}" data-supplier-radar="${index}">
      <option value="">无</option>${result.scored.map(item => `<option value="${plain(item.id)}" ${item.id === chosenRadar[index] ? 'selected' : ''}>${plain(item.id)} · ${plain(item.name)}</option>`).join('')}</select>`).join('')}
      </fieldset></div><div id="supplier-radar-chart">${renderRadarChart(viewed)}</div>`;
  }

  function renderRadarChart(viewed) {
    const candidates = viewed.filter(Boolean);
    return candidates.length ? radarChart(candidates) + '<div>' + candidates.map(lineKey).join('') + '</div>'
      : '<p class="notice">请选择至少一家候选。</p>';
  }

  function weightBar(label, value, color) {
    return `<div style="margin:.44rem 0" title="${plain(label)} ${percent(value, 1)}"><div style="display:flex;justify-content:space-between;gap:.5rem">
      <span>${label}</span><strong>${percent(value, 1)}</strong></div>
      <div style="height:7px;background:#e2e9ed;border-radius:4px;overflow:hidden" aria-hidden="true">
        <div style="height:100%;width:${value * 100}%;background:${color}"></div></div></div>`;
  }

  function renderWeights() {
    if (!weights.valid) {
      el('weight-chart').innerHTML = '<p class="notice">判断矩阵待修正，通过校验后显示权重。</p>';
      return;
    }
    const top = model.dimensions.map((dimension, index) => weightBar(dimension.name, weights.primary[index], colors[index])).join('');
    const global = model.dimensions.flatMap((dimension, index) => dimension.keys.map(key => ({ key, index, weight: weights.global[key] })))
      .sort((first, second) => second.weight - first.weight);
    el('weight-chart').innerHTML = '<div>' + top + '</div><details><summary>查看二级指标全局权重</summary>'
      + global.map(item => weightBar(model.metrics[item.key].name, item.weight, colors[item.index])).join('') + '</details>';
  }

  function sensitivityChart(candidates, index, target) {
    const base = weights.primary[index];
    const left = 47;
    const width = 500;
    const top = 16;
    const height = 130;
    const px = value => left + width * value;
    const py = value => top + height * (1 - value / 100);
    const grid = [0, 25, 50, 75, 100].map(tick => `<line x1="${left}" x2="${left + width}" y1="${py(tick)}" y2="${py(tick)}" stroke="#d2dde3"/>
      <text x="38" y="${py(tick) + 4}" text-anchor="end" fill="#465b6a">${tick}</text>
      <text x="${px(tick / 100)}" y="164" text-anchor="middle" fill="#465b6a">${tick}%</text>`).join('');
    const paths = candidates.map((item, candidateIndex) => {
      const atZero = model.sensitivity([item], weights.primary, index, 0).scored[0].total;
      const atOne = item.dimensionScores[index];
      return `<line data-series="${plain(item.id)}" x1="${left}" x2="${left + width}" y1="${py(atZero)}" y2="${py(atOne)}" stroke="${colors[candidateIndex]}" stroke-width="2.4" stroke-dasharray="${dash[candidateIndex]}">
        <title>${plain(item.id)} · ${score(atZero)} 至 ${score(atOne)} 分</title></line>`;
    }).join('');
    return `<svg viewBox="0 0 575 184" role="img" aria-label="权重变化下的综合分曲线，虚线为基准，实线为当前权重" style="width:100%;max-height:245px">
      <g font-size="11">${grid}</g>${paths}
      <line x1="${px(base)}" x2="${px(base)}" y1="${top}" y2="${top + height}" stroke="#5c7385" stroke-dasharray="5 4"><title>基准权重</title></line>
      <line x1="${px(target)}" x2="${px(target)}" y1="${top}" y2="${top + height}" stroke="#2e4352"><title>当前情景权重</title></line>
      </svg>`;
  }

  function renderSensitivity() {
    const valid = result.scored.length > 0;
    el('dimension').disabled = !valid;
    el('target').disabled = !valid;
    el('target-label').textContent = valid ? percent(scenarioTarget, 1) : '—';
    if (!valid) {
      el('sensitivity').innerHTML = '<p class="notice">当前批次暂无可重算得分。</p>';
      return;
    }
    const base = weights.primary[selectedDimension];
    const scenario = model.sensitivity(result.scored, weights.primary, selectedDimension, scenarioTarget);
    const original = new Map(result.scored.map(item => [item.id, item]));
    const leaders = scenario.scored.filter(item => item.rank === 1);
    const chartIds = new Set([...leaders.slice(0, 3), ...result.scored.slice(0, 3)].map(item => item.id));
    const chartCandidates = [...chartIds].slice(0, colors.length).map(id => original.get(id));
    el('sensitivity').innerHTML = `<p><strong>基准 ${percent(base, 1)} · 情景 ${percent(scenarioTarget, 1)}</strong>　${data.origin === 'DEMO' ? 'DEMO 情景' : '导入批次情景'}首位 ${leaders.map(item => plain(item.id)).join('、')}</p>
      <p class="muted">${model.dimensions.map((dimension, index) => dimension.short + ' ' + percent(scenario.weights[index], 1)).join(' · ')}</p>
      ${sensitivityChart(chartCandidates, selectedDimension, scenarioTarget)}
      <div>${chartCandidates.map(lineKey).join('')}</div>
      <p class="muted">纵轴为综合分（0–100），横轴为所选维度权重。图中显示基准前三与最多三家情景并列首位，虚线为基准权重，竖实线为情景权重。</p>
      ${table(['供应商', '基准名次', '基准得分', '情景名次', '情景得分', '得分变化'], scenario.scored.map(item => {
        const previous = original.get(item.id);
        const change = item.total - previous.total;
        return [plain(item.id + ' · ' + item.name), previous.rank, score(previous.total), item.rank, score(item.total), (change >= 0.005 ? '+' : '') + score(Math.abs(change) < 0.005 ? 0 : change)];
      }), 660, [1, 2, 3, 4, 5])}`;
  }

  function renderCriteria() {
    const rows = model.dimensions.flatMap(dimension => dimension.keys.map((key, index) => {
      const rule = model.metrics[key];
      const text = rule.method ?? rule.anchors[0] + rule.unit + ' 得 0 分；' + rule.anchors[1] + rule.unit + ' 得 100 分；区间内线性计分。';
      return [dimension.name, rule.name + `<br><code>${key}</code>`, text, rule.evidence,
        weights.valid ? percent(weights.local[dimension.key][index], 1) : '—',
        weights.valid ? percent(weights.global[key], 1) : '—'];
    }));
    el('criteria').innerHTML = table(['一级维度', '二级指标', '公式与判定', '数据来源及口径', '组内权重', '全局权重'], rows, 760, [4, 5]);
  }

  function renderDetail() {
    if (!result.scored.length) {
      el('detail').innerHTML = '<p class="muted">当前批次暂无评分明细。</p>';
      return;
    }
    if (!result.scored.some(item => item.id === chosenCandidate)) chosenCandidate = result.scored[0].id;
    const candidate = result.scored.find(item => item.id === chosenCandidate);
    const row = data.rows.find(item => item.supplier_id === chosenCandidate);
    const rows = Object.keys(model.metrics).map(key => {
      const rule = model.metrics[key];
      return [rule.name, formatNumber(row[key], row[key] % 1 ? 2 : 0) + ' ' + rule.unit, score(candidate.metricScores[key]),
        percent(weights.global[key], 1), score(candidate.metricScores[key] * weights.global[key])];
    });
    rows.push(['合计', '—', '—', '100%', `<strong>${score(candidate.total)}</strong>`]);
    el('detail').innerHTML = `<label class="field">供应商 <select id="supplier-detail-picker" style="max-width:100%">
      ${result.scored.map(item => `<option value="${plain(item.id)}" ${item.id === chosenCandidate ? 'selected' : ''}>${plain(item.id + ' · ' + item.name)}</option>`).join('')}</select></label>
      <p class="muted">证据索引 ${plain(row.evidence_ref)}</p>` + table(['二级指标', '原始值', '标准分', '全局权重', '加权贡献'], rows, 535, [1, 2, 3, 4]);
  }

  function matrix(group) {
    return table(['行 / 列', ...group.names], group.names.map((name, row) => [name, ...group.names.map((columnName, column) => {
      if (column === row) return '1';
      const key = group.key + ':' + row + ':' + column;
      if (column < row) return `<output data-supplier-reciprocal="${key}"></output>`;
      const ratio = comparisons[group.key][row + ':' + column];
      return `<input type="text" inputmode="text" class="field" style="width:5.25rem;min-width:4.25rem;text-align:right" aria-label="${name} 相对 ${columnName}" data-supplier-comparison="${key}" value="${plain(ratio)}">`;
    })]));
  }

  function renderMatrixEditors() {
    el('matrices').innerHTML = model.groups.map(group => `<div><h4>${group.name}</h4>${matrix(group)}</div>`).join('');
  }

  function renderAhp() {
    const checks = model.groups.map(group => {
      const check = weights.checks[group.key];
      if (check.error) return [group.name, '—', '—', '—', '—', plain(check.error)];
      return [group.name, formatNumber(check.lambda, 4), formatNumber(check.ci, 4), formatNumber(check.ri, 2),
        check.cr === null ? '不适用' : percent(check.cr, 2), check.accepted ? '通过' : '<strong>未通过</strong>'];
    });
    el('ahp').innerHTML = table(['判断矩阵', 'λmax', 'CI', 'RI', 'CR', '状态'], checks);
    for (const reciprocal of app.querySelectorAll('[data-supplier-reciprocal]')) {
      const [key, row, column] = reciprocal.dataset.supplierReciprocal.split(':');
      const ratio = model.parseRatio(comparisons[key][column + ':' + row]);
      reciprocal.textContent = Number.isFinite(ratio) && ratio >= 1 / 9 && ratio <= 9 ? formatNumber(1 / ratio, 3) : '—';
    }
  }

  function renderImport() {
    const { message, type, problems } = inputMessage;
    const shown = problems.slice(0, 16);
    el('import').innerHTML = `<div class="notice ${type === 'error' ? 'error' : problems.length ? 'warn' : ''}" role="${type === 'error' ? 'alert' : 'status'}"><p>${plain(message)}</p>
      ${shown.length ? '<ul>' + shown.map(problem => `<li>${plain(problem)}</li>`).join('') + '</ul>' : ''}
      ${problems.length > shown.length ? `<p>另有 ${problems.length - shown.length} 条提示。</p>` : ''}</div>`;
  }

  function refresh({ resetScenario = false } = {}) {
    weights = model.weightModel(comparisons);
    result = model.evaluate(data.rows, weights);
    if (resetScenario) scenarioTarget = weights.valid ? weights.primary[selectedDimension] : 0;
    el('target').value = scenarioTarget * 100;
    renderSummary();
    renderResult();
    renderRadar();
    renderWeights();
    renderSensitivity();
    renderCriteria();
    renderDetail();
    renderAhp();
    renderImport();
  }

  function exportResults() {
    const scoreById = new Map(result.scored.map(item => [item.id, item]));
    const global = weights.valid ? Object.entries(weights.global).map(([key, value]) => key + '=' + value.toFixed(10)).join('|') : '';
    const records = result.review.map(item => {
      const scored = scoreById.get(item.row.supplier_id);
      return {
        data_origin: data.origin, comparison_scope: data.scope, supplier_id: item.row.supplier_id, supplier_name: item.row.supplier_name,
        admission: item.gate.state, missing_fields: [...item.gate.failed.map(gate => 'FAIL ' + gate), ...item.gate.pending.map(gate => 'PENDING ' + gate), ...item.missing].join('|'),
        evidence_ref: item.row.evidence_ref, price_benchmark_cny: result.benchmark ?? '',
        ...Object.fromEntries(model.dimensions.map((dimension, index) => [dimension.key + '_score', scored?.dimensionScores[index]?.toFixed(8) ?? ''])),
        total_score: scored?.total.toFixed(8) ?? '', rank: scored?.rank ?? '',
        ...Object.fromEntries(Object.keys(names).map((key, index) => [key + '_weight', weights.valid ? weights.primary[index].toFixed(10) : ''])),
        secondary_global_weights: global
      };
    });
    downloadCsv('供应商准入及评分-' + data.origin + '.csv', resultColumns, records);
  }

  async function importData(file) {
    if (!file) return;
    const version = ++importVersion;
    try {
      if (file.size > 1024 * 1024) throw new Error('CSV 文件大小应在 1 MB 以内。');
      const csvText = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (version !== importVersion) return;
      const next = model.validateDataset(window.DashboardCsv.parse(csvText));
      if (next.errors.length) {
        inputMessage = { message: '导入失败，当前评价批次保留。', type: 'error', problems: next.errors };
        renderImport();
        return;
      }
      data = next;
      sourceLabel = file.name;
      chosenRadar = null;
      chosenCandidate = '';
      inputMessage = { message: '已导入 ' + next.rows.length + ' 条记录。' + (next.warnings.length ? '存在缺失值或待核实事项。' : ''), type: 'info', problems: next.warnings };
      refresh();
    } catch (error) {
      if (version !== importVersion) return;
      inputMessage = { message: '导入失败，当前评价批次保留。', type: 'error', problems: [error.message] };
      renderImport();
    }
  }

  app.addEventListener('input', event => {
    if (event.target.id === 'supplier-target') {
      scenarioTarget = Number(event.target.value) / 100;
      renderSensitivity();
    }
    const comparison = event.target.dataset.supplierComparison;
    if (comparison) {
      const [groupKey, row, column] = comparison.split(':');
      comparisons[groupKey][row + ':' + column] = event.target.value;
      refresh({ resetScenario: true });
    }
  });

  app.addEventListener('change', event => {
    if (event.target.id === 'supplier-file') {
      const file = event.target.files[0];
      event.target.value = '';
      void importData(file);
    }
    if (event.target.id === 'supplier-dimension') {
      selectedDimension = Number(event.target.value);
      scenarioTarget = weights.primary[selectedDimension];
      el('target').value = scenarioTarget * 100;
      renderSensitivity();
    }
    if (event.target.id === 'supplier-detail-picker') {
      chosenCandidate = event.target.value;
      renderDetail();
      el('detail-picker').focus();
    }
    if (event.target.dataset.supplierRadar !== undefined) {
      const changedIndex = Number(event.target.dataset.supplierRadar);
      const selected = event.target.value;
      const radarSelects = [...app.querySelectorAll('[data-supplier-radar]')];
      if (selected) radarSelects.forEach((select, index) => {
        if (index !== changedIndex && select.value === selected) select.value = '';
      });
      chosenRadar = radarSelects.map(select => select.value);
      el('radar-chart').innerHTML = renderRadarChart(chosenRadar.map(id => result.scored.find(item => item.id === id)));
    }
  });

  app.addEventListener('click', event => {
    switch (event.target.closest('[data-supplier-action]')?.dataset.supplierAction) {
      case 'reset-weights':
        comparisons = model.defaultComparisons();
        renderMatrixEditors();
        refresh({ resetScenario: true });
        break;
      case 'template':
        downloadCsv('供应商数据-导入模板.csv', model.headers, []);
        break;
      case 'export-input':
        downloadCsv('供应商决策表-' + data.origin + '.csv', model.headers, data.rows);
        break;
      case 'export-result':
        exportResults();
        break;
      case 'reset-data':
        importVersion++;
        data = model.validateDataset(model.demoDataset());
        sourceLabel = '内置模拟数据';
        inputMessage = { message: '已恢复 5 条内置模拟记录。', type: 'info', problems: [] };
        chosenRadar = null;
        chosenCandidate = '';
        refresh();
        break;
    }
  });

  renderMatrixEditors();
  refresh();
})();
