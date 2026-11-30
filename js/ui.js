(function () {
  "use strict";
  const formatters = new Map();

  function formatNumber(value, digits = 0) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    if (!formatters.has(digits)) {
      formatters.set(digits, new Intl.NumberFormat("zh-CN", {
        minimumFractionDigits: digits, maximumFractionDigits: digits
      }));
    }
    return formatters.get(digits).format(Object.is(value, -0) ? 0 : value);
  }

  function percent(ratio, digits = 2) {
    return typeof ratio === "number" && Number.isFinite(ratio) ? formatNumber(ratio * 100, digits) + "%" : "—";
  }

  function escape(value) {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value ?? "").replace(/[&<>"']/g, char => entities[char]);
  }

  function downloadCsv(filename, headers, records) {
    const url = URL.createObjectURL(new Blob([DashboardCsv.stringify(headers, records)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function metric(label, value, detail = "") {
    return `<div class="metric"><span class="metric-label">${escape(label)}</span><strong>${escape(value)}</strong>${detail ? `<small>${escape(detail)}</small>` : ""}</div>`;
  }

  window.DashboardUI = { formatNumber, percent, escape, downloadCsv, metric };
})();
