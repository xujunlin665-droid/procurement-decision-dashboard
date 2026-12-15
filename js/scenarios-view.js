(function () {
  "use strict";

  const model = window.ProcurementCost;
  const { caseData: data } = model;
  const { downloadCsv, escape: html, formatNumber: number, metric, percent } = window.DashboardUI;
  const get = id => document.getElementById(id);
  const money = (value, digits = 2) => Number.isFinite(value) ? number(value, digits) + " 元" : "待输入";
  const signed = (value, format) => (value > 0 ? "+" : "") + format(value);
  const boundary = Math.round(data.leadThreshold * 1000) / 10;
  const stepOutside = Math.round((boundary + 0.1) * 10) / 10;
  const slots = [-40, -20, -10, -stepOutside, -boundary, 0, boundary, stepOutside, 10, 20, 40];
  const basePrice = data.leadBasePrice;
  const thresholdText = percent(data.leadThreshold, 0);
  const transmissionText = percent(data.leadTransmission, 0);
  const leadPrice = change => money(basePrice * (1 + change), 2) + "/吨";
  const value = id => get(id).value === "" || !get(id).checkValidity() ? null : Number(get(id).value);
  const rate = id => value(id) === null ? null : value(id) / 100;

  function range(id, label, min, max, step, initial) {
    return `<label class="field" for="${id}"><span>${label}<output id="${id}-output" for="${id}"></output></span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${initial}"></label>`;
  }

  function numeric(id, label, max, initial, step = "any") {
    return `<label class="field">${label}<input id="${id}" type="number" min="0" ${max === null ? "" : `max="${max}"`} step="${step}" value="${initial}" placeholder="待输入" required></label>`;
  }

  function mountLead() {
    const app = get("lead-app");
    app.innerHTML = `
      <article class="panel stack">
        <div class="panel-head"><div><h2>现行情景输入</h2><p>${html(data.leadBaseline)} · 免调区间 ±${thresholdText} · 超出部分传导 ${transmissionText}</p></div><button class="btn" type="button" id="lead-reset">重置情景</button></div>
        ${range("x", "铅价变动率", -40, 40, 0.1, 20)}
        <p class="formula" id="lead-price-equivalent"></p>
        <div id="lead-metrics" class="kpi-grid" aria-live="polite"></div>
        <p class="formula">蓄电池供应价调整率 = sign(r) × max(|r| − ${thresholdText}, 0) × ${transmissionText}。合同调整额 = ${money(data.batteryAmount, 0)} × 供应价调整率。合同总价影响 = 调整额 ÷ ${money(data.baseline, 0)}。安装费和附件沿用包件基准。</p><p class="notice">${html(data.leadReference)}</p>
      </article>
      <article class="panel stack">
        <div class="panel-head"><div><h2>铅价敏感性曲线</h2><p>铅价相对变化与合同调整额的关系</p></div></div>
        <div id="curve"></div>
        <details id="lead-alternative"><summary>对比备选调价条款</summary><div class="stack">
          <p class="formula">假设备选条款采用相同起始报价与电池供应金额，仅修改阈值和传导系数。</p>
          <div class="grid-2">${range("t", "备选免调价阈值", 0, 20, 0.1, 8)}${range("b", "备选传导系数", 0, 100, 1, 30)}</div>
          <div id="lead-alt-metrics" class="kpi-grid"></div>
        </div></details>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>情景表</h2><p>覆盖边界内外的双向情景</p></div><button class="btn" id="lead-export" type="button">导出情景 CSV</button></div>
        <div id="lead-table" class="scroll" tabindex="0" role="region" aria-label="铅价情景表"></div>
      </article>`;

    function activeScenarios() {
      return model.leadScenarios([...new Set([...slots, value("x")])].sort((a, b) => a - b).map(point => point / 100));
    }

    function render() {
      const current = model.leadScenario(rate("x"));
      get("lead-price-equivalent").textContent = `基准铅价 ${leadPrice(0)} · 免调区间 ${leadPrice(-data.leadThreshold)} 至 ${leadPrice(data.leadThreshold)} · 当前情景对应 ${leadPrice(current.change)}`;
      const alternative = model.leadScenario(rate("x"), rate("t"), rate("b"));
      for (const id of ["x", "t", "b"]) get(id + "-output").textContent = id === "x" ? signed(rate(id), ratio => percent(ratio, 1)) : percent(rate(id), 1);
      get("lead-metrics").innerHTML = [
        metric("电池供应价调整率", signed(current.batteryAdjustmentRate, percent)),
        metric("合同调整额", signed(current.adjustment, money)),
        metric("调整后合同总额", money(current.adjustedTotal)),
        metric("合同总价影响", signed(current.contractImpact, percent))
      ].join("");
      get("lead-alt-metrics").innerHTML = [
        metric("现行合同调整额", signed(current.adjustment, money)),
        metric("备选合同调整额", signed(alternative.adjustment, money)),
        metric("现行减备选金额", signed(current.adjustment - alternative.adjustment, money), "正值表示备选总额较低")
      ].join("");
      const compare = get("lead-alternative").open;
      get("curve").innerHTML = leadChart(current, compare ? alternative : null);
      const rows = activeScenarios();
      get("lead-table").innerHTML = `<table><thead><tr><th scope="col">铅价变动率</th><th scope="col" class="number">电池供应价调整率</th><th scope="col" class="number">合同调整额（元）</th><th scope="col" class="number">调整后总额（元）</th><th scope="col" class="number">合同总价影响</th></tr></thead>
        <tbody>${rows.map(row => `<tr${row.change === current.change ? ' class="selected-row"' : ""}><td>${signed(row.change, ratio => percent(ratio, 1))}${row.change === current.change ? ' <span class="chip">当前</span>' : ""}</td>
        <td class="number">${signed(row.batteryAdjustmentRate, percent)}</td><td class="number">${signed(row.adjustment, amount => number(amount, 2))}</td>
        <td class="number">${number(row.adjustedTotal, 2)}</td><td class="number">${signed(row.contractImpact, ratio => percent(ratio, 4))}</td></tr>`).join("")}</tbody></table>`;
    }

    app.addEventListener("input", render);
    get("lead-alternative").addEventListener("toggle", render);
    get("lead-reset").addEventListener("click", () => {
      get("x").value = "20";
      get("t").value = "8";
      get("b").value = "30";
      render();
    });
    get("lead-export").addEventListener("click", () => downloadCsv("铅价联动_条款情景.csv", [
      "data_origin", "scenario_type", "lead_change_pct", "threshold_pct", "transmission_pct", "battery_adjustment_pct", "adjustment_cny", "adjusted_contract_cny", "contract_impact_pct"
    ], activeScenarios().flatMap(current => {
      const models = [{ type: "现行条款情景", result: current }];
      if (get("lead-alternative").open) models.push({ type: "备选假设", result: model.leadScenario(current.change, rate("t"), rate("b")) });
      return models.map(({ type, result }) => ({
        data_origin: data.isDemo ? "DEMO" : "报价条款情景", scenario_type: type, lead_change_pct: (result.change * 100).toFixed(1), threshold_pct: (result.threshold * 100).toFixed(1),
        transmission_pct: (result.transmission * 100).toFixed(1), battery_adjustment_pct: (result.batteryAdjustmentRate * 100).toFixed(4),
        adjustment_cny: result.adjustment.toFixed(2), adjusted_contract_cny: result.adjustedTotal.toFixed(2), contract_impact_pct: (result.contractImpact * 100).toFixed(6)
      }));
    })));
    render();
  }

  function leadChart(current, alternative) {
    const x = change => 65 + (change + 0.4) / 0.8 * 616;
    const endpoint = Math.max(
      Math.abs(model.leadScenario(0.4).adjustment),
      alternative ? Math.abs(model.leadScenario(0.4, alternative.threshold, alternative.transmission).adjustment) : 0
    );
    const magnitude = Math.ceil(endpoint / 2000000) * 2000000;
    const y = amount => 132 - amount / magnitude * 91;
    function curve(scenario) {
      return [...new Set([-0.4, -scenario.threshold, scenario.threshold, 0.4])].map(change => {
        const point = model.leadScenario(change, scenario.threshold, scenario.transmission);
        return `${x(change)},${y(point.adjustment)}`;
      }).join(" ");
    }
    const yTicks = [-1, -.5, 0, .5, 1];
    const xTicks = [-.4, -.3, -.2, -.1, 0, .1, .2, .3, .4];
    return `<div class="chart-scroll" tabindex="0"><svg class="chart large" viewBox="-10 -5 732 285" role="img" aria-label="铅价变化与合同调整额。免调区间为正负${thresholdText}。当前合同调整额 ${signed(current.adjustment, money)}。">
      <rect x="${x(-data.leadThreshold)}" y="39" width="${x(data.leadThreshold) - x(-data.leadThreshold)}" height="185" fill="var(--accent-soft)"/>
      <text x="18" y="20">合同调整额（万元）</text><text x="373" y="54" text-anchor="middle" class="chart-value">免调区间</text>
      ${yTicks.map(scale => {
        const position = y(scale * magnitude);
        return `<line x1="65" x2="681" y1="${position}" y2="${position}" class="${scale ? "grid-line" : "axis"}"/><text x="56" y="${position + 4}" text-anchor="end">${signed(scale * magnitude / 10000, tick => number(tick))}</text>`;
      }).join("")}
      <line x1="${x(current.change)}" x2="${x(current.change)}" y1="41" y2="224" stroke="#697c87" stroke-dasharray="4 4"/>
      ${xTicks.map((change, i) => `<text class="${i % 2 ? "minor-label" : ""}" x="${x(change)}" y="245" text-anchor="middle">${signed(change, ratio => percent(ratio, 0))}</text>`).join("")}
      <polyline points="${curve(current)}" fill="none" stroke="var(--accent)" stroke-width="3"/>
      ${alternative ? `<polyline points="${curve(alternative)}" fill="none" stroke="var(--contrast)" stroke-width="3" stroke-dasharray="7 4"/><circle cx="${x(alternative.change)}" cy="${y(alternative.adjustment)}" r="5" fill="#fff" stroke="var(--contrast)" stroke-width="2"/>` : ""}
      <circle cx="${x(current.change)}" cy="${y(current.adjustment)}" r="5.5" fill="#fff" stroke="var(--accent)" stroke-width="2.5"><title>${signed(current.change, percent)} · ${signed(current.adjustment, money)}</title></circle><text x="681" y="266" text-anchor="end">铅价变动率</text>
      </svg></div><div class="legend"><span><i class="swatch"></i>现行条款</span>${alternative ? '<span><i class="swatch" style="--swatch:var(--contrast)"></i>备选假设（虚线）</span>' : ""}<span>灰色虚线定位当前情景</span></div>`;
  }

  function mountScenarios() {
    const app = get("scenario-app");
    const qfd = model.qfdData;
    app.innerHTML = `
      <article class="panel stack">
        <div class="panel-head"><div><h2>综合降本模拟</h2><p>固定数量与铅价，分别调整电池本体及电池架与连接线的假设降幅</p></div><span class="chip amber">假设测算</span></div>
        <div class="actions presets" role="group" aria-label="预设降本情景"><button class="btn" type="button" data-preset="1,3">保守</button><button class="btn" type="button" data-preset="3,8">中性</button><button class="btn" type="button" data-preset="5,15">积极</button><button class="btn" type="button" data-preset="0,0">重置</button></div>
        <div class="grid-2">${range("d", "电池本体折扣", 0, 15, 0.1, 3)}${range("a", "电池架及连接线降幅", 0, 30, 0.1, 8)}</div>
        <div class="kpi-grid" id="saving-metrics" aria-live="polite"></div><p class="formula" id="saving-split"></p>
        <p class="notice amber">以 ${money(data.accessorySavingsBasis, 0)} 作为电池架与连接线的试算金额。${html(data.accessoryScope)} 降幅和实施费用按独立情景核对。</p>
        <div class="actions"><button class="btn" type="button" id="saving-export">导出当前情景 CSV</button></div>
      </article>
      <article id="should" class="panel stack">
        <div class="panel-head"><div><h2>Should Cost 与目标成本</h2><p>按报价列示的 ${percent(data.vatRate, 0)} 税率换算</p></div><span class="chip amber">假设测算</span></div>
        <div class="grid-2">${numeric("markup", "假设成本加成率（%）", 100, 15)}${numeric("target", "整体目标降本率（%）", 20, 3)}</div>
        <div class="kpi-grid" id="reverse-metrics" aria-live="polite"></div>
        <p class="formula">反推成本 = 含税报价 ÷ (1 + 税率) ÷ (1 + 加成率)。目标报价假设包件的全部目标降本额由电池供应承担。</p>
        <h3>正向估算 · 输入不含税成本（元 / 只）</h3>
        <div class="grid-3">${model.shouldCostLabels.map((label, i) => numeric("c" + i, html(label), null, "")).join("")}</div>
        <div class="kpi-grid" id="forward-metrics" aria-live="polite"></div>
        <p class="notice">五项成本与加成率需全部有效。已确认费用为零时可显式填 0。反推结果为报价口径下的假设值。正向估算中，每项费用只归集一次。</p>
      </article>
      <article id="ve" class="panel stack">
        <div class="panel-head"><div><h2>VA/VE · 需求—技术关系矩阵</h2><p>定义需求权重并选择 0、1、3 或 9 的关系评分</p></div><button type="button" class="btn" id="qfd-reset">重置矩阵</button></div>
        <div class="notice">初始等权与矩阵为演示假设。安全、备电和交付等硬约束需先独立核验。</div>
        <div class="scroll" tabindex="0" role="region" aria-label="需求技术关系矩阵"><table class="qfd-table"><thead><tr><th scope="col">需求</th><th scope="col">权重</th>${qfd.features.map(feature => `<th scope="col">${html(feature)}</th>`).join("")}</tr></thead>
        <tbody>${qfd.requirements.map((requirement, i) => `<tr><th scope="row">${html(requirement)}</th><td><input id="w${i}" type="number" min="0" max="10" step="any" value="1" required aria-label="${html(requirement)}权重"></td>
          ${qfd.matrix[i].map((score, j) => `<td><select id="m${i}_${j}" aria-label="${html(requirement + "与" + qfd.features[j] + "的关系")}">${[0, 1, 3, 9].map(rating => `<option value="${rating}"${rating === score ? " selected" : ""}>${rating}</option>`).join("")}</select></td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <h3>技术重要度</h3><div id="importance" aria-live="polite"></div>
        <h3>配置边际成本估算</h3><div class="grid-2">${numeric("qty", "经技术确认后的电池减少量（只）", data.quantity, 0, "1")}<div id="quantitySaving" aria-live="polite"></div></div>
        <p class="notice amber">线性估算采用每只电池供应、平均安装和平均附件成本。数量变更前需核实组串、交付要求、工程量及审批。该估算独立于上方降本模拟。</p>
      </article>`;

    function renderSaving() {
      const preset = [get("d").value, get("a").value].join(",");
      app.querySelectorAll("[data-preset]").forEach(button => {
        button.setAttribute("aria-pressed", String(button.dataset.preset === preset));
      });
      const scenario = model.savingsScenario(rate("d"), rate("a"));
      for (const id of ["d", "a"]) get(id + "-output").textContent = percent(rate(id), 1);
      get("saving-metrics").innerHTML = [
        metric("模拟节约", money(scenario.saving)),
        metric("模拟后包件总额", money(scenario.adjustedTotal)),
        metric("模拟降幅", percent(scenario.savingRate))
      ].join("");
      get("saving-split").textContent = "电池供应模拟节约 " + money(scenario.batterySaving) + " · 附件模拟节约 " + money(scenario.accessorySaving);
    }

    function renderShould() {
      const inputs = model.shouldCostLabels.map((_, i) => value("c" + i));
      const estimate = model.shouldCost(rate("markup"), rate("target"), inputs);
      get("reverse-metrics").innerHTML = metric("反推不含税成本 / 只", money(estimate.reverseCost)) + metric("目标含税报价 / 只", money(estimate.targetQuote));
      get("forward-metrics").innerHTML = metric("估算含税报价 / 只", money(estimate.forwardQuote));
    }

    function renderQfd() {
      const weights = qfd.requirements.map((_, i) => value("w" + i));
      const relations = qfd.matrix.map((row, i) => row.map((_, j) => value(`m${i}_${j}`)));
      const importance = weights.every(weight => weight !== null) ? model.qfdImportance(weights, relations) : null;
      get("importance").innerHTML = importance?.total ? `<div class="importance-grid">${qfd.features.map((feature, i) => `<div class="importance-row"><span>${html(feature)}</span><div class="bar-track" aria-hidden="true"><div class="bar-fill" style="width:${importance.shares[i] * 100}%"></div></div><strong>${percent(importance.shares[i])}</strong></div>`).join("")}</div>` : '<p class="notice">请输入完整权重并保留至少一项有效的加权关系。</p>';
      const quantity = value("qty");
      const outcome = quantity === null ? null : model.quantityScenario(quantity);
      get("quantitySaving").innerHTML = metric("线性边际估算", money(outcome?.saving));
    }

    get("sim").querySelectorAll("[data-preset]").forEach(button => button.addEventListener("click", () => {
      [get("d").value, get("a").value] = button.dataset.preset.split(",");
      renderSaving();
    }));
    get("d").addEventListener("input", renderSaving);
    get("a").addEventListener("input", renderSaving);
    get("should").addEventListener("input", renderShould);
    get("ve").addEventListener("input", renderQfd);
    get("qfd-reset").addEventListener("click", () => {
      qfd.matrix.forEach((row, i) => {
        get("w" + i).value = 1;
        row.forEach((score, j) => { get(`m${i}_${j}`).value = score; });
      });
      renderQfd();
    });
    get("saving-export").addEventListener("click", () => {
      const scenario = model.savingsScenario(rate("d"), rate("a"));
      downloadCsv("降本模拟_假设情景.csv", ["metric", "value"], [
        ["数据类型", data.isDemo ? "DEMO · 合成案例" : "假设情景"], ["审批基准（元）", data.baseline], ["本体折扣（%）", value("d")],
        ["附件降幅（%）", value("a")], ["附件适用假设（元）", data.accessorySavingsBasis],
        ["模拟节约（元）", scenario.saving.toFixed(2)], ["模拟后包件总额（元）", scenario.adjustedTotal.toFixed(2)],
        ["模拟降幅（%）", (scenario.savingRate * 100).toFixed(6)]
      ].map(([metric, value]) => ({ metric, value })));
    });
    renderSaving();
    renderShould();
    renderQfd();
  }

  mountLead();
  mountScenarios();
})();



