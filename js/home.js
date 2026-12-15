(() => {
  "use strict";

  const cost = window.ProcurementCost;
  const data = cost.caseData;
  const summary = cost.costStructure();
  const configs = cost.validateConfigurations(data.configurations);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const integer = new Intl.NumberFormat("zh-CN");
  const decimal = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const facts = [
    ["total", data.baseline, integer],
    ["quantity", data.quantity, integer],
    ["share", summary.batteryShare * 100, decimal],
    ["unit", configs.combinedCostPerKw, decimal]
  ];
  const numbers = facts.map(([id, value, format]) => {
    const node = document.getElementById(id);
    node.textContent = format.format(value);
    return { node, value, format };
  });

  // Only run once, on entry. Keep the final formatted value accessible throughout.
  if (!reduce.matches && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      if (reduce.matches) return;
      const start = performance.now();
      function update(now) {
        const t = reduce.matches || document.hidden ? 1 : Math.min(1, Math.max(0, (now - start) / 280));
        for (const { node, value, format } of numbers) {
          if (t === 1) node.removeAttribute("data-frame");
          else node.dataset.frame = format.format(value * (1 - (1 - t) ** 3));
        }
        if (t < 1) requestAnimationFrame(update);
      }
      update(start);
    }, { threshold: .12 });
    observer.observe(document.querySelector(".facts"));
  }

  const preview = document.getElementById("preview");
  const buttons = [...document.querySelectorAll("[data-module]")];
  function bars(rows, maximum, format) {
    const plot = document.createElement("div");
    plot.className = "plot";
    for (const [label, value] of rows) {
      const row = document.createElement("div");
      row.className = "row";
      row.innerHTML = '<span></span><div class="track" aria-hidden="true"><span></span></div><b></b>';
      row.firstElementChild.textContent = label;
      row.querySelector(".track span").style.width = value / maximum * 100 + "%";
      row.lastElementChild.textContent = format(value);
      plot.append(row);
    }
    return plot;
  }

  function leadPlot() {
    const changes = [-.4, -.2, -data.leadThreshold, 0, data.leadThreshold, .2, .4];
    const samples = cost.leadScenarios(changes);
    const max = Math.max(...samples.map(item => Math.abs(item.adjustment)));
    const x = value => 228 + value * 465;
    const y = value => 96 - value / max * 68;
    const plot = document.createElement("div");
    plot.className = "plot";
    plot.innerHTML = `<svg viewBox="0 0 456 216" role="img" aria-label="铅价变动与合同调整额，正负免调边界内调整额为零">
      <path d="M42 96H414 M228 18V178" stroke="#b2b8be"/>
      <polyline points="${samples.map(r => x(r.change) + "," + y(r.adjustment)).join(" ")}" fill="none" stroke="currentColor" stroke-width="3"/>
      ${samples.map(r => `<circle cx="${x(r.change)}" cy="${y(r.adjustment)}" r="4" fill="currentColor"><title>${integer.format(r.adjustment)} 元</title></circle>
        <text x="${x(r.change)}" y="203" text-anchor="middle">${Math.round(r.change * 100)}%</text>`).join("")}
      <text x="414" y="16" text-anchor="end">+${integer.format(max)} 元</text>
      <text x="42" y="147">−${integer.format(max)} 元</text>
      </svg>`;
    return plot;
  }

  const modules = {
    base() {
      return ["含税成本构成", "从报价分项追溯预算，再按实际需求负载比较两档配置的单位成本。",
        bars(summary.rows.map(r => [r.label, r.share]), 1, value => decimal.format(value * 100) + "%"),
        [["base", "成本总览"], ["units", "UPS 单位成本"], ["technical", "技术核验"]]];
    },
    lead() {
      const result = cost.leadScenario(.2);
      return ["铅价变动对合同金额的影响", `免调区间为 ±${data.leadThreshold * 100}%，超出部分按 ${data.leadTransmission * 100}% 传导。铅价上涨 20% 时，合同金额增加 ${integer.format(result.adjustment)} 元。`,
        leadPlot(), [["lead", "调整铅价与备选条款"]]];
    },
    sim() {
      const plans = [["保守", .01, .03], ["中性", .03, .08], ["积极", .05, .15]];
      const savings = plans.map(([name, d, a]) => [name, cost.savingsScenario(d, a).saving]);
      return ["三种情景的模拟节约额（元）", "固定采购数量与铅价，分别调整电池本体和附件折扣。中性情景假设本体降价 3%，电池架及连接线降价 8%。",
        bars(savings, Math.max(...savings.map(r => r[1])), value => integer.format(value)),
        [["sim", "降本模拟"], ["should", "目标成本"], ["ve", "价值工程"]]];
    },
    supplier() {
      const model = window.SupplierModel;
      const dataset = model.validateDataset(model.demoDataset());
      const result = model.evaluate(dataset.rows, model.weightModel());
      return ["准入后综合评分（满分 100）", `独立模拟样本中，${dataset.rows.length} 家候选有 ${result.scored.length} 家进入 AHP 评分。粗糙集分类使用另一组决策记录。`,
        bars(result.scored.map(r => [r.name, r.total]), 100, value => decimal.format(value)),
        [["supplier", "准入与 AHP 评价"], ["rough", "粗糙集分类"]]];
    }
  };

  function show(button) {
    const [heading, caption, plot, links] = modules[button.dataset.module]();
    const figure = document.createElement("figure");
    figure.innerHTML = '<figcaption><h3></h3><p></p></figcaption><div class="links"></div>';
    figure.querySelector("h3").textContent = heading;
    figure.querySelector("p").textContent = caption;
    const actions = figure.querySelector(".links");
    actions.before(plot);
    for (const [view, label] of links) {
      const link = document.createElement("a");
      link.href = "dashboard.html#" + view;
      link.append(label, button.querySelector("svg").cloneNode(true));
      actions.append(link);
    }
    buttons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    preview.replaceChildren(figure);
  }
  buttons.forEach(button => button.addEventListener("click", () => {
    if (button.getAttribute("aria-pressed") === "false") show(button);
  }));
  show(buttons[0]);
})();
