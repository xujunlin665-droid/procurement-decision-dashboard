(function () {
  "use strict";

  const cost = window.ProcurementCost;
  const data = cost.caseData;
  const ui = window.DashboardUI;
  const { escape: html, formatNumber: number, percent, downloadCsv, metric } = ui;
  const get = id => document.getElementById(id);
  const yuan = (value, digits = 0) => Number.isFinite(value) ? number(value, digits) + " 元" : "—";
  const wan = value => Number.isFinite(value) ? number(value / 10000, 2) + " 万元" : "—";
  const signed = (value, formatter) => (value > 0 ? "+" : "") + formatter(value);
  const chartColors = ["var(--accent)", "#18a68e", "#f2a64d", "#8c73d9", "#63b7db", "#8e9bb0"];

  function table(headers, rows, numeric = [], foot = null) {
    return `<div class="scroll" tabindex="0" role="region" aria-label="${html(headers[0])}数据表"><table><thead><tr>${headers.map((label, i) => `<th scope="col" class="${numeric.includes(i) ? "number" : ""}">${html(label)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(row => rowMarkup(row, numeric)).join("")}</tbody>${foot ? `<tfoot>${rowMarkup(foot, numeric)}</tfoot>` : ""}</table></div>`;
  }

  function rowMarkup(row, numeric) {
    return `<tr>${row.map((value, i) => `<td class="${numeric.includes(i) ? "number" : ""}">${html(value)}</td>`).join("")}</tr>`;
  }

  function notice(message, variant = "") {
    return `<div class="notice ${variant}">${html(message)}</div>`;
  }

  function messages(errors, warnings) {
    return [ ["error", "导入校验失败", errors], ["amber", "数据核验提示", warnings] ]
      .filter(([, , items]) => items.length)
      .map(([style, label, items]) => `<div class="notice ${style}"><strong>${label}</strong><ul>${items.map(item => `<li>${html(item)}</li>`).join("")}</ul></div>`).join("");
  }

  function attachUpload(id, fields, apply, report) {
    let version = 0;
    get(id).addEventListener("change", async event => {
      const file = event.target.files[0];
      if (!file) return;
      const current = ++version;
      try {
        const result = DashboardCsv.parse(await file.text());
        if (current !== version) return;
        const missing = fields.filter(field => !result.headers.includes(field));
        if (missing.length) throw new Error("缺少字段 " + missing.join("、"));
        const extra = result.headers.filter(field => !fields.includes(field));
        if (extra.length) throw new Error("未知字段 " + extra.join("、"));
        apply(result.records, file.name);
      } catch (error) {
        if (current === version) report(error.message);
      } finally {
        if (current === version) event.target.value = "";
      }
    });
  }

  function renderOverview() {
    get("edition-label").textContent = data.editionLabel;
    get("overview-source-label").textContent = data.overviewSourceLabel;
    const summary = cost.costStructure();
    const { rows } = summary;
    const other = data.baseline - data.batteryAmount;
    get("overview-metrics").innerHTML = [
      metric(data.baselineLabel, yuan(data.baseline), "采购包件总额"),
      metric("蓄电池供应金额", yuan(data.batteryAmount), "占基准总额 " + percent(summary.batteryShare)),
      metric("安装及其他成本", yuan(other), "含附件、安装及备件"),
      metric("采购数量", number(data.quantity) + " 只", "供应单价 " + yuan(data.unitPrice) + " / 只")
    ].join("");
    let offset = 0;
    const slices = rows.map((row, i) => {
      const start = offset;
      offset += row.share * 100;
      return `<circle cx="100" cy="100" r="87" pathLength="100" fill="none" stroke="${chartColors[i]}"
        stroke-width="24" stroke-dasharray="${row.share * 100} 100" stroke-dashoffset="${-start}" data-index="${i}"/>`;
    });
    get("cost-structure").innerHTML = `<div class="ring-layout">
      <div class="donut" aria-hidden="true">
        <svg viewBox="0 0 200 200" width="200" height="200" aria-hidden="true"><g transform="rotate(-90 100 100)">${slices.join("")}</g></svg>
        <div class="donut-hole"><strong>${percent(summary.batteryShare)}</strong><small>蓄电池供应占比</small></div>
      </div>
      <ul class="legend-list" aria-label="各分项占比">${rows.map((row, i) => `<li><button type="button" data-index="${i}" aria-pressed="false">
        <span class="swatch" style="--swatch:${chartColors[i]}"></span><span>${html(row.label)}</span><strong>${percent(row.share)}</strong>
      </button></li>`).join("")}</ul></div>`;
    get("pareto").innerHTML = paretoChart(rows);
    get("cost-details").innerHTML = table(["成本项目", "含税金额（元）", "占基准总额", "累计占比"], rows.map(row => [
      row.label, number(row.amount), percent(row.share), percent(row.cumulativeShare)
    ]), [1, 2, 3], [data.baselineLabel, number(data.baseline), "100.00%", "—"]) +
      `<p class="formula group-space">明细合计 ${yuan(summary.total)}，合计与审批基准差额 ${yuan(summary.difference)}。电池本体及附件合计占 ${percent(summary.batteryAndAccessoryShare)}。</p>`;
    linkCostCharts(rows);
    if (data.rowsDetail?.length) {
      get("cost-details").insertAdjacentHTML("beforeend", `<details class="group-space"><summary>展开附件供装明细</summary>
        ${table(["附件", "数量", "计量单位", "供应单价", "安装单价", "供装合计", "来源"], data.rowsDetail.map(([name, units, unit, supply, install, source]) => [
          name, number(units), unit, yuan(supply, 2), yuan(install, 2), yuan(units * (supply + install), 2), source
        ]), [1, 3, 4, 5])}<p class="formula group-space">${html(data.accessoryScope)}</p></details>`);
    }
    get("cost-export").addEventListener("click", () => {
      downloadCsv(data.costFilename, ["line_id", "item", "amount_cny_gross", "share_pct", "cumulative_pct", "source"], rows.map(row => ({
        line_id: row.id, item: row.label, amount_cny_gross: row.amount,
        share_pct: (row.share * 100).toFixed(6), cumulative_pct: (row.cumulativeShare * 100).toFixed(6),
        source: data.source
      })));
    });
  }

  // Use the same sorted rows for both charts, the labels and the detail table.
  function linkCostCharts(rows) {
    const overview = document.querySelector(".overview-grid");
    const ring = get("cost-structure");
    const tip = get("cost-tip");
    const buttons = [...ring.querySelectorAll("button")];
    const marks = [...overview.querySelectorAll("[data-index]")];
    const details = [...get("cost-details").querySelectorAll("tbody tr")];
    let selected = -1;
    details.forEach((tr, i) => {
      tr.style.setProperty("--swatch", chartColors[i]);
      tr.style.setProperty("--share", rows[i].share * 100 + "%");
    });
    function highlight(index) {
      const row = rows[index];
      ring.querySelector("strong").textContent = percent(row ? row.share : rows[0].share);
      ring.querySelector("small").textContent = (row || rows[0]).label + "占比";
      marks.forEach(mark => mark.classList.toggle("highlight", Number(mark.dataset.index) === index));
      details.forEach((tr, i) => tr.classList.toggle("highlight", i === index));
      tip.hidden = !row;
      if (!row) return;
      tip.innerHTML = `<b>${html(row.label)}</b><span>${yuan(row.amount)} · 累计 ${percent(row.cumulativeShare)}</span>`;
      const plot = get("pareto");
      const target = plot.querySelector(`[data-index="${index}"]`).getBoundingClientRect();
      const center = target.left - plot.getBoundingClientRect().left + target.width / 2;
      tip.style.left = Math.max(0, Math.min(plot.clientWidth - tip.offsetWidth, center - tip.offsetWidth / 2)) + "px";
    }
    function select(index) {
      selected = index === selected ? -1 : index;
      buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === selected)));
      highlight(selected);
    }
    marks.forEach(mark => {
      const i = Number(mark.dataset.index);
      mark.addEventListener("pointerenter", event => {
        if (event.pointerType !== "touch") highlight(i);
      });
      mark.addEventListener("pointerleave", () => highlight(selected));
      mark.addEventListener("click", () => select(i));
    });
    buttons.forEach((button, i) => {
      button.addEventListener("focus", () => highlight(i));
      button.addEventListener("blur", () => highlight(selected));
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !tip.hidden) select(selected);
    });
    document.addEventListener("pointerdown", event => {
      if (selected >= 0 && !overview.contains(event.target)) select(selected);
    });
    window.addEventListener("resize", () => { if (!tip.hidden) highlight(selected); });
  }

  function paretoChart(rows) {
    const x = index => 91 + index * 77;
    const largest = Math.max(...rows.map(row => row.amount), 1);
    const magnitude = 10 ** Math.floor(Math.log10(largest / 3));
    const interval = [1, 2, 2.5, 5, 10].map(value => value * magnitude).find(value => value * 3 >= largest);
    const amountY = amount => 191 - amount / (3 * interval) * 154;
    const shareY = share => 191 - share * 154;
    const shortNames = { battery: "电池本体", accessories: "电池附件", cables: "电缆供装", battery_install: "电池安装", switchgear_install: "柜体安装", spares: "备件" };
    const grid = [0, 1, 2, 3].map(index => {
      const tick = index * interval;
      const y = amountY(tick);
      return `<line class="grid-line" x1="53" x2="515" y1="${y}" y2="${y}"/><text x="46" y="${y + 4}" text-anchor="end">${number(tick / 10000)}</text>`;
    }).join("");
    const rightMarks = [0, 0.25, 0.5, 0.75, 1].map(tick => `<text x="524" y="${shareY(tick) + 4}">${percent(tick, 0)}</text>`).join("");
    return `<div class="chart-scroll pareto-chart" tabindex="0" role="region" aria-label="成本帕累托"><svg class="chart" viewBox="0 0 579 222" role="img" aria-label="成本帕累托图。电池本体为最大分项，完整金额与累计比例见成本明细。">
      <text x="4" y="17">金额（万元）</text><text x="561" y="17" text-anchor="end">累计占比</text>
      ${grid}${rightMarks}<line class="axis" x1="53" x2="515" y1="191" y2="191"/>
      ${rows.map((row, i) => `<rect x="${x(i) - 17}" y="${amountY(row.amount)}" width="34" height="${191 - amountY(row.amount)}" rx="2" fill="var(--accent)"/><text x="${x(i)}" y="213" text-anchor="middle">${html(shortNames[row.id] || row.label)}</text>`).join("")}
      <polyline points="${rows.map((row, i) => `${x(i)},${shareY(row.cumulativeShare)}`).join(" ")}" fill="none" stroke="var(--series)" stroke-width="2.6"/>
      ${rows.map((row, i) => `<circle cx="${x(i)}" cy="${shareY(row.cumulativeShare)}" r="4" fill="#fff" stroke="var(--series)" stroke-width="2.2"/>`).join("")}
      ${rows.map((row, i) => `<rect data-index="${i}" x="${x(i) - 38}" y="26" width="76" height="194" fill="transparent"/>`).join("")}
      </svg></div><div id="cost-tip" aria-hidden="true" hidden></div>`;
  }

  function renderBenchmark() {
    const fields = cost.benchmarkFields;
    const app = get("benchmark-app");
    app.innerHTML = `<div class="stack">
      <div class="notice amber" id="benchmark-empty">当前仅有现行采购报价，待取得可核验的独立对比基准后显示差异。差异 = 可比基准金额 − 当前审批基准金额。</div>
      <details><summary>导入可比报价与核验记录</summary><div class="stack">
        <p class="formula">按模板保留六个分项 ID。币种填 <code>CNY</code>，含税口径填 <code>gross</code>，确认范围一致填 <code>yes</code>。每行填写可追溯凭证，例如审批编号、版本及所在行。模板金额与凭证留空。</p>
        <div class="controls"><button type="button" class="btn" id="benchmark-template">下载模板</button><label class="field">可比报价 CSV<input type="file" id="benchmark-file" accept=".csv,text/csv"></label></div>
        <label><input type="checkbox" id="benchmark-review" disabled> 我已核对凭证、规格、数量、交付范围与计价口径</label>
      </div></details><div id="benchmark-result" class="stack" aria-live="polite"></div></div>`;
    let records = null;
    let fileName = "";
    const review = get("benchmark-review");
    const result = get("benchmark-result");
    const badge = get("benchmark").querySelector(".chip");
    const empty = get("benchmark-empty");
    if (data.benchmarkExample) empty.textContent = "可加载模拟对比清单或上传自己的 CSV。";
    function show() {
      badge.textContent = "等待可比资料";
      badge.classList.add("amber");
      get('benchmark-empty').hidden = false;
      if (!records) return;
      const checked = cost.validateBenchmark(records, review.checked);
      result.innerHTML = messages(checked.errors, checked.warnings);
      if (!checked.ready) return;
      badge.textContent = records === data.benchmarkExample ? "模拟比较" : "已在本页确认";
      badge.classList.remove("amber");
      get('benchmark-empty').hidden = true;
      result.innerHTML += `<p class="formula">本次比较资料为 ${html(fileName)}。净差异 ${signed(checked.difference, amount => yuan(amount, 2))}。</p>` + waterfall(checked) + table(
        ["分项", "当前含税金额（元）", "可比含税金额（元）", "差额（元）", "凭证"],
        checked.rows.map(row => [row.label, number(row.baseAmount, 2), number(row.benchmarkAmount, 2), signed(row.delta, value => number(value, 2)), row.evidence]), [1, 2, 3]
      );
    }
    get("benchmark-template").addEventListener("click", () => downloadCsv("可比报价核验_模板.csv", fields, data.rows.map(row => ({
      line_id: row.id, currency: "CNY", tax_basis: "gross"
    }))));
    review.addEventListener("change", show);
    if (data.benchmarkExample) {
      const loadDemo = document.createElement("button");
      loadDemo.className = "btn btn-primary";
      loadDemo.type = "button";
      loadDemo.textContent = "加载模拟对比";
      loadDemo.addEventListener("click", () => {
        records = data.benchmarkExample;
        fileName = "模拟报价对比样本";
        review.disabled = false;
        review.checked = true;
        show();
      });
      empty.after(loadDemo);
    }
    attachUpload("benchmark-file", fields, (input, filename) => {
      records = input;
      fileName = filename;
      review.checked = false;
      review.disabled = cost.validateBenchmark(input, true).errors.length > 0;
      show();
    }, error => {
      records = null;
      review.checked = false;
      review.disabled = true;
      show();
      result.innerHTML = notice(error, "error");
    });
  }

  function waterfall(checked) {
    const bars = [{ label: "当前报价", start: 0, end: checked.baseTotal, delta: checked.baseTotal, total: true },
      ...checked.rows, { label: "可比基准", start: 0, end: checked.benchmarkTotal, delta: checked.benchmarkTotal, total: true }];
    const top = Math.max(...bars.map(bar => Math.max(bar.start, bar.end)), 1);
    const bottom = Math.min(0, ...bars.flatMap(bar => [bar.start, bar.end]));
    const y = value => 191 - (value - bottom) / (top - bottom) * 152;
    const x = index => 75 + 98 * index;
    const names = ["当前报价", "电池本体", "电池附件", "电缆供装", "电池安装", "柜体安装", "备件", "可比基准"];
    return `<div class="chart-scroll" tabindex="0"><svg class="chart large" viewBox="0 0 830 226" role="img" aria-label="从审批基准到对比报价的分项差异瀑布">
      ${[0, .25, .5, .75, 1].map(fraction => {
        const amount = bottom + fraction * (top - bottom);
        return `<line class="grid-line" x1="50" x2="815" y1="${y(amount)}" y2="${y(amount)}"/><text x="46" y="${y(amount) + 4}" text-anchor="end">${number(amount / 10000, 0)}</text>`;
      }).join("")}<text x="5" y="19">万元</text>
      ${bars.map((bar, index) => {
        const nextX = x(index + 1) - 19;
        const color = bar.total ? "var(--accent)" : bar.delta >= 0 ? "var(--contrast)" : "var(--series)";
        const valueY = y(bar.end);
        return `<rect x="${x(index) - 19}" y="${Math.min(y(bar.start), valueY)}" width="38" height="${Math.max(1, Math.abs(y(bar.start) - valueY))}" fill="${color}" rx="2"><title>${html(bar.label)} ${bar.total ? wan(bar.delta) : signed(bar.delta, wan)}</title></rect>
          ${index < bars.length - 1 ? `<line x1="${x(index) + 19}" x2="${nextX}" y1="${valueY}" y2="${valueY}" stroke="#91a5ae" stroke-dasharray="3 3"/>` : ""}
          <text x="${x(index)}" y="215" text-anchor="middle">${names[index]}</text>`;
      }).join("")}</svg></div>`;
  }

  function renderUnits() {
    get("units-app").innerHTML = `
      <div class="kpi-grid">${metric("已知采购电池", number(data.quantity) + " 只", "全部配置合计")}${metric("报价电池供应单价", yuan(data.unitPrice) + " / 只", "采购包件基准单价")}${metric("全部电池供应金额", yuan(data.batteryAmount), "电池供应范围")}</div>
      <article class="panel"><div class="panel-head"><div><h2>按配置查看单位成本</h2><p>同一报价、不同 UPS 配置口径</p></div><button type="button" id="units-template" class="btn">下载配置模板</button></div>
        <div class="stack"><div class="notice ${data.configurations.length ? "" : "amber"}">${data.configurations.length
          ? "已加载本案例配置清单。上传可替换当前视图，使用恢复按钮可切回内置配置。"
          : "取得配置清单后，填写每套电池数及实际需求容量，上传 CSV 即可测算。"}${data.isDemo ? " 内置配置为模拟数据。" : ""}</div>
        <div class="controls"><label class="field">UPS 配置 CSV<input type="file" id="units-file" accept=".csv,text/csv"></label><label class="field">查看配置<select id="config-select" disabled><option value="">全部已导入配置</option></select></label><button type="button" id="units-export" class="btn" disabled>导出当前配置结果</button>${data.configurations.length ? '<button type="button" class="btn" id="units-restore">恢复案例配置</button>' : ""}</div>
        <div id="units-result" class="stack" aria-live="polite"></div>
        <details><summary>字段说明与比较口径</summary><div class="stack">
          <p class="formula"><code>configuration</code> 配置名称 · <code>sets</code> 套数 · <code>batteries_per_set</code> 每套电池数 · <code>demand_kw_per_set</code> 每套需求容量 kW · <code>source</code> 图纸或清单来源。配置信息还需对应同一蓄电池供应单价。</p>
          <p class="formula">配置总电池数 = 套数 × 每套电池数。每套电池供应成本 = 每套电池数 × 单只供应单价。每 kW 电池供应成本 = 每套电池供应成本 ÷ 每套需求 kW。使用需求容量，单位为 kW。选型比较应先对齐备电时长、冗余、电池规格与安装边界。</p>
        </div></details></div>
      </article>`;
    let checked = null;
    let filename = "";
    let builtIn = false;
    const select = get("config-select");
    const exportButton = get("units-export");
    const result = get("units-result");
    const visibleRows = () => checked?.rows.filter(row => !select.value || row.configuration === select.value) ?? [];
    function show() {
      if (!checked) return;
      const rows = visibleRows();
      result.innerHTML = messages(checked.errors, checked.warnings);
      exportButton.disabled = Boolean(checked.errors.length || !rows.length);
      if (exportButton.disabled) return;
      result.innerHTML += `<div class="kpi-grid">
        ${metric("本批配置需求容量", number(checked.totalDemandKw) + " kW", "按 UPS 套数汇总")}
        ${metric("本批加权单位成本", yuan(checked.combinedCostPerKw, 2) + " / kW", "本批电池供应合计 ÷ 需求 kW 合计")}
        ${metric("本批装机覆盖", percent(checked.coverage), number(checked.totalQuantity) + " / " + number(data.quantity) + " 只")}
      </div><p class="formula">${builtIn ? "来源" : "导入文件"} ${html(filename)}。汇总指标以当前数据批次为范围。</p>` + table(
        ["UPS 配置", "套数", "需求 kW / 套", "电池数 / 套", "配置电池总数", "供应价（元 / 只）", "电池供应（元 / 套）", "电池供应（元 / kW）", "配置供应合计（元）", "来源"],
        rows.map(row => [row.configuration, number(row.sets), number(row.demandKwPerSet, 2), number(row.batteriesPerSet), number(row.lineQuantity), number(row.unitPrice), number(row.batteryCostPerSet), number(row.batteryCostPerKw, 2), number(row.lineBatteryCost), row.source]),
        [1, 2, 3, 4, 5, 6, 7, 8]
      );
    }
    get("units-template").addEventListener("click", () => downloadCsv("UPS配置_模板.csv", cost.configFields, []));
    select.addEventListener("change", show);
    function load(records, name, isBuiltIn = false) {
      checked = cost.validateConfigurations(records);
      filename = name;
      builtIn = isBuiltIn;
      select.innerHTML = '<option value="">全部已导入配置</option>';
      select.disabled = Boolean(checked.errors.length || !checked.rows.length);
      if (!select.disabled) checked.rows.forEach(row => select.append(new Option(row.configuration, row.configuration)));
      show();
    }
    function restore() {
      load(data.configurations, data.configurations[0].source, true);
    }
    if (data.configurations.length) {
      get("units-restore").addEventListener("click", restore);
      restore();
    }
    attachUpload("units-file", cost.configFields, load, error => {
      checked = null;
      select.innerHTML = '<option value="">全部已导入配置</option>';
      select.disabled = exportButton.disabled = true;
      result.innerHTML = notice(error, "error");
    });
    const columns = [...cost.configFields, "line_quantity", "unit_price", "battery_cost_per_set", "battery_cost_per_kw", "line_battery_cost"];
    exportButton.addEventListener("click", () => downloadCsv("UPS配置_测算结果.csv", columns, visibleRows().map(row => ({
      configuration: row.configuration, sets: row.sets, batteries_per_set: row.batteriesPerSet, demand_kw_per_set: row.demandKwPerSet,
      source: row.source, line_quantity: row.lineQuantity, unit_price: row.unitPrice, battery_cost_per_set: row.batteryCostPerSet,
      battery_cost_per_kw: row.batteryCostPerKw.toFixed(2), line_battery_cost: row.lineBatteryCost
    }))));
  }

  function renderSources() {
    get("risk-list").innerHTML = `<div class="risk-list">${(data.risks || []).map(([status, title, description]) =>
      `<div class="risk-item"><span class="chip ${status.startsWith("已") ? "" : "amber"}">${status}</span><div><strong>${title}</strong><p>${description}</p></div></div>`
    ).join("")}</div>`;
    get("sources-app").innerHTML = `
      <article class="panel"><div class="panel-head"><div><h2>采购案例来源</h2><p>数据分类、原始依据及覆盖范围</p></div><span class="chip amber">${html(data.dataBadge)}</span></div>
        ${table(["来源", "覆盖内容", "可核验范围"], [
          ...(data.evidence || []),
          ["供应商评价及粗糙集", "独立合成数据及各自 CSV 输入", "使用者导入资料仅用于所在模块。"]
        ])}
        <p class="formula group-space">${html(data.sourceLimitation)}</p>
      </article>
      <article class="panel"><div class="panel-head"><div><h2>内置案例的决策清单</h2><p>以下是示例方案实施前可核对的资料</p></div></div>
        ${table(["优化方向", "实施前验证"], [["批量议价", "同规格报价、既有折扣、交期"], ["电池架标准化", "承载、抗震、安装空间"],
          ["连接线优化", "载流、温升、绝缘"], ["附件独立询价", "质保、责任界面、总交付成本"], ["TCO（待补数据）", "维护、更换、运行、处置及折现"]])}
      </article>
      <div class="notice amber">${html(data.dataNotice)}</div>`;
  }

  renderOverview();
  renderBenchmark();
  renderUnits();
  renderSources();
})();


