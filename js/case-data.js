(function (root, factory) {
  const data = factory();
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.ProcurementCaseData = data;
})(globalThis, function () {
  "use strict";

  const unitPrice = 840;
  const configurationSource = "模拟配置表 DEMO-C01";
  const cellsPerBattery = 6;
  const sizingFactor = 0.8;
  const configurations = Object.freeze([
    { configuration: "360 kW · 计算负载", sets: 40, groups: 3, batteriesPerGroup: 50, demand_kw_per_set: 360 },
    { configuration: "300 kW · 辅助负载", sets: 50, groups: 3, batteriesPerGroup: 40, demand_kw_per_set: 300 }
  ].map(row => {
    const batteriesPerSet = row.groups * row.batteriesPerGroup;
    const neededWatts = (row.demand_kw_per_set * 1000) / (batteriesPerSet * cellsPerBattery * sizingFactor);
    return Object.freeze({
      ...row,
      batteries_per_set: batteriesPerSet,
      needWatts: Number(neededWatts.toFixed(2)),
      designWatts: 540,
      datasheetWatts: 510,
      source: configurationSource
    });
  }));
  const quantity = configurations.reduce((total, row) => total + row.sets * row.batteries_per_set, 0);
  const rowsDetail = Object.freeze([
    ["电池架", quantity, "只", 42, 6, "模拟报价清单 DEMO-A"],
    ["电池组连接线", quantity, "只", 31, 4, "模拟报价清单 DEMO-A"],
    ["防漏液托盘", quantity, "只", 11, 2, "模拟报价清单 DEMO-A"]
  ].map(Object.freeze));
  const accessorySubtotal = items => items.reduce((total, [, units, , supply, installation]) =>
    total + units * (supply + installation), 0);
  const rows = Object.freeze([
    { id: "battery", label: "蓄电池供应", amount: quantity * unitPrice },
    { id: "accessories", label: "蓄电池附件", amount: accessorySubtotal(rowsDetail) },
    { id: "cables", label: "电缆供应及安装", amount: 382800 },
    { id: "battery_install", label: "蓄电池安装", amount: 204000 },
    { id: "switchgear_install", label: "开关柜安装", amount: 51400 },
    { id: "spares", label: "备件", amount: 43600 }
  ].map(Object.freeze));
  const baseline = rows.reduce((total, row) => total + row.amount, 0);
  const benchmarkAmounts = Object.freeze({
    battery: 10380000,
    accessories: 1104000,
    cables: 401300,
    battery_install: 221200,
    switchgear_install: 48400,
    spares: 41000
  });
  const benchmarkExample = Object.freeze(rows.map(row => Object.freeze({
    line_id: row.id,
    benchmark_amount: String(benchmarkAmounts[row.id]),
    currency: "CNY",
    tax_basis: "gross",
    scope_match: "yes",
    evidence: "模拟报价 DEMO-B · 同装机量与供装边界"
  })));

  return Object.freeze({
    isDemo: true,
    editionLabel: "公开演示 · 模拟数据",
    overviewSourceLabel: "合成报价 · 含税口径",
    baselineLabel: "模拟含税采购基准",
    dataBadge: "模拟数据",
    dataNotice: "公开演示数据独立生成。CSV 文件在当前浏览器内解析。",
    costFilename: "采购基准_DEMO.csv",
    baseline,
    batteryAmount: rows[0].amount,
    quantity,
    unitPrice,
    vatRate: 0.09,
    supplier: "模拟供方 A",
    leadBaseline: "模拟基准期",
    leadBasePrice: 18200,
    leadReference: "基准铅价及情景价格均为模拟假设，用于展示指数变化如何影响电池本体金额。",
    leadThreshold: 0.08,
    leadTransmission: 0.4,
    accessorySavingsBasis: accessorySubtotal(rowsDetail.slice(0, 2)),
    accessoryScope: "演示降本口径包括电池架和连接线供装，托盘单列。",
    source: "模拟报价清单 DEMO-A",
    sourceLimitation: "金额、设备参数、条款、维保费率与技术记录为独立合成样例。测试工况和门槛只用于演示判断流程。",
    rows,
    configurations,
    technical: {
      condition: "500 kVA 演示 UPS · 20 分钟 · 30 °C · 截止 1.77 V/节",
      conditionNote: "两档样例采用相同放电时长、温度和截止电压。设备额定容量用于描述配置，单位采购成本按样例实际需求 kW 分摊。",
      references: "模拟技术计算表 DEMO-T1 和模拟放电表 DEMO-T2。每节需求 W = 需求 kW × 1,000 ÷（每套电池只数 × 6 节/只 × 0.8）。0.8 是合并效率与预留余量的演示假设。页面分别计算设计选值和规格表值相对于需求的余量。",
      checks: [
        ["备电工况", "样例门槛为额定工况下达到 20 分钟。", "待现场验证", "读取相同温度与截止电压的功率表，验收记录需匹配实际负载。"],
        ["规格表功率", "选择 510 W/节的表值核对两个需求档位。", "一档待复核", "辅助负载档为 520.83 W/节，需解决纸面功率缺口并补验收证据。"],
        ["组串数量", "每套示例为 3 组，每组按配置使用 50 只或 40 只。", "账面一致", "套数 × 组数 × 每组只数对平；验收时与柜位和条码清单核对。"],
        ["接口核验", "柜体、端接与现场测试使用有签署方的责任清单。", "待确认", "记录电缆端接、保护配合与联调结果。"]
      ]
    },
    maintenance: {
      warrantyYears: 3,
      maxUnits: configurations.reduce((total, row) => total + row.sets, 0),
      taxRate: 0.07,
      source: "模拟维保费率 DEMO-M",
      note: "演示方案报价覆盖第 4–7 年，所填折现率和税率为示例。替换电池、能耗及停机成本待取得相应数据后另算。",
      plans: [
        { id: "labor", label: "巡检服务", years: [[4, 780], [5, 820], [6, 860], [7, 900]] },
        { id: "full", label: "巡检与指定备件", years: [[4, 4600], [5, 7250], [6, 11350], [7, 17200]] }
      ]
    },
    rowsDetail,
    benchmarkExample,
    risks: [
      ["已核对", "分项与模拟基准对平", "六项含税金额合计等于模拟基准，电池本体费用与安装费用分开计量。"],
      ["待确认", "可比报价边界", "逐项核对计量单位、安装责任、税口径和运输交接地点，再解释价格差异。"],
      ["待复核", "一档配置纸面余量不足", "同工况表值低于该配置的每节需求，保留项目级技术复核入口。"],
      ["待确认", "维保报价排除事项", "样例方案有年度服务范围，电池更换、停机和供电能耗需另列费用。"]
    ],
    evidence: [
      ["模拟报价 DEMO-A、DEMO-B", "同范围分项采购基准与对比桥接", "金额独立构造，展示差额识别及计算口径。"],
      ["模拟配置表 DEMO-C01", "名义容量、需求功率、套数、组串配置", "每 kW 以配置需求功率计算，合计指标使用装机需求合计。"],
      ["模拟技术计算表 DEMO-T1、放电表 DEMO-T2", "同工况放电功率、规格出处与验收栏", "示例同时展示符合与待复核状态。"],
      ["模拟维保费率 DEMO-M", "分年服务费与假设折现率", "展示服务费现值及采购基准加模拟服务费现值的合计。"]
    ]
  });
});
