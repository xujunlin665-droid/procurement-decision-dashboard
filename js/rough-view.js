(function () {
  'use strict';

  const root = document.getElementById('rough-app');
  if (!root) return;

  const model = globalThis.RoughSet;
  const ui = globalThis.DashboardUI;
  const csv = globalThis.DashboardCsv;
  const shortNames = { price_band: '价格', quality_band: '质量', delivery_band: '交付', service_band: '服务' };
  const state = {
    rows: model.demoRows,
    filename: '',
    selected: [...model.allAttributes],
    decision: 'review',
    allRules: false,
    page: 0,
  };
  let importTicket = 0;
  let reduction = model.findReducts(state.rows);
  const pageSize = 20;

  root.innerHTML = `
    <div class="stack">
      <div class="panel">
        <div class="panel-head">
          <h2>分析条件</h2>
          <span id="rough-dataset" class="chip"></span>
        </div>
        <p id="rough-source" class="notice" style="margin-bottom:14px"></p>
        <div class="grid-2">
          <div>
            <label for="rough-target" class="field">目标决策类别</label>
            <select id="rough-target" style="margin-top:5px"></select>
          </div>
          <fieldset style="min-width:0;margin:0;border:0;padding:0">
            <legend class="field">当前使用的条件属性</legend>
            <div style="display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:6px">
              ${model.allAttributes.map((attribute) => `<label><input type="checkbox" data-rough-condition="${attribute}" checked> ${model.attributes[attribute].label}</label>`).join('')}
            </div>
          </fieldset>
        </div>
        <div class="kpi-grid" id="rough-metrics" style="margin-top:18px"></div>
      </div>
      <div class="grid-2">
        <section class="panel" aria-labelledby="rough-approx-title">
          <div class="panel-head"><div><h3 id="rough-approx-title">分类范围</h3><p id="rough-approx-caption"></p></div></div>
          <div id="rough-approx"></div>
        </section>
        <section class="panel" aria-labelledby="rough-reduct-title">
          <div class="panel-head"><div><h3 id="rough-reduct-title">属性约简与核</h3><p>以完整条件集的决策正域为基准，枚举包含意义下的极小子集。</p></div></div>
          <div id="rough-reduct-summary"></div>
          <div id="rough-reducts" class="scroll"></div>
        </section>
      </div>
      <section class="panel" aria-labelledby="rough-equivalence-title">
        <div class="panel-head"><div><h3 id="rough-equivalence-title">不可分辨关系</h3><p>当前条件值完全相同的对象归入同一个等价类。类别冲突会在决策分布中显示。</p></div></div>
        <div class="scroll" id="rough-equivalence"></div>
      </section>
      <section class="panel" aria-labelledby="rough-rules-title">
        <div class="panel-head">
          <div><h3 id="rough-rules-title">IF–THEN 决策规则</h3><p>以当前等价类生成规则。置信度为 100% 时标为确定，出现多个决策类别时标为可能。</p></div>
          <button type="button" class="btn" data-rough-action="export-rules">导出当前规则 CSV</button>
        </div>
        <label for="rough-rule-scope"><input type="checkbox" id="rough-rule-scope"> 展示全部决策类别的规则</label>
        <div class="scroll" id="rough-rules" style="margin-top:10px"></div>
      </section>
      <section class="panel" aria-labelledby="rough-rows-title">
        <div class="panel-head"><div><h3 id="rough-rows-title">供应商决策表</h3><p>编号用于识别记录。四个离散分档是条件属性，合作类别是录入的决策属性。</p></div></div>
        <div class="controls">
          <div><label for="rough-file" class="field">导入决策表 CSV</label><input type="file" id="rough-file" accept=".csv,text/csv"></div>
          <button type="button" class="btn" data-rough-action="template">下载 DEMO 模板</button>
          <button type="button" class="btn" data-rough-action="export">导出当前决策表</button>
          <span id="rough-reset" hidden><button type="button" class="btn" data-rough-action="reset">恢复 DEMO</button></span>
        </div>
        <p id="rough-import-message" role="status" aria-live="polite" hidden></p>
        <details style="margin:12px 0">
          <summary>CSV 字段和可选值</summary>
          <p>每条记录填写唯一编号、完整分档和既有决策。建议用匿名编号，支持字母和数字起头，以及空格、点、下划线、连字符和括号，最长 64 字符。</p>
          <div class="scroll"><table class="table"><thead><tr><th scope="col">字段</th><th scope="col">角色</th><th scope="col">允许的值</th></tr></thead><tbody>
            <tr><td><code>supplier_id</code></td><td>对象标识</td><td>唯一编号，例如 RS-01</td></tr>
            ${model.allAttributes.map((attribute) => `<tr><td><code>${attribute}</code></td><td>${model.attributes[attribute].label}</td><td>${formatChoices(model.attributes[attribute].values)}</td></tr>`).join('')}
            <tr><td><code>decision</code></td><td>决策属性</td><td>${formatChoices(model.decisions)}</td></tr>
          </tbody></table></div>
          <p>业务分档阈值和决策标签应事先确定，并记录在数据来源中。多个记录可以具有相同分档，合作类别冲突时模型将显示边界域。</p>
        </details>
        <div class="scroll" id="rough-rows"></div>
        <div id="rough-pagination">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px">
            <button type="button" class="btn" data-rough-action="previous">上一页</button>
            <span id="rough-page-label"></span>
            <button type="button" class="btn" data-rough-action="next">下一页</button>
          </div>
        </div>
      </section>
      <details class="panel">
        <summary>查看定义、计算口径与方法来源</summary>
        <ul>
          <li>条件子集为 B，若两个对象的 B 上各项取值完全一致，则属于同一个等价类。B 为空时全体对象形成一个等价类。</li>
          <li>给定目标类别 X，下近似包括完全落入 X 的等价类，上近似包括与 X 有交集的等价类，边界域等于上近似减去下近似。</li>
          <li>决策正域 POS<sub>B</sub>(D) 是所有合作类别的下近似之并，依赖度等于正域对象数除以总对象数。属性约简保留完整条件集的正域成员，核为所有约简的交集。</li>
          <li>规则支持数是同时满足前件与结论的样本数，置信度等于支持数除以前件样本数，覆盖率等于支持数除以同类样本数。</li>
          <li>分类、约简和置信度均为当前决策表内的结果。样本增加或分档口径改变可能使规则与关键属性发生变化。</li>
        </ul>
        <p><a href="https://doi.org/10.1007/BF01001956" target="_blank" rel="noopener">Pawlak（1982）粗糙集</a> · <a href="https://doi.org/10.1016/j.ins.2006.06.003" target="_blank" rel="noopener">Pawlak 与 Skowron（2007）决策正域与约简</a> · <a href="https://bcpw.bg.pw.edu.pl/Content/1953/PDF/CSP-FI2004.pdf" target="_blank" rel="noopener">Pawlak（2004）决策规则</a></p>
      </details>
    </div>`;

  const find = (selector) => root.querySelector(selector);
  const escape = ui.escape;
  const classLabel = (decision) => model.decisions[decision];
  const valueLabel = (attribute, value) => model.attributes[attribute].values[value];
  const buttons = (action) => find(`[data-rough-action="${action}"]`);

  function formatChoices(choices) {
    return Object.entries(choices).map(([value, label]) => `<code>${value}</code> (${label})`).join(' · ');
  }

  function formatIds(ids) {
    if (!ids.length) return '—';
    const parts = ids.map((id) => `<span style="white-space:nowrap">${escape(id)}</span>`);
    if (parts.length <= 8) return parts.join('、');
    return `<details><summary>${parts.slice(0, 4).join('、')} 等 ${parts.length} 条</summary><p>${parts.join('、')}</p></details>`;
  }

  function attributeNames(attributes) {
    return attributes.length ? attributes.map((attribute) => model.attributes[attribute].label).join('、') : '空属性集 ∅';
  }

  function profile(attributes, values) {
    return attributes.map((attribute, index) => `${shortNames[attribute]}=${valueLabel(attribute, values[index])}`).join(' 且 ');
  }

  function drawApproximation(sets) {
    const population = state.rows.length;
    const bins = [
      { label: '下近似', note: '可确定属于该类别', ids: sets.lower, color: '#3863df' },
      { label: '边界域', note: '相同条件下标签冲突', ids: sets.boundary, color: '#d99034' },
      { label: '域外', note: '可确定不属于该类别', ids: sets.outside, color: '#b6c1d1' },
    ];
    const upper = `<tr><td>上近似</td><td class="number">${sets.upper.length}</td><td>${formatIds(sets.upper)}</td></tr>`;
    return `<div role="img" aria-label="${bins.map((bin) => `${bin.label} ${bin.ids.length} 个`).join('，')}" style="display:flex;height:11px;overflow:hidden;border-radius:3px;background:#edf1f5;margin:4px 0 12px">
        ${bins.map((bin) => `<span style="width:${bin.ids.length / population * 100}%;background:${bin.color}"></span>`).join('')}
      </div>
      <div class="scroll"><table class="table" aria-label="近似集合成员"><thead><tr><th scope="col">集合</th><th scope="col" class="number">对象数</th><th scope="col">成员</th></tr></thead><tbody>
        ${bins.map((bin) => `<tr><td><span class="swatch" style="margin-right:6px;--swatch:${bin.color}" aria-hidden="true"></span>${bin.label}<br><small>${bin.note}</small></td><td class="number">${bin.ids.length}</td><td>${formatIds(bin.ids)}</td></tr>`).join('')}
        ${upper}
      </tbody></table></div>`;
  }

  function renderDataset() {
    const source = find('#rough-source');
    const modes = state.filename ? '本地导入' : 'DEMO · 模拟决策表';
    find('#rough-dataset').textContent = modes;
    find('#rough-dataset').classList.toggle('demo', !state.filename);
    source.classList.toggle('amber', !state.filename);
    source.textContent = state.filename
      ? `当前分析使用本地导入文件 ${state.filename}，其中的标签、分档和来源由导入者核验。`
      : '本页使用 13 条独立虚构决策记录，与 AHP 评分样本独立。';
    find('#rough-reset').hidden = !state.filename;

    const observed = new Set(state.rows.map((row) => row.decision));
    const target = find('#rough-target');
    target.innerHTML = Object.keys(model.decisions).filter((decision) => observed.has(decision))
      .map((decision) => `<option value="${decision}">${classLabel(decision)}</option>`).join('');
    if (!observed.has(state.decision)) state.decision = target.value;
    target.value = state.decision;
    if (observed.size === 1) source.textContent += ' 当前记录只有一种决策，无法检验对其他类别的区分能力。';
  }

  function renderReduction() {
    const core = reduction.core.length ? attributeNames(reduction.core) : '无共同必要属性';
    find('#rough-reduct-summary').innerHTML = `<p><strong>核属性</strong> ${core}<br><small>完整条件集的正域覆盖 ${reduction.positive.size} / ${state.rows.length} 个对象</small></p>`;
    find('#rough-reducts').innerHTML = `<table class="table" aria-label="所有极小约简"><thead><tr><th scope="col">极小属性组合</th><th scope="col">操作</th></tr></thead><tbody>
      ${reduction.reducts.map((reduct, index) => `<tr><td>${attributeNames(reduct)}</td><td><button type="button" class="btn" data-rough-action="use-reduct" data-index="${index}" aria-label="应用约简 ${attributeNames(reduct)}">应用</button></td></tr>`).join('')}
    </tbody></table>`;
  }

  function renderRows(sets) {
    const first = state.page * pageSize;
    const lower = new Set(sets.lower);
    const boundary = new Set(sets.boundary);
    const end = Math.min(state.rows.length, first + pageSize);
    find('#rough-rows').innerHTML = `<table class="table"><thead><tr><th scope="col">对象编号</th>
      ${model.allAttributes.map((attribute) => `<th scope="col">${model.attributes[attribute].label}</th>`).join('')}
      <th scope="col">原决策标签</th><th scope="col">对目标类别的位置</th></tr></thead><tbody>
      ${state.rows.slice(first, end).map((row) => {
        const id = row.supplier_id;
        const membership = lower.has(id) ? '下近似' : boundary.has(id) ? '边界域' : '域外';
        return `<tr><td>${escape(id)}</td>${model.allAttributes.map((attribute) => `<td>${valueLabel(attribute, row[attribute])}</td>`).join('')}<td>${classLabel(row.decision)}</td><td>${membership}</td></tr>`;
      }).join('')}
    </tbody></table>`;
    find('#rough-page-label').textContent = `${first + 1}–${end} / ${state.rows.length} 条`;
    buttons('previous').disabled = state.page === 0;
    buttons('next').disabled = end === state.rows.length;
    find('#rough-pagination').hidden = state.rows.length <= pageSize;
  }

  function getRules(groups) {
    return model.makeRules(state.rows, groups, state.selected)
      .filter((rule) => state.allRules || rule.decision === state.decision)
      .sort((left, right) => right.confidence - left.confidence || right.support - left.support);
  }

  function conditionText(rule) {
    const attributes = rule.conditions.map((condition) => condition.attribute);
    const values = rule.conditions.map((condition) => condition.value);
    return profile(attributes, values) || '任意对象';
  }

  function renderRules(groups) {
    find('#rough-rules').innerHTML = `<table class="table"><thead><tr><th scope="col">IF · 条件</th><th scope="col">THEN · 决策</th><th scope="col">类型</th><th scope="col" class="number">支持数</th><th scope="col" class="number">置信度</th><th scope="col" class="number">覆盖率</th></tr></thead><tbody>
      ${getRules(groups).map((rule) => {
        const confidence = !rule.certain && rule.confidence >= 0.9995 ? '&lt;100%' : ui.percent(rule.confidence, 1);
        return `<tr><td>${conditionText(rule)}</td><td>${classLabel(rule.decision)}</td><td>${rule.certain ? '确定' : '可能'}</td><td class="number">${rule.support}</td><td class="number">${confidence}</td><td class="number">${ui.percent(rule.coverage, 1)}</td></tr>`;
      }).join('')}
    </tbody></table>`;
  }

  function renderAnalysis() {
    const groups = model.partition(state.rows, state.selected);
    const sets = model.approximations(groups, state.decision);
    const positive = model.positiveRegion(groups);
    find('#rough-metrics').innerHTML = [
      ui.metric('决策对象数', state.rows.length, '每个编号对应一条决策记录'),
      ui.metric('等价类数', groups.length, `${groups.filter((group) => group.decisionCounts.size > 1).length} 个等价类有决策冲突`),
      ui.metric('决策依赖度', ui.percent(positive.size / state.rows.length, 1), `${positive.size} / ${state.rows.length} 个对象的决策可确定`),
    ].join('');

    find('#rough-approx-caption').textContent = `目标类别 ${classLabel(state.decision)}。上下近似均按当前勾选条件计算。`;
    find('#rough-approx').innerHTML = drawApproximation(sets);
    find('#rough-equivalence').innerHTML = `<table class="table"><thead><tr><th scope="col">当前条件取值组合</th><th scope="col">对象编号</th><th scope="col">决策分布</th><th scope="col">状态</th></tr></thead><tbody>
      ${groups.map((group) => `<tr><td>${profile(state.selected, group.values) || '空属性集 ∅'}</td><td>${formatIds(group.rows.map((row) => row.supplier_id))}</td><td>${[...group.decisionCounts].map(([decision, count]) => `${classLabel(decision)} ${count}`).join(' · ')}</td><td>${group.decisionCounts.size > 1 ? '决策冲突' : '决策一致'}</td></tr>`).join('')}
    </tbody></table>`;
    renderRules(groups);
    renderRows(sets);
  }

  function setRows(rows, filename) {
    state.rows = rows;
    state.filename = filename;
    state.selected = [...model.allAttributes];
    state.decision = 'review';
    state.allRules = false;
    state.page = 0;
    root.querySelectorAll('[data-rough-condition]').forEach((condition) => { condition.checked = true; });
    find('#rough-rule-scope').checked = false;
    reduction = model.findReducts(state.rows);
    renderDataset();
    renderReduction();
    renderAnalysis();
  }

  function showMessage(message, error = false) {
    const status = find('#rough-import-message');
    status.hidden = !message;
    status.className = error ? 'notice error' : 'notice';
    status.textContent = message;
  }

  function downloadRules() {
    const headers = ['data_source', 'conditions', 'decision', 'rule_type', 'support_count', 'support_share', 'confidence', 'coverage'];
    const groups = model.partition(state.rows, state.selected);
    const rows = getRules(groups).map((rule) => ({
      data_source: state.filename ? 'local_import' : 'DEMO',
      conditions: conditionText(rule),
      decision: rule.decision,
      rule_type: rule.certain ? 'certain' : 'possible',
      support_count: rule.support,
      support_share: rule.strength,
      confidence: rule.confidence,
      coverage: rule.coverage,
    }));
    ui.downloadCsv(`rough-set-rules-${state.filename ? 'local' : 'demo'}.csv`, headers, rows);
  }

  root.addEventListener('change', async (event) => {
    const target = event.target;
    if (target.id === 'rough-file') {
      const file = target.files[0];
      if (!file) return;
      const ticket = ++importTicket;
      target.value = '';
      showMessage('正在校验决策表…');
      try {
        const rows = model.validateDecisionTable(csv.parse(await file.text()));
        if (ticket !== importTicket) return;
        setRows(rows, file.name);
        showMessage(`已导入 ${rows.length} 条记录，属性和规则已重新计算。`);
      } catch (error) {
        if (ticket !== importTicket) return;
        showMessage(`导入失败，继续使用原决策表。${error.message}`, true);
      }
      return;
    }
    if (target.id === 'rough-target') state.decision = target.value;
    else if (target.id === 'rough-rule-scope') state.allRules = target.checked;
    else if (target.matches('[data-rough-condition]')) {
      state.selected = [...root.querySelectorAll('[data-rough-condition]:checked')].map((item) => item.dataset.roughCondition);
    } else return;
    renderAnalysis();
  });

  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-rough-action]');
    if (!button) return;
    switch (button.dataset.roughAction) {
      case 'template':
        ui.downloadCsv('rough-set-template-demo.csv', model.headers, model.demoRows);
        break;
      case 'export':
        ui.downloadCsv(`rough-set-decision-table-${state.filename ? 'local' : 'demo'}.csv`, model.headers, state.rows);
        break;
      case 'export-rules':
        downloadRules();
        break;
      case 'reset':
        importTicket += 1;
        setRows(model.demoRows, '');
        showMessage('已恢复独立 DEMO 决策表。');
        find('#rough-file').focus();
        break;
      case 'use-reduct':
        state.selected = [...reduction.reducts[Number(button.dataset.index)]];
        root.querySelectorAll('[data-rough-condition]').forEach((condition) => {
          condition.checked = state.selected.includes(condition.dataset.roughCondition);
        });
        renderAnalysis();
        break;
      case 'previous':
      case 'next':
        state.page += button.dataset.roughAction === 'previous' ? -1 : 1;
        renderRows(model.approximations(model.partition(state.rows, state.selected), state.decision));
        break;
    }
  });

  renderDataset();
  renderReduction();
  renderAnalysis();
})();
