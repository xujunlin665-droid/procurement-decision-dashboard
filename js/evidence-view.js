(function () {
  "use strict";

  const cost = window.ProcurementCost;
  const data = cost.caseData;
  const ui = window.DashboardUI;
  const { escape: html, formatNumber: number, percent, metric, downloadCsv } = ui;
  const get = id => document.getElementById(id);
  const integerMoney = amount => number(amount) + " 元";
  const decimalMoney = amount => number(amount, 2) + " 元";
  const power = watts => number(watts, 2) + " W/节";

  function mountTechnical() {
    const app = get("technical-app");
    const { technical, configurations } = data;
    if (!technical || !configurations.length) {
      app.innerHTML = '<p class="notice amber">取得配置计算书和放电规格书后，可使用同工况核验。</p>';
      return;
    }

    app.innerHTML = `<article class="panel stack">
      <div class="panel-head"><div><h2>备电功率同工况核验</h2><p>${html(technical.condition)}</p></div><span class="chip amber">${data.isDemo ? "模拟核验" : "纸面核验"}</span></div>
      <div class="notice">${html(technical.conditionNote)}</div>
      <div class="grid-2">
        <label class="field">UPS 需求配置<select id="backup-config">${configurations.map((item, index) => `<option value="${index}">${html(item.configuration)}</option>`).join("")}</select></label>
          <label class="field" for="backup-derating"><span>假设有效功率降幅 <output id="backup-derating-label" for="backup-derating"></output></span><input id="backup-derating" type="range" min="0" max="20" step="0.5" value="0"></label>
      </div>
      <div id="backup-metrics" class="kpi-grid" aria-live="polite"></div>
      <div id="backup-review" class="stack" aria-live="polite"></div>
      <p class="formula">功率余量率 =（选定功率 ÷ 计算书需求功率）− 1。情景可用功率 = 规格书同工况表值 ×（1 − 假设降幅）。假设滑杆用于敏感性演示，现场性能以验证为准。</p>
      <details><summary>计算和证据来源</summary><p class="formula">${html(technical.references)}</p></details>
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>技术证据核验表</h2><p>单列设计要求、文档证据和待验证事项</p></div></div>
      <div class="scroll" tabindex="0" role="region" aria-label="技术证据核验表"><table>
        <thead><tr><th scope="col">判断项</th><th scope="col">要求或发现</th><th scope="col">证据状态</th><th scope="col">核验依据</th></tr></thead>
        <tbody>${technical.checks.map(([label, requirement, state, source]) => `<tr><th scope="row">${html(label)}</th><td>${html(requirement)}</td><td><span class="chip ${state.includes("待") ? "amber" : ""}">${html(state)}</span></td><td>${html(source)}</td></tr>`).join("")}</tbody>
      </table></div>
    </article>`;

    function display() {
      const config = configurations[Number(get("backup-config").value)];
      const derating = Number(get("backup-derating").value) / 100;
      const result = cost.backupReview(config, derating);
      get("backup-derating-label").textContent = percent(derating, 1);
      get("backup-metrics").innerHTML = [
        metric("计算书需求", power(result.required), `${config.groups} 组 × 每组 ${config.batteriesPerGroup} 只`),
        metric("计算书选型值", power(result.design), "纸面余量 " + percent(result.designMargin)),
        metric("规格书同工况值", power(result.datasheet), "纸面余量 " + percent(result.datasheetMargin)),
        metric("情景有效功率", power(result.effectiveWatts), "情景余量 " + percent(result.effectiveMargin))
      ].join("");
      const direction = result.difference > 0 ? "高于" : "低于";
      const discrepancy = result.difference ? `计算书选型值${direction}规格书同工况值 ${power(Math.abs(result.difference))}，需核对选值依据。` : "两份文档的同工况选型功率一致。";
      const scenario = result.meetsDemand ? "当前情景下可用功率满足纸面需求。" : "当前情景下可用功率低于纸面需求。";
      get("backup-review").innerHTML = `<p class="notice ${result.difference || !result.meetsDemand ? "amber" : ""}">${discrepancy} ${scenario}</p>`;
    }

    get("backup-config").addEventListener("change", display);
    get("backup-derating").addEventListener("input", display);
    display();
  }

  function mountMaintenance() {
    const details = data.maintenance;
    const app = get("lifecycle-app");
    if (!app || !details?.plans.length) return;
    app.innerHTML = `<article class="panel stack">
      <div class="panel-head"><div><h2>采购与质保后维保情景</h2><p>${html(details.source)} · 已含质保 ${details.warrantyYears} 年</p></div><span class="chip amber">局部 TCO</span></div>
      <div class="grid-3">
        <label class="field">维保方案<select id="lifecycle-plan">${details.plans.map(plan => `<option value="${html(plan.id)}">${html(plan.label)}</option>`).join("")}</select></label>
        <label class="field">维保覆盖套数<input id="lifecycle-units" type="number" min="1" max="${details.maxUnits}" step="1" value="${details.maxUnits}" required></label>
        <label class="field">年折现率（%）<input id="lifecycle-rate" type="number" min="0" max="100" step="0.1" value="0" required></label>
      </div>
      <div id="lifecycle-result" class="stack" aria-live="polite"></div>
      <div><button id="lifecycle-export" class="btn" type="button">导出维保情景 CSV</button></div>
      <p class="formula">含税维保报价列示税率 ${percent(details.taxRate, 0)}。各年维保现值 = 当年总额 ÷ (1 + 年折现率)<sup>年次</sup>，逐年保留到分后合计。采购加维保小计按全部采购基准加所选覆盖范围的维保现值。${html(details.note)}</p>
    </article>`;
    let scenario;
    function display() {
      const units = get("lifecycle-units");
      const rate = get("lifecycle-rate");
      scenario = units.checkValidity() && rate.checkValidity()
        ? cost.maintenanceScenario(get("lifecycle-plan").value, units.value, Number(rate.value) / 100)
        : null;
      get("lifecycle-export").disabled = !scenario;
      get("lifecycle-result").innerHTML = scenario ? `
        <div class="kpi-grid">${metric("可选维保名义金额", integerMoney(scenario.nominal))}${metric("可选维保现值", decimalMoney(scenario.presentValue))}${metric("采购加维保现值小计", decimalMoney(scenario.subtotal))}</div>
        <div class="scroll" tabindex="0" role="region" aria-label="逐年维保报价"><table><thead><tr><th scope="col">年次</th><th scope="col" class="number">每套含税（元）</th><th scope="col" class="number">覆盖范围名义金额（元）</th><th scope="col" class="number">现值（元）</th></tr></thead>
        <tbody>${scenario.rows.map(row => `<tr><th scope="row">第 ${row.year} 年</th><td class="number">${number(row.unitAmount, 2)}</td><td class="number">${number(row.gross, 2)}</td><td class="number">${number(row.presentValue, 2)}</td></tr>`).join("")}</tbody></table></div>`
        : '<p class="notice amber">填写有效的覆盖套数和折现率后显示测算。</p>';
    }
    app.addEventListener("input", display);
    app.addEventListener("change", display);
    get("lifecycle-export").addEventListener("click", () => {
      if (scenario) downloadCsv("维保报价情景.csv", ["data_origin", "plan", "units", "discount_rate_pct", "year", "unit_amount", "amount", "present_value"],
        scenario.rows.map(row => ({ data_origin: data.isDemo ? "DEMO" : "报价情景", plan: get("lifecycle-plan").value, units: scenario.units,
          discount_rate_pct: get("lifecycle-rate").value, year: row.year, unit_amount: row.unitAmount, amount: row.gross, present_value: row.presentValue })));
    });
    display();
  }

  mountTechnical();
  mountMaintenance();
})();

